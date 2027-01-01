import {assessFit,EXTRA_PROFILE,matchesPreferences,matchType} from './fit.js';
import {normalizeCareerFields} from './career.js';
import {normalizeMaterials} from './application-materials.js';
import {blankMatchProfile} from './profile-model.js';
export const STATUSES = Object.freeze(['관심', '지원 준비', '지원 완료', '면접', '종료']);
// 지원·참여를 이미 시작한 것으로 보는 상태. 홈 KPI '지원·참여 완료'에 사용합니다.
export const ACTIVE_STATUSES = Object.freeze(['지원 완료', '면접', '종료']);
export const URGENT_DAYS = 7;
export const HOT_DAYS = 3;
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
// P0-4: D-day label used by cards, calendar and server-side summaries.
export function ddayLabel(deadline, today = dateISO()) {
  return deadlineLabel(deadline, today);
}
// 긴급도(마감 임박): 오늘(D-0)부터 7일 이내. 지난 공고는 제외합니다.
export function isUrgent(deadline, today = dateISO(), limit = URGENT_DAYS) {
  const days = daysLeft(deadline, today);
  return days !== null && days >= 0 && days <= limit;
}
// D-3 빨강(hot) / D-7 파랑(soon) / 이후 기본(later) / 지남(closed)
export function ddayTone(deadline, today = dateISO()) {
  const days = daysLeft(deadline, today);
  if (days === null) return 'none';
  if (days < 0) return 'closed';
  if (days <= HOT_DAYS) return 'hot';
  if (days <= URGENT_DAYS) return 'soon';
  return 'later';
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
// P0-4: 한 공고의 D-day·긴급도·색·활성 여부·적합도 근거를 한 곳에서 계산합니다.
export function computeOpportunityMeta(item, {today=dateISO(), profile=DEFAULT_PROFILE}={}) {
  const rolling=isFreshRolling(item,today);
  const days=rolling?null:daysLeft(item.deadline,today);
  const closed=!rolling&&days!==null&&days<0;
  const urgent=!rolling&&days!==null&&days>=0&&days<=URGENT_DAYS;
  const tone=rolling?'rolling':ddayTone(item.deadline,today);
  return {...item,meta:{
    daysLeft:days,
    ddayLabel:rolling?'채용 시 마감':ddayLabel(item.deadline,today),
    urgent,tone,closed,active:!closed,rolling,
    fit:assessFit(item,profile)
  }};
}
// 기본 정렬: 적합도↓ → 마감↑ → id↑. 'deadline' 정렬도 같은 마감 기준을 씁니다.
export function sortOpportunities(items, {sort='match', profile=DEFAULT_PROFILE, today=dateISO()}={}) {
  const cache=new Map();
  const points=item=>{if(!cache.has(item))cache.set(item,assessFit(item,profile).points);return cache.get(item);};
  const deadline=item=>isFreshRolling(item,today)||!item.deadline?'9999-12-31':item.deadline;
  return [...items].sort((a,b)=>{
    const byDeadline=deadline(a).localeCompare(deadline(b))||String(a.id).localeCompare(String(b.id));
    if(sort==='deadline')return deadline(a).localeCompare(deadline(b))||points(b)-points(a)||String(a.id).localeCompare(String(b.id));
    return points(b)-points(a)||byDeadline;
  });
}
// P0-4: 활성 목록 기준 집계. 마감 지난 공고는 삭제하지 않고 활성 집계에서만 뺍니다.
export function computeCounts(items, {today=dateISO(), tracking={}}={}) {
  const counts={total:0,urgent:0,dueToday:0,applied:0,results:0,withMail:0,closed:0,rolling:0,nearest:null,byCategory:{}};
  for(const item of items){
    const fresh=isFreshRolling(item,today);
    const days=daysLeft(item.deadline,today);
    if(!fresh&&!(validDate(item?.deadline)&&item.deadline>=today)){if(days!==null&&days<0)counts.closed++;continue;}
    counts.total++;
    const category=matchType(item);
    counts.byCategory[category]=(counts.byCategory[category]||0)+1;
    if(fresh){counts.rolling++;continue;}
    if(!counts.nearest||item.deadline<counts.nearest)counts.nearest=item.deadline;
    if(days<=URGENT_DAYS){counts.urgent++;if(days===0)counts.dueToday++;}
  }
  for(const row of Object.values(tracking||{}))if(ACTIVE_STATUSES.includes(row?.status))counts.applied++;
  for(const item of items)if(item?.mailResult&&typeof item.mailResult==='object'){counts.withMail++;counts.results++;}
  return counts;
}
export function filterItems(items, {kind='all', query='', track='all', includeClosed=false, sort='match', usePreferences=true}={}, profile=DEFAULT_PROFILE, today=dateISO()) {
  const needle=query.trim().toLowerCase();
  const filtered=items.filter(x=>
    (x.rolling!==true||isFreshRolling(x,today)) &&
    (!usePreferences||matchesPreferences(x,profile)) &&
    (kind==='all'||x.kind===kind) &&
    (track==='all'||x.track===track) &&
    (!needle||[x.title,x.organization,x.location,x.track,...x.tags].join(' ').toLowerCase().includes(needle)) &&
    (includeClosed||daysLeft(x.deadline,today)===null||daysLeft(x.deadline,today)>=0)
  );
  return sortOpportunities(filtered,{sort,profile,today});
}
export function newState() {
  return {mode:'demo',profile:{...EXTRA_PROFILE,skills:[],portfolioTopics:[],types:[],keywords:[...DEFAULT_PROFILE.keywords],regions:[...DEFAULT_PROFILE.regions]},matchProfile:blankMatchProfile(),tracking:{demo:{},live:{}},tasks:{demo:[],live:[]},projects:{demo:[],live:[]}};
}
export function safeURL(value) {
  try {const u=new URL(value); return u.protocol==='https:' && !u.username&&!u.password ? u.href : null;} catch{return null;}
}
export function validDate(value) {
  return typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value+'T00:00:00Z')) && new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
}
export function validId(id) {
  // ':' is allowed so externally-shaped feed IDs (for example lk:371466) keep their original value.
  return typeof id==='string' && /^[a-zA-Z0-9_:-]+$/.test(id) && !['__proto__','constructor','prototype'].includes(id);
}
export const SCORE_BREAK_MAX = Object.freeze({job:35,skill:25,portfolio:20,burden:10,benefit:10});
export function normalizeScoreBreak(value) {
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  const out={};let any=false;
  for(const [key,max] of Object.entries(SCORE_BREAK_MAX)){
    const raw=value[key];if(raw===undefined||raw===null||raw==='')continue;
    const n=Number(raw);if(!Number.isFinite(n))continue;
    out[key]=Math.min(max,Math.max(0,Math.round(n)));any=true;
  }
  return any?out:null;
}
export function normalizeMailResult(value) {
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  const pick=(key,max)=>{const v=value[key];return typeof v==='string'&&v.trim()?v.trim().slice(0,max):'';};
  const out={status:pick('status',60),subject:pick('subject',300),receivedAt:pick('receivedAt',40),summary:pick('summary',600)};
  return Object.values(out).some(Boolean)?out:null;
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
  const extra={...normalizeCareerFields(o),...normalizeMaterials(o)}; for(const k of ['reason','tip','portfolio','summary','eligibility','submission','closingEvidence','closeTime','education','preferred','benefits','prep','matchNote'])if(typeof o[k]==='string'&&o[k].trim())extra[k]=o[k].slice(0,600);
  if(['intern','entry','contest','startup','policy'].includes(o.category))extra.category=o.category;
  if(typeof o.zeroExperience==='boolean')extra.zeroExperience=o.zeroExperience;
  if(o.rolling===true)extra.rolling=true;
  if(o.score!==undefined&&o.score!==null&&o.score!==''){const n=Number(o.score);if(Number.isFinite(n)&&n>=0&&n<=100)extra.score=Math.round(n);}
  const scoreBreak=normalizeScoreBreak(o.scoreBreak);if(scoreBreak)extra.scoreBreak=scoreBreak;
  const mailResult=normalizeMailResult(o.mailResult);if(mailResult)extra.mailResult=mailResult;
  const applyUrl=safeURL(o.applyUrl);if(applyUrl)extra.applyUrl=applyUrl;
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
// P0-5: Pickle 인턴 대시보드(internships.json) 형태의 필드를 기존 opportunities.json
// 스키마로 호환 매핑합니다. 이미 기존 스키마인 항목은 그대로 통과시킵니다.
export function mapOpportunityCompat(raw) {
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return raw;
  const external=!('organization' in raw)&&('company' in raw||'job_cat' in raw||'detail_url' in raw||'verified_at' in raw||'score_break' in raw);
  if(!external)return raw;
  const text=(...list)=>list.find(x=>typeof x==='string'&&x.trim())?.trim();
  const tags=Array.isArray(raw.tags)?raw.tags.filter(x=>typeof x==='string'&&x.trim()):[];
  const rawDeadline=raw.deadline;
  const deadline=rawDeadline===undefined||rawDeadline===null||rawDeadline===''?null:typeof rawDeadline==='string'?rawDeadline.trim().slice(0,10):rawDeadline;
  const closeTime=text(raw.closeTime,raw.deadline_time);
  const kind=raw.kind??(raw.category==='contest'?'contest':['startup','policy'].includes(raw.category)?'program':'job');
  const category=raw.category??(/인턴/.test(raw.employment||'')||tags.includes('인턴')?'intern':undefined);
  const benefits=text(raw.benefits,[raw.pay,raw.work_time,raw.duration].filter(x=>typeof x==='string'&&x.trim()).join(' · '));
  const mailRaw=raw.mailResult??raw.mail_result;
  const mailResult=mailRaw&&typeof mailRaw==='object'&&!Array.isArray(mailRaw)?{...mailRaw,...(mailRaw.receivedAt===undefined&&mailRaw.received_at!==undefined?{receivedAt:mailRaw.received_at}:{})}:mailRaw;
  const mapped={
    ...raw,
    id:raw.id,
    kind,
    ...(category?{category}:{}),
    organization:text(raw.organization,raw.company),
    title:raw.title,
    location:text(raw.location,raw.region)??'미확인',
    track:text(raw.track,raw.job_cat,raw.employment)??'미분류',
    deadline,
    closeTime:typeof closeTime==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(closeTime)?closeTime:(raw.closeTime||''),
    tags:tags.length?tags:(text(raw.job_cat)?[text(raw.job_cat)]:[]),
    sourceUrl:raw.sourceUrl??raw.detail_url??raw.detailUrl,
    applyUrl:raw.applyUrl??raw.apply_url,
    verifiedAt:raw.verifiedAt??raw.verified_at,
    summary:text(raw.summary,raw.duties),
    eligibility:text(raw.eligibility,raw.requirements),
    benefits,
    closingEvidence:text(raw.closingEvidence,raw.deadline_note),
    submission:text(raw.submission,raw.apply_method),
    score:raw.score,
    scoreBreak:raw.scoreBreak??raw.score_break,
    mailResult,
    matchNote:text(raw.matchNote,raw.match),
    prep:raw.prep,
    tip:text(raw.tip,raw.prep)
  };
  return mapped;
}
// 공개 피드용: 호환 매핑 → 검증 → 기존 id 보존, 중복 id는 먼저 나온 항목만 유지합니다.
export function normalizeFeedOpportunities(items) {
  if(!Array.isArray(items)) throw Error('공고 목록은 배열이어야 합니다.');
  const seen=new Set(),result=[];
  for(const raw of items){
    const mapped=validateOpportunity(mapOpportunityCompat(raw));
    if(seen.has(mapped.id))continue;
    seen.add(mapped.id);result.push(mapped);
  }
  return result.sort((a,b)=>a.id.localeCompare(b.id));
}
