import {readVersionedBlob,privateStorageCode} from './blob-revision.mjs';
import {photoPath} from './content-photo.mjs';
import {blankContent,validateContent,CONTENT_LIMIT,validPhotoId} from '../src/content-model.js';
// Authorized owner's initial bookmarks only. This module is never copied into public/src.
export function initialContent(){
 const data=blankContent();
 data.links.instagram='https://crystal-quart-183.notion.site/A-Z-1-421eda6bcde080d88604eadf7abf5260';
 data.links.blog='https://www.reviewnote.co.kr/';
 return data;
}
const pathname='haneul-private/content-planner-v1.json';
const conflict=e=>/precondition|already exists|overwrite/i.test(e?.message||'')||e?.name==='BlobPreconditionFailedError';
export async function handleContent(req,sdk,{json,ownOrigin}){
 if(!['GET','POST'].includes(req.method))return json({error:'Method not allowed'},405);
 let input;
 if(req.method==='POST'){
  if(!ownOrigin(req)||!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||''))return json({error:'Invalid request origin or type'},403);
  try{
   const reader=req.body?.getReader();if(!reader)throw Error('Missing body');
   const parts=[];let size=0;
   for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>CONTENT_LIMIT){await reader.cancel();return json({error:'콘텐츠 저장 용량을 초과했어요.'},413);}parts.push(value);}
   input=JSON.parse(Buffer.concat(parts).toString('utf8'));
   if(!(input.revision===null||typeof input.revision==='string'&&input.revision.length<=256))throw Error('Invalid revision');
   input.data=validateContent(input.data);
  }catch{return json({error:'콘텐츠 기록이나 참고사진 형식을 확인해 주세요.'},400);}
 }
 try{
  const store=await sdk(),read=()=>readVersionedBlob(store,pathname);
  const saved=await read(),revision=saved?.revision??null;
  const prior=saved?validateContent(saved.value):initialContent();
  if(req.method==='GET')return json({data:prior,revision});
  if(input.revision!==revision)return json({error:'다른 기기에서 수정되었습니다.'},409);
  try{
   const written=await store.put(pathname,JSON.stringify(input.data),{access:'private',contentType:'application/json',addRandomSuffix:false,allowOverwrite:Boolean(revision),...(revision?{ifMatch:revision}:{}),abortSignal:AbortSignal.timeout(8000)});
   const next=written?.etag||(await read())?.revision;
   if(typeof next!=='string')throw Error('Missing revision');
   // Only remove explicitly detached photo IDs after the revision-protected manifest
   // succeeds. Never delete unrelated private storage or legacy inline images.
   const ids=d=>new Set(d.posts.flatMap(p=>p.photos.map(x=>x.photoId).filter(validPhotoId)));
   const remaining=ids(input.data),removed=[...ids(prior)].filter(id=>!remaining.has(id));
   let cleanupPending=false;
   if(removed.length){
    try{
     const current=await read(),stillUsed=ids(validateContent(current.value));
     const paths=removed.filter(id=>!stillUsed.has(id)).map(photoPath);
     if(paths.length){if(typeof store.del!=='function')throw Error('Deletion unavailable');await store.del(paths,{abortSignal:AbortSignal.timeout(8000)});}
    }catch{cleanupPending=true;}
   }
   return json({data:input.data,revision:next,...(cleanupPending?{cleanupPending:true}:{})});
  }catch(e){if(conflict(e))return json({error:'다른 기기에서 수정되었습니다.'},409);throw e;}
 }catch(e){return json({error:'비공개 콘텐츠 저장소에 연결하지 못했습니다.',code:privateStorageCode(e)},503);}
}
