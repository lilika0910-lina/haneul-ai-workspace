import {mkdir,writeFile,rename,readFile,rm} from 'node:fs/promises';
import path from 'node:path';
export async function lockRun(local){
  await mkdir(local,{recursive:true});
  const lock=path.join(local,'run.lock');
  try{await mkdir(lock);}catch(e){if(e.code==='EEXIST')throw new Error('다른 에이전트 작업이 실행 중이거나 잠금이 남아 있습니다. 중복 실행하지 마세요.');throw e;}
  return async()=>rm(lock,{recursive:true,force:true});
}
export function createStatus({local,runDir,id,mode,publish}){
  const status={schemaVersion:1,id,mode,publish,state:'running',startedAt:new Date().toISOString(),updatedAt:null,steps:[],branch:null,pr:null,error:null};
  async function save(){
    status.updatedAt=new Date().toISOString();
    const json=JSON.stringify(status,null,2)+'\n';
    // Only this compact status is served on loopback; detailed artifacts remain private.
    const temp=path.join(local,'latest-'+id+'.tmp');
    await writeFile(temp,json,{mode:0o600});
    await rename(temp,path.join(local,'latest.json'));
    await writeFile(path.join(runDir,'status.json'),json,{mode:0o600});
  }
  return {
    status, save,
    async update(step){
      const old=status.steps.findIndex(x=>x.id===step.id);
      const value={...step,updatedAt:new Date().toISOString()};
      if(old===-1)status.steps.push(value);else status.steps[old]=value;
      await save();
      console.log('['+step.status+'] '+step.role+': '+step.label);
    },
    async setBranch({branch}){status.branch=branch;await save();},
    async finish(state,{pr=null,error=null}={}){status.state=state;status.pr=pr;status.error=error;await save();}
  };
}
export async function readLatest(local){
  try{return JSON.parse(await readFile(path.join(local,'latest.json'),'utf8'));}catch{return {schemaVersion:1,state:'idle',steps:[]};}
}
