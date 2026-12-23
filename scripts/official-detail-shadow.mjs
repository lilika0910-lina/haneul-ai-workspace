/**
 * Read-only candidate detail pre-extraction. Never fetches, publishes, or
 * interprets page instructions. Input snapshots must be supplied by an
 * authorized discovery/review process with an independently confirmed link.
 */
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {performance} from 'node:perf_hooks';

const MAX_HTML=2_000_000;
const MAX_ROWS=12000;
const text=v=>typeof v==='string'?v.trim():'';
const nameKey=v=>text(v).normalize('NFKC').toLowerCase()
  .replace(/(?:주식회사|유한회사|\(주\)|\(유\)|㈜)/g,'')
  .replace(/[^\p{L}\p{N}]/gu,'');
const titleKey=(v,orgAliases)=> {
  let s=text(v).normalize('NFKC');
  // Do not strip arbitrary bracket qualifiers (region, special track, etc).
  const prefix=s.match(/^\s*[\[(【]([^\])】]+)[\])】]\s*/u);
  if(prefix&&orgAliases.has(nameKey(prefix[1])))s=s.slice(prefix[0].length);
  return s.toLowerCase().replace(/\s*(채용|모집)\s*$/u,'')
    .replace(/[^\p{L}\p{N}]/gu,'');
};
const safeSourceURL=v=>{
  try {
    const u=new URL(v);
    if(u.protocol!=='https:'||u.username||u.password||u.port||
      !u.hostname.includes('.')||/^\[|^\d+[.]/.test(u.hostname)||
      /(?:^|\.)(?:localhost|local|internal)$/.test(u.hostname)||
      [...u.searchParams.keys()].some(k=>/token|password|passwd|secret|session|auth|apikey|api_key|signature/i.test(k))) return null;
    u.hash=''; u.searchParams.sort();
    return u.href;
  }catch{return null;}
};
const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)
  && !Number.isNaN(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const dateKST=d=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
function parseDate(v) {
  const raw=text(v);
  if(validDate(raw))return {date:raw,precision:'date'};
  // Never assume a timezone or 23:59 for date-only deadlines.
  if(!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(raw)
    ||!validDate(raw.slice(0,10)))return null;
  const time=Date.parse(raw);
  return Number.isFinite(time)?{date:dateKST(new Date(time)),precision:'instant',instant:new Date(time).toISOString()}:null;
}
const postingType=v=>(Array.isArray(v)?v:[v]).some(x=>typeof x==='string'&&/^(?:https?:\/\/schema\.org\/)?JobPosting$/.test(x));
function collectNodes(obj,out,depth=0){
  if(depth>12||!obj||typeof obj!=='object'||out.length>=100)return;
  if(Array.isArray(obj)){for(const item of obj.slice(0,100))collectNodes(item,out,depth+1);return;}
  if(postingType(obj['@type']))out.push(obj);
  for(const k of ['@graph','mainEntity','itemListElement','item'])if(obj[k])collectNodes(obj[k],out,depth+1);
}
export function parseJobPostings(html) {
  const result={nodes:[],parseErrors:0};
  if(typeof html!=='string'||Buffer.byteLength(html,'utf8')>MAX_HTML)return {...result,oversize:true};
  for(const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)){
    if(!/(?:^|\s)type\s*=\s*(?:"application\/ld\+json"|'application\/ld\+json'|application\/ld\+json(?=\s|$))/i.test(match[1]))continue;
    try{collectNodes(JSON.parse(match[2]),result.nodes);}catch{result.parseErrors++;}
  }
  return result;
}
// Return evidence flags only: not copied posting descriptions or inferred
// candidate eligibility. The original remains the reviewer's source.
function hasValue(v,depth=0){
  if(depth>3)return false;
  if(typeof v==='string')return v.replace(/<[^>]*>/g,'').trim().length>0;
  if(Array.isArray(v))return v.some(x=>hasValue(x,depth+1));
  if(v&&typeof v==='object')return ['name','description','credentialCategory','monthsOfExperience'].some(k=>hasValue(v[k],depth+1));
  return typeof v==='number'&&Number.isFinite(v)&&v>=0;
}
export function extractCandidateEvidence(candidate,source,snapshot,{now=new Date()}={}){
  const id=text(candidate?.id);
  const out={candidateId:id,reviewRequired:true,status:'review',reasons:[],metadataComplete:false};
  const finish=(...r)=>({...out,reasons:[...out.reasons,...r]});
  if(!id||candidate?.kind!=='job'||!text(candidate.title)||!text(candidate.organization))return finish('invalid_or_non_job_candidate');
  if(!source||source.candidateId!==id||source.publicAccessConfirmed!==true||!validDate(source.confirmedDate)||source.confirmedDate>dateKST(now))
    return finish('official_source_confirmation_missing');
  const officialUrl=safeSourceURL(source.url);
  if(!officialUrl)return finish('official_source_unsafe_url');
  out.officialUrl=officialUrl;
  if(!snapshot||snapshot.candidateId!==id)return finish('public_snapshot_missing');
  if(snapshot.publicAccessConfirmed!==true||safeSourceURL(snapshot.url)!==officialUrl)return finish('snapshot_source_unconfirmed_or_mismatch');
  if(!snapshot.observedAt||!parseDate(snapshot.observedAt)?.instant||Date.parse(snapshot.observedAt)>now.getTime())
    return finish('snapshot_timestamp_invalid');
  if(dateKST(new Date(snapshot.observedAt))!==dateKST(now))return finish('snapshot_not_from_current_kst_date');
  out.observedAt=snapshot.observedAt;
  const orgAliases=new Set([candidate.organization,...(Array.isArray(source.organizationAliases)?source.organizationAliases:[])].map(nameKey).filter(Boolean));
  const titles=new Set([candidate.title,...(Array.isArray(source.titleAliases)?source.titleAliases:[])].map(v=>titleKey(v,orgAliases)).filter(Boolean));
  const parsed=parseJobPostings(snapshot.html);
  out.jobPostingCount=parsed.nodes.length;
  out.parseErrors=parsed.parseErrors;
  if(parsed.oversize)return finish('invalid_or_oversized_html');
  if(!parsed.nodes.length)return finish(parsed.parseErrors?'jsonld_parse_error':'jobposting_not_found');
  const matched=parsed.nodes.filter(p=>titles.has(titleKey(p.title,orgAliases))&&orgAliases.has(nameKey(p.hiringOrganization?.name)));
  if(matched.length!==1)return finish(matched.length?'ambiguous_identity':'title_or_organization_mismatch');
  out.identityMatched=true;
  const p=matched[0];
  if(p.url&&safeSourceURL(p.url)!==officialUrl)return finish('posting_url_mismatch');
  const posted=parseDate(p.datePosted);
  const deadline=parseDate(p.validThrough);
  const qualificationFields=['qualifications','educationRequirements','experienceRequirements','skills','eligibilityToWorkRequirement'].filter(k=>hasValue(p[k]));
  const coreQualificationFields=qualificationFields.filter(k=>k!=='skills'&&k!=='eligibilityToWorkRequirement');
  out.fields={datePosted:posted,deadline,qualificationFields,descriptionPresent:hasValue(p.description),
    employmentTypePresent:hasValue(p.employmentType),locationPresent:hasValue(p.jobLocation?.address?.addressLocality)||hasValue(p.jobLocation?.address?.addressRegion)};
  const today=dateKST(now);
  if(!posted)out.reasons.push('posting_date_missing_or_invalid');
  else if(posted.date>today||(posted.instant&&Date.parse(posted.instant)>now.getTime()))out.reasons.push('future_posting_date');
  if(!deadline)out.reasons.push('deadline_missing_or_rolling');
  else {
    if(deadline.date<today||(deadline.instant&&Date.parse(deadline.instant)<=now.getTime()))out.reasons.push('deadline_past');
    if(deadline.date===today&&!deadline.instant)out.reasons.push('same_day_deadline_time_unknown');
    if(validDate(candidate.deadline)&&candidate.deadline!==deadline.date)out.reasons.push('candidate_deadline_conflict');
    if(posted&&deadline.date<posted.date)out.reasons.push('date_order_conflict');
    if(posted?.instant&&deadline.instant&&Date.parse(deadline.instant)<Date.parse(posted.instant))out.reasons.push('date_order_conflict');
  }
  if(!coreQualificationFields.length)out.reasons.push('structured_qualification_missing');
  if(parsed.parseErrors)out.reasons.push('other_jsonld_parse_error');
  out.metadataComplete=out.reasons.length===0;
  out.status=out.metadataComplete?'metadata_complete_review':'metadata_incomplete_review';
  // This is an extraction readiness signal, not verified/open/publishable.
  out.reasons=[...new Set([...out.reasons,'visible_original_and_open_status_review_required'])];
  return out;
}
function byCandidate(rows,label) {
  if(!Array.isArray(rows))throw Error(label+' must be an array');
  const m=new Map();
  for(const row of rows){
    const key=text(row?.candidateId);
    if(!key||m.has(key))throw Error(label+' has missing or duplicate candidateId');
    m.set(key,row);
  }
  return m;
}
const ms=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:null;
const round=v=>Math.round(v*1000)/1000;
export function runShadowBatch(input,{now=new Date()}={}){
  if(!Array.isArray(input?.candidates)||input.candidates.length>MAX_ROWS)throw Error('invalid candidate array');
  const sources=byCandidate(input.officialSources,'officialSources');
  const snapshots=byCandidate(input.snapshots,'snapshots');
  const rows=[],seen=new Set(),start=performance.now();
  for(const candidate of input.candidates){
    const id=text(candidate?.id);
    if(!id||seen.has(id))throw Error('missing or duplicate candidate id');
    seen.add(id);
    const t=performance.now(),snapshot=snapshots.get(id);
    const evidence=extractCandidateEvidence(candidate,sources.get(id),snapshot,{now});
    const parseMs=round(performance.now()-t);
    const discoveryMs=ms(snapshot?.discoveryMs),fetchMs=ms(snapshot?.fetchMs);
    rows.push({...evidence,parseMs,discoveryMs,fetchMs,
      perCandidateStageMs:discoveryMs===null||fetchMs===null?null:round(discoveryMs+fetchMs+parseMs)});
  }
  const localWallMs=round(performance.now()-start),total=rows.length;
  const ready=rows.filter(x=>x.metadataComplete).length,timed=rows.filter(x=>x.perCandidateStageMs!==null);
  const timeValues=timed.map(x=>x.perCandidateStageMs).sort((a,b)=>a-b);
  return {schemaVersion:1,mode:'shadow_review_only',checkedAt:now.toISOString(),total,
    metadataComplete:ready,metadataCompleteRate:total?round(ready/total):null,
    identityMatched:rows.filter(x=>x.identityMatched).length,manualReviewRequired:total,
    localWallMs,meanLocalWallMsPerCandidate:total?round(localWallMs/total):null,
    upstreamTiming:{measuredCandidates:timed.length,meanStageMs:timed.length?round(timeValues.reduce((a,b)=>a+b,0)/timed.length):null,
      medianStageMs:timed.length?round((timeValues[Math.floor((timed.length-1)/2)]+timeValues[Math.floor(timed.length/2)])/2):null,
      note:'Provided discovery/fetch + local extraction stage times; not batch elapsed or manual-review time.'},
    reasonCounts:Object.fromEntries([...new Set(rows.flatMap(x=>x.reasons))].sort().map(k=>[k,rows.filter(r=>r.reasons.includes(k)).length])),rows};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const args=process.argv.slice(2);
  if(args.length!==2||args[0]!=='--input')throw Error('Usage: node scripts/official-detail-shadow.mjs --input <local JSON>');
  const input=JSON.parse(await readFile(args[1],'utf8'));
  process.stdout.write(JSON.stringify(runShadowBatch(input),null,2)+'\n');
}
