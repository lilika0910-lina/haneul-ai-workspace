import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {runPipeline} from './agents/pipeline.mjs';
import {command,ensureSuccess,verifySubscriptions,assertSubscriptionEnv} from './agents/process.mjs';
import {prepareAdapter} from './agents/adapter.mjs';
import {createStatus,lockRun} from './agents/status.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const local=path.join(root,'.agent-local');
const usage=()=>console.log(`사용법
npm run agents:doctor
npm run agents:demo
npm run agents:run -- --task "작업 설명" [--publish] [--max-revisions 2] [--timeout-minutes 15]
npm run agents:run -- --task-file path/to/local-task.txt [--publish]
--publish: 검수와 테스트 통과 시 브랜치 push + 초안 PR. 없으면 로컬 검증만 수행.
--max-revisions: 0~3회, 기본 2회. --timeout-minutes: 개별 AI 호출 1~60분, 기본 15분.
작업 상태: npm start 후 http://127.0.0.1:5173/agents.html
`);
function parseArgs(args){
  const mode=args.shift();
  if(mode==='--help'||!mode)return {mode:'help'};
  if(!['doctor','demo','run'].includes(mode))throw new Error('지원하지 않는 실행 모드');
  const options={mode,publish:false,maxRevisions:2,timeoutMinutes:15};
  while(args.length){
    const key=args.shift();
    if(key==='--publish'){options.publish=true;continue;}
    const field={'--task':'task','--task-file':'taskFile','--max-revisions':'maxRevisions','--timeout-minutes':'timeoutMinutes'}[key];
    if(!field||!args.length)throw new Error('알 수 없는 옵션 또는 값 누락: '+key);
    options[field]=['maxRevisions','timeoutMinutes'].includes(field)?Number(args.shift()):args.shift();
  }
  if(mode!=='run'&&(options.publish||options.task||options.taskFile))throw new Error('doctor/demo에는 작업·publish 옵션을 사용할 수 없습니다.');
  if(!Number.isInteger(options.maxRevisions)||options.maxRevisions<0||options.maxRevisions>3||!Number.isInteger(options.timeoutMinutes)||options.timeoutMinutes<1||options.timeoutMinutes>60)throw new Error('수정 횟수 0~3회, 시간 제한 1~60분.');
  if(options.task&&options.taskFile)throw new Error('작업 텍스트와 작업 파일 중 하나만 선택하세요.');
  return options;
}
async function doctor(){
  assertSubscriptionEnv();
  for(const [name,args] of [['git',['--version']],['codex',['--version']],['claude',['--version']],['gh',['--version']]]){
    const result=await command(name,args,{cwd:root,timeoutMs:20000});
    ensureSuccess(result,name+' 설치 확인');console.log('OK '+name+' 설치 확인');
  }
  await verifySubscriptions(root);
  console.log('OK Codex ChatGPT / Claude 구독 로그인 확인');
  ensureSuccess(await command('gh',['auth','status','--hostname','github.com'],{cwd:root,timeoutMs:20000}),'GitHub CLI 로그인');
  console.log('OK GitHub CLI 로그인 확인');
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function demoAdapter(){
  const plan={summary:'예시 개발 계획',steps:['작업 구현'],acceptance:['테스트 통과'],risks:[]};
  const pass=async()=>sleep(250);
  return {plan:async()=>{await pass();return plan;},implement:pass,review:async({round})=>{await pass();return round===0?{verdict:'CHANGES_REQUESTED',summary:'예시 수정',findings:[{severity:'medium',file:'src/demo.js',issue:'예시 피드백',fix:'예시 수정'}]}:{verdict:'APPROVE',summary:'예시 승인',findings:[]};},revise:pass,test:pass,publish:async()=>{await pass();return null;}};
}
async function main(){
  const options=parseArgs(process.argv.slice(2));
  if(options.mode==='help'){usage();return;}
  if(options.mode==='doctor'){await doctor();return;}
  if(options.mode==='run'){
    assertSubscriptionEnv();
    if(options.taskFile)options.task=await readFile(path.resolve(options.taskFile),'utf8');
    if(typeof options.task!=='string'||!options.task.trim()||options.task.length>12000)throw new Error('작업 설명 1~12,000자를 입력하세요.');
  }
  const unlock=await lockRun(local);
  const id=new Date().toISOString().replace(/[^0-9]/g,'').slice(0,14)+'-'+randomUUID().slice(0,8);
  const runDir=path.join(local,'runs',id);
  let reporter;
  try {
    await mkdir(runDir,{recursive:true,mode:0o700});
    const demo=options.mode==='demo';
    reporter=createStatus({local,runDir,id,mode:demo?'demo':'live',publish:demo?false:options.publish});
    await reporter.save();
    let adapter;
    if(demo){adapter=demoAdapter();console.log('시뮬레이션: 계정 호출, Git 변경 및 실제 PR 생성 없음.');}
    else{
      await writeFile(path.join(runDir,'task.txt'),options.task,{mode:0o600});
      await reporter.update({id:'prepare',role:'로컬 실행기',label:'인증 · 독립 작업 브랜치 준비',status:'running'});
      try{adapter=await prepareAdapter({root,local,runDir,id,timeoutMs:options.timeoutMinutes*60000,publish:options.publish,onBranch:reporter.setBranch});await reporter.update({id:'prepare',role:'로컬 실행기',label:'인증 · 독립 작업 브랜치 준비',status:'done'});}
      catch(error){await reporter.update({id:'prepare',role:'로컬 실행기',label:'인증 · 독립 작업 브랜치 준비',status:'failed'});throw error;}
    }
    const result=await runPipeline({task:options.task||'시뮬레이션',adapter,maxRevisions:demo?2:options.maxRevisions,publish:demo||options.publish,onStep:reporter.update});
    await reporter.finish(demo?'demo-completed':result.status,{pr:result.pr||null});
    console.log('작업 결과: '+reporter.status.state);
    if(result.pr)console.log('초안 PR: '+result.pr);
    if(!demo)console.log('작업 폴더: '+path.join(local,'worktrees',id));
  } catch(error){
    const message=error instanceof Error?error.message:'알 수 없는 실행 오류';
    if(reporter)await reporter.finish('failed',{error:message});
    console.error(message);process.exitCode=1;
  } finally {await unlock();}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
