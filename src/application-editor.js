import {normalizeMaterials,draftRequest,parseDraftImport,countDraftChars,normalizeQuestionTemplate,parseStructuredDraft,serializeStructuredDraft,structuredDraftText,draftAssistanceAllowed} from './application-materials.js';
import {candidateRef,candidateSources} from './candidates.js';
import {safeURL} from './model.js';
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function materialPanel(item,{hosted,ownerMode,mode}){
  if(item.kind!=='job'||item.isDemo||mode!=='live')return '';
  const {applicationMaterials:materials=[],applicationMethod:method,applicationDraftPolicy:policy}=normalizeMaterials(item);
  const links=materials.map(m=>`<a class="material-link" href="${escape(m.url)}" target="_blank" rel="noopener noreferrer">${escape(m.label)} · ${escape(method==='online'&&m.type==='form'&&m.format==='other'?'온라인 양식':m.format.toUpperCase())} ↗</a>`).join('');
  return `<section class="application-tools" aria-label="지원서 준비"><strong>지원서 · 자기소개서</strong><div class="material-actions">${links}${materials.some(m=>m.type==='form')?'':'<small>공식 지원서 파일 미확인 · 공고 원문에서 확인</small>'}${method==='online'?'<small>온라인 입력형 (첨부 양식은 참고용일 수 있음)</small>':''}${policy==='self-authored'?'<small class="draft-policy-warning">직접 작성 필수 · AI 자기소개서 대필 금지</small>':''}${hosted?(ownerMode?`<button class="ghost" data-application-editor="${escape(item.id)}">내 지원서 초안</button>`:`<a class="material-link" href="./api/workspace?resource=sign-in&amp;draft=${escape(item.id)}">내 초안 로그인 ↗</a>`):'<small>개인 초안은 배포 웹에 로그인하여 관리하세요.</small>'}</div></section>`;
}
// Resolve only explicit IDs or an exact, validated source-derived candidate ID.
export function resolveTrackedOpportunity(id,items,candidates){
  const exact=items.find(o=>o.id===id);
  if(exact)return {item:exact,candidate:null};
  const matched=items.filter(o=>candidateRef(o.sourceUrl)?.id===id);
  if(matched.length===1)return {item:matched[0],candidate:null};
  return {item:null,candidate:candidates.find(o=>o.id===id)||null};
}
export function isPendingCandidateId(id){
  return Object.keys(candidateSources).some(source=>id.startsWith(source+'-'));
}
const sourceLink=(url,label)=>safeURL(url)?`<a class="material-link" href="${escape(safeURL(url))}" target="_blank" rel="noopener noreferrer">${escape(label)} ↗</a>`:'';
export function trackedMaterialPanel(id,item,candidate,ctx){
  if(ctx.mode!=='live')return '';
  if(item){
    const {applicationMaterials:materials=[],applicationMethod:method}=normalizeMaterials(item);
    const links=sourceLink(item.sourceUrl,item.kind==='job'&&method==='online'?'공고 원문 · 온라인 지원':'공고 원문');
    const print=item.kind==='job'&&!materials.some(m=>m.type==='guide'&&m.format==='pdf')?`<button class="ghost" type="button" data-notice-summary="${escape(item.id)}">공고 요약 인쇄/PDF (비공식)</button>`:'';
    return `<div class="tracking-tools"><div class="material-actions">${links}${print}</div>${materialPanel(item,ctx)}</div>`;
  }
  if(candidate)return `<div class="tracking-tools material-actions">${sourceLink(candidate.sourceUrl,(candidateSources[candidate.source]?.label||'수집 출처')+' 후보 원문')}<small>원문 검증 대기 · 공식 양식 및 초안 준비는 검증 후 이용하세요.</small></div>`;
  // Keep prior verified/legacy tracking rows and their saved drafts accessible even
  // when they have aged out of the public feed. Never offer a draft for a pending ID.
  return `<div class="tracking-tools material-actions"><small>현재 목록에서 원문 및 첨부 파일을 확인할 수 없습니다. 지원 상태는 유지됩니다.</small>${ctx.ownerMode&&ctx.hosted&&!isPendingCandidateId(id)?`<button class="ghost" type="button" data-application-editor="${escape(id)}">보관된 내 초안</button>`:''}</div>`;
}
export function noticeSummaryText(item){
  const fields=[['기관',item.organization],['공고',item.title],['근무지',item.location],['직무',item.track],['마감',item.deadline?[item.deadline,item.closeTime||'시각 미확인'].join(' '):'미정'],['확인일',item.verifiedAt],['담당 업무',item.summary],['필수 자격',item.eligibility],['우대 조건',item.preferred],['접수·제출물',item.submission],['학력',item.education],['처우',item.benefits],['공고 원문',safeURL(item.sourceUrl)]];
  return ['대시보드 정리자료 · 비공식 공고 요약 (공식 PDF/입사지원서 아님)', ...fields.filter(([,value])=>typeof value==='string'&&value.trim()).map(([label,value])=>label+': '+value),'신청 전 반드시 공고 원문에서 최종 자격, 마감 및 지원 양식을 확인하세요.'].join('\n\n');
}
export function openNoticeSummary(item){
  if(document.querySelector('.application-dialog')||item.kind!=='job'||item.isDemo)return;
  const dialog=document.createElement('dialog');
  dialog.className='application-dialog notice-summary-dialog';
  dialog.setAttribute('aria-labelledby','notice-summary-heading');
  dialog.innerHTML=`<header><div><p>대시보드 정리자료 · 공식 문서가 아님</p><h2 id="notice-summary-heading">${escape(item.organization)} · 공고 요약</h2></div><button class="ghost" data-close type="button">닫기</button></header><pre class="notice-summary-content"></pre><div class="draft-toolbar">${sourceLink(item.sourceUrl,'공고 원문')}<button class="primary" data-print type="button">PDF 저장/인쇄</button></div>`;
  dialog.querySelector('.notice-summary-content').textContent=noticeSummaryText(item);
  dialog.querySelector('[data-close]').onclick=()=>dialog.close();
  dialog.querySelector('[data-print]').onclick=()=>window.print();
  dialog.addEventListener('close',()=>dialog.remove());
  document.body.append(dialog);dialog.showModal();
}
const endpoint=id=>'./api/workspace?resource=draft&id='+encodeURIComponent(id);
async function draftCall(id,body){
  const response=await fetch(endpoint(id),{cache:'no-store',...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
  if(!response.ok)throw Error(response.status===409?'다른 기기에서 수정했어요. 현재 내용을 복사해 둔 뒤 창을 다시 열어 주세요.':'초안 저장소에 연결하지 못했어요. 로그인과 연결 상태를 확인하세요.');
  return response.json();
}
async function copyText(text){
  if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(text);
  else throw Error('클립보드를 사용할 수 없습니다.');
}
function download(text,id){
  const a=document.createElement('a'),url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
  a.href=url;a.download=id+'-draft.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export async function openApplicationEditor(item){
  if(document.querySelector('.application-dialog'))return;
  const template=normalizeQuestionTemplate(item.applicationQuestions);
  const assistAllowed=draftAssistanceAllowed(item);
  const warning=item.applicationDraftPolicy==='self-authored'?'이 공고는 자기소개서 직접 작성이 필요하며 AI 대필은 금지됩니다. 본인이 작성한 답변만 입력하세요.':'원문 및 작성 규정을 확인할 수 없어 본인 작성 답변만 편집할 수 있습니다.';
  const dialog=document.createElement('dialog');
  dialog.className='application-dialog';dialog.setAttribute('aria-labelledby','application-draft-heading');
  const fields=template?`<section class="draft-questions"><div class="draft-guide"><strong>공식 양식 기준 · 문항별 편집</strong><p>${escape(template.instructions)}</p><a href="${escape(template.sourceUrl)}" target="_blank" rel="noopener noreferrer">공식 양식 확인 ↗</a></div>${template.items.map(q=>`<article class="draft-question"><div class="draft-question-head"><strong>${escape(q.label)}</strong><span class="draft-limit">${q.maxChars?q.maxChars+'자 이내':'제한 미확인'}</span></div><p>${escape(q.prompt)}</p><label class="draft-label">${assistAllowed?'1차 초안 · 수정 가능':'본인 작성 답변'}<textarea rows="7" maxlength="30000" data-answer="${escape(q.id)}" disabled placeholder="${assistAllowed?'초안을 가져오거나 직접 입력하세요.':'직접 작성한 답변을 입력하세요.'}"></textarea></label><div class="draft-question-foot"><small data-count="${escape(q.id)}" aria-live="polite">0${q.maxChars?' / '+q.maxChars:''}자 (공백 포함)</small><button class="ghost" data-copy-answer="${escape(q.id)}" type="button">이 문항 복사</button></div></article>`).join('')}<label class="draft-label">제출 전 확인·메모 (답변에 포함되지 않음)<textarea rows="4" maxlength="30000" data-notes disabled placeholder="사실 확인이 필요한 사항이나 이전 초안"></textarea></label></section>`:'<label class="draft-label">문항별 초안 (공식 문항 미확인 · 작업 공간 최대 30,000자)<textarea rows="14" maxlength="30000" data-text disabled placeholder="지원서 문항과 초안을 여기에 정리하세요."></textarea></label>';
  dialog.innerHTML=`<header><div><p>비공개 지원서 초안</p><h2 id="application-draft-heading">${escape(item.organization)} · ${escape(item.title)}</h2></div><button class="ghost" data-close type="button" aria-label="닫기">닫기</button></header>
    ${assistAllowed?'<p class="draft-help">이곳은 검토용 작업 공간이에요. 모몽가에게 양식 검증 및 문항별 작성 요청을 복사해 채팅에 붙여넣고, 받은 초안 JSON을 가져오거나 직접 붙여넣으세요. 제출은 공식 채용 사이트에서 직접 진행합니다.</p><div class="draft-toolbar"><button class="ghost" type="button" data-request>모몽가 요청 복사</button><label class="draft-file">초안 JSON 가져오기<input type="file" accept=".json,application/json" data-import disabled></label></div>':`<p class="draft-help draft-policy-warning">${escape(warning)} 비공개 저장·복사·인쇄는 사용할 수 있습니다.</p>`}
    ${fields}
    <div class="draft-feedback" role="status" data-feedback>저장된 초안을 불러오는 중…</div><div class="draft-toolbar"><button class="primary" data-save type="button" disabled>비공개 저장</button><button class="ghost" data-copy type="button">초안 복사</button><button class="ghost" data-download type="button">TXT 다운로드</button><button class="ghost" data-print type="button">PDF 저장/인쇄</button></div><pre class="draft-print" aria-hidden="true" data-print-text></pre>`;
  document.body.append(dialog);dialog.showModal();
  const q=s=>dialog.querySelector(s), area=q('[data-text]'), feedback=q('[data-feedback]'), save=q('[data-save]'), importer=q('[data-import]');
  let revision=null,savedText='',ready=false,busy=false;
  const report=s=>{feedback.textContent=s;};
  const editors=template?[...dialog.querySelectorAll('[data-answer]'),q('[data-notes]')]:[area];
  const answerField=id=>dialog.querySelector('[data-answer="'+id+'"]');
  const value=()=>template?{answers:Object.fromEntries(template.items.map(x=>[x.id,answerField(x.id).value])),notes:q('[data-notes]').value}:area.value;
  const storedValue=()=>template?serializeStructuredDraft(value(),item.id):value();
  const displayValue=()=>template?structuredDraftText(value(),template):value();
  const updateCounts=()=>{if(!template)return;for(const x of template.items){const n=countDraftChars(answerField(x.id).value),el=dialog.querySelector('[data-count="'+x.id+'"]'),over=x.maxChars&&n>x.maxChars;el.textContent=n+(x.maxChars?' / '+x.maxChars:'')+'자 (공백 포함)'+(over?' · '+(n-x.maxChars)+'자 초과':'');el.classList.toggle('over-limit',!!over);}};
  const setValue=v=>{if(template){for(const x of template.items)answerField(x.id).value=v.answers[x.id]||'';q('[data-notes]').value=v.notes||'';updateCounts();}else area.value=v;};
  const disableEditors=disabled=>editors.forEach(e=>{e.disabled=disabled;});
  for(const e of editors)e.addEventListener('input',updateCounts);
  for(const b of dialog.querySelectorAll('[data-copy-answer]'))b.onclick=async()=>{try{await copyText(answerField(b.dataset.copyAnswer).value);report('이 문항 답변을 복사했어요.');}catch{report('복사할 텍스트를 직접 선택해 주세요.');}};
  const dirty=()=>storedValue()!==savedText;
  savedText=storedValue();
  function close(){if(busy){report('저장을 마칠 때까지 기다려 주세요.');return;}if(dirty()&&!window.confirm('저장하지 않은 초안을 닫을까요?'))return;dialog.close();}
  dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
  dialog.addEventListener('close',()=>dialog.remove());
  q('[data-close]').onclick=close;
  if(assistAllowed)q('[data-request]').onclick=async()=>{try{await copyText(draftRequest(item));report('요청을 복사했어요. 모몽가 채팅에 붙여넣으세요.');}catch{report('클립보드 접근이 차단됐어요. 공고 제목과 원문 링크로 채팅에서 요청하세요.');}};
  if(assistAllowed)importer.onchange=async()=>{
    try{const f=importer.files?.[0];if(!f||f.size>150000)throw Error('150KB 이하의 초안 JSON을 선택하세요.');
      const raw=await f.text(),incoming=template?parseStructuredDraft(raw,item.id,template):parseDraftImport(raw,item.id);
      const existing=template?Object.values(value().answers).some(Boolean)||Boolean(value().notes):Boolean(value());
      if(existing&&!window.confirm('현재 입력한 문항별 초안을 가져온 초안으로 바꿀까요?'))return;
      setValue(incoming);report('초안을 가져왔어요. 확인 후 비공개 저장을 누르세요.');
    }catch(e){report(e.message);}finally{importer.value='';}
  };
  q('[data-copy]').onclick=async()=>{try{await copyText(displayValue());report('초안을 복사했어요.');}catch{report('복사할 텍스트를 직접 선택해 주세요.');}};
  q('[data-download]').onclick=()=>download(displayValue(),item.id);
  q('[data-print]').onclick=()=>{q('[data-print-text]').textContent=displayValue();window.print();};
  save.onclick=async()=>{
    if(!ready||busy)return;const text=storedValue();if(text.length>30000){report('저장할 초안 전체가 30,000자 제한을 넘었어요.');return;}busy=true;save.disabled=true;disableEditors(true);if(importer)importer.disabled=true;
    try{const result=await draftCall(item.id,{text,revision});savedText=text;revision=result.revision;report('로그인된 다른 기기에서도 볼 수 있도록 저장했어요.');}
    catch(e){report(e.message);}
    finally{busy=false;disableEditors(false);save.disabled=false;if(importer)importer.disabled=false;}
  };
  try{const result=await draftCall(item.id);if(!dialog.isConnected)return;revision=result.revision;setValue(template?parseStructuredDraft(result.text,item.id,template,{allowLegacy:true}):result.text);savedText=storedValue();ready=true;disableEditors(false);save.disabled=false;if(importer)importer.disabled=false;report(result.text?'저장된 초안을 불러왔어요. 이전 형식의 초안은 메모에 보존됩니다.':assistAllowed?'저장된 초안이 없어요. 모몽가가 준 초안 JSON을 가져오면 문항별로 채워집니다.':'저장된 본인 작성 답변이 없어요. 직접 입력해 주세요.');}
  catch(e){report(e.message);}
}
