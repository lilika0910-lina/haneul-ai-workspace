// Model-independent orchestration; dependency injection permits offline tests.
export const PLAN_SCHEMA={
  type:'object',additionalProperties:false,required:['summary','steps','acceptance','risks'],
  properties:{summary:{type:'string'},steps:{type:'array',items:{type:'string'}},acceptance:{type:'array',items:{type:'string'}},risks:{type:'array',items:{type:'string'}}}
};
export const REVIEW_SCHEMA={
  type:'object',additionalProperties:false,required:['verdict','summary','findings'],
  properties:{verdict:{type:'string',enum:['APPROVE','CHANGES_REQUESTED']},summary:{type:'string'},findings:{type:'array',items:{
    type:'object',additionalProperties:false,required:['severity','file','issue','fix'],
    properties:{severity:{type:'string',enum:['critical','high','medium','low']},file:{type:'string'},issue:{type:'string'},fix:{type:'string'}}
  }}}
};
const text=(v)=>typeof v==='string'&&v.trim().length>0;
export function validatePlan(p){
  if(!p||!text(p.summary)||!['steps','acceptance','risks'].every(k=>Array.isArray(p[k])&&p[k].every(text))||!p.steps.length||!p.acceptance.length)throw new Error('계획 JSON이 유효하지 않습니다.');
  return p;
}
export function validateReview(r){
  if(!r||!['APPROVE','CHANGES_REQUESTED'].includes(r.verdict)||!text(r.summary)||!Array.isArray(r.findings)||!r.findings.every(f=>f&&['critical','high','medium','low'].includes(f.severity)&&['file','issue','fix'].every(k=>text(f[k]))))throw new Error('검수 JSON이 유효하지 않습니다.');
  if((r.verdict==='APPROVE'&&r.findings.length!==0)||(r.verdict==='CHANGES_REQUESTED'&&r.findings.length===0))throw new Error('검수 판정과 발견 사항이 일치하지 않습니다.');
  return r;
}
export async function runPipeline({task,adapter,maxRevisions=2,publish=false,onStep=()=>{}}){
  if(!Number.isInteger(maxRevisions)||maxRevisions<0||maxRevisions>3)throw new Error('수정 횟수는 0~3회입니다.');
  async function step(id,role,label,work){
    await onStep({id,role,label,status:'running'});
    try{const result=await work();await onStep({id,role,label,status:'done'});return result;}
    catch(error){await onStep({id,role,label,status:'failed'});throw error;}
  }
  const plan=await step('plan','GPT / Codex','개발 계획 수립',async()=>validatePlan(await adapter.plan(task)));
  await step('develop','Codex','기능 구현',()=>adapter.implement({task,plan}));
  let approved=null;
  for(let i=0;i<=maxRevisions;i++){
    const review=await step('review-'+i,'Claude','코드 검수 '+(i+1)+'차',async()=>validateReview(await adapter.review({task,plan,round:i})));
    if(review.verdict==='APPROVE'){approved=review;break;}
    if(i===maxRevisions)throw new Error('검수 수정 횟수 한도에 도달했습니다. PR을 생성하지 않습니다.');
    await step('revise-'+i,'Codex','검수 피드백 반영 '+(i+1)+'차',()=>adapter.revise({task,plan,review,round:i}));
  }
  await step('test','QA','자동 테스트 및 변경 검증',()=>adapter.test());
  if(!publish){
    await onStep({id:'publish',role:'GitHub',label:'PR 생성',status:'skipped'});
    return {status:'validated',plan,review:approved};
  }
  const pr=await step('publish','GitHub','브랜치 push 및 초안 PR 생성',()=>adapter.publish({task,plan,review:approved}));
  return {status:'completed',plan,review:approved,pr};
}
