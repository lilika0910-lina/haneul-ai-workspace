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
    ...(normalizeQuestionTemplate(item.applicationQuestions)?[...normalizeQuestionTemplate(item.applicationQuestions).items.map(q=>q.id+' '+q.label+' | '+draftLimitLabel(q)+' | '+q.prompt),'대시보드용 UTF-8 JSON 파일 형식: '+JSON.stringify({schemaVersion:2,opportunityId:item.id,answers:Object.fromEntries(normalizeQuestionTemplate(item.applicationQuestions).items.map(q=>[q.id,'문항별 초안'])),notes:'제출 전 확인할 사실'})]:['대시보드에 가져올 수 있도록 UTF-8 JSON 파일로도 만들어줘. 형식: '+JSON.stringify({schemaVersion:1,opportunityId:item.id,text:'문항별 초안 및 확인 필요 사항'})])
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
    const maxBytes=Number.isInteger(q.maxBytes)&&q.maxBytes>0&&q.maxBytes<=120000?q.maxBytes:null;
    items.push({id,label,prompt,maxChars,...(maxBytes?{maxBytes}:{})});seen.add(id);
  }
  return {sourceUrl,instructions:str(value.instructions,1500),items};
}
export function countDraftChars(value){return Array.from(value||'').length;}
export function countDraftBytes(value){return new TextEncoder().encode(value||'').length;}
export function draftLimitLabel(q){return [q.maxChars?q.maxChars+'자 이내':'',q.maxBytes?q.maxBytes+' Bytes 이내':''].filter(Boolean).join(' · ')||'제한 미확인';}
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
  return [...template.items.map(q=>q.label+' ('+draftLimitLabel(q)+', 현재 '+countDraftChars(value.answers[q.id])+'자'+(q.maxBytes?', UTF-8 추정 '+countDraftBytes(value.answers[q.id])+' Bytes':'')+')\n'+q.prompt+'\n'+(value.answers[q.id]||'')),...(value.notes?['[제출 전 확인·메모]\n'+value.notes]:[])].join('\n\n');
}

// Private v3 document: actual question template is stored with the personal draft,
// never emitted into the public opportunity feed.
export function serializePrivateTemplateDraft(value,id){
  return JSON.stringify({schemaVersion:3,opportunityId:id,template:value.template,answers:value.answers,notes:value.notes||''});
}
export function parsePrivateTemplateDraft(raw,id,{allowAnswers=true}={}){
  if(typeof raw!=='string'||raw.length>30000)throw Error('개인 문항 템플릿 전체가 30,000자 제한을 넘었습니다.');
  let data;try{data=JSON.parse(raw);}catch{throw Error('개인 문항 템플릿 JSON 형식을 확인해 주세요.');}
  if(data?.schemaVersion!==3||data.opportunityId!==id)throw Error('이 공고의 개인 문항 템플릿(v3) 파일인지 확인해 주세요.');
  const template=normalizeQuestionTemplate(data.template);
  if(!template)throw Error('문항, 원문 URL, 문항 ID를 확인해 주세요.');
  if(typeof data.template.instructions==='string'&&data.template.instructions.length>1500||data.template.items.some(q=>q.id.length>60||q.label.length>120||q.prompt.length>1500||q.maxChars!==null&&q.maxChars!==undefined&&!(Number.isInteger(q.maxChars)&&q.maxChars>0&&q.maxChars<=30000)||q.maxBytes!==null&&q.maxBytes!==undefined&&!(Number.isInteger(q.maxBytes)&&q.maxBytes>0&&q.maxBytes<=120000)))throw Error('개인 문항 템플릿의 길이 또는 글자/Byte 제한 값을 확인해 주세요.');
  if(!data.answers||typeof data.answers!=='object'||Array.isArray(data.answers)||typeof (data.notes??'')!=='string')throw Error('개인 문항 템플릿의 답변 형식을 확인해 주세요.');
  const out={template,...emptyStructuredDraft(template)};
  for(const [key,answer] of Object.entries(data.answers)){
    if(!Object.hasOwn(out.answers,key)||typeof answer!=='string')throw Error('개인 문항 템플릿과 답변이 일치하지 않습니다.');
    if(!allowAnswers&&answer.trim())throw Error('직접 작성이 필요한 공고에는 비어 있는 문항 템플릿만 가져올 수 있습니다.');
    out.answers[key]=answer;
  }
  if(!allowAnswers&&(data.notes||'').trim())throw Error('직접 작성이 필요한 공고에는 답변 및 메모가 없는 템플릿만 가져올 수 있습니다.');
  out.notes=data.notes||'';
  if(serializePrivateTemplateDraft(out,id).length>30000)throw Error('개인 문항 템플릿 전체가 30,000자 제한을 넘었습니다.');
  return out;
}
export function privateTemplateVersion(raw){
  try{return JSON.parse(raw)?.schemaVersion===3;}catch{return false;}
}
export function mergePrivateTemplateDraft(previous,previousTemplate,incoming,id){
  const result={template:incoming.template,answers:{...incoming.answers},notes:''};
  const preserved=[];
  if(previousTemplate&&previous&&typeof previous==='object'){
    for(const old of previousTemplate.items){
      const answer=previous.answers[old.id]||'';
      if(!answer.trim())continue;
      const same=result.template.items.find(q=>q.id===old.id&&q.prompt===old.prompt);
      if(same){
        const next=result.answers[same.id]||'';
        if(next.trim()&&next!==answer)preserved.push('[가져온 답변 참고 · '+same.label+']\n'+next);
        result.answers[same.id]=answer;
      }else preserved.push('[기존 답변 보존 · '+old.label+']\n'+old.prompt+'\n'+answer);
    }
    if(previous.notes)preserved.unshift(previous.notes);
  }else if(typeof previous==='string'&&previous.trim())preserved.push('[이전 직접 작성 초안 보존]\n'+previous);
  if(incoming.notes&&!preserved.includes(incoming.notes))preserved.push(incoming.notes);
  result.notes=preserved.join('\n\n');
  if(serializePrivateTemplateDraft(result,id).length>30000)throw Error('기존 답변과 템플릿을 합하면 저장 제한을 넘습니다. 기존 답변은 변경하지 않았습니다.');
  return result;
}

export function questionReferenceText(template){
  return ['문항 참고용 · 공식 제출 양식이 아님',template.instructions,'문항 확인 출처: '+template.sourceUrl,...template.items.map(q=>q.label+' ('+draftLimitLabel(q)+')\n'+q.prompt),...(template.items.some(q=>q.maxBytes)?['Byte 제한은 채용사이트의 원문 기준입니다.']:[])].filter(Boolean).join('\n\n');
}
