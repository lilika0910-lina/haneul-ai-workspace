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
test('20 separately stored photo references per post, 21 rejected; legacy inline photo preserved',()=>{
 const item=makePost('archive','instagram',1);
 const photos=Array.from({length:20},(_,i)=>({name:'photo-'+i+'.jpg',photoId:'00000000-0000-4000-8000-'+String(i).padStart(12,'0'),stage:'촬영·작성 중'}));
 const older=makePost('old','blog',1);older.photos=[{name:'legacy.jpg',data:'data:image/jpeg;base64,/9j/AA=='}];
 const data={...blankContent(),posts:[{...item,photos,publishedUrl:'https://example.com/post',result:'게시 완료'},older]};
 assert.deepEqual(validateContent(data),data);
 assert.throws(()=>validateContent({...data,posts:[{...item,photos:[...photos,{name:'extra.jpg',photoId:'00000000-0000-4000-8000-000000000099'}]}]}));
 assert.throws(()=>validateContent({...data,posts:[{...item,photos:[{name:'x',photoId:'../../tracking-v1.json'}]}]}));
});
test('photo upload and authenticated image retrieval use an isolated fixed private blob namespace',async()=>{
 const {makeHandler}=await import('../api/workspace.mjs');
 const password='test-only-24-character-password',auth='Basic '+Buffer.from('workspace:'+password).toString('base64');
 const id='00000000-0000-4000-8000-000000000001', jpeg=Buffer.from([255,216,1,2,3,255,217]);
 let writes=0,reads=0;const objects=new Map();
 const sdk=async()=>({
  put:async(path,bytes,opts)=>{assert.equal(opts.access,'private');assert.equal(opts.allowOverwrite,false);assert.match(path,/^haneul-private\/content-planner-photos-v2\//);if(objects.has(path))throw Error('already exists');objects.set(path,bytes);writes++;},
  get:async(path,opts)=>{assert.equal(opts.access,'private');reads++;return objects.has(path)?{stream:new Response(objects.get(path)).body}:null;}
 });
 const handler=makeHandler({env:{OPEN_PUBLIC_FEED:'1',WORKSPACE_PASSWORD:password},sdk});
 const photoReq=(method='GET',payload,extra={},ident=id)=>new Request(origin+'/api/workspace?resource=content-photo&id='+encodeURIComponent(ident),{method,headers:{authorization:auth,'content-type':'application/json',origin,...extra},...(payload?{body:JSON.stringify(payload)}:{})});
 assert.equal((await handler(photoReq('GET',undefined,{authorization:''}))).status,401);
 assert.equal((await handler(photoReq('GET',undefined,{},'../../tracking-v1.json'))).status,400);
 const payload={photoId:id,data:'data:image/jpeg;base64,'+jpeg.toString('base64')};
 assert.equal((await handler(photoReq('POST',payload,{origin:'https://bad.example'}))).status,403);
 assert.equal((await handler(photoReq('POST',{...payload,data:'data:image/jpeg;base64,/9j/AA=='}))).status,400);
 const saved=await handler(photoReq('POST',payload));assert.equal(saved.status,200);assert.equal((await saved.json()).photoId,id);
 const read=await handler(photoReq());assert.equal(read.status,200);assert.equal(read.headers.get('content-type'),'image/jpeg');assert.equal(read.headers.get('cache-control'),'private, no-store');assert.deepEqual(Buffer.from(await read.arrayBuffer()),jpeg);
 assert.equal((await handler(photoReq('POST',payload))).status,200);assert.equal(writes,1);
 assert.equal(reads,2);
});
test('mounted planner creates a round, preserves field edits, and saves through row control',async()=>{
 let recorded=initialContent(),rev=null,requests=0;
 const fetcher=globalThis.fetch,originalConfirm=globalThis.confirm;
 const fixture={isConnected:true,innerHTML:'',querySelectorAll(){return [{textContent:''}]},querySelector(){return {innerHTML:'',textContent:''}}};
 const closest=()=>fixture;
 const button=(dataset,attrs=[])=>({dataset,hasAttribute:k=>attrs.includes(k)});
 const click=b=>fixture.onclick({target:{closest:()=>b}});
 const wait=()=>new Promise(resolve=>setImmediate(resolve));
 try{
  globalThis.fetch=async(url,options)=>{
   if(options?.method==='POST'){const body=JSON.parse(options.body);assert.equal(body.revision,rev);recorded=validateContent(body.data);rev='rev-'+(++requests);}
   return Response.json({data:recorded,revision:rev});
  };
  const {mountContent}=await import('../src/content-planner.js?archive-fixture=1');
  mountContent(fixture);await wait();await wait();
  assert.match(fixture.innerHTML,/\+ 회차 추가/);
  click(button({},['data-content-add']));
  assert.match(fixture.innerHTML,/최대 20장/);assert.match(fixture.innerHTML,/이 회차 저장/);
  const id=fixture.innerHTML.match(/data-content-card="([^"]+)"/)[1];
  fixture.oninput({target:{dataset:{contentId:id,contentKey:'title'},value:'실제 회차 저장 예제',hasAttribute:()=>false,closest}});
  fixture.oninput({target:{dataset:{contentId:id,contentKey:'plan'},value:'촬영 계획',hasAttribute:()=>false,closest}});
  click(button({contentRowSave:id},['data-content-row-save']));
  await wait();await wait();
  assert.equal(requests,1);assert.equal(recorded.posts[0].title,'실제 회차 저장 예제');assert.equal(recorded.posts[0].plan,'촬영 계획');
  mountContent(fixture);assert.match(fixture.innerHTML,/실제 회차 저장 예제/);
 }finally{globalThis.fetch=fetcher;globalThis.confirm=originalConfirm;}
});
test('backup recovery preserves existing posts and restores unsaved prior-version JSON',async()=>{
 const {mergeContentBackup}=await import('../src/content-model.js');
 const current=blankContent(),incoming=blankContent();
 current.posts=[{...makePost('same','instagram',1),title:'already saved'}];
 incoming.posts=[{...makePost('same','instagram',1),title:'unsaved edited version'},{...makePost('new','blog',1),title:'blog draft'}];
 const result=mergeContentBackup(current,incoming,()=> 'recovered');
 assert.equal(result.count,2);assert.equal(result.data.posts.length,3);assert.equal(result.data.posts[0].title,'already saved');
 assert.equal(result.data.posts[1].id,'recovered');assert.equal(result.data.posts[1].round,2);assert.equal(result.data.posts[2].channel,'blog');
});
test('autosave queues latest edits without requiring an explicit save button',async()=>{
 let recorded=initialContent(),rev=null,requests=0,task=null;
 const fetcher=globalThis.fetch,oldSet=globalThis.setTimeout,oldClear=globalThis.clearTimeout;
 const fixture={isConnected:true,innerHTML:'',querySelectorAll(){return [{textContent:''}]},querySelector(){return {innerHTML:'',textContent:''}}};
 const settle=()=>new Promise(resolve=>setImmediate(resolve));
 try{
  globalThis.setTimeout=fn=>{task=fn;return 1;};globalThis.clearTimeout=()=>{task=null;};
  globalThis.fetch=async(url,options)=>{
   if(options?.method==='POST'){const body=JSON.parse(options.body);assert.equal(body.revision,rev);recorded=validateContent(body.data);rev='r'+(++requests);}
   return Response.json({data:recorded,revision:rev});
  };
  const {mountContent}=await import('../src/content-planner.js?archive-autosave=1');
  mountContent(fixture);await settle();await settle();
  fixture.onclick({target:{closest:()=>({dataset:{},hasAttribute:k=>k==='data-content-add'})}});
  const id=fixture.innerHTML.match(/data-content-card="([^"]+)"/)[1];
  fixture.oninput({target:{dataset:{contentId:id,contentKey:'title'},value:'자동 저장',hasAttribute:()=>false,closest:()=>fixture}});
  assert.equal(typeof task,'function');assert.equal(requests,0);
  task();await settle();await settle();assert.equal(requests,1);assert.equal(recorded.posts[0].title,'자동 저장');
 }finally{globalThis.fetch=fetcher;globalThis.setTimeout=oldSet;globalThis.clearTimeout=oldClear;}
});
test('photo cleanup only deletes detached photo blobs after successful manifest CAS',async()=>{
 const a='10000000-0000-4000-8000-000000000000',b='20000000-0000-4000-8000-000000000000';
 const original=initialContent();original.posts=[{...makePost('archive','instagram',1),photos:[{name:'a.jpg',photoId:a},{name:'b.jpg',photoId:b}]}];
 let stored={data:original,revision:'r1'},deleted=[];
 const sdk=async()=>({get:async()=>({blob:{etag:stored.revision},stream:new Response(JSON.stringify(stored.data)).body}),put:async(path,payload,opts)=>{assert.equal(opts.ifMatch,stored.revision);stored={data:JSON.parse(payload),revision:'r2'};return {etag:'r2'};},del:async paths=>{assert.equal(stored.revision,'r2');deleted.push(...paths);}});
 const data=structuredClone(original);data.posts[0].photos.shift();
 assert.equal((await handleContent(request('POST',{data,revision:'wrong'}),sdk,handlers)).status,409);assert.deepEqual(deleted,[]);
 const r=await handleContent(request('POST',{data,revision:'r1'}),sdk,handlers);assert.equal(r.status,200);
 assert.deepEqual(deleted,['haneul-private/content-planner-photos-v2/'+a+'.jpg']);assert.equal(stored.data.posts[0].photos[0].photoId,b);
});
test('12 reference photos can be saved across an archived round and loaded again',async()=>{
 const {handleContentPhoto}=await import('../server/content-photo.mjs');
 const photos=new Map();let manifest=null;
 const sdk=async()=>({
  get:async(path)=>path.includes('/content-planner-photos-v2/')?(photos.has(path)?{stream:new Response(photos.get(path)).body}:null):manifest?{blob:{etag:manifest.revision},stream:new Response(JSON.stringify(manifest.data)).body}:null,
  put:async(path,body,opts)=>{assert.equal(opts.access,'private');if(path.includes('/content-planner-photos-v2/'))photos.set(path,body);else manifest={data:JSON.parse(body),revision:'archived'};return {etag:'archived'};}
 });
 const bytes=Buffer.from([255,216,23,255,217]),data=initialContent(),row=makePost('twelve','blog',1);
 for(let i=0;i<12;i++){
  const photoId='40000000-0000-4000-8000-'+String(i).padStart(12,'0');
  const url=new URL(origin+'/api/workspace?resource=content-photo&id='+photoId);
  const result=await handleContentPhoto(new Request(url,{method:'POST',headers:{'content-type':'application/json',origin},body:JSON.stringify({photoId,data:'data:image/jpeg;base64,'+bytes.toString('base64')})}),url,sdk,handlers);
  assert.equal(result.status,200);row.photos.push({photoId,name:'image-'+i+'.jpg'});
 }
 data.posts.push(row);
 assert.equal((await handleContent(request('POST',{data,revision:null}),sdk,handlers)).status,200);
 const saved=await (await handleContent(request(),sdk,handlers)).json();
 assert.equal(photos.size,12);assert.equal(saved.data.posts[0].photos.length,12);
});
