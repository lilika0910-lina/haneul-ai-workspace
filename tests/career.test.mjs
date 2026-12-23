import test from 'node:test';
import assert from 'node:assert/strict';
import {employerSectors,workplaceRegions,regionalTalent,careerMatches,defaultCareerFilters,normalizeCareerFields} from '../src/career.js';
import {normalizeOpportunities,VIEWS} from '../src/model.js';
const row=(o={})=>({id:'fixture-1',kind:'job',category:'intern',title:'일반 청년인턴',organization:'한국전기안전공사',location:'전북 전주',track:'행정',deadline:'2099-01-01',verifiedAt:'2026-12-23',sourceUrl:'https://job.alio.go.kr/recruitview.do?idx=1',tags:['인턴'],...o});
const f=(o={})=>({...defaultCareerFilters(),...o});
test('sector identifies official ALIO and named banks without confusing financial job keywords',()=>{
 assert.deepEqual(employerSectors(row()),['public']);
 assert.deepEqual(employerSectors(row({organization:'광주은행',sourceUrl:'https://example.org'})),['bank']);
 assert.deepEqual(employerSectors(row({organization:'IBK기업은행',sourceUrl:'https://example.org'})).sort(),['bank','public']);
 assert.deepEqual(employerSectors(row({organization:'한국교직원공제회',sourceUrl:'https://example.org'})),['finance']);
 assert.deepEqual(employerSectors(row({organization:'민간 클라우드 기업',title:'금융 사업기획 인턴',sourceUrl:'https://example.org'})),[]);
 assert.deepEqual(employerSectors(row({kind:'contest'})),[]);
});
test('work location never implies a regional-talent advantage',()=>{
 const x=row();
 assert.deepEqual(workplaceRegions(x),['jeonbuk']);
 assert.equal(careerMatches(x,f({workRegion:'jeonbuk'})),true);
 assert.equal(careerMatches(x,f({talentScope:'jeonbuk'})),false);
 assert.deepEqual(workplaceRegions(row({location:'경기도 광주시'})),[]);
 assert.deepEqual(workplaceRegions(row({location:'서울·전주·광주'})),['jeonbuk','jeonnam']);
 assert.equal(careerMatches(row({location:'전국'}),f({workRegion:'jeonbuk'})),false);
});
test('regional scope and recruitment mechanism must match the same verified evidence row',()=>{
 const x=row({regionalTalent:[{scope:'jeonbuk',mechanism:'quota',evidence:'공고 3쪽 전북대학 졸업 대상 목표 30%'},{scope:'noncapital',mechanism:'bonus',evidence:'공고 4쪽 비수도권 가점 3점'}]});
 assert.equal(careerMatches(x,f({talentScope:'jeonbuk',mechanism:'quota'})),true);
 assert.equal(careerMatches(x,f({talentScope:'jeonbuk',mechanism:'bonus'})),false);
 assert.equal(careerMatches(x,f({talentScope:'noncapital',mechanism:'bonus'})),true);
 assert.equal(careerMatches(x,f({talentScope:'honam'})),false);
 assert.equal(careerMatches(x,f({talentScope:'target'})),true);
 assert.deepEqual(normalizeOpportunities([x])[0].regionalTalent,x.regionalTalent);
});
test('legacy vague preference and malformed data remain unconfirmed',()=>{
 const x=row({preferred:'지역인재 우대',regionalTalent:[{scope:'jeonbuk',mechanism:'quota'}]});
 assert.deepEqual(regionalTalent(x),[{scope:'unknown',mechanism:'mentioned',evidence:'지역인재 우대'}]);
 assert.equal(careerMatches(x,f({talentScope:'jeonbuk'})),false);
 assert.equal(careerMatches(x,f({talentScope:'unknown'})),true);
 assert.deepEqual(normalizeCareerFields({regionalTalent:[{scope:'jeonbuk',mechanism:'mentioned',evidence:'언급'}]}).regionalTalent,[{scope:'unknown',mechanism:'mentioned',evidence:'언급'}]);
});
test('pending candidates never pass work location or talent filters',()=>{
 const x=row({regionalTalent:[{scope:'jeonbuk',mechanism:'quota',evidence:'공고'}]});
 assert.equal(careerMatches(x,f({sector:'public'}),{pending:true}),true);
 assert.equal(careerMatches(x,f({workRegion:'jeonbuk'}),{pending:true}),false);
 assert.equal(careerMatches(x,f({talentScope:'jeonbuk'}),{pending:true}),false);
 assert.equal(careerMatches(x,f({jobType:'entry'}),{pending:true}),false);
 assert.equal(VIEWS.some(x=>x[0]==='careers'),true);
});
