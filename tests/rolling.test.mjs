import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {dateISO,addDays,isFreshRolling,isActiveOpportunity,normalizeOpportunities,filterItems,daysLeft} from '../src/model.js';
import {combineCloud} from '../scripts/cloud-feed.mjs';
import {makeHandler,validateRows} from '../api/workspace.mjs';
import {deadlineDesk} from '../src/calendar.js';
import {materialPanel,noticeSummaryText,trackedMaterialPanel} from '../src/application-editor.js';

const today=dateISO();
const fixture={id:'cloud-rolling',kind:'job',organization:'Fixture Official',title:'제품운영 상시모집 fixture',location:'서울',track:'PM',deadline:null,rolling:true,tags:['인턴'],sourceUrl:'https://example.com/job/rolling',verifiedAt:today,closingEvidence:'상시 채용 문구 및 지원 버튼 확인'};
const variant=(id,changes={})=>({...fixture,id,sourceUrl:'https://example.com/job/'+id,...changes});
const stale=variant('cloud-stale',{verifiedAt:addDays(today,-4),title:'stale fixture'});
const unknown=variant('cloud-unknown',{rolling:undefined,title:'unknown fixture'});
const dated=variant('cloud-dated',{deadline:addDays(today,2),rolling:undefined,title:'dated fixture'});
const near=variant('cloud-near',{verifiedAt:addDays(today,-3),title:'near fixture'});
const future=variant('cloud-future',{verifiedAt:addDays(today,1),title:'future fixture'});

