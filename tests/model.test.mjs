import test from 'node:test';
import assert from 'node:assert/strict';
import {VIEWS,dateISO,addDays,daysLeft,deadlineLabel,score,filterItems,normalizeOpportunities,validDate,safeURL} from '../src/model.js';
import {demoItems} from '../src/demo.js';
import {readState,saveState} from '../src/storage.js';
const date='2026-12-20';
const fixture={id:'test-1',kind:'job',organization:'Fixture Only',title:'데이터 인턴',location:'서울',track:'데이터',deadline:'2026-12-31',tags:['데이터','인턴'],sourceUrl:'https://example.com/test',verifiedAt:date};
test('한국 날짜 및 D-day 계산',()=>{
 assert.equal(dateISO(new Date('2026-12-19T16:00:00Z')),date);
 assert.equal(addDays(date,12),'2027-01-01');
 assert.equal(daysLeft('2026-12-22',date),2);
 assert.equal(deadlineLabel(date,date),'D-DAY');
 assert.equal(deadlineLabel('2026-12-19',date),'마감');
 assert.equal(deadlineLabel(null,date),'기한 미정');
});
test('예시와 실제 데이터 구분 / 직무 점수는 다른 항목과 분리',()=>{
 const list=demoItems(date);
 assert.ok(list.every(x=>x.isDemo&&x.sourceUrl===null));
 assert.equal(score(list[0]).points,35);
 assert.throws(()=>normalizeOpportunities(list),/출처/);
});
test('검색, 분야, 마감 필터, 정렬',()=>{
 const list=demoItems(date);
 assert.equal(filterItems(list,{kind:'job'},undefined,date).length,4);
 assert.equal(filterItems(list,{kind:'contest',query:'창업'},undefined,date).length,1);
 assert.equal(filterItems(list,{track:'공공기관'},undefined,date).length,2);
 assert.equal(filterItems(list,{sort:'deadline'},undefined,date)[0].id,'demo-1');
 const closed={...list[0],deadline:'2026-12-19'};
 assert.equal(filterItems([closed],{},undefined,date).length,0);
 assert.equal(filterItems([closed],{includeClosed:true},undefined,date).length,1);
});
test('입력 검증 및 데이터 안전성',()=>{
 assert.equal(normalizeOpportunities([fixture])[0].id,'test-1');
 assert.throws(()=>normalizeOpportunities([fixture,fixture]),/중복/);
 assert.throws(()=>normalizeOpportunities([{...fixture,id:'__proto__'}]),/ID/);
 assert.throws(()=>normalizeOpportunities([{...fixture,deadline:'2026-02-30'}]),/마감일/);
 assert.throws(()=>normalizeOpportunities([{...fixture,verifiedAt:null}]),/확인일/);
 assert.equal(safeURL('javascript:alert(1)'),null);
 assert.equal(safeURL('https://user:pass@example.com'),null);
 assert.equal(validDate('2026-02-29'),false);
});
test('브라우저 저장: 데모와 실제 기록 분리 및 손상 복구',()=>{
 let value=null;
 const storage={getItem:()=>value,setItem:(_,v)=>value=v};
 const current=readState(storage);
 current.tracking.demo['demo-1']={status:'관심',title:'예시',organization:'가상',deadline:null};
 assert.equal(saveState(current,storage),true);
 const restored=readState(storage);
 assert.equal(restored.tracking.demo['demo-1'].status,'관심');
 assert.deepEqual(restored.tracking.live,{});
 value='not-json';assert.equal(readState(storage).mode,'demo');
 assert.equal(saveState(current,{setItem:()=>{throw Error('blocked')}}),false);
});

test('메뉴 이름과 순서 개편 시 기존 경로 보존',()=>{assert.deepEqual(VIEWS.map(([route,label])=>[route,label]),[["overview","대시보드"],["calendar","달력"],["applications","지원서"],["experience","경험 정리"],["jobs","사기업"],["careers","공기업"],["rolling","상시모집"],["contests","공모전"],["programs","창업"],["tasks","할일"],["projects","프로젝트"],["settings","설정"],["sources","수집출처"],["content","SNS 콘텐츠"]]);});

