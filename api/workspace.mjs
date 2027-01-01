import {readFile} from 'node:fs/promises';
import {createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {normalizeFeedOpportunities,validDate,validId,STATUSES,dateISO,isActiveOpportunity,isFreshRolling} from '../src/model.js';

import {normalizeCandidates} from '../src/candidates.js';
import {handleExperience} from '../server/experience.mjs';
import {handleContent} from '../server/content.mjs';
import {handleContentPhoto} from '../server/content-photo.mjs';
import {handleProfile} from '../server/profile.mjs';
import {readVersionedBlob,privateStorageCode} from '../server/blob-revision.mjs';

const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','X-Robots-Tag':'noindex, nofollow'};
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
const sessionCookie='__Host-haneul-session';
const sessionTTL=24*60*60;
const currentTime=()=>Math.floor(Date.now()/1000);
const signSession=(payload,password)=>createHmac('sha256',password).update('haneul-session-v1:'+payload).digest('hex');
function getSession(req,password){
  if(typeof password!=='string'||password.length<24)return false;
  const pairs=(req.headers.get('cookie')||'').split(';').map(part=>part.trim()).filter(part=>part.startsWith(sessionCookie+'='));
  if(pairs.length!==1)return false;
  const raw=pairs[0].slice(sessionCookie.length+1);
  const m=/^(\d{10})\.([a-f0-9]{32})\.([a-f0-9]{64})$/.exec(raw);
  if(!m||Number(m[1])<=currentTime()||Number(m[1])>currentTime()+sessionTTL)return false;
  return timingSafeEqual(Buffer.from(m[3],'hex'),Buffer.from(signSession(m[1]+'.'+m[2],password),'hex'));
}
function newSession(password){
  const payload=(currentTime()+sessionTTL)+'.'+randomBytes(16).toString('hex');
  return sessionCookie+'='+payload+'.'+signSession(payload,password)+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+sessionTTL;
}
function loginTarget(url){
  const draft=url.searchParams.get('draft');
  return validId(draft)&&draft.length<=140?'/?owner=1&draft='+encodeURIComponent(draft)+'#jobs':'/?owner=1#applications';
}
function loginPage(url,status=200,error=''){
  const draft=url.searchParams.get('draft');
  const suffix=validId(draft)&&draft.length<=140?'&amp;draft='+encodeURIComponent(draft):'';
  const html='<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Haneul Workspace 비공개 로그인</title></head><body><main><h1>Haneul Workspace</h1><h2>내 지원 상태 · 비공개 로그인</h2><p>기존에 만든 workspace 비밀번호를 사용하세요. 비밀번호는 저장하거나 GitHub에 전송하지 않습니다.</p>'+(error?'<p role="alert">'+error+'</p>':'')+'<form method="post" action="/api/workspace?resource=sign-in'+suffix+'"><label for="username">아이디</label><input id="username" name="username" autocomplete="username" value="workspace" required maxlength="100"><br><label for="password">비밀번호</label><input id="password" name="password" type="password" autocomplete="current-password" required maxlength="1024"><br><button type="submit">비공개 로그인</button></form><p><a href="/">공고 보기</a></p></main></body></html>';
  return new Response(html,{status,headers:{...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"}});
}
async function loginForm(req,url,password){
  if(!ownOrigin(req)||!/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers.get('content-type')||''))return json({error:'Invalid request origin or type'},403);
  try{
    const reader=req.body?.getReader();if(!reader)throw Error('Body missing');
    let size=0;const parts=[];
    for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>8192){await reader.cancel();return json({error:'Request is too large'},413);}parts.push(value);}
    const fields=new URLSearchParams(Buffer.concat(parts).toString('utf8'));
    if(fields.getAll('username').length!==1||fields.get('username')!=='workspace'||fields.getAll('password').length!==1||!timingSafeEqual(digest(fields.get('username')+':'+fields.get('password')),digest('workspace:'+password)))return loginPage(url,401,'아이디 또는 비밀번호가 올바르지 않습니다.');
    return new Response(null,{status:303,headers:{...headers,Location:loginTarget(url),'Set-Cookie':newSession(password)}});
  }catch{return json({error:'Invalid login request'},400);}
}
function ownOrigin(req){
  return req.headers.get('origin')===new URL(req.url).origin&&req.headers.get('sec-fetch-site')!=='cross-site';
}
async function loadBlob(sdk){
  const result=await readVersionedBlob(sdk,key);
  return result?{etag:result.revision,rows:validateRows(result.value)}:{etag:null,rows:{}};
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
    const saved=await readVersionedBlob(store,pathname);
    const revision=saved?saved.revision:null;
    const prior=saved?saved.value:{text:''};
    if(typeof prior.text!=='string'||prior.text.length>30000)throw Error('Invalid stored draft');
    if(req.method==='GET')return json({text:prior.text,revision});
    if(input.revision!==revision)return json({error:'Draft changed on another device'},409);
    try{
      const result=await store.put(pathname,JSON.stringify({text:input.text}),{access:'private',contentType:'application/json',addRandomSuffix:false,allowOverwrite:Boolean(revision),...(revision?{ifMatch:revision}:{}),abortSignal:AbortSignal.timeout(8000)});
      // Re-read authoritative ETag when the SDK does not return it.
      const next=result?.etag||(await readVersionedBlob(store,pathname))?.revision;
      if(typeof next!=='string')throw Error('Missing draft revision');
      return json({revision:next});
    }catch(e){if(/precondition|already exists|overwrite/i.test(e.message)||e.name==='BlobPreconditionFailedError')return json({error:'Draft changed on another device'},409);throw e;}
  }catch(e){return json({error:'비공개 초안 저장소에 연결하지 못했습니다.',code:privateStorageCode(e)},503);}
}
export function makeHandler({env=process.env,fetcher=fetch,sdk=()=>import('@vercel/blob'),home=()=>readFile(new URL('../index.html',import.meta.url),'utf8')}={}){
  return async req=>{
    const url=new URL(req.url);
    const resource=url.searchParams.get('resource')||({'/':'home','/index.html':'home','/data/opportunities.json':'feed'}[url.pathname]);
    const publicRead=env.OPEN_PUBLIC_FEED==='1'&&req.method==='GET'&&['home','feed'].includes(resource);
    const configured=typeof env.WORKSPACE_PASSWORD==='string'&&env.WORKSPACE_PASSWORD.length>=24;
    const cookieAuth=configured&&getSession(req,env.WORKSPACE_PASSWORD);
    const owner=configured&&(cookieAuth||authorized(req,env.WORKSPACE_PASSWORD));
    if(resource==='sign-in'){
      if(!configured)return json({error:'비공개 워크스페이스 설정을 기다리고 있습니다.'},503);
      if(req.method==='GET')return owner?new Response(null,{status:303,headers:{...headers,Location:loginTarget(url)}}):loginPage(url);
      if(req.method==='POST')return loginForm(req,url,env.WORKSPACE_PASSWORD);
      return json({error:'Method not allowed'},405);
    }
    if(resource==='sign-out'){
      if(req.method!=='POST')return json({error:'Method not allowed'},405);
      if(!ownOrigin(req))return json({error:'Invalid request origin'},403);
      return new Response(null,{status:204,headers:{...headers,'Set-Cookie':sessionCookie+'=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0'}});
    }
    if(!publicRead){
      if(!configured)return json({error:'비공개 워크스페이스 설정을 기다리고 있습니다.'},503);
      if(!owner)return new Response('Sign in to the workspace.',{status:401,headers:{...headers,'WWW-Authenticate':'Basic realm="Haneul Workspace", charset="UTF-8"'}});
    }
    if(resource==='home'&&req.method==='GET'){
      const markup=(await home()).replace('</head>','<meta name="workspace-hosted" content="1">' + (publicRead?'<meta name="workspace-public" content="1">':'')+(owner?'<meta name="workspace-owner" content="1">':'')+(cookieAuth?'<meta name="workspace-session" content="1">':'')+'</head>');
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
        const today=dateISO(), all=normalizeFeedOpportunities(value.items);
        const items=all.filter(x=>isActiveOpportunity(x,today)).map(({reason,tip,portfolio,...publicRecord})=>publicRecord);
        const candidates=normalizeCandidates(value.candidates,all.filter(x=>x.rolling!==true||isFreshRolling(x,today)),today);
        return json({schemaVersion:1,updatedAt:value.updatedAt,cloudUpdatedAt:value.updatedAt,items,candidates});
      }catch(e){console.warn('Cloud opportunity feed processing failed:',e?.name||'Error');return json({error:'클라우드 공고를 읽을 수 없습니다.'},502);}
    }
    if(resource==='draft')return handleDraft(req,url,sdk);
    if(resource==='experience')return handleExperience(req,sdk,{json,ownOrigin});
    if(resource==='content')return handleContent(req,sdk,{json,ownOrigin});
    if(resource==='content-photo')return handleContentPhoto(req,url,sdk,{json,ownOrigin});
    if(resource==='profile')return handleProfile(req,sdk,{json,ownOrigin});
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
      return json({error:'다른 기기에서 변경되었습니다. 다시 시도하세요.',code:'BLOB_CONFLICT'},409);
    }catch(e){return json({error:'클라우드 지원 상태 저장소에 연결하지 못했습니다.',code:privateStorageCode(e)},503);}
  };
}

export default {fetch:makeHandler()};

