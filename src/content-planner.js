import {CHANNELS,CONTENT_STAGES,PHOTO_LIMIT,blankContent,makePost,validateContent,referenceLinks} from './content-model.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),uid=()=>crypto.randomUUID();
const endpoint='./api/workspace?resource=content';
let data=blankContent(),revision=null,channel='instagram',node=null,loaded=false,busy=false,dirty=false,message='';
export function contentView({hosted,ownerMode,ownerLink}){
 const title='<div class="page-title"><div><h1>SNS 콘텐츠</h1><p>인스타 뷰티와 블로그 체험단 콘텐츠를 회차별로 기획하고 참고자료를 모으세요.</p></div></div>';
 if(!hosted)return title+'<section class="panel">배포 웹에 로그인해 비공개 콘텐츠를 관리하세요.</section>';
 if(!ownerMode)return title+'<section class="panel"><p>개인 콘텐츠 기획과 사진은 로그인 후에만 볼 수 있습니다.</p>'+ownerLink+'</section>';
 return title+'<div id="content-planner"></div>';
}
function active(){return node?.isConnected;}
async function call(body){
 const r=await fetch(endpoint,{cache:'no-store',...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
 if(!r.ok)throw Error(r.status===409?'다른 기기에서 수정했어요. 현재 입력을 JSON으로 백업한 뒤 다시 불러오세요.':r.status===401?'로그인 후 다시 열어 주세요.':r.status===413?'사진 용량을 줄여 주세요.':'비공개 저장소에 연결하지 못했어요. 입력 내용은 화면에 유지됩니다.');
 const result=await r.json();
 if(!(result.revision===null||typeof result.revision==='string'))throw Error('저장 응답을 확인하지 못했어요.');
 return {data:validateContent(result.data),revision:result.revision};
}
function report(msg){message=msg;if(active()){const s=node.querySelector('[data-content-status]');if(s)s.textContent=message+(dirty?' · 저장하지 않은 변경 있음':'');}}
async function load(reload=false){
 if(busy)return;
 if(reload&&dirty&&!confirm('저장하지 않은 변경을 버리고 다시 불러올까요? 먼저 JSON으로 백업할 수 있어요.'))return;
 busy=true;message='비공개 기록 불러오는 중…';render();
 try{const r=await call();data=r.data;revision=r.revision;loaded=true;dirty=false;message='비공개 기록을 불러왔어요.';}catch(e){message=e.message;}
 finally{busy=false;render();}
}
async function save(){
 if(busy||!loaded)return;
 let valid;try{valid=validateContent(data);}catch(e){report(e.message);return;}
 busy=true;message='비공개 저장 중…';render();
 try{const r=await call({data:valid,revision});data=r.data;revision=r.revision;dirty=false;message='저장 완료. 다른 기기에서도 로그인해 확인할 수 있어요.';}catch(e){message=e.message;}
 finally{busy=false;render();}
}
const links=value=>referenceLinks(value).filter(x=>x.url).map(x=>'<a class="text-link content-reference" href="'+esc(x.url)+'" target="_blank" rel="noopener noreferrer">'+esc(x.label)+'</a>').join('');
function card(row){
 const d=busy?'disabled':'',id=esc(row.id);
 const field=(key,label,attrs='')=>'<label>'+label+'<input data-content-id="'+id+'" data-content-key="'+key+'" value="'+esc(row[key])+'" '+attrs+' '+d+'></label>';
 const area=(key,label,max)=>'<label>'+label+'<textarea data-content-id="'+id+'" data-content-key="'+key+'" rows="4" maxlength="'+max+'" '+d+'>'+esc(row[key])+'</textarea></label>';
 return '<article class="panel content-card"><div class="panel-head"><h2>'+row.round+'회차 · '+esc(row.title||'새 콘텐츠')+'</h2><button type="button" class="ghost" data-content-delete="'+id+'" '+d+'>삭제</button></div><div class="content-form-grid">'+field('round','회차','type="number" min="1" max="9999"')+field('title','콘텐츠명','maxlength="180" placeholder="예: 겨울 립 비교 릴스"')+field('format','콘텐츠 형식·체험단명','maxlength="100" placeholder="릴스 / 사진 / 리뷰"')+field('date','게시 예정일','type="date"')+'<label>진행 상태<select data-content-id="'+id+'" data-content-key="stage" '+d+'>'+CONTENT_STAGES.map(s=>'<option '+(s===row.stage?'selected':'')+'>'+esc(s)+'</option>').join('')+'</select></label></div>'+area('plan','기획사항 · 콘셉트, 촬영 컷, 구성, 필수 미션',6000)+area('references','참고 링크 (HTTPS URL 한 줄에 하나)',5000)+'<div class="content-links">'+links(row.references)+'</div><div class="content-photo-head"><strong>참고 사진</strong><label class="draft-file">사진 추가 (최대 3장)<input type="file" data-content-photo="'+id+'" accept="image/jpeg,image/png,image/webp" multiple '+(busy||row.photos.length>=3?'disabled':'')+'></label></div><div class="content-photos">'+row.photos.map((p,i)=>'<figure><img src="'+esc(p.data)+'" alt="'+esc(p.name)+'"><figcaption>'+esc(p.name)+'</figcaption><button type="button" class="ghost" data-content-remove-photo="'+id+'" data-index="'+i+'" '+d+'>사진 삭제</button></figure>').join('')+'</div></article>';
}
function render(){
 if(!active())return;
 if(!loaded){node.innerHTML='<section class="panel"><p role="status">'+esc(message||'비공개 기록을 불러오는 중…')+'</p>'+(busy?'':'<button type="button" class="ghost" data-content-reload>다시 불러오기</button>')+'</section>';return;}
 const d=busy?'disabled':'',rows=data.posts.filter(p=>p.channel===channel).sort((a,b)=>a.round-b.round);
 node.innerHTML='<section class="panel content-toolbar"><div class="material-actions">'+Object.entries(CHANNELS).map(([k,label])=>'<button type="button" class="'+(channel===k?'primary':'ghost')+'" aria-pressed="'+(channel===k)+'" data-content-channel="'+k+'" '+d+'>'+label+' · '+data.posts.filter(p=>p.channel===k).length+'</button>').join('')+'</div><div class="material-actions"><button type="button" class="primary" data-content-save '+d+'>비공개 저장</button><button type="button" class="ghost" data-content-reload '+d+'>다시 불러오기</button><button type="button" class="ghost" data-content-export '+d+'>JSON 백업</button></div><p role="status" data-content-status>'+esc(message)+(dirty?' · 저장하지 않은 변경 있음':'')+'</p><small>콘텐츠와 사진은 본인만 볼 수 있어요. 사진은 미리보기용으로 압축되며 전체 3MB 이내입니다. 게시나 체험단 신청은 직접 진행하세요.</small></section><section class="panel content-card"><div class="panel-head"><h2>'+CHANNELS[channel]+' · 운영 레퍼런스</h2></div><label>바로가기 URL (한 줄에 하나)<textarea rows="3" maxlength="5000" data-content-links '+d+'>'+esc(data.links[channel])+'</textarea></label><div class="content-links">'+links(data.links[channel])+'</div><div class="material-actions"><button type="button" class="primary" data-content-add '+d+'>+ 회차 추가</button></div></section><div class="content-posts">'+(rows.length?rows.map(card).join(''):'<section class="panel">아직 회차가 없어요. 회차 추가로 첫 콘텐츠를 기획하세요.</section>')+'</div>';
}
async function resize(file){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>15_000_000)throw Error('15MB 이하 JPG·PNG·WebP 사진을 선택해 주세요.');
 const bitmap=await createImageBitmap(file);
 try{
  const c=document.createElement('canvas'),scale=Math.min(1,960/Math.max(bitmap.width,bitmap.height));c.width=Math.max(1,Math.round(bitmap.width*scale));c.height=Math.max(1,Math.round(bitmap.height*scale));
  const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(bitmap,0,0,c.width,c.height);
  for(const quality of [.82,.68,.5,.35,.2]){const data=c.toDataURL('image/jpeg',quality);if(data.length<=PHOTO_LIMIT)return {name:file.name.slice(0,160),data};}
  throw Error('사진을 충분히 압축하지 못했어요. 더 작은 사진을 선택해 주세요.');
 }finally{bitmap.close();}
}
async function attach(input){
 const row=data.posts.find(p=>p.id===input.dataset.contentPhoto),files=Array.from(input.files||[]);
 if(!row||!files.length||busy)return;
 if(files.length+row.photos.length>3){input.value='';report('회차당 사진 3장까지만 넣을 수 있어요.');return;}
 busy=true;message='사진 압축 중…';render();
 try{const photos=[];for(const f of files)photos.push(await resize(f));const prior=row.photos;row.photos=[...prior,...photos];try{validateContent(data);}catch(e){row.photos=prior;throw e;}dirty=true;message='사진을 추가했어요. 비공개 저장을 눌러 주세요.';}catch(e){message=e.message;}
 finally{busy=false;render();}
}
function backup(){const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='SNS-콘텐츠-비공개-백업.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);report('현재 내용을 JSON 파일로 백업했어요.');}
export function mountContent(container){
 if(!container)return;node=container;
 node.oninput=e=>{if(busy||!loaded)return;const t=e.target,row=data.posts.find(p=>p.id===t.dataset?.contentId),key=t.dataset?.contentKey;
  if(t.hasAttribute('data-content-links')){data.links[channel]=t.value;t.closest('.content-card').querySelector('.content-links').innerHTML=links(t.value);}
  else if(row&&['round','title','format','date','stage','plan','references'].includes(key)){row[key]=key==='round'?Number(t.value):t.value;if(key==='references')t.closest('.content-card').querySelector('.content-links').innerHTML=links(t.value);}
  else return;dirty=true;report('작성 중 · 비공개 저장을 눌러 주세요.');
 };
 node.onchange=e=>{const t=e.target;if(t.hasAttribute('data-content-photo'))void attach(t);};
 node.onclick=e=>{
  const b=e.target.closest('button');if(!b||busy)return;
  if(b.hasAttribute('data-content-reload')){void load(true);return;}if(!loaded)return;
  if(b.dataset.contentChannel&&Object.hasOwn(CHANNELS,b.dataset.contentChannel)){channel=b.dataset.contentChannel;render();return;}
  if(b.hasAttribute('data-content-save')){void save();return;}
  if(b.hasAttribute('data-content-export')){backup();return;}
  if(b.hasAttribute('data-content-add')){if(data.posts.length>=100){report('최대 100회차를 저장할 수 있어요.');return;}const round=Math.max(0,...data.posts.filter(p=>p.channel===channel).map(p=>p.round||0))+1;if(round>9999){report('회차 번호를 확인해 주세요.');return;}data.posts.push(makePost(uid(),channel,round));dirty=true;message='회차를 추가했어요.';render();return;}
  if(b.dataset.contentDelete&&confirm('이 회차와 사진을 삭제할까요? 저장 후 다른 기기에도 반영됩니다.')){data.posts=data.posts.filter(p=>p.id!==b.dataset.contentDelete);dirty=true;render();return;}
  if(b.dataset.contentRemovePhoto){const row=data.posts.find(p=>p.id===b.dataset.contentRemovePhoto);if(row){row.photos.splice(Number(b.dataset.index),1);dirty=true;render();}}
 };
 render();if(!loaded&&!busy)void load();
}
if(typeof window!=='undefined')window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
