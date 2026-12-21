import test from 'node:test';
import assert from 'node:assert/strict';
import {assessFit,matchesPreferences} from '../src/fit.js';
import {filterItems,newState,normalizeOpportunities} from '../src/model.js';
import {readState,saveState} from '../src/storage.js';
const job={id:'demo1',kind:'job',category:'intern',title:'데이터 분석 인턴',organization:'가상',location:'서울 종로구',track:'데이터분석',summary:'Python과 SQL로 데이터 파이프라인 및 대시보드 구축',eligibility:'ADsP 우대',preferred:'ADsP',submission:'이력서',benefits:'멘토링',deadline:'2099-01-01',verifiedAt:'2026-12-21',tags:['인턴'],sourceUrl:'https://example.org/jobs/demo1',zeroExperience:true};
const p={...newState().profile,keywords:['데이터 분석','파이프라인'],skills:['Python','SQL','ADsP'],portfolioTopics:['대시보드','데이터 파이프라인']};
test('reference-style evidence score uses five axes, not keyword count alone',()=>{
  const clean=normalizeOpportunities([job])[0], fit=assessFit(clean,p);
  assert.deepEqual(fit.breakdown.map(x=>x.points),[30,25,20,10,10]);
  assert.equal(fit.points,95);
  assert.match(fit.summary,/Python/);
  assert.equal(assessFit({...clean,submission:'미확인',benefits:'회사 내규'},p).points,75);
  assert.equal(assessFit({...clean,submission:'코딩 테스트'},p).breakdown[3].points,3);
});
test('settings only change displayed subset and all returns original rows',()=>{
  const outside={...job,id:'demo2',location:'부산',zeroExperience:false};
  const unknown={...job,id:'demo3',zeroExperience:undefined};
  const profile={...p,regions:['서울'],regionOnly:true,experience:'zero',types:['intern']};
  assert.equal(matchesPreferences(unknown,profile),false);
  assert.equal(filterItems([job,outside,unknown],{},profile).length,1);
  assert.equal(filterItems([job,outside,unknown],{usePreferences:false},profile).length,3);
});
test('profile migration and persistence preserve status and settings',()=>{
  let raw=JSON.stringify({profile:{keywords:['기존']},tracking:{live:{demo1:{status:'관심'}}}});
  const storage={getItem:()=>raw,setItem:(_k,v)=>raw=v};
  const state=readState(storage);
  assert.deepEqual(state.profile.keywords,['기존']);
  assert.deepEqual(state.profile.skills,[]);
  assert.equal(state.tracking.live.demo1.status,'관심');
  state.profile={...p,minFit:70,experience:'zero',types:['intern']};
  assert.ok(saveState(state,storage));
  assert.deepEqual(readState(storage).profile,state.profile);
});