test('explicit rolling/null job and three KST date-day freshness required',()=>{
 assert.equal(normalizeOpportunities([fixture])[0].rolling,true);
 assert.equal(isFreshRolling(fixture,today),true);assert.equal(isFreshRolling(near,today),true);
 for(const o of [stale,unknown,dated,future,{...fixture,kind:'contest'},{...fixture,verifiedAt:'bad'},{...fixture,deadline:today}])assert.equal(isFreshRolling(o,today),false);
 assert.throws(()=>normalizeOpportunities([{...fixture,rolling:'true'}]),/상시모집/);
 assert.throws(()=>normalizeOpportunities([{...fixture,kind:'contest'}]),/상시모집/);
 assert.throws(()=>normalizeOpportunities([{...fixture,deadline:today}]),/상시모집/);
 assert.equal(daysLeft(fixture.deadline,today),null);
 assert.equal(isActiveOpportunity(dated,today),true);
});
test('hosted feed explicitly filters stale/future/unknown null jobs',async()=>{
 const handle=makeHandler({env:{OPEN_PUBLIC_FEED:'1',GITHUB_FEED_TOKEN:'fixture-token'},
  fetcher:async()=>Response.json({schemaVersion:1,updatedAt:today,items:[fixture,near,stale,future,unknown,dated]})});
 const r=await handle(new Request('https://workspace.example/data/opportunities.json'));
 assert.equal(r.status,200);
 const payload=await r.json();
 assert.deepEqual(payload.items.map(o=>o.id).sort(),[fixture.id,near.id,dated.id].sort());
 assert.equal(payload.items.find(o=>o.id===fixture.id).rolling,true);
 assert.equal(payload.items.find(o=>o.id===fixture.id).deadline,null);
});
test('local merged cloud feed is gated while dated local history is preserved',()=>{
 const localClosed=variant('local-closed',{deadline:addDays(today,-10),rolling:undefined});
 const result=combineCloud([localClosed,unknown,stale],normalizeOpportunities([fixture,near,stale,future,unknown,dated]),today);
 assert.deepEqual(result.map(o=>o.id).sort(),[localClosed.id,fixture.id,near.id,dated.id].sort());
});
test('calendar ignores undated rolling jobs; 7-day computations use explicit date',()=>{
 const list=[fixture,dated,near];
 const html=deadlineDesk(list,{}, {},{kind:'intern',month:dated.deadline.slice(0,7),all:true},String,()=> '');
 assert.ok(html.includes('dated fixture'));
 assert.ok(!html.includes('제품운영 상시모집 fixture'));
 assert.ok(!html.includes('near fixture'));
 assert.equal(filterItems(list,{}, {},today).filter(x=>daysLeft(x.deadline,today)!==null&&daysLeft(x.deadline,today)<=7).length,1);
});
test('rolling records retain tracking and draft access without storage schema changes',()=>{
 const rows=validateRows({[fixture.id]:{status:'관심',title:fixture.title,organization:fixture.organization,deadline:null}});
 assert.equal(rows[fixture.id].deadline,null);
 const ctx={mode:'live',hosted:true,ownerMode:true};
 assert.ok(materialPanel(fixture,ctx).includes('data-application-editor="'+fixture.id+'"'));
 assert.ok(trackedMaterialPanel(fixture.id,fixture,null,ctx).includes('공고 원문'));
 assert.ok(trackedMaterialPanel(fixture.id,null,null,ctx).includes('보관된 내 초안'));
 assert.ok(noticeSummaryText(fixture).includes('마감: 채용 시 마감'));
});
test('actual app module renders rolling route, excludes unresolved candidates and deadline stats, and retains status on navigation',async()=>{
 const makeNode=()=>({innerHTML:'',textContent:'',value:'',dataset:{},listeners:{},classList:{add(){},remove(){},toggle(){return false;}},
  querySelectorAll(){return []},querySelector(){return null},setAttribute(){},addEventListener(event,fn){this.listeners[event]=fn}});
 const nodes=new Map(['#mode','#content','#notice','#crumb','#nav','#mobile-menu','.shell','#results'].map(k=>[k,makeNode()]));
 const storage={value:JSON.stringify({mode:'live'}),getItem(){return this.value;},setItem(k,v){this.value=v;}};
 const events={};
 const originalFetch=globalThis.fetch,originalInterval=globalThis.setInterval;
 const original={document:globalThis.document,window:globalThis.window,location:globalThis.location,localStorage:Object.getOwnPropertyDescriptor(globalThis,'localStorage')};
 try{
  globalThis.document={querySelector:s=>nodes.get(s)||null,activeElement:null,hidden:false};
  globalThis.window={addEventListener:(event,f)=>{events[event]=f;}};
  globalThis.location={hash:'#rolling',search:'',href:'http://localhost/#rolling'};
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:storage});
  globalThis.fetch=async path=>path.includes('sources.json')?Response.json(JSON.parse(await readFile(new URL('../data/sources.json',import.meta.url),'utf8'))):Response.json({schemaVersion:1,items:[fixture,near,stale,future,unknown,dated],updatedAt:today,candidates:[]});
  globalThis.setInterval=()=>0;
  await import('../src/app.js?rollingFixture=1');
  assert.ok(nodes.get('#nav').innerHTML.includes('href="#rolling"'));
  assert.ok(nodes.get('#content').innerHTML.includes('<h1>상시모집</h1>'));
  const result=nodes.get('#results').innerHTML;
  assert.ok(result.includes('제품운영 상시모집 fixture'));assert.ok(result.includes('채용 시 마감'));assert.ok(result.includes('확인 '+today));assert.ok(result.includes('near fixture'));
  for(const o of [stale,future,unknown,dated])assert.ok(!result.includes(o.title));
  assert.ok(!nodes.get('#content').innerHTML.includes('id="verification"'));
  assert.ok(!nodes.get('#content').innerHTML.includes('id="closed"'));
  await nodes.get('#content').listeners.change({target:{dataset:{status:fixture.id},value:'관심'}});
  const saved=JSON.parse(storage.value);assert.equal(saved.tracking.live[fixture.id].status,'관심');assert.equal(saved.tracking.live[fixture.id].deadline,null);
  location.hash='#applications';events.hashchange();
  assert.ok(nodes.get('#content').innerHTML.includes(fixture.title));assert.ok(nodes.get('#content').innerHTML.includes('채용 시 마감'));
  location.hash='#overview';events.hashchange();
  const overview=nodes.get('#content').innerHTML;
  assert.match(overview,/마감 임박\(≤7일\)<\/span><strong>1<small>/);
  // 상시모집은 7일 마감 수·달력에는 넣지 않고 활성 공고 수에만 포함합니다.
  assert.match(overview,/신규·활성 공고<\/span><strong>3<small>/);
  assert.match(overview,/data-home-day="[0-9-]+" aria-pressed="true"[^>]*>.*?dated fixture/s);
  location.hash='#jobs';events.hashchange();
  assert.ok(nodes.get('#results').innerHTML.includes(dated.title));
  assert.ok(!nodes.get('#results').innerHTML.includes(fixture.title));
 }finally{
  globalThis.fetch=originalFetch;globalThis.setInterval=originalInterval;
  for(const k of ['document','window','location']){if(original[k]===undefined)delete globalThis[k];else globalThis[k]=original[k];}
  if(original.localStorage)Object.defineProperty(globalThis,'localStorage',original.localStorage);else delete globalThis.localStorage;
 }
});
