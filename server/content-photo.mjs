import {validPhotoId,validInlinePhoto,PHOTO_LIMIT} from '../src/content-model.js';
import {privateStorageCode} from './blob-revision.mjs';
export const photoPath=id=> 'haneul-private/content-planner-photos-v2/'+id+'.jpg';
const headers={'Cache-Control':'private, no-store','Content-Type':'image/jpeg','Content-Disposition':'inline','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Cross-Origin-Resource-Policy':'same-origin','Referrer-Policy':'same-origin'};
async function readInput(req){
 const reader=req.body?.getReader();if(!reader)throw Error('Missing image');
 let size=0;const parts=[];
 for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>PHOTO_LIMIT+2048){await reader.cancel();throw Error('Too large');}parts.push(value);}
 const input=JSON.parse(Buffer.concat(parts).toString('utf8'));
 if(!validPhotoId(input.photoId)||!validInlinePhoto(input.data))throw Error('Invalid image');
 const bytes=Buffer.from(input.data.slice('data:image/jpeg;base64,'.length),'base64');
 if(bytes.length<4||bytes[0]!==255||bytes[1]!==216||bytes.at(-2)!==255||bytes.at(-1)!==217)throw Error('Invalid JPEG');
 return {photoId:input.photoId,bytes};
}
// Invoked only after the main owner auth gate. One owner, fixed UUID-only namespace.
export async function handleContentPhoto(req,url,sdk,{json,ownOrigin}){
 if(req.method==='GET'){
  const id=url.searchParams.get('id');if(!validPhotoId(id))return json({error:'잘못된 사진 ID'},400);
  try{
   const store=await sdk(),photo=await store.get(photoPath(id),{access:'private',useCache:false,abortSignal:AbortSignal.timeout(8000)});
   if(!photo?.stream)return json({error:'사진이 없습니다.'},404);
   return new Response(photo.stream,{headers});
  }catch(e){return json({error:'사진을 열 수 없어요.',code:privateStorageCode(e)},503);}
 }
 if(req.method!=='POST')return json({error:'Method not allowed'},405);
 if(!ownOrigin(req)||!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||''))return json({error:'Invalid request origin or type'},403);
 let input;try{input=await readInput(req);}catch{return json({error:'JPEG 사진 형식 또는 용량을 확인해 주세요.'},400);}
 try{
  const store=await sdk();
  // Retry same UUID safely after an uncertain upload; only accept byte-identical data.
  try{await store.put(photoPath(input.photoId),input.bytes,{access:'private',contentType:'image/jpeg',addRandomSuffix:false,allowOverwrite:false,abortSignal:AbortSignal.timeout(8000)});}
  catch(e){if(!/precondition|already exists|overwrite/i.test(e?.message||'')&&e?.name!=='BlobPreconditionFailedError')throw e;
   const old=await store.get(photoPath(input.photoId),{access:'private',useCache:false,abortSignal:AbortSignal.timeout(8000)});
   if(!old?.stream||!Buffer.from(await new Response(old.stream).arrayBuffer()).equals(input.bytes))return json({error:'사진 저장 충돌'},409);
  }
  return json({photoId:input.photoId});
 }catch(e){return json({error:'사진 저장에 실패했어요.',code:privateStorageCode(e)},503);}
}
