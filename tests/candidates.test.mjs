import test from 'node:test';
import assert from 'node:assert/strict';
import {candidateRef,normalizeCandidates} from '../src/candidates.js';
import {parseList} from '../scripts/bulk-candidates.mjs';
import {makeHandler} from '../api/workspace.mjs';

const today='2030-12-21';
const pending={sourceUrl:'https://linkareer.com/activity/123?utm_source=test',title:'데이터 분석 인턴',organization:'공공기관',kind:'job',lastSeen:today,deadline:'2030-12-24'};
const same={...pending,id:'live-1',track:'데이터분석',location:'서울',tags:[],verifiedAt:today};
test('candidate URLs canonicalize and only accept approved detail URLs',()=>{
  assert.equal(candidateRef(pending.sourceUrl).sourceUrl,'https://linkareer.com/activity/123');
  assert.equal(candidateRef('https://www.k-startup.go.kr/web/contents/bizpbanc-ongoing.do?schM=view&pbancSn=123').id,'kstartup-123');
  assert.equal(candidateRef('https://linkareer.com.evil.test/activity/123'),null);
  assert.equal(candidateRef('https://linkareer.com@evil.test/activity/123'),null);
  assert.equal(candidateRef('https://linkareer.com/list/intern'),null);
});
test('candidates stay unverified, deduplicate and hide expired/target-restricted listings',()=>{
  const rows=[pending,pending,{...pending,sourceUrl:'https://linkareer.com/activity/124',title:'(장애인) 채용'},{...pending,sourceUrl:'https://linkareer.com/activity/125',title:'행정 채용 (장애인 제한채용)'},{...pending,sourceUrl:'https://linkareer.com/activity/126',title:'인턴 (장애인 가점)'},{...pending,sourceUrl:'https://linkareer.com/activity/127',title:'마감됨',deadline:'2030-12-20'},{...pending,sourceUrl:'https://linkareer.com/activity/128',title:'오래된 공고',lastSeen:'2030-12-06'}];
  assert.deepEqual(normalizeCandidates(rows,[],today).map(x=>x.id),['linkareer-123','linkareer-126']);
  assert.equal(normalizeCandidates(rows,[same],today).length,1);
});
test('Linkareer parser only uses requested open listing nodes, not ad entries',()=>{
  const items={'ROOT_QUERY':{'activities({"filterBy":{"status":"OPEN"},"pagination":{"page":2,"pageSize":20}})':{nodes:[{__ref:'Activity:123'}]}},'Activity:123':{title:pending.title,organizationName:pending.organization,id:'123',jobTypes:['INTERN'],recruitCloseAt:1924310000000,recruitType:'ASAP'},'Activity:124':{title:'하단 광고',id:'124',jobTypes:['INTERN']}};
  const html='<script id="__NEXT_DATA__">'+JSON.stringify({props:{pageProps:{__APOLLO_STATE__:items}}})+'</script>';
  const rows=parseList('linkareer-intern',html,2);
  assert.equal(rows.length,1);
  assert.equal(rows[0].deadline,null);
  assert.equal(parseList('linkareer-intern',html,1).length,0);
});
test('candidate fields cannot change verified items or appear in private tracking',async()=>{
  const realToday=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const fresh={...pending,lastSeen:realToday,deadline:null,email:'private@example.com',score:99};
  const handler=makeHandler({env:{OPEN_PUBLIC_FEED:'1',WORKSPACE_PASSWORD:'a sufficiently long password',GITHUB_FEED_TOKEN:'fake'},fetcher:async()=>Response.json({schemaVersion:1,items:[{...same,sourceUrl:'https://example.com/verified',organization:'다른 기관'}],candidates:[fresh]})});
  const resp=await handler(new Request('https://example.com/data/opportunities.json'));
  const payload=await resp.json();
  assert.equal(payload.items.length,1);
  assert.equal(payload.candidates.length,1);
  assert.equal(payload.candidates[0].email,undefined);
  assert.equal(payload.candidates[0].score,undefined);
  assert.equal((await handler(new Request('https://example.com/api/workspace?resource=tracking'))).status,401);
});
