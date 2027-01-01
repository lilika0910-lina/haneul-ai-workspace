import {readVersionedBlob,privateStorageCode} from './blob-revision.mjs';
import {blankMatchProfile,validateMatchProfile,MATCH_PROFILE_MAX_BYTES} from '../src/profile-model.js';

// Owner-only private storage for the personal match profile (P0-1).
// Never written to the public opportunity feed, GitHub or a public URL.
const pathname='haneul-private/match-profile-v1.json';
const conflict=e=>/precondition|already exists|overwrite/i.test(e?.message||'')||e?.name==='BlobPreconditionFailedError';
async function readInput(req){
  const reader=req.body?.getReader();if(!reader)throw Error('Body missing');
  const parts=[];let size=0;
  for(;;){
    const {value,done}=await reader.read();if(done)break;
    size+=value.byteLength;
    if(size>MATCH_PROFILE_MAX_BYTES+2048){await reader.cancel();const e=Error('Too large');e.tooLarge=true;throw e;}
    parts.push(value);
  }
  const input=JSON.parse(Buffer.concat(parts).toString('utf8'));
  if(!(input.revision===null||typeof input.revision==='string'&&input.revision.length<=256))throw Error('Invalid revision');
  return {revision:input.revision,data:validateMatchProfile(input.data)};
}
export async function handleProfile(req,sdk,{json,ownOrigin}){
  if(!['GET','POST'].includes(req.method))return json({error:'Method not allowed'},405);
  let input;
  if(req.method==='POST'){
    if(!ownOrigin(req)||!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||''))return json({error:'Invalid request origin or type'},403);
    try{input=await readInput(req);}
    catch(e){return json({error:e.tooLarge?'맞춤 프로필 용량 제한을 넘었습니다.':'맞춤 프로필 형식이나 길이를 확인해 주세요.'},e.tooLarge?413:400);}
  }
  try{
    const store=await sdk(),read=()=>readVersionedBlob(store,pathname);
    const saved=await read(),revision=saved?saved.revision:null;
    const prior=saved?validateMatchProfile(saved.value):blankMatchProfile();
    if(req.method==='GET')return json({data:prior,revision});
    if(revision!==input.revision)return json({error:'다른 기기에서 수정되었습니다.'},409);
    try{
      const written=await store.put(pathname,JSON.stringify(input.data),{access:'private',contentType:'application/json',addRandomSuffix:false,allowOverwrite:Boolean(revision),...(revision?{ifMatch:revision}:{}),abortSignal:AbortSignal.timeout(8000)});
      const next=written?.etag||(await read())?.revision;
      if(typeof next!=='string')throw Error('Missing revision');
      return json({data:input.data,revision:next});
    }catch(e){if(conflict(e))return json({error:'다른 기기에서 수정되었습니다.'},409);throw e;}
  }catch(e){return json({error:'비공개 맞춤 프로필 저장소에 연결하지 못했습니다.',code:privateStorageCode(e)},503);}
}
