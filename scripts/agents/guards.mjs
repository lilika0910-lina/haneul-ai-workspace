import {readFile,lstat} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
const secretPattern=/-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----|(?:sk-ant-|sk-proj-|ghp_|github_pat_)[a-zA-Z0-9_-]{15,}|AKIA[A-Z0-9]{16}/;
const allowed=/^(index\.html|src\/.+|data\/.+|docs\/.+|tests\/.+)$/;
export function validateChangedPaths(paths){
  if(!paths.length)throw new Error('구현된 파일 변경이 없습니다.');
  if(paths.length>40)throw new Error('변경 파일이 40개를 초과했습니다. 작업 범위를 나누세요.');
  for(const p of paths){
    if(!allowed.test(p)||(/[\\*?\[\]\x00-\x1f]/.test(p))||p.split('/').some(x=>x==='..'||x.startsWith('.'))||/(^|\/)(private|node_modules|auth\.json|credentials[^/]*|secrets?[^/]*|.*\.(pem|p12|key|pfx|zip|exe|dll))($|\/)/i.test(p)){
      throw new Error('자동 수정 허용 범위 밖의 파일입니다: '+p);
    }
    if(!/\.(html|css|js|mjs|json|md|txt|csv)$/.test(p))throw new Error('허용하지 않는 파일 형식: '+p);
  }
  return paths;
}
export async function validateFileContents(root,paths){
  for(const file of paths){
    const full=path.join(root,file);
    let stat;try{stat=await lstat(full);}catch(e){if(e.code==='ENOENT')continue;throw e;}
    if(!stat.isFile()||stat.isSymbolicLink())throw new Error('일반 텍스트 파일만 허용: '+file);
    if(stat.size>300_000)throw new Error('파일 크기 한도 초과: '+file);
    const content=await readFile(full,'utf8');
    if(content.includes('\u0000')||content.includes('\uFFFD'))throw new Error('바이너리 또는 UTF-8 오류: '+file);
    if(secretPattern.test(content))throw new Error('비밀값 패턴 발견: '+file+' (내용은 출력하지 않음)');
  }
}
export function validateDiff(diff){
  if(secretPattern.test(diff))throw new Error('diff에서 비밀값 패턴 발견: 외부 검수를 중단합니다.');
  if(!diff.trim())throw new Error('검수할 변경사항이 없습니다.');
  if(Buffer.byteLength(diff,'utf8')>120_000)throw new Error('검수용 diff 120KB 초과. 작업을 나누세요.');
  return diff;
}
export const digest=value=>createHash('sha256').update(value).digest('hex');
export function isExpectedRemote(url){
  return /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)lilika0910-lina\/haneul-ai-workspace(?:\.git)?\/?$/i.test(url.trim());
}
export function validatePR(value){
  const result=value.trim();
  if(!/^https:\/\/github\.com\/lilika0910-lina\/haneul-ai-workspace\/pull\/\d+$/i.test(result))throw new Error('GitHub PR URL을 확인할 수 없습니다. GitHub에서 생성 여부를 확인하세요.');
  return result;
}
