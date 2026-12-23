import {CHANNELS,CONTENT_STAGES,CONTENT_MAX_POSTS,PHOTOS_PER_POST,PHOTO_LIMIT,blankContent,makePost,validateContent,referenceLinks,secureLink,validPhotoId,mergeContentBackup,CONTENT_LIMIT} from './content-model.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),uid=()=>crypto.randomUUID();
const endpoint='./api/workspace?resource=content',photoEndpoint='./api/workspace?resource=content-photo',AUTO_DELAY=2500;
let data=blankContent(),revision=null,channel='instagram',filter='all',node=null,loaded=false,busy=false,saving=false,dirty=false,version=0,saveTimer=null,blocked=false,message='',baseline=null,saveSettled=Promise.resolve(),finishSave=null;
export function contentView({hosted,ownerMode,ownerLink}){
 const title='<div class="page-title"><div><h1>SNS 콘텐츠</h1><p>인스타 뷰티와 블로그 체험단 콘텐츠를 기획부터 게시 완료까지 기록하고 아카이빙하세요.</p></div></div>';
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
 return '<article class="panel content-card" data-content-card="'+id+'"><div class="panel-head"><h2 data-content-heading>'+row.round+'회차 · '+esc(row.title||'새 콘텐츠')+'</h2><div class="material-actions"><button type="button" class="primary" data-content-row-save="'+id+'" '+d+'>이 회차 저장</button><button type="button" class="ghost" data-content-delete="'+id+'" '+d+'>삭제</button></div></div><div class="content-form-grid">'+field('round','회차','type="number" min="1" max="9999"')+field('title','콘텐츠명','maxlength="180" placeholder="예: 겨울 립 비교 릴스"')+field('format','콘텐츠 형식·체험단명','maxlength="100" placeholder="릴스 / 사진 / 리뷰"')+field('date','게시 예정일','type="date"')+'<label>진행 상태<select data-content-id="'+id+'" data-content-key="stage" '+d+'>'+CONTENT_STAGES.map(s=>'<option '+(s===row.stage?'selected':'')+'>'+esc(s)+'</option>').join('')+'</select></label></div>'+area('plan','기획사항 · 콘셉트, 촬영 컷, 구성, 필수 미션',6000)+area('references','참고 링크 (HTTPS URL 한 줄에 하나)',5000)+'<div class="content-links">'+links(row.references)+'</div>'+field('publishedUrl','완료 게시물 URL','maxlength="2000" placeholder="https://..."')+'<div data-content-published class="content-links">'+(published?links(published):'')+'</div>'+area('result','게시 완료 기록 · 성과, 후기, 다음 개선점',6000)+'<div class="content-photo-head"><strong>참고·완료 사진 '+row.photos.length+'/'+PHOTOS_PER_POST+'</strong><label class="draft-file">사진 추가 (최대 '+PHOTOS_PER_POST+'장)<input type="file" data-content-photo="'+id+'" accept="image/jpeg,image/png,image/webp" multiple '+(busy||row.photos.length>=PHOTOS_PER_POST?'disabled':'')+'></label></div><div class="content-photos">'+row.photos.map((p,i)=>'<figure><a href="'+esc(photoSource(p))+'" download="'+esc(p.name.replace(/\.[^.]+$/,'')+'.jpg')+'" title="사진 다운로드"><img loading="lazy" src="'+esc(photoSource(p))+'" alt="'+esc(p.name)+'"></a><figcaption>'+esc(p.name)+(p.stage?' · '+esc(p.stage):'')+'</figcaption><button type="button" class="ghost" data-content-remove-photo="'+id+'" data-index="'+i+'" '+d+'>사진 삭제</button></figure>').join('')+'</div><div class="content-card-footer"><button type="button" class="primary" data-content-row-save="'+id+'" '+d+'>이 회차 저장</button><span role="status" data-content-card-status>'+esc(statusText())+'</span></div></article>';
}
function render(){
 if(!active())return;
 if(!loaded){node.innerHTML='<section class="panel"><p role="status">'+esc(message||'비공개 기록을 불러오는 중…')+'</p>'+(busy?'':'<button type="button" class="ghost" data-content-reload>다시 불러오기</button>')+'</section>';return;}
 const d=busy?'disabled':'',all=data.posts.filter(p=>p.channel===channel),rows=all.filter(p=>filter==='all'||(filter==='completed'?p.stage==='게시 완료':p.stage!=='게시 완료')).sort((a,b)=>a.round-b.round);
 node.innerHTML='<section class="panel content-toolbar"><div class="material-actions">'+Object.entries(CHANNELS).map(([k,label])=>'<button type="button" class="'+(channel===k?'primary':'ghost')+'" aria-pressed="'+(channel===k)+'" data-content-channel="'+k+'" '+d+'>'+label+' · '+data.posts.filter(p=>p.channel===k).length+'</button>').join('')+'</div><div class="material-actions"><button type="button" class="primary" data-content-save '+d+'>전체 비공개 저장</button><button type="button" class="ghost" data-content-reload '+d+'>다시 불러오기</button><button type="button" class="ghost" data-content-export '+d+'>JSON 백업</button><label class="draft-file">JSON 복구<input type="file" data-content-import accept=".json,application/json" '+d+'></label></div><p role="status" data-content-status>'+esc(statusText())+'</p><small>작성 변경은 2.5초 후 자동저장하며 회차별 저장 버튼도 있어요. 사진은 개별 비공개 저장소에 압축본으로 보관합니다. 원본 사진은 별도로 보관하고 저장 완료 표시를 확인하세요.</small></section><section class="panel content-card"><div class="panel-head"><h2>'+CHANNELS[channel]+' · 운영 레퍼런스</h2></div><label>바로가기 URL (한 줄에 하나)<textarea rows="3" maxlength="5000" data-content-links '+d+'>'+esc(data.links[channel])+'</textarea></label><div class="content-links">'+links(data.links[channel])+'</div><div class="material-actions"><button type="button" class="primary" data-content-add '+d+'>+ 회차 추가</button>'+[['all','전체',all.length],['active','진행 중',all.filter(x=>x.stage!=='게시 완료').length],['completed','게시 완료',all.filter(x=>x.stage==='게시 완료').length]].map(([k,label,count])=>'<button type="button" class="'+(k===filter?'primary':'ghost')+'" aria-pressed="'+(k===filter)+'" data-content-filter="'+k+'" '+d+'>'+label+' '+count+'</button>').join('')+'</div></section><div class="content-posts">'+(rows.length?rows.map(card).join(''):'<section class="panel">해당 회차가 없어요. 전체 보기를 선택하거나 새 회차를 추가하세요.</section>')+'</div>';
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
  data=merged.data;changed('백업 복구 · 자동저장 대기 중…');filter='all';render();
 }catch(e){report(e.message||'백업을 읽지 못했어요.');}
 finally{input.value='';}
}
export function mountContent(container){
 if(!container)return;node=container;
 const inputChanged=e=>{
  if(busy||!loaded)return;const t=e.target,row=data.posts.find(p=>p.id===t.dataset?.contentId),key=t.dataset?.contentKey;
  if(t.hasAttribute('data-content-links')){if(data.links[channel]===t.value)return;data.links[channel]=t.value;t.closest('.content-card').querySelector('.content-links').innerHTML=links(t.value);}
  else if(row&&['round','title','format','date','stage','plan','references','publishedUrl','result'].includes(key)){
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
  if(b.dataset.contentChannel&&Object.hasOwn(CHANNELS,b.dataset.contentChannel)){channel=b.dataset.contentChannel;filter='all';render();return;}
  if(['all','active','completed'].includes(b.dataset.contentFilter)){filter=b.dataset.contentFilter;render();return;}
  if(b.hasAttribute('data-content-save')||b.hasAttribute('data-content-row-save')){void save(true);return;}
  if(b.hasAttribute('data-content-export')){backup();return;}
  if(b.hasAttribute('data-content-add')){
   if(data.posts.length>=CONTENT_MAX_POSTS){report('최대 '+CONTENT_MAX_POSTS+'회차를 저장할 수 있어요.');return;}
   const round=Math.max(0,...data.posts.filter(p=>p.channel===channel).map(p=>p.round||0))+1;
   if(round>9999){report('회차 번호를 확인해 주세요.');return;}
   data.posts.push(makePost(uid(),channel,round));filter='all';changed('회차를 추가했어요. 자동저장 대기 중…');render();return;
  }
  if(b.dataset.contentDelete&&confirm('이 회차와 사진을 삭제할까요? 자동저장 후 다른 기기에도 반영됩니다.')){data.posts=data.posts.filter(p=>p.id!==b.dataset.contentDelete);changed('회차 삭제 · 자동저장 대기 중…');render();return;}
  if(b.dataset.contentRemovePhoto&&confirm('이 사진을 회차에서 삭제할까요? 자동저장 후 반영됩니다.')){const row=data.posts.find(p=>p.id===b.dataset.contentRemovePhoto);if(row){row.photos.splice(Number(b.dataset.index),1);changed('사진 삭제 · 자동저장 대기 중…');render();}}
 };
 render();if(!loaded&&!busy)void load();
}
if(typeof window!=='undefined')window.addEventListener('beforeunload',e=>{if(dirty||busy||saving){e.preventDefault();e.returnValue='';}});
