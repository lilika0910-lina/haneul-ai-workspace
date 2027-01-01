import {CHANNELS,PIPELINES,PIPELINE_STAGES,ALL_STAGES,isPublishedStage,CHECKLIST_MAX,CONTENT_STAGES,CONTENT_MAX_POSTS,PHOTOS_PER_POST,PHOTO_LIMIT,blankContent,makePost,validateContent,referenceLinks,secureLink,validPhotoId,mergeContentBackup,CONTENT_LIMIT} from './content-model.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),uid=()=>crypto.randomUUID();
const endpoint='./api/workspace?resource=content',photoEndpoint='./api/workspace?resource=content-photo',AUTO_DELAY=2500;
let data=blankContent(),revision=null,channel='instagram',filter='all',pipelineFilter='all',node=null,loaded=false,busy=false,saving=false,dirty=false,version=0,saveTimer=null,blocked=false,message='',baseline=null,saveSettled=Promise.resolve(),finishSave=null;
export function contentView({hosted,ownerMode,ownerLink}){
 const title='<div class="page-title"><div><h1>SNS 콘텐츠</h1><p>인스타 릴스/피드·블로그·체험단/협찬·서포터즈 콘텐츠를 아이디어부터 발행 완료까지 기록하고 아카이빙하세요.</p></div></div>';
 if(!hosted)return title+'<section class="panel">배포 웹에 로그인해 비공개 콘텐츠를 관리하세요.</section>';
 if(!ownerMode)return title+'<section class="panel"><p>개인 콘텐츠 기획과 사진은 로그인 후에만 볼 수 있습니다.</p>'+ownerLink+'</section>';
 return title+'<div id="content-planner"></div>';
}
function active(){return node?.isConnected;}
async function call(body){
 const r=await fetch(endpoint,{cache:'no-store',...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
 if(!r.ok){const error=Error(r.status===409?'다른 기기에서 수정했어요. 지금 입력은 유지했어요. JSON으로 백업한 뒤 다시 불러와 주세요.':r.status===401?'로그인 후 다시 열어 주세요.':r.status===413?'기획 기록 용량을 줄여 주세요.':'비공개 저장에 실패했어요. 입력은 화면에 유지됩니다. 다시 저장해 주세요.');error.status=r.status;throw error;}
 const result=await r.json();
 if(!(result.revision===null||typeof result.revision==='string'))throw Error('저장 응답을 확인하지 못했어요.');
 return {data:validateContent(result.data),revision:result.revision,cleanupPending:result.cleanupPending===true};
}
function statusText(){return message+(dirty&&!saving?' · 저장하지 않은 변경 있음':'');}
function report(msg){message=msg;if(active())for(const s of node.querySelectorAll('[data-content-status],[data-content-card-status]'))s.textContent=statusText();}
function cancelTimer(){if(saveTimer!==null){clearTimeout(saveTimer);saveTimer=null;}}
function scheduleSave(){cancelTimer();if(blocked||!loaded||!dirty||busy)return;saveTimer=setTimeout(()=>{saveTimer=null;void save();},AUTO_DELAY);}
function changed(msg='자동저장 대기 중…'){version++;dirty=true;report(msg);scheduleSave();}
async function load(reload=false){
 if(busy||saving)return;
 if(reload&&dirty&&!confirm('저장하지 않은 변경을 버리고 다시 불러올까요? 먼저 JSON으로 백업할 수 있어요.'))return;
 cancelTimer();busy=true;message='비공개 기록 불러오는 중…';render();
 try{const r=await call();data=r.data;baseline=JSON.stringify(r.data);revision=r.revision;loaded=true;dirty=false;blocked=false;message='저장된 기록을 불러왔어요.';}catch(e){message=e.message;}
 finally{busy=false;render();}
}
async function save(manual=false){
 if(busy||!loaded)return;
 if(saving){if(manual)report('저장 요청을 처리 중이에요.');return;}
 if(blocked){report('다른 기기의 변경을 보호하기 위해 저장을 멈췄어요. JSON 백업 후 다시 불러오세요.');return;}
 cancelTimer();
 if(!dirty){if(manual)report('현재 기록은 이미 저장되어 있어요.');return;}
 let valid;try{valid=validateContent(data);}catch(e){report(e.message);return;}
 const sentVersion=version;
 saving=true;saveSettled=new Promise(resolve=>{finishSave=resolve;});report('비공개 저장 중…');
 let success=false;
 try{
  let r;
  try{r=await call({data:valid,revision});}
  catch(e){
   // A revision-only change must not force an unnecessary conflict. Retry once
   // only when the server content still equals the original loaded snapshot.
   if(e.status!==409)throw e;
   const remote=await call();
   if(JSON.stringify(remote.data)!==baseline)throw e;
   revision=remote.revision;r=await call({data:valid,revision});
  }
  revision=r.revision;baseline=JSON.stringify(r.data);success=true;
  if(version===sentVersion){data=r.data;dirty=false;report('저장 완료 · 다른 기기에서도 확인할 수 있어요.'+(r.cleanupPending?' 삭제 사진의 저장소 정리는 지연 중입니다.':''));}
  else{dirty=true;report('새 변경을 이어서 자동저장할게요.');}
 }catch(e){if(e.status===409)blocked=true;report(e.message);}
 finally{saving=false;finishSave?.();finishSave=null;report(message);if(success&&dirty)scheduleSave();}
}
const links=value=>referenceLinks(value).filter(x=>x.url).map(x=>'<a class="text-link content-reference" href="'+esc(x.url)+'" target="_blank" rel="noopener noreferrer">'+esc(x.label)+'</a>').join('');
const photoSource=p=>validPhotoId(p.photoId)?photoEndpoint+'&id='+encodeURIComponent(p.photoId):p.data;
function card(row){
 const d=busy?'disabled':'',id=esc(row.id),published=secureLink(row.publishedUrl);
 const field=(key,label,attrs='')=>'<label>'+label+'<input data-content-id="'+id+'" data-content-key="'+key+'" value="'+esc(row[key])+'" '+attrs+' '+d+'></label>';
 const area=(key,label,max)=>'<label>'+label+'<textarea data-content-id="'+id+'" data-content-key="'+key+'" rows="4" maxlength="'+max+'" '+d+'>'+esc(row[key])+'</textarea></label>';
 const legacy=!PIPELINE_STAGES.includes(row.stage);
 const stageOptions=(legacy?'<option value="'+esc(row.stage)+'" selected>'+esc(row.stage)+' (이전 단계)</option>':'')+PIPELINE_STAGES.map(s=>'<option value="'+esc(s)+'" '+(s===row.stage?'selected':'')+'>'+esc(s)+'</option>').join('');
 const pipelineOptions='<option value="">미지정</option>'+Object.entries(PIPELINES).map(([k,label])=>'<option value="'+k+'" '+(row.pipeline===k?'selected':'')+'>'+esc(label)+'</option>').join('');
 const checklistDisabled=busy||row.checklist.length>=CHECKLIST_MAX?'disabled':'';
 const checklist='<div class="content-checklist"><div class="content-checklist-head"><strong>가이드 체크리스트 '+row.checklist.filter(x=>x.done).length+'/'+row.checklist.length+'</strong><small>캠페인 가이드의 필수 미션·해시태그·마감을 항목으로 적어 두세요.</small></div>'+(row.checklist.length?'<ul class="content-checklist-list">'+row.checklist.map((item,i)=>'<li><div class="content-check"><input type="checkbox" data-content-check-id="'+id+'" data-index="'+i+'" aria-label="체크리스트 항목 '+(i+1)+' 완료" '+(item.done?'checked':'')+' '+d+'><input type="text" data-content-check-text="'+id+'" data-index="'+i+'" value="'+esc(item.text)+'" maxlength="200" aria-label="체크리스트 항목 '+(i+1)+' 내용" '+d+'></div><button type="button" class="ghost" data-content-check-remove="'+id+'" data-index="'+i+'" '+d+'>삭제</button></li>').join('')+'</ul>':'')+'<div class="content-checklist-add"><input type="text" data-content-check-new="'+id+'" maxlength="200" placeholder="가이드 항목 (예: 지정 해시태그·필수 문구 포함)" '+checklistDisabled+'><button type="button" class="ghost" data-content-check-add="'+id+'" '+checklistDisabled+'>항목 추가</button></div></div>';
 return '<article class="panel content-card" data-content-card="'+id+'"><div class="panel-head"><h2 data-content-heading>'+row.round+'회차 · '+esc(row.title||'새 콘텐츠')+'</h2><div class="material-actions"><button type="button" class="primary" data-content-row-save="'+id+'" '+d+'>이 회차 저장</button><button type="button" class="ghost" data-content-delete="'+id+'" '+d+'>삭제</button></div></div><div class="content-form-grid">'+field('round','회차','type="number" min="1" max="9999"')+field('title','콘텐츠명','maxlength="180" placeholder="예: 겨울 립 비교 릴스"')+field('format','콘텐츠 형식·체험단명','maxlength="100" placeholder="릴스 / 사진 / 리뷰"')+field('date','게시 예정일','type="date"')+'<label>파이프라인<select data-content-id="'+id+'" data-content-key="pipeline" '+d+'>'+pipelineOptions+'</select></label><label>진행 상태<select data-content-id="'+id+'" data-content-key="stage" '+d+'>'+stageOptions+'</select></label>'+field('campaignDeadline','캠페인 마감일','type="date"')+field('sponsor','협찬·제공 내역','maxlength="600" placeholder="예: 제품 제공, 원고료 별도 협의"')+'</div>'+area('plan','기획사항 · 콘셉트, 촬영 컷, 구성, 필수 미션',6000)+checklist+area('references','참고 링크 (HTTPS URL 한 줄에 하나)',5000)+'<div class="content-links">'+links(row.references)+'</div>'+field('publishedUrl','완료 게시물 URL','maxlength="2000" placeholder="https://..."')+'<div data-content-published class="content-links">'+(published?links(published):'')+'</div>'+area('result','발행 완료 기록 · 성과, 후기, 다음 개선점',6000)+'<div class="content-photo-head"><strong>참고·완료 사진 '+row.photos.length+'/'+PHOTOS_PER_POST+'</strong><label class="draft-file">사진 추가 (최대 '+PHOTOS_PER_POST+'장)<input type="file" data-content-photo="'+id+'" accept="image/jpeg,image/png,image/webp" multiple '+(busy||row.photos.length>=PHOTOS_PER_POST?'disabled':'')+'></label></div><div class="content-photos">'+row.photos.map((p,i)=>'<figure><a href="'+esc(photoSource(p))+'" download="'+esc(p.name.replace(/\.[^.]+$/,'')+'.jpg')+'" title="사진 다운로드"><img loading="lazy" src="'+esc(photoSource(p))+'" alt="'+esc(p.name)+'"></a><figcaption>'+esc(p.name)+(p.stage?' · '+esc(p.stage):'')+'</figcaption><button type="button" class="ghost" data-content-remove-photo="'+id+'" data-index="'+i+'" '+d+'>사진 삭제</button></figure>').join('')+'</div><div class="content-card-footer"><button type="button" class="primary" data-content-row-save="'+id+'" '+d+'>이 회차 저장</button><span role="status" data-content-card-status>'+esc(statusText())+'</span></div></article>';
}
function render(){
 if(!active())return;
 if(!loaded){node.innerHTML='<section class="panel"><p role="status">'+esc(message||'비공개 기록을 불러오는 중…')+'</p>'+(busy?'':'<button type="button" class="ghost" data-content-reload>다시 불러오기</button>')+'</section>';return;}
 const d=busy?'disabled':'',channelPosts=data.posts.filter(p=>p.channel===channel);
 const inPipeline=channelPosts.filter(p=>pipelineFilter==='all'||p.pipeline===pipelineFilter);
 const rows=inPipeline.filter(p=>filter==='all'||(filter==='completed'?isPublishedStage(p.stage):!isPublishedStage(p.stage))).sort((a,b)=>a.round-b.round);
 const pipelineButtons=[['all','전체',channelPosts.length],...Object.entries(PIPELINES).map(([k,label])=>[k,label,channelPosts.filter(p=>p.pipeline===k).length])].map(([k,label,count])=>'<button type="button" class="'+(pipelineFilter===k?'primary':'ghost')+'" aria-pressed="'+(pipelineFilter===k)+'" data-content-pipeline="'+k+'" '+d+'>'+esc(label)+' '+count+'</button>').join('');
 node.innerHTML='<section class="panel content-toolbar"><div class="material-actions">'+Object.entries(CHANNELS).map(([k,label])=>'<button type="button" class="'+(channel===k?'primary':'ghost')+'" aria-pressed="'+(channel===k)+'" data-content-channel="'+k+'" '+d+'>'+label+' · '+data.posts.filter(p=>p.channel===k).length+'</button>').join('')+'</div><div class="material-actions"><button type="button" class="primary" data-content-save '+d+'>전체 비공개 저장</button><button type="button" class="ghost" data-content-reload '+d+'>다시 불러오기</button><button type="button" class="ghost" data-content-export '+d+'>JSON 백업</button><label class="draft-file">JSON 복구<input type="file" data-content-import accept=".json,application/json" '+d+'></label></div><p role="status" data-content-status>'+esc(statusText())+'</p><small>작성 변경은 2.5초 후 자동저장하며 회차별 저장 버튼도 있어요. 사진은 개별 비공개 저장소에 압축본으로 보관합니다. 원본 사진은 별도로 보관하고 저장 완료 표시를 확인하세요.</small></section><section class="panel content-card"><div class="panel-head"><h2>'+CHANNELS[channel]+' · 운영 레퍼런스</h2></div><label>바로가기 URL (한 줄에 하나)<textarea rows="3" maxlength="5000" data-content-links '+d+'>'+esc(data.links[channel])+'</textarea></label><div class="content-links">'+links(data.links[channel])+'</div><div class="material-actions"><button type="button" class="primary" data-content-add '+d+'>+ 회차 추가</button>'+[['all','전체',inPipeline.length],['active','진행 중',inPipeline.filter(x=>!isPublishedStage(x.stage)).length],['completed','발행 완료',inPipeline.filter(x=>isPublishedStage(x.stage)).length]].map(([k,label,count])=>'<button type="button" class="'+(k===filter?'primary':'ghost')+'" aria-pressed="'+(k===filter)+'" data-content-filter="'+k+'" '+d+'>'+label+' '+count+'</button>').join('')+'</div></section><section class="panel content-toolbar"><div class="content-pipelines" role="group" aria-label="콘텐츠 파이프라인 필터">'+pipelineButtons+'</div><small>파이프라인은 선택 항목이에요. 기존 회차는 미지정으로 유지되며, 인스타 릴스/피드 · 블로그 · 체험단/협찬 · 서포터즈로 나눠볼 수 있어요.</small></section><div class="content-posts">'+(rows.length?rows.map(card).join(''):'<section class="panel">해당 회차가 없어요. 전체 보기를 선택하거나 새 회차를 추가하세요.</section>')+'</div>';
}
async function resize(file){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>15_000_000)throw Error('15MB 이하 JPG·PNG·WebP 사진을 선택해 주세요.');
 const bitmap=await createImageBitmap(file);
 try{
  const c=document.createElement('canvas'),scale=Math.min(1,1080/Math.max(bitmap.width,bitmap.height));c.width=Math.max(1,Math.round(bitmap.width*scale));c.height=Math.max(1,Math.round(bitmap.height*scale));
  const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(bitmap,0,0,c.width,c.height);
  for(const quality of [.82,.68,.5,.35,.2]){const data=c.toDataURL('image/jpeg',quality);if(data.length<=PHOTO_LIMIT)return {name:file.name.slice(0,160),data};}
  throw Error('사진을 충분히 압축하지 못했어요. 더 작은 사진을 선택해 주세요.');
 }finally{bitmap.close();}
}
async function uploadPhoto(photo){
 const photoId=uid(),r=await fetch(photoEndpoint,{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({photoId,data:photo.data})});
 if(!r.ok)throw Error('사진을 저장하지 못했어요. 로그인 또는 용량을 확인해 주세요.');
 const result=await r.json();if(result.photoId!==photoId)throw Error('사진 저장을 확인하지 못했어요.');
 return {name:photo.name,photoId};
}
async function attach(input){
 const row=data.posts.find(p=>p.id===input.dataset.contentPhoto),files=Array.from(input.files||[]);
 if(!row||!files.length||busy)return;
 if(files.length+row.photos.length>PHOTOS_PER_POST){input.value='';report('회차당 사진 '+PHOTOS_PER_POST+'장까지만 넣을 수 있어요.');return;}
 if(blocked){input.value='';report('저장 충돌을 먼저 해결해 주세요.');return;}
 // Preserve the selected File objects while waiting for an earlier manifest save.
 cancelTimer();busy=true;message='사진 압축 및 비공개 업로드 중…';render();
 let done=0,error=null;
 try{
  if(saving)await saveSettled;
  if(blocked)throw Error('저장 충돌을 먼저 해결해 주세요.');
  const target=data.posts.find(p=>p.id===row.id);
  if(!target)throw Error('회차를 다시 열어 주세요.');
  for(const f of files){const photo=await uploadPhoto(await resize(f));target.photos.push({...photo,stage:target.stage});version++;dirty=true;done++;report('사진 '+done+'/'+files.length+'장 업로드 완료');}
 }
 catch(e){error=e.message;}
 finally{busy=false;message=error?('사진 '+done+'장 추가 · '+error):('사진 '+done+'장을 추가했어요.');render();if(dirty)await save();}
 if(error)report('사진 '+done+'장 추가됨 · '+error+(dirty?' · 회차 저장을 확인해 주세요.':''));
}
function backup(){
 const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='SNS-콘텐츠-비공개-백업.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);report('기획 JSON을 백업했어요. 분리 보관 사진은 사진 클릭으로 개별 다운로드할 수 있어요.');
}
async function importBackup(input){
 const file=input.files?.[0];if(!file||busy)return;
 if(blocked){input.value='';report('저장 충돌 시 먼저 다시 불러온 후 백업을 복구하세요.');return;}
 try{
  if(file.size>CONTENT_LIMIT*2)throw Error('백업 파일 용량을 확인해 주세요.');
  const merged=mergeContentBackup(data,JSON.parse(await file.text()),uid);
  if(!confirm('백업에서 '+merged.count+'회차와 참고 링크를 가져올까요? 기존 기록을 덮어쓰지 않습니다.'))return;
  data=merged.data;changed('백업 복구 · 자동저장 대기 중…');filter='all';pipelineFilter='all';render();
 }catch(e){report(e.message||'백업을 읽지 못했어요.');}
 finally{input.value='';}
}
const EDITABLE=['round','title','format','date','stage','plan','references','publishedUrl','result','pipeline','campaignDeadline','sponsor'];
export function mountContent(container){
 if(!container)return;node=container;
 const inputChanged=e=>{
  if(busy||!loaded)return;const t=e.target,row=data.posts.find(p=>p.id===t.dataset?.contentId),key=t.dataset?.contentKey;
  if(t.hasAttribute('data-content-links')){if(data.links[channel]===t.value)return;data.links[channel]=t.value;t.closest('.content-card').querySelector('.content-links').innerHTML=links(t.value);}
  else if(t.dataset?.contentCheckText){
   const target=data.posts.find(p=>p.id===t.dataset.contentCheckText),index=Number(t.dataset.index);
   if(!target?.checklist[index]||target.checklist[index].text===t.value)return;
   target.checklist[index].text=t.value;
  }else if(t.dataset?.contentCheckId){
   const target=data.posts.find(p=>p.id===t.dataset.contentCheckId),index=Number(t.dataset.index);
   if(!target?.checklist[index]||target.checklist[index].done===t.checked)return;
   target.checklist[index].done=t.checked;
   const head=t.closest('.content-checklist')?.querySelector('strong');
   if(head)head.textContent='가이드 체크리스트 '+target.checklist.filter(x=>x.done).length+'/'+target.checklist.length;
  }else if(row&&EDITABLE.includes(key)){
   const val=key==='round'?Number(t.value):t.value;if(row[key]===val)return;row[key]=val;
   const wrap=t.closest('.content-card');
   if(key==='references')wrap.querySelector('.content-links').innerHTML=links(t.value);
   if(key==='publishedUrl')wrap.querySelector('[data-content-published]').innerHTML=links(t.value);
   if(key==='round'||key==='title')wrap.querySelector('[data-content-heading]').textContent=row.round+'회차 · '+(row.title||'새 콘텐츠');
  }else return;
  changed();
 };
 node.oninput=inputChanged;
 node.onchange=e=>{const t=e.target;if(t.hasAttribute('data-content-photo'))void attach(t);else if(t.hasAttribute('data-content-import'))void importBackup(t);else inputChanged(e);};
 node.onclick=e=>{
  const b=e.target.closest('button');if(!b||busy)return;
  if(b.hasAttribute('data-content-reload')){void load(true);return;}if(!loaded)return;
  if(b.dataset.contentChannel&&Object.hasOwn(CHANNELS,b.dataset.contentChannel)){channel=b.dataset.contentChannel;filter='all';pipelineFilter='all';render();return;}
  if(b.dataset.contentPipeline&&(b.dataset.contentPipeline==='all'||Object.hasOwn(PIPELINES,b.dataset.contentPipeline))){pipelineFilter=b.dataset.contentPipeline;render();return;}
  if(['all','active','completed'].includes(b.dataset.contentFilter)){filter=b.dataset.contentFilter;render();return;}
  if(b.hasAttribute('data-content-save')||b.hasAttribute('data-content-row-save')){void save(true);return;}
  if(b.hasAttribute('data-content-export')){backup();return;}
  if(b.dataset.contentCheckAdd){
   const row=data.posts.find(p=>p.id===b.dataset.contentCheckAdd);if(!row)return;
   const input=node.querySelector('[data-content-check-new="'+row.id+'"]'),text=input?.value.trim();
   if(!text){report('추가할 체크리스트 항목을 입력해 주세요.');input?.focus();return;}
   if(row.checklist.length>=CHECKLIST_MAX){report('체크리스트는 최대 '+CHECKLIST_MAX+'개까지 넣을 수 있어요.');return;}
   row.checklist.push({text,done:false});changed('체크리스트 항목을 추가했어요. 자동저장 대기 중…');render();return;
  }
  if(b.dataset.contentCheckRemove){
   const row=data.posts.find(p=>p.id===b.dataset.contentCheckRemove),index=Number(b.dataset.index);
   if(row?.checklist[index]){row.checklist.splice(index,1);changed('체크리스트 항목을 삭제했어요. 자동저장 대기 중…');render();}
   return;
  }
  if(b.hasAttribute('data-content-add')){
   if(data.posts.length>=CONTENT_MAX_POSTS){report('최대 '+CONTENT_MAX_POSTS+'회차를 저장할 수 있어요.');return;}
   const round=Math.max(0,...data.posts.filter(p=>p.channel===channel).map(p=>p.round||0))+1;
   if(round>9999){report('회차 번호를 확인해 주세요.');return;}
   data.posts.push(makePost(uid(),channel,round));filter='all';pipelineFilter='all';changed('회차를 추가했어요. 자동저장 대기 중…');render();return;
  }
  if(b.dataset.contentDelete&&confirm('이 회차와 사진을 삭제할까요? 자동저장 후 다른 기기에도 반영됩니다.')){data.posts=data.posts.filter(p=>p.id!==b.dataset.contentDelete);changed('회차 삭제 · 자동저장 대기 중…');render();return;}
  if(b.dataset.contentRemovePhoto&&confirm('이 사진을 회차에서 삭제할까요? 자동저장 후 반영됩니다.')){const row=data.posts.find(p=>p.id===b.dataset.contentRemovePhoto);if(row){row.photos.splice(Number(b.dataset.index),1);changed('사진 삭제 · 자동저장 대기 중…');render();}}
 };
 render();if(!loaded&&!busy)void load();
}
if(typeof window!=='undefined')window.addEventListener('beforeunload',e=>{if(dirty||busy||saving){e.preventDefault();e.returnValue='';}});
