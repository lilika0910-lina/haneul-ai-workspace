// These facets describe a posting, not a candidate's personal eligibility.
export const SECTORS=Object.freeze({all:'전체',public:'공공기관·공기업',bank:'은행',finance:'공제회·기타 금융'});
export const WORK_REGIONS=Object.freeze({all:'전체 근무지',jeonbuk:'전북 (전주·완주·익산 등)',jeonnam:'광주·전남',both:'전북·광주전남',nationwide:'전국·지역 미정'});
export const TALENT_SCOPES=Object.freeze({all:'전체',jeonbuk:'전북 지역인재',jeonnam:'전남·광주전남 지역인재',honam:'호남권',noncapital:'비수도권',other:'기타 지역',unknown:'권역 미확인'});
export const TALENT_MECHANISMS=Object.freeze({all:'전체',quota:'채용목표제',bonus:'가점·우대',restricted:'지역 제한전형',mentioned:'언급·방식 미확인'});
const compact=v=>String(v??'').normalize('NFKC').replace(/\s+/g,'').toLowerCase();
const name=v=>compact(v).replace(/^(?:\(주\)|\(재\)|\(사\)|주식회사|재단법인|사단법인)/,'').replace(/\([^)]*\)$/,'');
const banks=new Set(['국민은행','kb국민은행','kb은행','신한은행','우리은행','하나은행','keb하나은행','기업은행','ibk기업은행','농협은행','nh농협은행','수협은행','sh수협은행','광주은행','전북은행','jb전북은행','부산은행','bnk부산은행','경남은행','bnk경남은행','im뱅크','대구은행','제주은행','카카오뱅크','케이뱅크','토스뱅크','한국산업은행','산업은행','kdb산업은행','한국수출입은행','수출입은행','한국은행'].map(name));
const publicNames=new Set(['국민연금공단','국민건강보험공단','근로복지공단','한국전기안전공사','한국국토정보공사','lx한국국토정보공사','한국전력공사','한국농어촌공사','전력거래소','한국전력거래소','한국가스공사','대한무역투자진흥공사','주택도시보증공사','한국토지주택공사','한국부동산원','한국주택금융공사','한국농업기술진흥원','국가식품클러스터진흥원','한국식품산업클러스터진흥원','한국남동발전','한국남부발전','한국중부발전','한국서부발전','한국동서발전','한국통계진흥원','신용보증기금','기술보증기금','예금보험공사','한국자산관리공사','한국환경연구원','한국직업능력연구원','한국개발연구원','국토연구원','우체국금융개발원','한국학중앙연구원','대한법률구조공단','국가수리과학연구소','국립암센터','선박해양플랜트연구소','강원랜드','행정안전부','새만금개발공사','사립학교교직원연금공단'].map(name));
const financialNames=new Set(['한국교직원공제회','대한지방행정공제회','군인공제회','경찰공제회','과학기술인공제회','건설근로자공제회','신용보증기금','기술보증기금','예금보험공사','한국주택금융공사','우체국금융개발원','한국증권금융','한국예탁결제원','신한투자증권','한국투자증권','nh투자증권','kb증권','미래에셋증권','키움증권','한국펀드평가','연합자산관리','uamco'].map(name));
const publicBankNames=new Set(['ibk기업은행','기업은행','한국산업은행','산업은행','kdb산업은행','한국수출입은행','수출입은행','한국은행'].map(name));
const validKey=(obj,k)=>typeof k==='string'&&k!=='all'&&Object.hasOwn(obj,k);
export function normalizeCareerFields(o){
  const out={};
  if(Array.isArray(o.employerSectors)){
    const values=[...new Set(o.employerSectors.filter(k=>validKey(SECTORS,k)))];
    if(values.length)out.employerSectors=values;
  }
  if(Array.isArray(o.regionalTalent)){
    const seen=new Set(), rows=[];
    for(const x of o.regionalTalent.slice(0,12)){
      if(!x||!validKey(TALENT_SCOPES,x.scope)||!validKey(TALENT_MECHANISMS,x.mechanism)||typeof x.evidence!=='string'||!x.evidence.trim())continue;
      // A vague mention cannot certify a specific regional scope or benefit.
      const scope=x.mechanism==='mentioned'?'unknown':x.scope;
      const key=scope+':'+x.mechanism;
      if(seen.has(key))continue;
      seen.add(key);rows.push({scope,mechanism:x.mechanism,evidence:x.evidence.trim().slice(0,450)});
    }
    if(rows.length)out.regionalTalent=rows;
  }
  return out;
}
export function employerSectors(o,{pending=false}={}){
  if(o.kind!=='job')return [];
  const sectors=new Set(pending?[]:normalizeCareerFields(o).employerSectors||[]);
  const n=name(o.organization);
  let host='';try{host=new URL(o.sourceUrl).hostname;}catch{}
  if(host==='job.alio.go.kr'||host==='www.alio.go.kr'||host==='alio.go.kr'||host==='job.cleaneye.go.kr'||publicNames.has(n)||publicBankNames.has(n))sectors.add('public');
  if(banks.has(n))sectors.add('bank');
  if(financialNames.has(n))sectors.add('finance');
  if(o.isDemo&&o.track==='공공기관')sectors.add('public');
  if(o.isDemo&&o.track==='금융')sectors.add('finance');
  return [...sectors];
}
export function regionalTalent(o){
  const explicit=normalizeCareerFields(o).regionalTalent;
  if(explicit?.length)return explicit;
  // Legacy prose may mention a preference. Do not infer region or quota from job location.
  for(const v of [o.preferred,o.eligibility,o.title]){
    if(typeof v==='string'&&/(?:이전\s*지역\s*인재|지역\s*인재|향토\s*인재|비수도권\s*인재)/.test(v))return [{scope:'unknown',mechanism:'mentioned',evidence:v.slice(0,450)}];
  }
  return [];
}
export function workplaceRegions(o){
  const loc=compact(o.location);
  const values=[];
  if(/전북|전라북도|전주시?|완주|익산|군산|김제|정읍|남원|진안|무주|장수|임실|순창|고창|부안/.test(loc))values.push('jeonbuk');
  if(/전남|전라남도|광주|나주|목포|여수|순천|광양|담양|곡성|구례|고흥|보성|화순|장흥|강진|해남|영암|무안|함평|영광|장성|완도|진도|신안/.test(loc.replace(/경기(?:도)?광주(?:시)?/g,'')))values.push('jeonnam');
  if(/전국|미확인|미정|별도안내/.test(loc)||!loc)values.push('nationwide');
  return values;
}
export const defaultCareerFilters=()=>({sector:'all',workRegion:'all',talentScope:'all',mechanism:'all',jobType:'all'});
export function careerMatches(o,f=defaultCareerFilters(),{pending=false}={}){
  const sectors=employerSectors(o,{pending});
  if(!sectors.length||(f.sector!=='all'&&!sectors.includes(f.sector)))return false;
  if(f.jobType!=='all'&&o.category!==f.jobType)return false;
  const w=f.workRegion;
  if(w!=='all'&&(pending||!(w==='both'?workplaceRegions(o).some(x=>x==='jeonbuk'||x==='jeonnam'):workplaceRegions(o).includes(w))))return false;
  const hasTalentFilter=f.talentScope!=='all'||f.mechanism!=='all';
  const matchesScope=x=>f.talentScope==='all'||x.scope===f.talentScope||f.talentScope==='target'&&['jeonbuk','jeonnam','honam','noncapital'].includes(x.scope);
  if(hasTalentFilter){
    if(pending)return false;
    if(!regionalTalent(o).some(x=>matchesScope(x)&&(f.mechanism==='all'||x.mechanism===f.mechanism)))return false;
  }
  return true;
}
export function talentLabel(row){
  return TALENT_SCOPES[row.scope]+' · '+TALENT_MECHANISMS[row.mechanism];
}
