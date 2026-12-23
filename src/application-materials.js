const formats=new Set(['pdf','hwp','hwpx','docx','xlsx','zip','jpg','png','other']);
const types=new Set(['form','guide','description']);
const str=(s,n)=>typeof s==='string'?s.trim().slice(0,n):'';
function url(value){
  try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null;}catch{return null;}
}
export function normalizeMaterials(item){
  const out={};
  if(['online','file','both'].includes(item.applicationMethod))out.applicationMethod=item.applicationMethod;
  const seen=new Set(), materials=[];
  if(Array.isArray(item.applicationMaterials))for(const m of item.applicationMaterials.slice(0,12)){
    const href=url(m?.url),label=str(m?.label,120);
    if(!href||!label||!types.has(m?.type)||!formats.has(m?.format)||seen.has(href))continue;
    seen.add(href);materials.push({label,url:href,type:m.type,format:m.format});
  }
  if(materials.length)out.applicationMaterials=materials;
  return out;
}
export function draftRequest(item){
  const materials=normalizeMaterials(item).applicationMaterials||[];
  return [
    '이 공고의 지원서 초안을 준비해줘. 공고 ID: '+item.id,
    item.organization+' / '+item.title,
    '공식 공고: '+(item.sourceUrl||'링크 미확인: 기관 공식 채용 페이지에서 공고를 찾아 확인'),
    ...materials.map(m=>m.label+' ('+m.format.toUpperCase()+'): '+m.url),
    '현재 지원 안내와 양식(문항, 글자 수, 블라인드, AI 작성 제한)을 직접 확인해. 작성 지원이 허용되는 범위에서만 진행하고, 내가 확인한 경험·자격만 사용해. 불확실한 사실은 확인 필요로 표시하고 가상의 경험이나 수치를 추가하지 마. 자동 제출은 하지 마.',
    '대시보드에 가져올 수 있도록 UTF-8 JSON 파일로도 만들어줘. 형식: '+JSON.stringify({schemaVersion:1,opportunityId:item.id,text:'문항별 초안 및 확인 필요 사항'})
  ].join('\n');
}
export function parseDraftImport(text,id){
  const parsed=JSON.parse(text);
  if(parsed?.schemaVersion!==1||parsed.opportunityId!==id||typeof parsed.text!=='string'||parsed.text.length>30000)throw Error('이 공고의 초안 JSON 파일인지 확인해 주세요.');
  return parsed.text;
}
