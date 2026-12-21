import {pathToFileURL} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';
import {dateISO,validDate} from '../src/model.js';
import {candidateRef,normalizeCandidates} from '../src/candidates.js';

const listText=s=>s.replace(/<[^>]*>/g,' ').replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp|middot|ndash);/gi,(whole,e)=>{
  if(e.startsWith('#')){const n=e[1].toLowerCase()==='x'?parseInt(e.slice(2),16):Number(e.slice(1));return n>0&&n<=0x10ffff?String.fromCodePoint(n):'';}
  return ({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',middot:'·',ndash:'–'})[e.toLowerCase()]||whole;
}).replace(/\s+/g,' ').trim();
const scopedContest=s=>!/(?:서포터즈|기자단|앰[배버]서더|앰버서더|체험단|원정대|봉사단|동아리|자격증|교육생|박람회|포럼|설명회|워크숍|아카데미)/i.test(s)||/(?:공모전|해커톤|경진대회|챌린지|콘테스트)/i.test(s);
const toURL=(value,base)=>{try{return new URL(value.replace(/&amp;/g,'&'),base).href;}catch{return '';}};
const linkIter=html=>html.matchAll(/<a\b[^>]*\bhref\s*=\s*(['"])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi);
const cells=html=>[...html.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(m=>listText(m[1]));
const parseDate=s=>{
  const m=s?.match(/^(\d{2}|\d{4})[.-](\d{2})[.-](\d{2})/);
  const d=m?(m[1].length===2?'20':'')+m[1]+'-'+m[2]+'-'+m[3]:null;
  return validDate(d)?d:null;
};
const basic=(sourceUrl,title,kind,category,organization,deadline)=>({sourceUrl,title,kind,category,organization,deadline});
const isStartupTitle=t=>!/주관기관|멘토기관|운영기관|수행기관|위탁기관|입찰|용역|특별귀화/.test(t);
export function parseList(source,html,page){
  if(source.startsWith('linkareer-')){
    const mode=source.split('-')[1];
    const s=html.match(/<script\b[^>]*\bid=["']__NEXT_DATA__["'][^>]*>([\s\S]+?)<\/script>/i);
    if(!s)return [];
    const cache=JSON.parse(s[1])?.props?.pageProps?.__APOLLO_STATE__;
    const query=Object.entries(cache?.ROOT_QUERY||{}).find(([k])=>k.startsWith('activities(')&&k.includes('"page":'+page+',')&&k.includes('"status":"OPEN"'));
    const result=[];
    for(const n of query?.[1]?.nodes||[]){
      const x=cache[n.__ref];
      if(!x||!x.title||!x.id)continue;
      if(mode==='contest'&&!scopedContest(x.title))continue;
      if(mode!=='contest'&&!x.jobTypes?.some(k=>['INTERN','NEW'].includes(k)))continue;
      const deadline=x.recruitType!=='ASAP'&&Number.isFinite(x.recruitCloseAt)&&x.recruitCloseAt>0?dateISO(new Date(x.recruitCloseAt)):null;
      result.push(basic('https://linkareer.com/activity/'+x.id,x.title,mode==='contest'?'contest':'job',mode==='contest'?'contest':x.jobTypes.includes('INTERN')?'intern':'entry',x.organizationName,deadline));
    }
    return result;
  }
  if(source==='bizinfo'||source==='alio'){
    const biz=source==='bizinfo',result=[];
    for(const block of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)){
      const row=block[1], fields=cells(row);
      const m=[...linkIter(row)].find(a=>biz?a[2].includes('pblancId=PBLN_'):a[2].includes('recruitview.do')&&a[2].includes('idx='));
      if(!m)continue;
      const title=listText(m[3]);
      if(biz){
        if(!(/창업/.test(fields[1])||/창업|스타트업|창업기업|보육|입주기업|사업화/.test(title))||!isStartupTitle(title))continue;
        const [start,end]=(fields[3]||'').split(/\s*~\s*/).map(parseDate);
        if(start&&start>dateISO())continue;
        result.push(basic(toURL(m[2],'https://www.bizinfo.go.kr'),title,'program','startup',fields[5]||fields[4],end));
      }else if(/진행\s*중|접수\s*중/.test(fields.at(-1)||'')&&!/수련생|교육생|경력직|경력사원|박사후|교수|임원|원장 모집|전공의/.test(title)){
        result.push(basic(toURL(m[2],'https://job.alio.go.kr'),title,'job',/인턴/.test(title)?'intern':null,fields[3],parseDate(fields.at(-2))));
      }
    }
    return result;
  }
  if(source==='kstartup'){
    const result=[];
    for(const m of html.matchAll(/<a\b[^>]*\bhref\s*=\s*['"]javascript:go_view\((\d+)\);?['"][^>]*>([\s\S]*?)<\/a>/gi)){
      const title=listText(m[2].match(/<p\b[^>]*class=["']tit["'][^>]*>([\s\S]*?)<\/p>/i)?.[1]||'');
      if(!title||!isStartupTitle(title)||!/모집|사업화|지원|입주|선발|팁스/i.test(title))continue;
      const date=m[2].match(/마감일자\s*(\d{4}-\d{2}-\d{2})/);
      const org=[...m[2].matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)].map(x=>listText(x[1])).at(-2);
      result.push(basic('https://www.k-startup.go.kr/web/contents/bizpbanc-ongoing.do?schM=view&pbancSn='+m[1],title,'program','startup',org,date?.[1]));
    }
    return result;
  }
  if(source==='wevity'){
    const result=[];
    for(const block of html.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)){
      const row=block[1];
      if(!/class=["']tit["']/.test(row)||!/(?:접수중|마감임박|D-\d+)/.test(listText(row)))continue;
      const m=[...linkIter(row)].find(a=>a[2].includes('gbn=view')&&a[2].includes('ix='));
      if(!m)continue;
      const title=listText(m[3].replace(/<span\b[^>]*>[\s\S]*?<\/span>/gi,''));
      if(!title||!scopedContest(title))continue;
      result.push(basic(toURL(m[2],'https://www.wevity.com/index_university.php'),' '+title,'contest','contest'));
    }
    return result;
  }
  return [];
}

const link=(kind,p)=>{
  const q=new URLSearchParams({filterBy_status:'OPEN',orderBy_direction:'DESC',orderBy_field:'RECENT',page:String(p)});
  if(kind==='recruit'){q.set('filterBy_activityTypeID','5');q.append('filterBy_jobTypes','INTERN');q.append('filterBy_jobTypes','NEW');}
  return 'https://linkareer.com/list/'+kind+'?'+q;
};
const groups=[
  [['linkareer-intern',16,3,p=>link('intern',p)],['linkareer-recruit',16,3,p=>link('recruit',p)],['linkareer-contest',16,3,p=>link('contest',p)]],
  [['alio',5,2,p=>'https://job.alio.go.kr/recruit.do?order=REG_DATE&sort=DESC&pageSet=10&pageNo='+p]],
  [['bizinfo',10,3,p=>'https://www.bizinfo.go.kr/sii/siia/selectSIIA200View.do?schEndAt=N&cpage='+p]],
  [['kstartup',8,3,p=>'https://www.k-startup.go.kr/web/contents/bizpbanc-ongoing.do?page='+p]],
  [['wevity',6,2,p=>'https://www.wevity.com/index_university.php?c=find&s=_university&mode=ing&gp='+p]]
];
async function fetchText(fetcher,url){
  const r=await fetcher(url,{headers:{Accept:'text/html'},redirect:'error',signal:AbortSignal.timeout(9000)});
  if(!r.ok)throw Error('HTTP '+r.status);
  return r.text();
}
export async function collectCandidates({mode='daily',fetcher=fetch,delay=850,today=dateISO()}={}){
  const result=await Promise.all(groups.map(async group=>{
    const stats={}, rows=[];
    for(const [name,initial,daily,urlFor] of group){
      const stat=stats[name]={requested:0,read:0,unique:0,emptyPages:0,errors:[],published:0};
      const seen=new Set();
      for(let page=1;page<=(mode==='initial'?initial:daily);page++){
        if(stat.requested||Object.keys(stats).length>1)await sleep(delay);
        stat.requested++;
        try{
          const html=await fetchText(fetcher,urlFor(page));
          const pageRows=parseList(name,html,page).filter(row=>candidateRef(row.sourceUrl));
          if(!pageRows.length){stat.emptyPages++;if(stat.emptyPages>=2)break;continue;}
          stat.read++;
          let unique=0;
          for(const row of pageRows){
            const ref=candidateRef(row.sourceUrl);
            if(seen.has(ref.id))continue;
            unique++;seen.add(ref.id);rows.push({...row,lastSeen:today});
          }
          if(!unique)break;
        }catch(e){
          stat.errors.push({page,error:e.name==='TimeoutError'?'timeout':(e.message||'error').slice(0,75)});
          if(/HTTP (?:401|403|429)/.test(e.message)||stat.errors.length>=2)break;
        }
      }
      stat.unique=seen.size;
    }
    return {stats,rows};
  }));
  const stats=Object.assign({},...result.map(x=>x.stats));
  const candidates=normalizeCandidates(result.flatMap(x=>x.rows),[],today);
  return {candidateUpdatedAt:new Date().toISOString(),candidates,stats};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const arg=process.argv[2]||'--daily';
  if(!['--initial','--daily'].includes(arg))throw Error('Use --initial or --daily');
  const output=await collectCandidates({mode:arg.slice(2)});
  process.stdout.write(JSON.stringify(output,null,2)+'\n');
}
