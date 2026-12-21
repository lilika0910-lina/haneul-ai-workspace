import {dateISO,validDate} from './model.js';

export const candidateSources=Object.freeze({
  linkareer:{label:'링커리어',host:'linkareer.com',path:/^\/activity\/(\d+)\/?$/,kinds:['job','contest']},
  alio:{label:'잡알리오',host:'job.alio.go.kr',path:/^\/recruitview\.do$/,id:'idx',kinds:['job']},
  bizinfo:{label:'기업마당',host:'www.bizinfo.go.kr',path:/^\/sii\/siia\/selectSIIA200Detail\.do$/,id:'pblancId',kinds:['program']},
  kstartup:{label:'K-Startup',host:'www.k-startup.go.kr',path:/^\/web\/contents\/bizpbanc-ongoing\.do$/,id:'pbancSn',fixed:{schM:'view'},kinds:['program']},
  thinkgood:{label:'씽굿',host:'thinkcontest.com',path:/^\/thinkgood\/user\/contest\/view\.do$/,id:'contest_pk',kinds:['contest']},
  wevity:{label:'위비티',host:'www.wevity.com',path:/^\/index_university\.php$/,id:'ix',fixed:{c:'find',s:'_university',gbn:'view'},kinds:['contest']}
});
const clean=(v,n)=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f]+/g,' ').replace(/\s+/g,' ').trim().slice(0,n):'';
const key=v=>clean(v,500).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const semantic=o=>{const a=key(o.title),b=key(o.organization);return a&&b?o.kind+':'+b+':'+a:null;};

export function candidateRef(value){
  if(typeof value!=='string'||value.length>600)return null;
  try{
    const url=new URL(value);
    if(url.protocol!=='https:'||url.username||url.password||url.port)return null;
    for(const [source,s] of Object.entries(candidateSources)){
      if(url.hostname!==s.host)continue;
      if(s.fixed&&Object.entries(s.fixed).some(([k,v])=>url.searchParams.get(k)!==v))continue;
      const match=s.path.exec(url.pathname);
      if(!match)continue;
      const id=s.id?url.searchParams.get(s.id):match[1];
      if(!id||!(source==='bizinfo'?/^PBLN_\d{1,24}$/:/^\d{1,20}$/).test(id))continue;
      url.hash='';url.search='';
      if(!s.id) url.pathname='/activity/'+id;
      for(const [k,v] of Object.entries(s.fixed||{}))url.searchParams.set(k,v);
      if(s.id)url.searchParams.set(s.id,id);
      return {id:source+'-'+id,source,sourceUrl:url.href};
    }
  }catch{}
  return null;
}

export function isExcludedTitle(title,kind){
  if(kind!=='job')return false;
  return /^\s*[\[(【]\s*(?:장애인|보훈(?:대상자)?|국가유공자|장애·보훈)\s*(?:전형|제한경쟁|채용)?\s*[\])】]\s*/.test(title)
    || /(?:장애인|보훈대상자|국가유공자)\s*(?:만\s*대상|제한(?:경쟁|채용)|특별전형|별도전형)|(?:제한경쟁|특별전형)\s*[\[(（]\s*(?:장애인|보훈|국가유공자)/.test(title)
    || (/(?:지역인재|향토인재).{0,12}(?:제한|전용|한정)|(?:지역인재|향토인재)\s*(?:특별전형|별도전형)/.test(title)&&/(?:강원|충남|충북|충청|경남|경북|경상|부산|울산|대구|제주|경기|서울|인천|대전|세종)/.test(title)&&!/(?:전남|전북|전라남|전라북|일반전형|전국전형)/.test(title));
}

export function normalizeCandidates(rows,verified=[],today=dateISO()){
  if(!Array.isArray(rows))return [];
  const ids=new Set(),labels=new Set();
  for(const row of verified){
    const ref=candidateRef(row.sourceUrl);
    if(ref)ids.add(ref.id);
    const label=semantic(row);if(label)labels.add(label);
  }
  const candidates=[];
  for(const row of rows.slice(0,12000)){
    if(!row||typeof row!=='object')continue;
    const ref=candidateRef(row.sourceUrl), title=clean(row.title,240), organization=clean(row.organization,120);
    if(!ref||!title||!candidateSources[ref.source].kinds.includes(row.kind)||!validDate(row.lastSeen)||row.lastSeen>today||isExcludedTitle(title,row.kind))continue;
    if(Date.parse(today)-Date.parse(row.lastSeen)>14*86400000)continue;
    const deadline=validDate(row.deadline)?row.deadline:null;
    if(deadline&&deadline<today)continue;
    const category=['intern','entry','contest','startup','policy'].includes(row.category)?row.category:null;
    candidates.push({...ref,title,organization,kind:row.kind,category,deadline,lastSeen:row.lastSeen});
  }
  return candidates.sort((a,b)=>b.lastSeen.localeCompare(a.lastSeen)||Number(Boolean(b.deadline))-Number(Boolean(a.deadline))).filter(row=>{
    const label=semantic(row);
    if(ids.has(row.id)||(label&&labels.has(label)))return false;
    ids.add(row.id);if(label)labels.add(label);return true;
  });
}
