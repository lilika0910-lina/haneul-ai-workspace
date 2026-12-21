import {newState,STATUSES,validId} from './model.js';
const KEY='haneul-workspace:v1';
export function readState(storage=globalThis.localStorage) {
  const base=newState();
  try {
    const saved=JSON.parse(storage.getItem(KEY)||'null');
    if(!saved||typeof saved!=='object') return base;
    if(['demo','live'].includes(saved.mode)) base.mode=saved.mode;
    for(const k of ['keywords','regions','skills','portfolioTopics','types']) if(Array.isArray(saved.profile?.[k])) base.profile[k]=saved.profile[k].filter(x=>typeof x==='string');
    if(saved.profile?.experience==='zero')base.profile.experience='zero';
    if(saved.profile?.regionOnly===true)base.profile.regionOnly=true;
    if(Number.isInteger(saved.profile?.minFit)&&saved.profile.minFit>=0&&saved.profile.minFit<=100)base.profile.minFit=saved.profile.minFit;
    for(const mode of ['demo','live']){
      const tracked=saved.tracking?.[mode];
      if(tracked&&typeof tracked==='object') for(const [id,row] of Object.entries(tracked)) {
        if(validId(id)&&STATUSES.includes(row?.status)) base.tracking[mode][id]={status:row.status,title:String(row.title||''),organization:String(row.organization||''),deadline:row.deadline||null};
      }
      if(Array.isArray(saved.tasks?.[mode])) base.tasks[mode]=saved.tasks[mode].filter(x=>x&&typeof x.id==='string'&&typeof x.title==='string'&&typeof x.done==='boolean');
      if(Array.isArray(saved.projects?.[mode])) base.projects[mode]=saved.projects[mode].filter(x=>x&&typeof x.id==='string'&&typeof x.title==='string'&&typeof x.detail==='string');
    }
  } catch { /* invalid or blocked browser storage: use clean in-memory state */ }
  return base;
}
export function saveState(state,storage=globalThis.localStorage) {
  try{storage.setItem(KEY,JSON.stringify(state));return true;}catch{return false;}
}
