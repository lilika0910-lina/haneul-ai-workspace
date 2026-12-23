import test from 'node:test';
import assert from 'node:assert/strict';
import {blankContent,makePost,validateContent,secureLink,referenceLinks} from '../src/content-model.js';
import {initialContent,handleContent} from '../server/content.mjs';
import {VIEWS} from '../src/model.js';
import {contentView} from '../src/content-planner.js';
const origin='https://test.example';
const request=(method='GET',body,headers={})=>new Request(origin+'/api/workspace?resource=content',{method,headers:{'content-type':'application/json',origin,...headers},...(body?{body:JSON.stringify(body)}:{})});
const handlers={json:(body,status=200)=>Response.json(body,{status}),ownOrigin:r=>r.headers.get('origin')===origin};
test('menu at bottom; public view does not expose bookmarks or data',()=>{
 assert.equal(VIEWS.at(-1)[0],'content');
 assert.match(contentView({hosted:true,ownerMode:false,ownerLink:'로그인'}),/로그인/);
 assert.doesNotMatch(contentView({hosted:true,ownerMode:false}),/notion\.site|reviewnote\.co\.kr/);
 assert.match(contentView({hosted:true,ownerMode:true}),/id="content-planner"/);
});
test('new private account receives both initial URLs',()=>{
 const data=initialContent();
 assert.match(data.links.instagram,/notion\.site/);assert.equal(data.links.blog,'https://www.reviewnote.co.kr/');
 assert.deepEqual(validateContent(data),data);
});
test('separate channels retain planning fields and validated photos',()=>{
 const data=blankContent(),a=makePost('sample-1','instagram',1),b=makePost('sample-2','blog',1);
 Object.assign(a,{title:'립 비교',plan:'3컷 촬영',date:'2027-01-05',references:'https://example.com/photo',photos:[{name:'reference.jpg',data:'data:image/jpeg;base64,/9j/AA=='}]});
 Object.assign(b,{title:'체험단 후기',stage:'게시 준비'});
 data.posts=[a,b];assert.deepEqual(validateContent(data),data);
 assert.equal(secureLink('javascript:alert(1)'),null);
 assert.equal(secureLink('https://name:pass@example.com'),null);
 assert.equal(referenceLinks(a.references)[0].url,a.references);
 for(const change of [{channel:'constructor'},{round:0},{date:'2027-02-30'},{photos:[{name:'bad',data:'data:image/svg+xml;base64,AAAA'}]}]){
  assert.throws(()=>validateContent({...data,posts:[{...a,...change}]}));
 }
});
test('private blob round trip with revision check and origin protection',async()=>{
 let stored=null,putCount=0;
 const sdk=async()=>({get:async()=>stored?{blob:{etag:stored.revision},stream:new Response(JSON.stringify(stored.data)).body}:null,put:async(path,payload,options)=>{assert.equal(path,'haneul-private/content-planner-v1.json');assert.equal(options.access,'private');if(stored)assert.equal(options.ifMatch,stored.revision);putCount++;stored={data:JSON.parse(payload),revision:'rev-'+putCount};return {etag:stored.revision};}});
 let response=await handleContent(request(),sdk,handlers),result=await response.json();
 assert.equal(result.revision,null);
 result.data.posts.push({...makePost('first','instagram',1),title:'립 콘텐츠'});
 response=await handleContent(request('POST',result),sdk,handlers);assert.equal(response.status,200);
 const saved=await response.json();assert.equal(saved.revision,'rev-1');
 response=await handleContent(request(),sdk,handlers);assert.deepEqual(await response.json(),saved);
 assert.equal((await handleContent(request('POST',result),sdk,handlers)).status,409);
 assert.equal((await handleContent(request('POST',saved,{origin:'https://other.example'}),sdk,handlers)).status,403);
 assert.equal(putCount,1);
});
test('workspace auth gate protects private content even with public feed enabled',async()=>{
 const {makeHandler}=await import('../api/workspace.mjs');
 let accessed=0;
 const password='test-only-24-character-password';
 const handler=makeHandler({env:{OPEN_PUBLIC_FEED:'1',WORKSPACE_PASSWORD:password},sdk:async()=>{accessed++;return {get:async()=>null};}});
 let res=await handler(request());assert.equal(res.status,401);assert.equal(accessed,0);
 res=await handler(request('GET',undefined,{authorization:'Basic '+Buffer.from('workspace:'+password).toString('base64')}));
 assert.equal(res.status,200);assert.equal(accessed,1);assert.match((await res.json()).data.links.instagram,/notion\.site/);
});
