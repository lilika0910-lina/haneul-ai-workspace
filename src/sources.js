import {safeURL,validDate,validId} from './model.js';

export const SOURCE_KINDS=Object.freeze({intern:'인턴',entry:'신입 (경력 미요구)',contest:'공모전',startup:'창업 지원',policy:'청년 정책'});
export const SOURCE_GROUPS=Object.freeze({public:'공공 채용 포털',private:'민간 채용 플랫폼',employer:'기관·기업 공식 채용',contest:'공모전·경진대회',program:'창업·정책'});
export const SOURCE_ACCESS=Object.freeze({official:'공식 페이지', 'official-data':'공식 데이터 제공 경로 조사 후보',discovery:'공고 탐색 → 주최·채용기관 원문 확인',host:'대회 주최·운영 페이지'});

export function validateSources(payload){
  if(payload?.schemaVersion!==1||!Array.isArray(payload.sources))throw Error('출처 목록 형식 오류');
  const ids=new Set(),urls=new Set();
  return payload.sources.map(s=>{
    if(!s||!validId(s.id)||ids.has(s.id)||!safeURL(s.url)||urls.has(safeURL(s.url)))throw Error('출처 ID/URL 오류 또는 중복');
    if(!['name','notes'].every(k=>typeof s[k]==='string'&&s[k].trim())
      ||!Array.isArray(s.kinds)||!s.kinds.length||new Set(s.kinds).size!==s.kinds.length||!s.kinds.every(k=>Object.hasOwn(SOURCE_KINDS,k))
      ||!Object.hasOwn(SOURCE_GROUPS,s.group)||!Object.hasOwn(SOURCE_ACCESS,s.access)
      ||![1,2].includes(s.priority)||!['page','reference'].includes(s.verification)||!validDate(s.checkedAt)
      ||s.collectionEnabled!==false)throw Error('출처 필드 오류: '+s.id);
    ids.add(s.id);urls.add(safeURL(s.url));
    return {...s,url:safeURL(s.url)};
  });
}

export function filterSources(sources,kind='all',group='all'){
  return sources.filter(s=>(kind==='all'||s.kinds.includes(kind))&&(group==='all'||s.group===group))
    .sort((a,b)=>a.priority-b.priority||a.name.localeCompare(b.name,'ko'));
}
