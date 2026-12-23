export const CHANNELS=Object.freeze({instagram:'인스타 · 뷰티',blog:'블로그 · 체험단'});
export const CONTENT_STAGES=Object.freeze(['아이디어','기획 중','촬영·작성 중','게시 준비','게시 완료']);
export const CONTENT_LIMIT=3_000_000;
export const PHOTOS_PER_POST=20;
export const CONTENT_MAX_POSTS=300;
export const PHOTO_LIMIT=180_000; // data URL characters, not original file size
export const blankContent=()=>({schemaVersion:1,links:{instagram:'',blog:''},posts:[]});
export const makePost=(id,channel,round)=>({id,channel,round,title:'',format:'',date:'',stage:'아이디어',plan:'',references:'',publishedUrl:'',result:'',photos:[]});
export function secureLink(value){
 try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password?url.href:null;}catch{return null;}
}
export function referenceLinks(value){
 return String(value).split(/\r?\n/).map(x=>x.trim()).filter(Boolean).map(x=>({label:x,url:secureLink(x)}));
}
const fields={title:180,format:100,date:10,plan:6000,references:5000,publishedUrl:2000,result:6000};
export const validPhotoId=id=>typeof id==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id);
export const validInlinePhoto=data=>typeof data==='string'&&data.length<=PHOTO_LIMIT&&/^data:image\/jpeg;base64,\/[A-Za-z0-9+/]+={0,2}$/.test(data);
export function validateContent(input){
 if(input?.schemaVersion!==1||!input.links||!Array.isArray(input.posts)||input.posts.length>CONTENT_MAX_POSTS)throw Error('콘텐츠 기록 형식을 확인해 주세요.');
 const result=blankContent(),ids=new Set();
 for(const ch of Object.keys(CHANNELS)){
  const links=input.links[ch];
  if(typeof links!=='string'||links.length>5000)throw Error('바로가기 링크는 5,000자 이하로 입력하세요.');
  result.links[ch]=links;
 }
 for(const row of input.posts){
  if(!row||typeof row.id!=='string'||! /^[A-Za-z0-9_-]{1,100}$/.test(row.id)||['__proto__','constructor','prototype'].includes(row.id)||ids.has(row.id)||!Object.hasOwn(CHANNELS,row.channel)||!Number.isInteger(row.round)||row.round<1||row.round>9999||!CONTENT_STAGES.includes(row.stage))throw Error('회차 또는 기록 정보를 확인해 주세요.');
  ids.add(row.id);
  const saved=makePost(row.id,row.channel,row.round);saved.stage=row.stage;
  for(const [key,max] of Object.entries(fields)){
   const val=(key==='publishedUrl'||key==='result')?(row[key]??''):row[key];
   if(typeof val!=='string'||val.length>max)throw Error('콘텐츠 입력 길이를 확인해 주세요.');
   saved[key]=val;
  }
  if(saved.date&&(!/^\d{4}-\d{2}-\d{2}$/.test(saved.date)||!Number.isFinite(Date.parse(saved.date))||new Date(saved.date+'T00:00:00Z').toISOString().slice(0,10)!==saved.date))throw Error('게시 예정일을 확인해 주세요.');
  if(!Array.isArray(row.photos)||row.photos.length>PHOTOS_PER_POST)throw Error('회차당 사진은 '+PHOTOS_PER_POST+'장까지 넣을 수 있어요.');
  const photoIds=new Set();
  saved.photos=row.photos.map(p=>{
   if(typeof p?.name!=='string'||p.name.length>160)throw Error('지원하지 않는 사진 이름입니다.');
   const photoStage=CONTENT_STAGES.includes(p.stage)?{stage:p.stage}:{};
   if(validPhotoId(p.photoId)){
    if(photoIds.has(p.photoId))throw Error('중복 사진 ID입니다.');
    photoIds.add(p.photoId);return {name:p.name,photoId:p.photoId,...photoStage};
   }
   // Old inline images remain readable and editable without destructive migration.
   if(!validInlinePhoto(p.data))throw Error('지원하지 않는 사진 형식 또는 용량입니다.');
   return {name:p.name,data:p.data,...photoStage};
  });
  result.posts.push(saved);
 }
 if(new TextEncoder().encode(JSON.stringify(result)).byteLength>CONTENT_LIMIT-1024)throw Error('기획 기록의 저장 용량이 3MB에 가까워졌어요. 기존 인라인 사진 또는 긴 내용을 줄여 주세요.');
 return result;
}

// Import a local backup without replacing other devices' saved work.
export function mergeContentBackup(current,incoming,newId){
 const result=validateContent(current),backup=validateContent(incoming);
 for(const ch of Object.keys(CHANNELS))result.links[ch]=[...new Set([...result.links[ch].split(/\r?\n/),...backup.links[ch].split(/\r?\n/)].map(x=>x.trim()).filter(Boolean))].join('\n');
 let count=0;
 for(const item of backup.posts){
  const same=result.posts.find(p=>p.id===item.id);
  if(same&&JSON.stringify(same)===JSON.stringify(item))continue;
  const used=result.posts.some(p=>p.channel===item.channel&&p.round===item.round);
  const row={...item,id:same?newId():item.id};
  if(used)row.round=Math.max(0,...result.posts.filter(p=>p.channel===row.channel).map(p=>p.round))+1;
  result.posts.push(row);count++;
 }
 return {data:validateContent(result),count};
}
