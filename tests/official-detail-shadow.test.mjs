import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {extractCandidateEvidence,parseJobPostings,runShadowBatch} from '../scripts/official-detail-shadow.mjs';

const now=new Date('2026-12-24T00:30:00+09:00');
const url='https://careers.example.com/job/abc?annoId=7';
const candidate={id:'linkareer-123',kind:'job',title:'[예시 회사] AI 서비스 기획 인턴 채용',organization:'예시 회사(주)',deadline:'2027-01-03'};
const source={candidateId:candidate.id,url,publicAccessConfirmed:true,confirmedDate:'2026-12-24'};
const posting={'@type':'JobPosting',title:'AI 서비스 기획 인턴',hiringOrganization:{name:'주식회사 예시회사'},
  datePosted:'2026-12-20',validThrough:'2027-01-03T14:30:00Z',qualifications:'대학 재학생 지원 가능',
  description:'DO_NOT_COPY_RAW_DESCRIPTION',employmentType:'INTERN',url};
const wrap=job=>'<script data-id="foo" type="application/ld+json">'+JSON.stringify(job)+'</script>';
const snap=(job=posting,extra={})=>({candidateId:candidate.id,url,publicAccessConfirmed:true,observedAt:now.toISOString(),html:wrap(job),discoveryMs:100,fetchMs:200,...extra});
const extract=(job=posting,extra={})=>extractCandidateEvidence(candidate,source,snap(job,extra),{now});
test('strict employer/role match, KST conversion, no raw copy or auto verification',()=>{
 const r=extract({'@graph':[posting]});
 assert.equal(r.metadataComplete,true);assert.equal(r.identityMatched,true);assert.equal(r.reviewRequired,true);
 assert.equal(r.status,'metadata_complete_review');assert.equal(r.fields.deadline.date,'2027-01-03');
 assert.deepEqual(r.fields.qualificationFields,['qualifications']);
 assert.ok(!JSON.stringify(r).includes('DO_NOT_COPY_RAW_DESCRIPTION'));
 assert.ok(!JSON.stringify(r).includes('대학 재학생 지원 가능'));
});
test('no structured type, malformed JSON and too large HTML are marked for review; scripts not run',()=>{
 assert.equal(parseJobPostings('<script>globalThis.BAD=1;</script>').nodes.length,0);
 assert.equal(globalThis.BAD,undefined);
 assert.equal(parseJobPostings('<script type="application/ld+json">{</script>').parseErrors,1);
 assert.equal(extract(posting,{html:'a'.repeat(2_000_001)}).reasons[0],'invalid_or_oversized_html');
 assert.ok(extract(posting,{html:'<h1>채용</h1>'}).reasons.includes('jobposting_not_found'));
});
test('official map is mandatory, no self-attested snapshot or guessed destination, invalid source rejected',()=>{
 assert.ok(extractCandidateEvidence(candidate,null,snap(),{now}).reasons.includes('official_source_confirmation_missing'));
 assert.ok(extractCandidateEvidence(candidate,{...source,url:'https://careers.example.com/job?token=foo'},snap(),{now}).reasons.includes('official_source_unsafe_url'));
 assert.ok(extract(posting,{url:'https://careers.example.com/job/other'}).reasons.includes('snapshot_source_unconfirmed_or_mismatch'));
 assert.ok(extract(posting,{publicAccessConfirmed:false}).reasons.includes('snapshot_source_unconfirmed_or_mismatch'));
 assert.ok(extract({...posting,url:'https://careers.example.com/job/other'}).reasons.includes('posting_url_mismatch'));
});
test('no fuzzy title auto-accept, company mismatch, multiple listings and conflicting deadlines',()=>{
 assert.ok(extract({...posting,title:'AI 서비스 기획 경력직'}).reasons.includes('title_or_organization_mismatch'));
 assert.ok(extract({...posting,title:'AI 서비스 기획 인턴 [장애인 제한]'}).reasons.includes('title_or_organization_mismatch'));
 assert.ok(extract({...posting,hiringOrganization:{name:'예시회사2'}}).reasons.includes('title_or_organization_mismatch'));
 assert.ok(extract([posting,posting]).reasons.includes('ambiguous_identity'));
 assert.ok(extract({...posting,validThrough:'2027-01-02'}).reasons.includes('candidate_deadline_conflict'));
});
test('no inferred dates/qualification or inferred open status',()=>{
 assert.ok(extract({...posting,datePosted:'2026-02-30'}).reasons.includes('posting_date_missing_or_invalid'));
 assert.ok(extract({...posting,validThrough:'2027-01-03T15:00:00'}).reasons.includes('deadline_missing_or_rolling'));
 assert.ok(extract({...posting,validThrough:undefined}).reasons.includes('deadline_missing_or_rolling'));
 assert.ok(extract({...posting,qualifications:undefined,skills:'Excel'}).reasons.includes('structured_qualification_missing'));
 assert.ok(extract({...posting,validThrough:'2026-12-24'}).reasons.includes('same_day_deadline_time_unknown'));
 assert.ok(extract({...posting,validThrough:'2026-12-23T00:00:00Z'}).reasons.includes('deadline_past'));
 assert.ok(extract({...posting,datePosted:'2026-12-25'}).reasons.includes('future_posting_date'));
 assert.ok(extract(posting,{observedAt:'2026-12-22T00:00:00Z'}).reasons.includes('snapshot_not_from_current_kst_date'));
});
test('operator-confirmed title/organization aliases, not guessed aliases',()=>{
 let changed={...posting,title:'AI Product Manager Intern',hiringOrganization:{name:'Example Co'}};
 const s={...source,titleAliases:['AI Product Manager Intern'],organizationAliases:['Example Co']};
 assert.equal(extractCandidateEvidence(candidate,s,snap(changed),{now}).metadataComplete,true);
 assert.equal(extract(changed).metadataComplete,false);
});
test('benchmark denominators include unmapped candidates and missing timing is not zero',()=>{
 const input={candidates:[candidate,{...candidate,id:'unmapped'}],officialSources:[source],snapshots:[snap()]};
 const r=runShadowBatch(input,{now});
 assert.equal(r.total,2);assert.equal(r.metadataComplete,1);assert.equal(r.metadataCompleteRate,0.5);
 assert.equal(r.manualReviewRequired,2);assert.equal(r.upstreamTiming.measuredCandidates,1);
 assert.equal(r.rows[1].perCandidateStageMs,null);
 assert.ok(r.upstreamTiming.meanStageMs>=300);
 assert.throws(()=>runShadowBatch({...input,officialSources:[source,source]},{now}),/duplicate/);
});
test('actual CLI stdout is a read-only report, not published opportunities',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'job-shadow-test-')),file=join(dir,'input.json');
 try {
  const actual=new Date();
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(actual);
  await writeFile(file,JSON.stringify({candidates:[candidate],officialSources:[{...source,confirmedDate:today}],snapshots:[snap(posting,{observedAt:actual.toISOString()})]}));
  const child=spawnSync(process.execPath,['scripts/official-detail-shadow.mjs','--input',file],{cwd:new URL('..',import.meta.url),encoding:'utf8'});
  assert.equal(child.status,0,child.stderr);
  const r=JSON.parse(child.stdout);
  assert.equal(r.total,1);assert.equal(r.mode,'shadow_review_only');assert.equal(r.manualReviewRequired,1);
  assert.equal(r.rows[0].reviewRequired,true);assert.equal(r.items,undefined);assert.equal(r.opportunities,undefined);
 }finally{await rm(dir,{recursive:true,force:true});}
});
