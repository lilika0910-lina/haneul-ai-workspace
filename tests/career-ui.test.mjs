import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {addDays,dateISO} from '../src/model.js';
const fixture=(id,organization,location,sourceUrl,regionalTalent)=>({id,kind:'job',category:'intern',title:id+' 인턴',organization,location,track:'행정',deadline:addDays(dateISO(),7),verifiedAt:dateISO(),sourceUrl,tags:['인턴'],...(regionalTalent?{regionalTalent}:{})});

test('career route wires filters to verified results without changing the full jobs view',async()=>{
 const elements=new Map(), listeners={};
 function element(id){
  if(!elements.has(id))elements.set(id,{id,innerHTML:'',textContent:'',value:'',dataset:{},classList:{remove(){},add(){},toggle(){return false}},setAttribute(){},addEventListener(type,fn){listeners[id+':'+type]=fn},querySelectorAll(){return []},querySelector(){return null},focus(){}});
  return elements.get(id);
 }
 globalThis.document={querySelector:s=>s.startsWith('meta[')?null:element(s),hidden:false,activeElement:null};
 const windowEvents={};
 globalThis.window={addEventListener:(k,v)=>{windowEvents[k]=v}};
 globalThis.location={hash:'#careers',search:''};
 const memory=new Map();
 globalThis.localStorage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v)};
 const items=[
   fixture('regional','한국전기안전공사','전북 전주','https://job.alio.go.kr/recruitview.do?idx=1',[{scope:'jeonbuk',mechanism:'quota',evidence:'테스트용 전북 목표제'}]),
   fixture('localonly','주택도시보증공사','전북 전주','https://job.alio.go.kr/recruitview.do?idx=2'),
   fixture('bank','광주은행','광주','https://example.org/bank'),
   fixture('private','가상 일반기업','서울','https://example.org/private')];
 const sources=JSON.parse(await readFile(new URL('../data/sources.json',import.meta.url),'utf8'));
 globalThis.fetch=async url=>Response.json(url.includes('sources')?sources:{schemaVersion:1,items,candidates:[],updatedAt:new Date().toISOString()});
 const interval=globalThis.setInterval;globalThis.setInterval=()=>0;
 try{
  await import('../src/app.js');
  listeners['#mode:change']({target:{value:'live'}});
  const result=element('#results');
  assert.match(element('#content').innerHTML,/<h1>공기업<\/h1>/);
  assert.equal(element('#crumb').textContent,'워크스페이스 / 공기업');
  assert.match(result.innerHTML,/한국전기안전공사/);
  assert.match(result.innerHTML,/주택도시보증공사/);
  assert.match(result.innerHTML,/광주은행/);
  assert.doesNotMatch(result.innerHTML,/가상 일반기업/);
  const change=(key,value)=>listeners['#content:change']({target:{dataset:{careerFilter:key},value}});
  await change('workRegion','jeonbuk');
  assert.doesNotMatch(result.innerHTML,/광주은행/);
  await change('talentScope','jeonbuk');
  assert.match(result.innerHTML,/한국전기안전공사/);
  assert.doesNotMatch(result.innerHTML,/주택도시보증공사/);
  globalThis.location.hash='#jobs';windowEvents.hashchange();
  assert.match(element('#content').innerHTML,/<h1>사기업<\/h1>/);
  assert.equal(element('#crumb').textContent,'워크스페이스 / 사기업');
  assert.match(result.innerHTML,/가상 일반기업/);
  assert.match(result.innerHTML,/주택도시보증공사/);
  assert.match(result.innerHTML,/광주은행/);
 }finally{globalThis.setInterval=interval;}
});
