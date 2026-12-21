import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,copyFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {admitted,collect} from '../scripts/collect.mjs';
const x={reason:'매칭',summary:'요약',tip:'준비',portfolio:'산출물',zeroExperience:true,sourceId:'job-alio',category:'entry',title:'테스트 신입',organization:'가상',location:'전국',track:'기획',deadline:'2099-01-01',sourceUrl:'https://example.org/post',eligibility:'신입',closingEvidence:'2099-01-01'};
test('collector keeps opportunities independently of personal preferences',()=>{
  const check=patch=>admitted({...x,...patch},[{id:x.sourceId,kinds:['entry']}],'2026-12-20');
  assert.equal(check({deadline:'2026-12-20'}).zeroExperience,true);
  assert.equal(check({zeroExperience:false,reason:''}).zeroExperience,false);
  for(const patch of [{deadline:'2026-12-19'},{summary:''},{sourceUrl:'file:///test'},{closingEvidence:''}])assert.equal(check(patch),null);
});
test('subscription CLI doubles: deduplicate and preserve on failure',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'collector-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  await mkdir(join(dir,'data'));
  await copyFile('data/sources.json',join(dir,'data/sources.json'));
  let fail=false;
  await mkdir(join(dir,'private'));
  await import('node:fs/promises').then(m=>m.writeFile(join(dir,'private/match-profile.txt'),'PRIVATE_MATCH_TEST_SENTINEL'));
  const run=async(name,args,opts)=>{
    if(args[0]==='exec')assert.doesNotMatch(opts.input,/PRIVATE_MATCH_TEST_SENTINEL/);
    assert.equal(name,'codex');
    return {code:fail?1:0,stderr:'',stdout:args[0]==='login'?'Logged in using ChatGPT':JSON.stringify({items:[x,...Array.from({length:9},(_,i)=>({...x,sourceUrl:x.sourceUrl+i})),x]})};
  };
  await collect(dir,run);
  const file=join(dir,'.agent-local/collection/approved.json');
  const before=await readFile(file,'utf8');
  assert.equal(JSON.parse(before).items.length,10);
  fail=true;
  await assert.rejects(collect(dir,run));
  assert.equal(await readFile(file,'utf8'),before);
});

import {slot} from '../scripts/daily.mjs';
test('한국 시간 8/12/15/18시 갱신 경계',()=>{
  for(const [time,expected] of [['07:59','initial'],['08:00','8'],['11:59','8'],['12:00','12'],['15:00','15'],['18:00','18'],['23:59','18']]){
    assert.equal(slot(new Date('2026-12-20T'+time+':00+09:00')),'2026-12-20-'+expected);
  }
});
