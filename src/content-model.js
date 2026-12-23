export const CHANNELS=Object.freeze({instagram:'인스타 · 뷰티',blog:'블로그 · 체험단'});
export const CONTENT_STAGES=Object.freeze(['아이디어','기획 중','촬영·작성 중','게시 준비','게시 완료']);
export const CONTENT_LIMIT=3_000_000;
export const PHOTO_LIMIT=180_000; // data URL characters, not original file size
export const blankContent=()=>({schemaVersion:1,links:{instagram:'',blog:''},posts:[]});
export const makePost=(id,channel,round)=>({id,channel,round,title:'',format:'',date:'',stage:'아이디어',plan:'',references:'',photos:[]});
export function secureLink(value){
 try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password?url.href:null;}catch{return null;}
}
export function referenceLinks(value){
 return String(value).split(/\r?\n/).map(x=>x.trim()).filter(Boolean).map(x=>({label:x,url:secureLink(x)}));
}
const fields={title:180,format:100,date:10,plan:6000,references:5000};
export function validateContent(input){
 if(input?.schemaVersion!==1||!input.links||!Array.isArray(input.posts)||input.posts.length>100)throw Error('콘텐츠 기록 형식을 확인해 주세요.');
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
   if(typeof row[key]!=='string'||row[key].length>max)throw Error('콘텐츠 입력 길이를 확인해 주세요.');
   saved[key]=row[key];
  }
  if(saved.date&&(!/^\d{4}-\d{2}-\d{2}$/.test(saved.date)||!Number.isFinite(Date.parse(saved.date))||new Date(saved.date+'T00:00:00Z').toISOString().slice(0,10)!==saved.date))throw Error('게시 예정일을 확인해 주세요.');
  if(!Array.isArray(row.photos)||row.photos.length>3)throw Error('회차당 사진은 3장까지 넣을 수 있어요.');
  saved.photos=row.photos.map(p=>{
   if(typeof p?.name!=='string'||p.name.length>160||typeof p.data!=='string'||p.data.length>PHOTO_LIMIT||!/^data:image\/jpeg;base64,\/[A-Za-z0-9+/]+={0,2}$/.test(p.data))throw Error('지원하지 않는 사진 형식 또는 용량입니다.');
   return {name:p.name,data:p.data};
  });
  result.posts.push(saved);
 }
 if(new TextEncoder().encode(JSON.stringify(result)).byteLength>CONTENT_LIMIT-1024)throw Error('전체 참고사진 저장 용량이 3MB에 가까워졌어요. 큰 사진을 줄이거나 링크로 바꿔 주세요.');
 return result;
}
