const formats=new Set(['pdf','hwp','hwpx','docx','xlsx','zip','jpg','png','other']);
const types=new Set(['form','guide','description']);
const str=(s,n)=>typeof s==='string'?s.trim().slice(0,n):'';
function url(value){
  try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null;}catch{return null;}
}
export function normalizeMaterials(item){
  const out={};
  if(['online','file','both'].includes(item.applicationMethod))out.applicationMethod=item.applicationMethod;
  if(item.applicationDraftPolicy==='self-authored')out.applicationDraftPolicy='self-authored';
  const seen=new Set(), materials=[];
  if(Array.isArray(item.applicationMaterials))for(const m of item.applicationMaterials.slice(0,12)){
    const href=url(m?.url),label=str(m?.label,120);
    if(!href||!label||!types.has(m?.type)||!formats.has(m?.format)||seen.has(href))continue;
    seen.add(href);materials.push({label,url:href,type:m.type,format:m.format});
  }
  if(materials.length)out.applicationMaterials=materials;
  const template=normalizeQuestionTemplate(item.applicationQuestions);
  if(template)out.applicationQuestions=template;
  return out;
}
export function draftAssistanceAllowed(item){return item.applicationDraftPolicy!=='self-authored'&&Boolean(url(item.sourceUrl));}
export function draftRequest(item){
  if(!draftAssistanceAllowed(item))return [item.organization+' / '+item.title,'공고 원문: '+(url(item.sourceUrl)||'미확인'),'본인 직접 작성용: 공식 공고의 규정을 확인하세요. 자기소개서 답변을 대신 생성하거나 작성하지 마세요.'].join('\n');
  const materials=normalizeMaterials(item).applicationMaterials||[];
  return [
    '이 공고의 지원서 초안을 준비해줘. 공고 ID: '+item.id,
    item.organization+' / '+item.title,
    '공식 공고: '+(item.sourceUrl||'링크 미확인: 기관 공식 채용 페이지에서 공고를 찾아 확인'),
    ...materials.map(m=>m.label+' ('+m.format.toUpperCase()+'): '+m.url),
    '현재 지원 안내와 양식(문항, 글자 수, 블라인드, AI 작성 제한)을 직접 확인해. 작성 지원이 허용되는 범위에서만 진행하고, 내가 확인한 경험·자격만 사용해. 불확실한 사실은 확인 필요로 표시하고 가상의 경험이나 수치를 추가하지 마. 자동 제출은 하지 마.',
    ...(normalizeQuestionTemplate(item.applicationQuestions)?[...normalizeQuestionTemplate(item.applicationQuestions).items.map(q=>q.id+' '+q.label+' | '+(q.maxChars?q.maxChars+'자 이내':'제한 미확인')+' | '+q.prompt),'대시보드용 UTF-8 JSON 파일 형식: '+JSON.stringify({schemaVersion:2,opportunityId:item.id,answers:Object.fromEntries(normalizeQuestionTemplate(item.applicationQuestions).items.map(q=>[q.id,'문항별 초안'])),notes:'제출 전 확인할 사실'})]:['대시보드에 가져올 수 있도록 UTF-8 JSON 파일로도 만들어줘. 형식: '+JSON.stringify({schemaVersion:1,opportunityId:item.id,text:'문항별 초안 및 확인 필요 사항'})])
  ].join('\n');
}
export function parseDraftImport(text,id){
  const parsed=JSON.parse(text);
  if(parsed?.schemaVersion!==1||parsed.opportunityId!==id||typeof parsed.text!=='string'||parsed.text.length>30000)throw Error('이 공고의 초안 JSON 파일인지 확인해 주세요.');
  return parsed.text;
}

// Question definitions are public official-form metadata, never applicant answers.
export function normalizeQuestionTemplate(value){
  const sourceUrl=url(value?.sourceUrl);
  if(!sourceUrl||!Array.isArray(value?.items)||!value.items.length||value.items.length>20)return null;
  const items=[],seen=new Set();
  for(const q of value.items){
    const id=str(q?.id,60),label=str(q?.label,120),prompt=str(q?.prompt,1500);
    if(!/^[a-zA-Z0-9_-]{1,60}$/.test(id)||['__proto__','prototype','constructor'].includes(id)||seen.has(id)||!label||!prompt)return null;
    const maxChars=q.maxChars===null?null:Number.isInteger(q.maxChars)&&q.maxChars>0&&q.maxChars<=30000?q.maxChars:null;
    items.push({id,label,prompt,maxChars});seen.add(id);
  }
  return {sourceUrl,instructions:str(value.instructions,1500),items};
}
export function countDraftChars(value){return Array.from(value||'').length;}
export function emptyStructuredDraft(template){
  return {answers:Object.fromEntries(template.items.map(q=>[q.id,''])),notes:''};
}
export function parseStructuredDraft(raw,id,template,{allowLegacy=false}={}){
  const blank=emptyStructuredDraft(template);
  if(!raw)return blank;
  let data;
  try{data=JSON.parse(raw);}catch{if(allowLegacy)return {...blank,notes:raw};throw Error('올바른 초안 JSON 파일인지 확인해 주세요.');}
  if(data?.opportunityId!==id||![1,2].includes(data?.schemaVersion)){
    if(allowLegacy)return {...blank,notes:raw};
    throw Error('이 공고의 초안 파일인지 확인해 주세요.');
  }
  if(data.schemaVersion===1){
    const legacy=parseDraftImport(raw,id);
    // Legacy free-text drafts are kept intact rather than guessing how to split answers.
    return {...blank,notes:legacy};
  }
  if(!data.answers||typeof data.answers!=='object'||Array.isArray(data.answers)||typeof (data.notes??'')!=='string')throw Error('초안 문항 형식을 확인해 주세요.');
  const expected=new Set(template.items.map(q=>q.id));
  for(const [key,answer] of Object.entries(data.answers)){
    if(!expected.has(key)||typeof answer!=='string'){if(allowLegacy)return {...emptyStructuredDraft(template),notes:raw};throw Error('초안과 공고 문항이 일치하지 않습니다.');}
    blank.answers[key]=answer;
  }
  blank.notes=data.notes||'';
  if(serializeStructuredDraft(blank,id).length>30000)throw Error('초안 전체가 너무 깁니다.');
  return blank;
}
export function serializeStructuredDraft(value,id){
  return JSON.stringify({schemaVersion:2,opportunityId:id,answers:value.answers,notes:value.notes||''});
}
export function structuredDraftText(value,template){
  return [...template.items.map(q=>q.label+' ('+(q.maxChars?q.maxChars+'자 이내':'제한 미확인')+', 현재 '+countDraftChars(value.answers[q.id])+'자)\n'+q.prompt+'\n'+(value.answers[q.id]||'')),...(value.notes?['[제출 전 확인·메모]\n'+value.notes]:[])].join('\n\n');
}
