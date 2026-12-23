import {assessFit,EXTRA_PROFILE,matchesPreferences} from './fit.js';
import {normalizeCareerFields} from './career.js';
import {normalizeMaterials} from './application-materials.js';
export const STATUSES = Object.freeze(['관심', '지원 준비', '지원 완료', '면접', '종료']);
export const DEFAULT_PROFILE = Object.freeze({
  keywords: ['데이터', '통계', '마케팅', '공공기관', '행정', '인턴'],
  regions: ['서울', '전북', '인천', '전국']
});
export const VIEWS = Object.freeze([
  ["overview","대시보드","▦"],
  ["calendar","달력","▧"],
  ["applications","지원서","✓"],
  ["experience","경험 정리","▤"],
  ["jobs","사기업","▣"],
  ["careers","공기업","▤"],
  ["rolling","상시모집","∞"],
  ["contests","공모전","◇"],
  ["programs","창업","☆"],
  ["tasks","할일","◷"],
  ["projects","프로젝트","▤"],
  ["settings","설정","⚙"],
  ["sources","수집출처","↗"],
  ["content","SNS 콘텐츠","▧"]
]);
export function dateISO(date = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
}
export function addDays(date, days) {
  const timestamp = Date.parse(date + 'T00:00:00Z') + days * 86400000;
  return new Date(timestamp).toISOString().slice(0,10);
}
export function daysLeft(deadline, today = dateISO()) {
  if (!deadline) return null;
  return Math.round((Date.parse(deadline + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86400000);
}
export function deadlineLabel(deadline, today = dateISO()) {
  const days = daysLeft(deadline, today);
  if (days === null) return '기한 미정';
  if (days < 0) return '마감';
  return days === 0 ? 'D-DAY' : 'D-' + days;
}
// A null deadline alone is not evidence of ongoing recruitment. The collector
// must have explicitly confirmed a rolling job within three Korean date days.
export function isFreshRolling(item,today=dateISO()){
  return item?.kind==='job'&&item.rolling===true&&item.deadline===null&&validDate(item.verifiedAt)&&
    validDate(today)&&item.verifiedAt<=today&&daysLeft(today,item.verifiedAt)<=3;
}
export function isActiveOpportunity(item,today=dateISO()){
  return (validDate(item?.deadline)&&item.deadline>=today)||isFreshRolling(item,today);
}
export function score(item, profile = DEFAULT_PROFILE) {
  return assessFit(item,profile);
}
export function filterItems(items, {kind='all', query='', track='all', includeClosed=false, sort='match', usePreferences=true}={}, profile=DEFAULT_PROFILE, today=dateISO()) {
  const needle=query.trim().toLowerCase();
  const pointCache=new Map();
  const points=x=>{if(!pointCache.has(x))pointCache.set(x,score(x,profile).points);return pointCache.get(x);};
  return items.filter(x=>
    (x.rolling!==true||isFreshRolling(x,today)) &&
    (!usePreferences||matchesPreferences(x,profile)) &&
    (kind==='all'||x.kind===kind) &&
    (track==='all'||x.track===track) &&
    (!needle||[x.title,x.organization,x.location,x.track,...x.tags].join(' ').toLowerCase().includes(needle)) &&
    (includeClosed||daysLeft(x.deadline,today)===null||daysLeft(x.deadline,today)>=0)
  ).sort((a,b)=>{
    const deadline=(x)=>x.deadline||'9999-12-31';
    const d=deadline(a).localeCompare(deadline(b));
    return sort==='deadline'?d:points(b)-points(a)||d;
  });
}
export function newState() {
  return {mode:'demo',profile:{...EXTRA_PROFILE,skills:[],portfolioTopics:[],types:[],keywords:[...DEFAULT_PROFILE.keywords],regions:[...DEFAULT_PROFILE.regions]}, tracking:{demo:{},live:{}},tasks:{demo:[],live:[]},projects:{demo:[],live:[]}};
}
export function safeURL(value) {
  try {const u=new URL(value); return u.protocol==='https:' && !u.username&&!u.password ? u.href : null;} catch{return null;}
}
export function validDate(value) {
  return typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value+'T00:00:00Z')) && new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
}
export function validId(id) {
  return typeof id==='string' && /^[a-zA-Z0-9_-]+$/.test(id) && !['__proto__','constructor','prototype'].includes(id);
}
export function validateOpportunity(o) {
  if (!o || typeof o!=='object') throw Error('공고는 객체여야 합니다.');
  for(const key of ['id','organization','title','location','track']) if(typeof o[key]!=='string'||!o[key].trim()) throw Error('필수 필드: '+key);
  if(!validId(o.id)) throw Error('잘못된 ID: '+o.id);
  if(!['job','contest','program'].includes(o.kind)) throw Error('지원하지 않는 종류: '+o.kind);
  if(o.deadline!==null&&!validDate(o.deadline)) throw Error('마감일 형식 오류: '+o.id);
  if((o.rolling!==undefined&&typeof o.rolling!=='boolean')||(o.rolling===true&&(o.kind!=='job'||o.deadline!==null)))throw Error('상시모집 형식 오류: '+o.id);
  if(!Array.isArray(o.tags)||!o.tags.every(t=>typeof t==='string'&&t.trim())) throw Error('태그 형식 오류: '+o.id);
  if(!safeURL(o.sourceUrl)) throw Error('출처는 HTTPS URL이어야 합니다: '+o.id);
  if(!validDate(o.verifiedAt)) throw Error('확인일 오류: '+o.id);
  const extra={...normalizeCareerFields(o),...normalizeMaterials(o)}; for(const k of ['reason','tip','portfolio','summary','eligibility','submission','closingEvidence','closeTime','education','preferred','benefits'])if(typeof o[k]==='string'&&o[k].trim())extra[k]=o[k].slice(0,600);
  if(['intern','entry','contest','startup','policy'].includes(o.category))extra.category=o.category;
  if(typeof o.zeroExperience==='boolean')extra.zeroExperience=o.zeroExperience;
  if(o.rolling===true)extra.rolling=true;
  return {...extra,id:o.id,kind:o.kind,organization:o.organization,title:o.title,location:o.location,track:o.track,deadline:o.deadline,tags:o.tags,sourceUrl:safeURL(o.sourceUrl),verifiedAt:o.verifiedAt};
}
export function normalizeOpportunities(items) {
  if(!Array.isArray(items)) throw Error('공고 목록은 배열이어야 합니다.');
  const seen=new Set();
  return items.map(o=>{
    const result=validateOpportunity(o);
    if(seen.has(result.id)) throw Error('중복 ID: '+result.id);
    seen.add(result.id);
    return result;
  }).sort((a,b)=>a.id.localeCompare(b.id));
}

