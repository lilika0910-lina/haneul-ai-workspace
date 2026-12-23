import {normalizeMaterials,draftRequest,parseDraftImport} from './application-materials.js';
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function materialPanel(item,{hosted,ownerMode,mode}){
  if(item.kind!=='job'||item.isDemo||mode!=='live')return '';
  const {applicationMaterials:materials=[],applicationMethod:method}=normalizeMaterials(item);
  const links=materials.map(m=>`<a class="material-link" href="${escape(m.url)}" target="_blank" rel="noopener noreferrer">${escape(m.label)} · ${escape(m.format.toUpperCase())} ↗</a>`).join('');
  return `<section class="application-tools" aria-label="지원서 준비"><strong>지원서 · 자기소개서</strong><div class="material-actions">${links}${materials.some(m=>m.type==='form')?'':'<small>공식 지원서 파일 미확인 · 공고 원문에서 확인</small>'}${method==='online'?'<small>온라인 입력형 (첨부 양식은 참고용일 수 있음)</small>':''}${hosted?(ownerMode?`<button class="ghost" data-application-editor="${escape(item.id)}">내 지원서 초안</button>`:`<a class="material-link" href="./api/workspace?resource=sign-in&amp;draft=${escape(item.id)}">내 초안 로그인 ↗</a>`):'<small>개인 초안은 배포 웹에 로그인하여 관리하세요.</small>'}</div></section>`;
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
  const dialog=document.createElement('dialog');
  dialog.className='application-dialog';dialog.setAttribute('aria-labelledby','application-draft-heading');
  dialog.innerHTML=`<header><div><p>비공개 지원서 초안</p><h2 id="application-draft-heading">${escape(item.organization)} · ${escape(item.title)}</h2></div><button class="ghost" data-close type="button" aria-label="닫기">닫기</button></header>
    <p class="draft-help">이곳은 검토용 작업 공간이에요. 모몽가에게 양식 검증 및 문항별 작성 요청을 복사해 채팅에 붙여넣고, 받은 초안 JSON을 가져오거나 직접 붙여넣으세요. 제출은 공식 채용 사이트에서 직접 진행합니다.</p>
    <div class="draft-toolbar"><button class="ghost" type="button" data-request>모몽가 요청 복사</button><label class="draft-file">초안 JSON 가져오기<input type="file" accept=".json,application/json" data-import disabled></label></div>
    <label class="draft-label">문항별 초안 (공백 포함 최대 30,000자)<textarea rows="14" maxlength="30000" data-text disabled placeholder="지원서 문항과 초안을 여기에 정리하세요."></textarea></label>
    <div class="draft-feedback" role="status" data-feedback>저장된 초안을 불러오는 중…</div><div class="draft-toolbar"><button class="primary" data-save type="button" disabled>비공개 저장</button><button class="ghost" data-copy type="button">초안 복사</button><button class="ghost" data-download type="button">TXT 다운로드</button><button class="ghost" data-print type="button">PDF 저장/인쇄</button></div><pre class="draft-print" aria-hidden="true" data-print-text></pre>`;
  document.body.append(dialog);dialog.showModal();
  const q=s=>dialog.querySelector(s), area=q('[data-text]'), feedback=q('[data-feedback]'), save=q('[data-save]'), importer=q('[data-import]');
  let revision=null,savedText='',ready=false,busy=false;
  const report=s=>{feedback.textContent=s;};
  const dirty=()=>area.value!==savedText;
  function close(){if(busy){report('저장을 마칠 때까지 기다려 주세요.');return;}if(dirty()&&!window.confirm('저장하지 않은 초안을 닫을까요?'))return;dialog.close();}
  dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
  dialog.addEventListener('close',()=>dialog.remove());
  q('[data-close]').onclick=close;
  q('[data-request]').onclick=async()=>{try{await copyText(draftRequest(item));report('요청을 복사했어요. 모몽가 채팅에 붙여넣으세요.');}catch{report('클립보드 접근이 차단됐어요. 공고 제목과 원문 링크로 채팅에서 요청하세요.');}};
  importer.onchange=async()=>{
    try{const f=importer.files?.[0];if(!f||f.size>150000)throw Error('150KB 이하의 초안 JSON을 선택하세요.');
      const value=parseDraftImport(await f.text(),item.id);
      if(area.value&&area.value!==value&&!window.confirm('현재 입력한 문항별 초안을 가져온 초안으로 바꿀까요?'))return;
      area.value=value;report('초안을 가져왔어요. 확인 후 비공개 저장을 누르세요.');
    }catch(e){report(e.message);}finally{importer.value='';}
  };
  q('[data-copy]').onclick=async()=>{try{await copyText(area.value);report('초안을 복사했어요.');}catch{report('복사할 텍스트를 직접 선택해 주세요.');}};
  q('[data-download]').onclick=()=>download(area.value,item.id);
  q('[data-print]').onclick=()=>{q('[data-print-text]').textContent=area.value;window.print();};
  save.onclick=async()=>{
    if(!ready||busy)return;busy=true;save.disabled=true;area.disabled=true;importer.disabled=true;
    try{const result=await draftCall(item.id,{text:area.value,revision});savedText=area.value;revision=result.revision;report('로그인된 다른 기기에서도 볼 수 있도록 저장했어요.');}
    catch(e){report(e.message);}
    finally{busy=false;area.disabled=false;save.disabled=false;importer.disabled=false;}
  };
  try{const result=await draftCall(item.id);if(!dialog.isConnected)return;revision=result.revision;savedText=result.text;area.value=savedText;ready=true;area.disabled=false;save.disabled=false;importer.disabled=false;report(savedText?'저장된 초안을 불러왔어요.':'저장된 초안이 없어요. 모몽가 요청 복사 또는 직접 작성으로 시작하세요.');}
  catch(e){report(e.message);}
}
