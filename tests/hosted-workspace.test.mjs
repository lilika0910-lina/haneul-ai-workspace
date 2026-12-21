import test from 'node:test';
import assert from 'node:assert/strict';
import {makeHandler} from '../api/workspace.mjs';

const env={WORKSPACE_PASSWORD:'local-test-only-1234567890abcdef',GITHUB_FEED_TOKEN:'test-public-fixture'};
const auth='Basic '+Buffer.from('workspace:'+env.WORKSPACE_PASSWORD).toString('base64');
const origin='https://example.invalid';
const feed={schemaVersion:1,updatedAt:'2026-12-21',items:[{id:'test',kind:'job',title:'테스트 인턴',organization:'테스트',location:'서울',track:'데이터',deadline:'2099-01-01',verifiedAt:'2026-12-21',sourceUrl:'https://example.org/fixture',tags:['인턴']}]};
const row={status:'관심',title:'테스트',organization:'기관',deadline:null};
const req=(resource,opts={})=>new Request(origin+'/api/workspace?resource='+resource,opts);
const post=(value,from=origin)=>req('tracking',{method:'POST',headers:{authorization:auth,origin:from,'Content-Type':'application/json'},body:JSON.stringify(value)});
const empty=makeHandler({env:{},fetcher:()=>{throw Error('unexpected external read');}});

test('configuration fails closed; anonymous request never reaches private feed or state',async()=>{
 assert.equal((await empty(req('feed'))).status,503);
 const handler=makeHandler({env,fetcher:()=>{throw Error('unexpected external read');},sdk:()=>{throw Error('unexpected storage read');}});
 for(const target of ['home','feed','tracking'])assert.equal((await handler(req(target))).status,401);
 assert.equal((await handler(post({op:'merge',rows:{a:row}},'https://not-the-site.example'))).status,403);
});

test('protected page serves cloud mode; feed token stays server-side',async()=>{
 const handler=makeHandler({env,home:async()=>'<head></head>',fetcher:async(url,opts)=>{
  assert.match(url,/cloud-opportunities/);assert.equal(opts.headers.Authorization,'Bearer '+env.GITHUB_FEED_TOKEN);
  return Response.json(feed);
 }});
 const page=await handler(req('home',{headers:{authorization:auth}}));
 assert.match(await page.text(),/workspace-hosted/);
 const response=await handler(req('feed',{headers:{authorization:auth}}));
 assert.equal(response.status,200);
 assert.equal(response.headers.get('cache-control'),'private, no-store');
 const out=await response.text();assert.doesNotMatch(out,/test-public-fixture/);assert.equal(JSON.parse(out).items.length,1);
});

test('online writes, backup import and conditional conflict retry',async()=>{
 let saved={},etag='one',conflict=true;
 const handler=makeHandler({env,sdk:async()=>({
  get:async()=>({blob:{etag},stream:Response.json(saved).body}),
  put:async(_key,body,opts)=>{
   assert.equal(opts.access,'private');assert.equal(opts.ifMatch,etag);
   if(conflict){conflict=false;saved.other=row;etag='two';const e=Error('precondition failed');e.name='BlobPreconditionFailedError';throw e;}
   saved=JSON.parse(body);etag+='-next';
  }
 })});
 const result=await handler(post({op:'update',id:'a',row}));
 assert.equal(result.status,200);assert.equal(Object.keys((await result.json()).rows).length,2);
 await handler(post({op:'merge',rows:{a:{...row,status:'지원 완료'},imported:row}}));
 const read=await handler(req('tracking',{headers:{authorization:auth}}));
 const {rows}=await read.json();
 assert.equal(rows.a.status,'관심');
 assert.equal(rows.imported.status,'관심');
 assert.equal((await handler(post({op:'update',id:'__proto__',row}))).status,400);
});

test('public browsing is deliberate and does not give access to private tracking',async()=>{
 const publicEnv={...env,OPEN_PUBLIC_FEED:'1'};
 const handler=makeHandler({env:publicEnv,home:async()=>'<head></head>',fetcher:async()=>Response.json(feed),sdk:()=>{throw Error('anonymous may not reach storage');}});
 const page=await handler(req('home'));assert.equal(page.status,200);assert.match(await page.text(),/workspace-public/);
 assert.equal((await handler(req('feed'))).status,200);
 assert.equal((await handler(req('tracking'))).status,401);
 assert.equal((await handler(req('sign-in'))).status,401);
 assert.equal((await handler(req('sign-in',{headers:{authorization:auth}}))).headers.get('location'),'/?owner=1#applications');
});
