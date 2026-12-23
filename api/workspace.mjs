import {readFile} from 'node:fs/promises';
import {createHash,timingSafeEqual} from 'node:crypto';
import {normalizeOpportunities,validDate,validId,STATUSES,dateISO} from '../src/model.js';

import {normalizeCandidates} from '../src/candidates.js';

const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'};
const json=(body,status=200)=>Response.json(body,{status,headers});
const digest=s=>createHash('sha256').update(s).digest();
const feedURL='https://api.github.com/repos/lilika0910-lina/haneul-ai-workspace/contents/opportunities.json?ref=cloud-opportunities';
const key='haneul-private/tracking-v1.json';
const maxBody=150_000;

export function validateRows(rows){
  if(!rows||typeof rows!=='object'||Array.isArray(rows)||Object.keys(rows).length>600)throw Error('Invalid records');
  const out=Object.create(null);
  for(const [id,x] of Object.entries(rows)){
    if(!validId(id)||id.length>140||!x||!STATUSES.includes(x.status)||typeof x.title!=='string'||typeof x.organization!=='string'||x.title.length>400||x.organization.length>200||!(x.deadline===null||validDate(x.deadline)))throw Error('Invalid record');
    out[id]={status:x.status,title:x.title,organization:x.organization,deadline:x.deadline};
  }
  return out;
}
function authorized(req,password){
  const auth=req.headers.get('authorization')||'';
  if(!/^Basic [A-Za-z0-9+/=]{1,2048}$/.test(auth))return false;
  return timingSafeEqual(digest(Buffer.from(auth.slice(6),'base64').toString('utf8')),digest('workspace:'+password));
}
function ownOrigin(req){
  return req.headers.get('origin')===new URL(req.url).origin&&req.headers.get('sec-fetch-site')!=='cross-site';
}
async function loadBlob(sdk){
  const result=await sdk.get(key,{access:'private',useCache:false,abortSignal:AbortSignal.timeout(8000)});
  return result?{etag:result.blob.etag,rows:validateRows(await new Response(result.stream).json())}:{etag:null,rows:{}};
}
// A separate private object per opportunity: no applicant text is in the public feed or repository.
async function handleDraft(req,url,sdk){
  const id=url.searchParams.get('id');
  if(!validId(id)||id.length>140)return json({error:'Invalid opportunity ID'},400);
  if(!['GET','POST'].includes(req.method))return json({error:'Method not allowed'},405);
  let input;
  if(req.method==='POST'){
    if(!ownOrigin(req)||!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||''))return json({error:'Invalid request origin or type'},403);
    try{
      const reader=req.body?.getReader();if(!reader)throw Error('Body missing');
      const parts=[];let size=0;
      for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBody){await reader.cancel();return json({error:'Draft is too large'},413);}parts.push(value);}
      input=JSON.parse(Buffer.concat(parts).toString('utf8'));
      if(typeof input.text!=='string'||input.text.length>30000||!(input.revision===null||typeof input.revision==='string'&&input.revision.length<=256))throw Error('Invalid draft');
    }catch{return json({error:'Invalid draft'},400);}
  }
  const pathname='haneul-private/drafts-v1/'+id+'.json';
  try{
    const store=await sdk();
    const saved=await store.get(pathname,{access:'private',useCache:false,abortSignal:AbortSignal.timeout(8000)});
    const revision=saved?saved.blob.etag:null;
    const prior=saved?await new Response(saved.stream).json():{text:''};
    if(typeof prior.text!=='string'||prior.text.length>30000)throw Error('Invalid stored draft');
    if(req.method==='GET')return json({text:prior.text,revision});
    if(input.revision!==revision)return json({error:'Draft changed on another device'},409);
    try{
      const result=await store.put(pathname,JSON.stringify({text:input.text}),{access:'private',contentType:'application/json',addRandomSuffix:false,allowOverwrite:Boolean(revision),...(revision?{ifMatch:revision}:{}),abortSignal:AbortSignal.timeout(8000)});
      // Re-read authoritative ETag when the SDK does not return it.
      const next=result?.etag||(await store.get(pathname,{access:'private',useCache:false,abortSignal:AbortSignal.timeout(8000)}))?.blob.etag;
      if(typeof next!=='string')throw Error('Missing draft revision');
      return json({revision:next});
    }catch(e){if(/precondition|already exists|overwrite/i.test(e.message)||e.name==='BlobPreconditionFailedError')return json({error:'Draft changed on another device'},409);throw e;}
  }catch{return json({error:'비공개 초안 저장소에 연결하지 못했습니다.'},503);}
}
export function makeHandler({env=process.env,fetcher=fetch,sdk=()=>import('@vercel/blob'),home=()=>readFile(new URL('../index.html',import.meta.url),'utf8')}={}){
  return async req=>{
    const url=new URL(req.url);
    const resource=url.searchParams.get('resource')||({'/':'home','/index.html':'home','/data/opportunities.json':'feed'}[url.pathname]);
    const publicRead=env.OPEN_PUBLIC_FEED==='1'&&req.method==='GET'&&['home','feed'].includes(resource);
    if(!publicRead){
      if(!env.WORKSPACE_PASSWORD||env.WORKSPACE_PASSWORD.length<24)return json({error:'비공개 워크스페이스 설정을 기다리고 있습니다.'},503);
      if(!authorized(req,env.WORKSPACE_PASSWORD))return new Response('Sign in to the workspace.',{status:401,headers:{...headers,'WWW-Authenticate':'Basic realm="Haneul Workspace", charset="UTF-8"'}});
    }
    if(resource==='sign-in'&&req.method==='GET'){
      const draft=url.searchParams.get('draft');
      const target=validId(draft)&&draft.length<=140?'/?owner=1&draft='+encodeURIComponent(draft)+'#jobs':'/?owner=1#applications';
      return new Response(null,{status:303,headers:{...headers,Location:target}});
    }
    if(resource==='home'&&req.method==='GET'){
      const markup=(await home()).replace('</head>','<meta name="workspace-hosted" content="1">' + (publicRead?'<meta name="workspace-public" content="1">':'')+'</head>');
      return new Response(markup,{headers:{...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; img-src 'self' data:"}});
    }
    if(resource==='feed'&&req.method==='GET'){
      if(!env.GITHUB_FEED_TOKEN)return json({error:'공고 피드가 아직 연결되지 않았습니다.'},503);
      try{
        const token=env.GITHUB_FEED_TOKEN.trim();
        const response=await fetcher(feedURL,{headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},redirect:'error',signal:AbortSignal.timeout(8000)});
        if(!response.ok){console.warn('Cloud opportunity feed GitHub HTTP status:',response.status);return json({error:'클라우드 공고를 읽을 수 없습니다.'},502);}
        const payload=await response.json();
        const value=payload.encoding==='base64'&&typeof payload.content==='string'?JSON.parse(Buffer.from(payload.content,'base64').toString('utf8')):payload;
        if(value.schemaVersion!==1){console.warn('Cloud opportunity feed contained an unexpected payload format.');return json({error:'클라우드 공고를 읽을 수 없습니다.'},502);}
        const today=dateISO(), all=normalizeOpportunities(value.items);
        const items=all.filter(x=>x.deadline&&x.deadline>=today).map(({reason,tip,portfolio,...publicRecord})=>publicRecord);
        const candidates=normalizeCandidates(value.candidates,all,today);
        return json({schemaVersion:1,updatedAt:value.updatedAt,cloudUpdatedAt:value.updatedAt,items,candidates});
      }catch(e){console.warn('Cloud opportunity feed processing failed:',e?.name||'Error');return json({error:'클라우드 공고를 읽을 수 없습니다.'},502);}
    }
    if(resource==='draft')return handleDraft(req,url,sdk);
    if(resource!=='tracking')return json({error:'Not found'},404);
    if(!['GET','POST'].includes(req.method))return json({error:'Method not allowed'},405);
    if(req.method==='POST'&&(!ownOrigin(req)||!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||'')))return json({error:'Invalid request origin or type'},403);
    let input;
    if(req.method==='POST'){
      try{
        const reader=req.body?.getReader();
        if(!reader)throw Error('Body missing');
        const parts=[];let size=0;
        for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBody){await reader.cancel();return json({error:'Backup is too large'},413);}parts.push(value);}
        input=JSON.parse(Buffer.concat(parts).toString('utf8'));
        if(input.op==='merge')input.rows=validateRows(input.rows);
        else if(input.op==='update'&&validId(input.id)&&input.id.length<=140){
          if(input.row!==null)input.row=validateRows({[input.id]:input.row})[input.id];
        }else throw Error('Invalid operation');
      }catch{return json({error:'Invalid tracking data'},400);}
    }
    try{
      const store=await sdk();
      for(let i=0;i<3;i++){
        const saved=await loadBlob(store);
        if(req.method==='GET')return json({rows:saved.rows});
        const rows=Object.assign(Object.create(null),saved.rows);
        if(input.op==='merge'){
          for(const [id,row] of Object.entries(input.rows))if(!Object.hasOwn(rows,id))rows[id]=row;
        }else if(input.row===null)delete rows[input.id];
        else rows[input.id]=input.row;
        validateRows(rows);
        try{
          await store.put(key,JSON.stringify(rows),{access:'private',contentType:'application/json',addRandomSuffix:false,allowOverwrite:Boolean(saved.etag),...(saved.etag?{ifMatch:saved.etag}:{}),abortSignal:AbortSignal.timeout(8000)});
          return json({rows});
        }catch(e){if(!/precondition|already exists|overwrite/i.test(e.message)&&e.name!=='BlobPreconditionFailedError')throw e;}
      }
      return json({error:'다른 기기에서 변경되었습니다. 다시 시도하세요.'},409);
    }catch{return json({error:'클라우드 지원 상태 저장소에 연결하지 못했습니다.'},503);}
  };
}

export default {fetch:makeHandler()};
