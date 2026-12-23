// Personal experience content is never part of the public opportunity feed.
export const EXPERIENCE_FIELDS=Object.freeze([
 ['name','경험명',300],['why','WHY (목적·이유)',2500],['what','WHAT (담당 업무)',2500],
 ['how','HOW (상황 포함)',6000],['result','결과',3500],['skills','역량',2500]
]);
export const JOB_FIELDS=Object.freeze([
 ['name','직무명',300],['duties','업무 내용',6000],['knowledge','필요역량 · 지식기술',3500],['attitude','필요역량 · 인성태도',3500]
]);
export const EXPERIENCE_MAX_ROWS=100;
export const EXPERIENCE_MAX_BYTES=400000;
export const newExperienceData=()=>({schemaVersion:1,experiences:[],jobs:[]});
export function makeExperienceRow(kind,id){
 const fields=kind==='experiences'?EXPERIENCE_FIELDS:kind==='jobs'?JOB_FIELDS:null;
 if(!fields)throw Error('잘못된 기록 종류입니다.');
 return {id,...Object.fromEntries(fields.map(([key])=>[key,'']))};
}
export function validateExperienceData(input){
 if(input?.schemaVersion!==1)throw Error('경험 정리 형식을 확인해 주세요.');
 const out=newExperienceData();
 for(const [kind,fields] of [['experiences',EXPERIENCE_FIELDS],['jobs',JOB_FIELDS]]){
  if(!Array.isArray(input[kind])||input[kind].length>EXPERIENCE_MAX_ROWS)throw Error('종류별 '+EXPERIENCE_MAX_ROWS+'개 이하만 저장할 수 있습니다.');
  const ids=new Set();
  for(const row of input[kind]){
   if(!row||typeof row.id!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(row.id)||['__proto__','constructor','prototype'].includes(row.id)||ids.has(row.id))throw Error('기록 ID를 확인해 주세요.');
   ids.add(row.id);
   const value={id:row.id};
   for(const [key,label,max] of fields){
    if(typeof row[key]!=='string'||row[key].length>max)throw Error(label+'은 '+max+'자 이하로 입력해 주세요.');
    value[key]=row[key];
   }
   out[kind].push(value);
  }
 }
 if(new TextEncoder().encode(JSON.stringify(out)).byteLength>EXPERIENCE_MAX_BYTES-1024)throw Error('개인 경험 기록의 총 저장 용량을 넘었습니다.');
 return out;
}
export function mergeExperienceData(existing,incoming,idFactory){
 const result=validateExperienceData(existing),added=validateExperienceData(incoming);
 let count=0;
 for(const [kind,fields] of [['experiences',EXPERIENCE_FIELDS],['jobs',JOB_FIELDS]]){
  const signature=row=>JSON.stringify(fields.map(([k])=>row[k].trim()));
  const signatures=new Set(result[kind].map(signature)),ids=new Set(result[kind].map(x=>x.id));
  for(const row of added[kind]){
   if(!fields.some(([k])=>row[k].trim()))continue;
   const key=signature(row);if(signatures.has(key))continue;
   let id=row.id;while(ids.has(id))id=idFactory();
   result[kind].push({...row,id});ids.add(id);signatures.add(key);count++;
  }
 }
 return {data:validateExperienceData(result),count};
}
