import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {dateISO,normalizeFeedOpportunities,isActiveOpportunity,isFreshRolling} from '../src/model.js';

import {normalizeCandidates} from '../src/candidates.js';

const remote='https://github.com/lilika0910-lina/haneul-ai-workspace.git';
const remoteBranch='refs/heads/cloud-opportunities';
const localRef='refs/remotes/haneul-cloud/opportunities';
const git=promisify(execFile);

export function readCloudPayload(text){
  const value=JSON.parse(text);
  if(value?.schemaVersion!==1||!(value.updatedAt===null||typeof value.updatedAt==='string'&&Number.isFinite(Date.parse(value.updatedAt))))throw Error('Invalid feed version or timestamp');
  const items=normalizeFeedOpportunities(value.items);
  return {updatedAt:value.updatedAt,items,...(Array.isArray(value.candidates)?{candidates:normalizeCandidates(value.candidates,items.filter(x=>x.rolling!==true||isFreshRolling(x)))}:{})};
}
export function createCloudFeed(cwd,{run=git,now=Date.now}={}){
  let current={updatedAt:null,items:[]}, attempt=-Infinity, pending;
  const call=args=>run('git',args,{cwd,encoding:'utf8',timeout:12000,maxBuffer:4*1024*1024,windowsHide:true,env:{...process.env,GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'Never'}});
  const read=async()=>{
    const {stdout}=await call(['show',localRef+':opportunities.json']);
    current=readCloudPayload(stdout);
  };
  function refresh(){
    if(pending)return pending;
    if(now()-attempt<60_000)return Promise.resolve(current);
    attempt=now();
    pending=(async()=>{
      try{await read();}catch{/* first boot without a cached ref */}
      try{
        await call(['fetch','--no-tags','--no-write-fetch-head','--quiet',remote,`${remoteBranch}:${localRef}`]);
        await read();
      }catch{/* retain last valid feed and local opportunities */}
      return current;
    })().finally(()=>{pending=undefined;});
    return pending;
  }
  return {refresh,get current(){return current;}};
}

function sourceKey(value){
  const u=new URL(value);
  u.hash='';
  for(const k of [...u.searchParams.keys()])if(/^utm_/i.test(k))u.searchParams.delete(k);
  u.searchParams.sort();
  return u.href;
}
export function combineCloud(localItems, cloudItems, today=dateISO()){
  const result=localItems.filter(x=>x.deadline!==null||isFreshRolling(x,today));
  const ids=new Set(result.map(x=>x.id));
  const links=new Set(result.map(x=>sourceKey(x.sourceUrl)));
  for(const x of cloudItems){
    const link=sourceKey(x.sourceUrl);
    if(!isActiveOpportunity(x,today)||ids.has(x.id)||links.has(link))continue;
    result.push(x);ids.add(x.id);links.add(link);
  }
  return result;
}

