import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {runPipeline,validateReview} from '../scripts/agents/pipeline.mjs';
import {validateChangedPaths,validateFileContents,validateDiff,isExpectedRemote,validatePR} from '../scripts/agents/guards.mjs';
import {assertSubscriptionEnv,agentEnv,command,verifySubscriptions,ensureSuccess} from '../scripts/agents/process.mjs';
import {createStatus,lockRun,readLatest} from '../scripts/agents/status.mjs';
import {prepareAdapter} from '../scripts/agents/adapter.mjs';

const PLAN={summary:'계획',steps:['개발'],acceptance:['테스트'],risks:[]};
const APPROVE={verdict:'APPROVE',summary:'승인',findings:[]};
const CHANGE={verdict:'CHANGES_REQUESTED',summary:'수정 요청',findings:[{severity:'high',file:'src/app.js',issue:'결함',fix:'수정'}]};
function fake({reviews=[CHANGE,APPROVE],failTest=false}={}){
  const calls=[];
  const adapter={
    plan:async()=>{calls.push('plan');return PLAN;},
    implement:async()=>{calls.push('implement');},
    review:async({round})=>{calls.push('review');return reviews[round]||CHANGE;},
    revise:async()=>{calls.push('revise');},
    test:async()=>{calls.push('test');if(failTest)throw Error('test failed');},
    publish:async()=>{calls.push('publish');return 'mock-pr';}
  };
  return {adapter,calls};
}
test('검수 후 수정, 재검수, 테스트, PR 순서',async()=>{
  const {adapter,calls}=fake();const status=[];
  const result=await runPipeline({task:'요청',adapter,publish:true,onStep:s=>status.push(s)});
  assert.deepEqual(calls,['plan','implement','review','revise','review','test','publish']);
  assert.equal(result.pr,'mock-pr');
  assert.equal(status.at(-1).status,'done');
});
test('승인 시 불필요한 수정 생략 / 로컬 모드에서 publish 차단',async()=>{
  const {adapter,calls}=fake({reviews:[APPROVE]});
  const result=await runPipeline({task:'요청',adapter,publish:false});
  assert.equal(result.status,'validated');
  assert.deepEqual(calls,['plan','implement','review','test']);
});
test('검수 한도·실패한 테스트·잘못된 검수 응답은 PR 이전에 중단',async()=>{
  for(const cfg of [{reviews:[CHANGE,CHANGE]},{reviews:[APPROVE],failTest:true},{reviews:[{verdict:'APPROVE',summary:'오류',findings:CHANGE.findings}]}]){
    const {adapter,calls}=fake(cfg);
    await assert.rejects(runPipeline({task:'요청',adapter,maxRevisions:1,publish:true}));
    assert.ok(!calls.includes('publish'));
  }
  assert.throws(()=>validateReview({verdict:'CHANGES_REQUESTED',summary:'오류',findings:[]}));
});
test('파일과 diff 제한 및 URL 검증',async()=>{
  assert.deepEqual(validateChangedPaths(['src/app.js','tests/new.test.mjs']),['src/app.js','tests/new.test.mjs']);
  for(const p of ['package.json','.env','src/.env','src/private/a.json','src/foo*bar.js','scripts/agents.mjs','src/link.exe'])assert.throws(()=>validateChangedPaths([p]));
  assert.throws(()=>validateDiff(''));
  assert.throws(()=>validateDiff('x'.repeat(120001)));
  assert.equal(isExpectedRemote('git@github.com:lilika0910-lina/haneul-ai-workspace.git'),true);
  assert.equal(isExpectedRemote('https://github.com/other/haneul-ai-workspace'),false);
  assert.throws(()=>validatePR('https://example.com/pr/1'));
  const dir=await mkdtemp(path.join(os.tmpdir(),'agents-guard-'));
  try{await mkdir(path.join(dir,'src'));await writeFile(path.join(dir,'src','unsafe.js'),'sk-proj-'+'x'.repeat(20));await assert.rejects(validateFileContents(dir,['src/unsafe.js']),/비밀값/);}
  finally{await rm(dir,{recursive:true,force:true});}
});
test('구독 인증 검사, API 변수 차단 및 agent 환경 정리',async()=>{
  assert.throws(()=>assertSubscriptionEnv({OPENAI_API_KEY:'test'}),/OPENAI_API_KEY/);
  assert.equal(agentEnv({PATH:'x',GH_TOKEN:'fake'}).GH_TOKEN,undefined);
  const run=async(name)=>name==='codex'?{code:0,stdout:'Logged in using ChatGPT',stderr:''}:{code:0,stdout:'{"authMethod":"claude.ai"}',stderr:''};
  assert.equal(await verifySubscriptions('.',run,{}),true);
  await assert.rejects(verifySubscriptions('.',async(name)=>name==='codex'?{code:0,stdout:'Logged in using an API key',stderr:''}:{code:0,stdout:'{}',stderr:''},{}),/ChatGPT/);
});
test('실행 잠금, 최신 상태 기록과 상태 갱신',async()=>{
  const local=await mkdtemp(path.join(os.tmpdir(),'agents-state-'));
  const runDir=path.join(local,'run');await mkdir(runDir);
  try{const unlock=await lockRun(local);await assert.rejects(lockRun(local),/중복/);
    const reporter=createStatus({local,runDir,id:'test',mode:'demo',publish:false});
    await reporter.update({id:'plan',role:'GPT',label:'계획',status:'running'});
    await reporter.update({id:'plan',role:'GPT',label:'계획',status:'done'});
    await reporter.finish('demo-completed');
    const s=await readLatest(local);assert.equal(s.steps.length,1);assert.equal(s.steps[0].status,'done');assert.equal(s.state,'demo-completed');
    await unlock();const unlockAgain=await lockRun(local);await unlockAgain();
  }finally{await rm(local,{recursive:true,force:true});}
});
test('실제 로컬 Git worktree + 모델/원격 대역으로 어댑터 통합 실행',async()=>{
  const root=await mkdtemp(path.join(os.tmpdir(),'agents-integration-'));
  const git=async(args)=>ensureSuccess(await command('git',args,{cwd:root}),'fixture git');
  const local=path.join(root,'.agent-local');const runDir=path.join(local,'runs','test-run');
  const id='test-run';let workspace;let pushed=false;let prCreated=false;let reviewRound=0;
  try{
    await git(['init','-b','main']);await git(['config','user.name','Fixture']);await git(['config','user.email','fixture@example.invalid']);
    await mkdir(path.join(root,'src'));await mkdir(path.join(root,'tests'));await mkdir(path.join(root,'scripts'));
    await writeFile(path.join(root,'.gitignore'),'.agent-local/\n');
    await writeFile(path.join(root,'src','sample.js'),'export const value=1;\n');
    await writeFile(path.join(root,'tests','check.test.mjs'),"import test from 'node:test'; test('fixture',()=>{});\n");
    await writeFile(path.join(root,'scripts','refresh.mjs'),'console.log("fixture");\n');
    await git(['add','.']);await git(['commit','-m','fixture']);
    await git(['remote','add','origin','https://github.com/lilika0910-lina/haneul-ai-workspace.git']);
    await git(['update-ref','refs/remotes/origin/main','HEAD']);
    await mkdir(runDir,{recursive:true});
    const stub=async(name,args,opts)=>{
      if(name==='codex'&&args[0]==='login')return {code:0,stdout:'Logged in using ChatGPT',stderr:''};
      if(name==='claude'&&args[0]==='auth')return {code:0,stdout:'{"authMethod":"claude.ai"}',stderr:''};
      if(name==='gh'&&args[0]==='auth')return {code:0,stdout:'',stderr:''};
      if(name==='git'&&args[0]==='fetch')return {code:0,stdout:'',stderr:''}; // never contact GitHub
      if(name==='git'&&args[0]==='push'){pushed=true;return {code:0,stdout:'',stderr:''};}
      if(name==='gh'&&args[0]==='pr'){assert.ok(pushed);assert.ok(args.includes('--draft'));prCreated=true;return {code:0,stdout:'https://github.com/lilika0910-lina/haneul-ai-workspace/pull/999999',stderr:''};}
      if(name==='codex'&&args[0]==='exec'){
        assert.ok(!args.includes('--ignore-user-config'));assert.ok(args.includes('--sandbox'));assert.ok(args.includes('sandbox_workspace_write.network_access=false'));
        if(args.includes('--output-schema'))await writeFile(args[args.indexOf('-o')+1],JSON.stringify(PLAN));
        else await writeFile(path.join(opts.cwd,'src','sample.js'),'export const value='+ (reviewRound===0?2:3)+';\n');
        return {code:0,stdout:'mock',stderr:''};
      }
      if(name==='claude'&&args[0]==='-p'){
        assert.ok(opts.input.includes('Git diff:'));assert.ok(args.includes('--tools'));
        return {code:0,stdout:JSON.stringify({is_error:false,structured_output:reviewRound++===0?CHANGE:APPROVE}),stderr:''};
      }
      return command(name,args,opts);
    };
    const adapter=await prepareAdapter({root,local,runDir,id,timeoutMs:10000,publish:true,onBranch:b=>{workspace=b.workspace;},run:stub,environment:{}});
    const result=await runPipeline({task:'fixture task',adapter,publish:true});
    assert.equal(result.status,'completed');assert.ok(prCreated);
    assert.match(await readFile(path.join(workspace,'src','sample.js'),'utf8'),/3/);
    assert.match(await readFile(path.join(root,'src','sample.js'),'utf8'),/1/);
    assert.match(await readFile(path.join(runDir,'test-output.txt'),'utf8'),/fixture/);
  }finally{await rm(root,{recursive:true,force:true});}
});

test('Codex approval denial with successful exit is reported without raw logs',async()=>{
  const {checkCodexExecution}=await import('../scripts/agents/adapter.mjs');
  assert.doesNotThrow(()=>checkCodexExecution({code:0,stderr:'WARNING: configured to ask a human for approval'}));
  assert.throws(()=>checkCodexExecution({code:0,stderr:'client approval request failed SECRET'}),e=>e.message.includes('승인 요청')&&!e.message.includes('SECRET'));
});
