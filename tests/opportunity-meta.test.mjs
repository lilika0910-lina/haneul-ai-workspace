import test from 'node:test';
import assert from 'node:assert/strict';
import {dateISO,addDays,daysLeft,ddayLabel,deadlineLabel,isUrgent,ddayTone,computeOpportunityMeta,sortOpportunities,computeCounts,filterItems,ACTIVE_STATUSES} from '../src/model.js';

const today='2027-01-01';
const base={id:'m-base',kind:'job',organization:'테스트기관',title:'데이터 분석 인턴',location:'서울',track:'데이터',tags:['데이터','인턴'],sourceUrl:'https://example.com/job/base',verifiedAt:'2026-12-30',summary:'데이터 대시보드 구축'};
const make=(id,days,extra={})=>({...base,id,deadline:days===null?null:addDays(today,days),sourceUrl:'https://example.com/job/'+id,...extra});
const profile={keywords:['데이터'],regions:['서울'],skills:['Python'],portfolioTopics:['대시보드'],types:[]};

test('D-day 경계: D-0, D-7, D-8과 긴급도(≤7일)',()=>{
 assert.equal(daysLeft(addDays(today,0),today),0);
 assert.equal(daysLeft(addDays(today,7),today),7);
 assert.equal(daysLeft(addDays(today,8),today),8);
 assert.equal(ddayLabel(addDays(today,0),today),'D-DAY');
 assert.equal(ddayLabel(addDays(today,7),today),'D-7');
 assert.equal(ddayLabel(addDays(today,-1),today),'마감');
 assert.equal(deadlineLabel(addDays(today,2),today),ddayLabel(addDays(today,2),today));
 for(const [days,expected] of [[0,true],[7,true],[8,false],[-1,false]])assert.equal(isUrgent(addDays(today,days),today),expected);
 assert.equal(isUrgent(null,today),false);
});

test('D-day 색: D-3 빨강 / D-7 파랑 / 이후 기본 / 지남',()=>{
 assert.equal(ddayTone(addDays(today,0),today),'hot');
 assert.equal(ddayTone(addDays(today,3),today),'hot');
 assert.equal(ddayTone(addDays(today,4),today),'soon');
 assert.equal(ddayTone(addDays(today,7),today),'soon');
 assert.equal(ddayTone(addDays(today,8),today),'later');
 assert.equal(ddayTone(addDays(today,-1),today),'closed');
 assert.equal(ddayTone(null,today),'none');
});

test('computeOpportunityMeta는 D-day·긴급도·색·활성 여부·적합도를 함께 계산한다',()=>{
 const hot=computeOpportunityMeta(make('hot',2),{today,profile});
 assert.equal(hot.id,'hot');
 assert.equal(hot.meta.daysLeft,2);
 assert.equal(hot.meta.ddayLabel,'D-2');
 assert.equal(hot.meta.urgent,true);
 assert.equal(hot.meta.tone,'hot');
 assert.equal(hot.meta.active,true);
 assert.ok(hot.meta.fit.points>0);
 const closed=computeOpportunityMeta(make('closed',-1),{today,profile});
 assert.equal(closed.meta.closed,true);
 assert.equal(closed.meta.active,false);
 assert.equal(closed.meta.urgent,false);
 const rolling=computeOpportunityMeta({...base,id:'rolling',kind:'job',rolling:true,deadline:null,verifiedAt:today},{today,profile});
 assert.equal(rolling.meta.ddayLabel,'채용 시 마감');
 assert.equal(rolling.meta.tone,'rolling');
 assert.equal(rolling.meta.urgent,false);
 assert.equal(rolling.meta.daysLeft,null);
});

test('기본 정렬: 적합도↓ → 마감↑ → id↑ (동률 시 id)',()=>{
 const high={eligibility:'Python 사용 가능'}; // 역량 가점으로 적합도가 더 높음
 const lowLate=make('a-low',20);
 const highLate=make('b-high',10,high);
 const highEarly=make('c-high',3,high);
 const tieB=make('d-high',3,high);
 const tieA=make('e-high',3,high);
 // 일부러 뒤섞어 전달하고 원본 배열이 바뀌지 않는지 확인한다.
 const source=[lowLate,highLate,tieB,highEarly,tieA];
 const ordered=sortOpportunities(source,{profile,today});
 assert.deepEqual(ordered.map(x=>x.id),['c-high','d-high','e-high','b-high','a-low']);
 assert.deepEqual(source.map(x=>x.id),['a-low','b-high','d-high','c-high','e-high']);
 // 'deadline' 정렬은 마감 오름차순, 같은 마감끼리는 적합도·id 기준
 assert.deepEqual(sortOpportunities(source,{sort:'deadline',profile,today}).map(x=>x.id),['c-high','d-high','e-high','b-high','a-low']);
});

test('computeCounts: 마감 지난 공고는 삭제하지 않고 활성 집계에서 제외',()=>{
 const items=[make('d0',0),make('d7',7),make('d8',8),make('closed',-2),{...make('mail',10),mailResult:{status:'서류 합격',subject:'결과 안내',receivedAt:'2027-01-01',summary:'면접 안내'}},{...base,id:'rolling',rolling:true,deadline:null,verifiedAt:today}];
 const tracking={'a':{status:'지원 완료'},'b':{status:'면접'},'c':{status:'관심'},'d':{status:'종료'}};
 const counts=computeCounts(items,{today,tracking});
 assert.equal(counts.total,5); // closed 제외, 상시 포함
 assert.equal(counts.closed,1);
 assert.equal(counts.urgent,2); // D-0, D-7 (D-8 제외)
 assert.equal(counts.dueToday,1);
 assert.equal(counts.rolling,1);
 assert.equal(counts.nearest,addDays(today,0));
 assert.equal(counts.applied,3); // 지원 완료·면접·종료
 assert.equal(counts.results,1);
 assert.deepEqual(ACTIVE_STATUSES,['지원 완료','면접','종료']);
 assert.equal(items.length,6); // 원본 유지
});

test('filterItems도 같은 정렬·마감 제외 규칙을 쓰고, 마감 포함 보기는 유지한다',()=>{
 const closed=make('closed',-1);
 const later=make('later',20);
 const soon=make('soon',2);
 const sorted=filterItems([closed,later,soon],{},profile,today);
 assert.deepEqual(sorted.map(x=>x.id),['soon','later']);
 assert.ok(sorted[0].deadline<sorted[1].deadline);
 assert.deepEqual(filterItems([closed,later,soon],{includeClosed:true},profile,today).map(x=>x.id).sort(),['closed','later','soon']);
 assert.equal(dateISO()!==undefined,true);
});
