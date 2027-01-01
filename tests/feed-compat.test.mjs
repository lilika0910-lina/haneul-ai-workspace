import test from 'node:test';
import assert from 'node:assert/strict';
import {mapOpportunityCompat,normalizeFeedOpportunities,normalizeOpportunities} from '../src/model.js';
import {readCloudPayload} from '../scripts/cloud-feed.mjs';
import {makeHandler} from '../api/workspace.mjs';

const canonical={id:'canonical-1',kind:'job',organization:'기존기관',title:'기존 스키마 공고',location:'서울',track:'데이터',deadline:'2099-01-01',tags:['인턴'],sourceUrl:'https://example.com/job/canonical',verifiedAt:'2026-12-31'};
// Pickle 인턴 대시보드(internships.json) 형태의 익명 테스트 픽스처 (example.com만 사용)
const internship={
 id:'lk:371466',title:'데이터 분석 인턴',company:'가상컴퍼니',employment:'체험형 인턴',job_cat:'데이터분석',tags:['인턴','데이터'],
 deadline:'2099-05-01',deadline_time:'18:00',deadline_note:'5/1 18시 마감',region:'서울',location:'서울 강남구',duration:'3개월',pay:'월 250만원',work_time:'주 5일',
 duties:'데이터 대시보드 구축',requirements:'통계 전공',preferred:'SQL 우대',education:'4년제 재학생',apply_method:'홈페이지 지원',
 apply_url:'https://example.com/apply/1',detail_url:'https://example.com/job/1',score:82,
 score_break:{job:30,skill:20,portfolio:15,burden:10,benefit:7},summary:'데이터 대시보드 인턴',match:'Python 역량 활용',reason:'데이터 직무 적합',
 portfolio:'대시보드 결과물',prep:'SQL 복습',verified_at:'2026-12-31',source:'linkareer',
 mail_result:{status:'서류 합격',subject:'서류 심사 결과',received_at:'2027-01-01T05:00:00Z',summary:'면접 안내'}
};

test('internships.json 형태를 기존 opportunities.json 스키마로 호환 매핑하고 id를 보존한다',()=>{
 const [item]=normalizeFeedOpportunities([internship]);
 assert.equal(item.id,'lk:371466'); // 기존 id 그대로
 assert.equal(item.kind,'job');
 assert.equal(item.category,'intern');
 assert.equal(item.organization,'가상컴퍼니');
 assert.equal(item.title,'데이터 분석 인턴');
 assert.equal(item.location,'서울 강남구');
 assert.equal(item.track,'데이터분석');
 assert.equal(item.deadline,'2099-05-01');
 assert.equal(item.closeTime,'18:00');
 assert.equal(item.sourceUrl,'https://example.com/job/1');
 assert.equal(item.applyUrl,'https://example.com/apply/1');
 assert.equal(item.verifiedAt,'2026-12-31');
 assert.equal(item.summary,'데이터 대시보드 인턴');
 assert.equal(item.eligibility,'통계 전공');
 assert.equal(item.preferred,'SQL 우대');
 assert.equal(item.education,'4년제 재학생');
 assert.match(item.benefits,/월 250만원/);
 assert.equal(item.closingEvidence,'5/1 18시 마감');
 assert.equal(item.submission,'홈페이지 지원');
 assert.equal(item.score,82);
 assert.deepEqual(item.scoreBreak,{job:30,skill:20,portfolio:15,burden:10,benefit:7});
 assert.equal(item.mailResult.status,'서류 합격');
 assert.equal(item.mailResult.subject,'서류 심사 결과');
 assert.equal(item.mailResult.receivedAt,'2027-01-01T05:00:00Z');
 assert.equal(item.matchNote,'Python 역량 활용');
 assert.equal(item.reason,'데이터 직무 적합');
 assert.equal(item.portfolio,'대시보드 결과물');
 assert.equal(item.prep,'SQL 복습');
 // 공개 스키마에 외부 원본 키(company/job_cat 등)는 남기지 않는다
 for(const key of ['company','job_cat','deadline_time','score_break','mail_result','verified_at','detail_url','apply_url'])assert.equal(key in item,false);
});

test('기존 opportunities.json 스키마는 100% 그대로 유지된다',()=>{
 assert.equal(mapOpportunityCompat(canonical),canonical);
 const normalized=normalizeFeedOpportunities([canonical])[0];
 assert.deepEqual(normalized,normalizeOpportunities([canonical])[0]);
 assert.equal(normalized.organization,'기존기관');
 assert.equal('scoreBreak' in normalized,false);
});

test('중복 id는 먼저 나온 항목만 남기고 서로 다른 id는 유지한다',()=>{
 const duplicate={...internship,title:'중복 두 번째',detail_url:'https://example.com/job/duplicate'};
 const other={...internship,id:'lk:371467',detail_url:'https://example.com/job/2',apply_url:'https://example.com/apply/2',mail_result:undefined};
 const items=normalizeFeedOpportunities([internship,duplicate,other,canonical]);
 assert.deepEqual(items.map(x=>x.id),['canonical-1','lk:371466','lk:371467']);
 assert.equal(items.find(x=>x.id==='lk:371466').title,'데이터 분석 인턴');
 assert.equal(items.find(x=>x.id==='lk:371467').mailResult,undefined);
});

test('잘못된 외부 항목은 조용히 통과시키지 않는다',()=>{
 assert.throws(()=>normalizeFeedOpportunities([{...internship,detail_url:'http://example.com/job/1'}]));
 assert.throws(()=>normalizeFeedOpportunities([{...internship,verified_at:'not-a-date'}]));
 assert.throws(()=>normalizeFeedOpportunities([{...internship,id:'__proto__'}]));
 assert.throws(()=>normalizeFeedOpportunities([{...internship,deadline:'2099-02-30'}]));
 // 기존 스키마의 잘못된 항목도 기존처럼 엄격하게 거부
 assert.throws(()=>normalizeFeedOpportunities([{...canonical,sourceUrl:'http://example.com/'}]));
});

test('클라우드 피드 읽기와 공개 피드 핸들러가 같은 호환 매핑을 사용한다',async()=>{
 const text=JSON.stringify({schemaVersion:1,updatedAt:'2027-01-01T00:00:00Z',items:[internship,canonical]});
 const parsed=readCloudPayload(text);
 assert.deepEqual(parsed.items.map(x=>x.id),['canonical-1','lk:371466']);
 assert.equal(parsed.items.find(x=>x.id==='lk:371466').organization,'가상컴퍼니');

 const env={OPEN_PUBLIC_FEED:'1',GITHUB_FEED_TOKEN:'test-public-fixture'};
 const handler=makeHandler({env,fetcher:async()=>Response.json({schemaVersion:1,updatedAt:'2027-01-01',items:[internship,internship,canonical]})});
 const response=await handler(new Request('https://workspace.example/data/opportunities.json'));
 assert.equal(response.status,200);
 const payload=await response.json();
 assert.deepEqual(payload.items.map(x=>x.id),['canonical-1','lk:371466']);
 const item=payload.items.find(x=>x.id==='lk:371466');
 assert.equal(item.organization,'가상컴퍼니');
 assert.equal(item.closeTime,'18:00');
 assert.deepEqual(item.scoreBreak,{job:30,skill:20,portfolio:15,burden:10,benefit:7});
 assert.equal(item.mailResult.status,'서류 합격');
 for(const key of ['company','job_cat','score_break','mail_result','verified_at','detail_url'])assert.equal(key in item,false);
});
