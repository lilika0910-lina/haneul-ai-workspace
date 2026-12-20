import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,copyFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {admitted,collect} from '../scripts/collect.mjs';
const x={reason:'매칭',summary:'요약',tip:'준비',portfolio:'산출물',zeroExperience:true,sourceId:'job-alio',category:'entry',title:'테스트 신입',organization:'가상',location:'전국',track:'기획',deadline:'2099-01-01',sourceUrl:'https://example.org/post',eligibility:'신입',closingEvidence:'2099-01-01'};
test('GPT fields, zero experience and deadline gate',()=>{
  const check=patch=>admitted({...x,...patch},[{id:x.sourceId,kinds:['entry']}],'2026-12-20');
  assert.equal(check({deadline:'2026-12-20'}).reason,'매칭');
  for(const patch of [{deadline:'2026-12-19'},{zeroExperience:false},{sourceUrl:'file:///test'},{reason:''}])assert.equal(check(patch),null);
});
test('subscription CLI doubles: deduplicate and preserve on failure',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'collector-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  await mkdir(join(dir,'data'));
  await copyFile('data/sources.json',join(dir,'data/sources.json'));
  let fail=false;
  const run=async(name,args)=>{
    assert.equal(name,'codex');
    return {code:fail?1:0,stderr:'',stdout:args[0]==='login'?'Logged in using ChatGPT':JSON.stringify({items:[x,x]})};
  };
  await collect(dir,run);
  const file=join(dir,'.agent-local/collection/approved.json');
  const before=await readFile(file,'utf8');
  assert.equal(JSON.parse(before).items.length,1);
  fail=true;
  await assert.rejects(collect(dir,run));
  assert.equal(await readFile(file,'utf8'),before);
});
