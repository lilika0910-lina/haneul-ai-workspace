import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import path from 'node:path';
const packages={codex:'@openai/codex/bin/codex.js',claude:'@anthropic-ai/claude-code/cli.js'};
export const forbiddenEnv=['OPENAI_API_KEY','CODEX_API_KEY','ANTHROPIC_API_KEY','ANTHROPIC_AUTH_TOKEN','CLAUDE_CODE_OAUTH_TOKEN','OPENAI_BASE_URL','ANTHROPIC_BASE_URL','CLAUDE_CODE_USE_BEDROCK','CLAUDE_CODE_USE_VERTEX','CLAUDE_CODE_USE_FOUNDRY','ANTHROPIC_PROFILE','ANTHROPIC_FEDERATION_RULE_ID','ANTHROPIC_ORGANIZATION_ID'];
export function assertSubscriptionEnv(env=process.env){
  const found=forbiddenEnv.filter(k=>env[k]);
  if(found.length)throw new Error('구독 전용 모드: 다음 환경변수를 해제하세요 (값은 읽어 출력하지 않음): '+found.join(', '));
}
export function agentEnv(env=process.env){
  assertSubscriptionEnv(env);
  const copy={...env};
  for(const key of Object.keys(copy)) if(/(TOKEN|PASSWORD|SECRET|API_KEY|ACCESS_KEY|PRIVATE_KEY)/i.test(key))delete copy[key];
  return copy;
}
// No shell interpolation. Native executables are preferred; Windows npm shims
// are resolved to the installed vendor JS entry point rather than invoking cmd.exe.
export function resolveCommand(name,env=process.env,platform=process.platform){
  if(name==='node')return {file:process.execPath,prefix:[]};
  if(platform!=='win32')return {file:name,prefix:[]};
  const folders=(env.Path||env.PATH||'').split(path.delimiter).filter(Boolean);
  for(const dir of folders){
    const exe=path.join(dir,name+'.exe');
    if(existsSync(exe))return {file:exe,prefix:[]};
  }
  if(packages[name])for(const dir of folders){
    const js=path.join(dir,'node_modules',packages[name]);
    if(existsSync(js))return {file:process.execPath,prefix:[js]};
  }
  throw new Error(name+' 실행 파일을 찾지 못했습니다. 네이티브 CLI 또는 공식 npm 패키지를 설치하고 PATH를 확인하세요.');
}
export function command(name,args,{cwd,env=process.env,input='',timeoutMs=120000,maxBytes=2_000_000}={}){
  const {file,prefix}=resolveCommand(name,env);
  return new Promise((resolve,reject)=>{
    let out=[],err=[],size=0,finished=false,timer;
    const child=spawn(file,[...prefix,...args],{cwd,env,shell:false,windowsHide:true,stdio:['pipe','pipe','pipe']});
    const fail=e=>{if(finished)return;finished=true;clearTimeout(timer);child.kill();reject(e);};
    const capture=arr=>chunk=>{size+=chunk.length;if(size>maxBytes){fail(new Error(name+' 출력 한도 초과'));return;}arr.push(chunk);};
    child.stdout.on('data',capture(out));child.stderr.on('data',capture(err));
    child.on('error',()=>fail(new Error(name+' 실행 실패: 설치 및 PATH를 확인하세요.')));
    child.stdin.on('error',()=>{});child.stdin.end(input);
    timer=setTimeout(()=>fail(new Error(name+' 시간 한도 초과. 실행 중인 CLI를 확인하세요.')),timeoutMs);
    child.on('close',code=>{if(finished)return;finished=true;clearTimeout(timer);resolve({code,stdout:Buffer.concat(out).toString('utf8'),stderr:Buffer.concat(err).toString('utf8')});});
  });
}
export function ensureSuccess(result,label){
  if(result.code!==0)throw new Error(label+' 실패 (종료 코드 '+result.code+'). 계정·권한·로컬 터미널 및 작업 폴더를 확인하세요.');
  return result.stdout;
}
export function parseJSON(value,label){
  try{return JSON.parse(value);}catch{throw new Error(label+'이 유효한 JSON을 반환하지 않았습니다.');}
}
export async function verifyCodex(cwd,run=command,environment=process.env){
  assertSubscriptionEnv(environment);
  const env=agentEnv(environment);
  const codex=await run('codex',['login','status'],{cwd,env});
  const status=codex.stdout+' '+codex.stderr;
  if(codex.code!==0||!/logged in (using|with) chatgpt/i.test(status))throw new Error('Codex를 ChatGPT 계정으로 로그인하세요: codex login');
}
export async function verifySubscriptions(cwd,run=command,environment=process.env){
  await verifyCodex(cwd,run,environment);
  const env=agentEnv(environment);
  const claude=await run('claude',['auth','status'],{cwd,env});
  const auth=parseJSON(ensureSuccess(claude,'Claude 계정 확인'),'Claude 인증 상태');
  if(auth.authMethod!=='claude.ai')throw new Error('Claude 구독 계정으로 로그인하세요: claude auth login (Console/API 계정은 지원하지 않음).');
  return true;
}
