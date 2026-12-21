export const MATCH_TYPES = Object.freeze({intern:'인턴',entry:'신입',contest:'공모전',startup:'창업 지원',policy:'청년 정책',other:'기타 채용'});
export const EXTRA_PROFILE = Object.freeze({
  skills:[], portfolioTopics:[], types:[], experience:'all', regionOnly:false, minFit:0
});
const key = value => String(value??'').normalize('NFKC').toLowerCase().replace(/\s+/g,'');
const values = list => [...new Map((Array.isArray(list)?list:[]).filter(x=>typeof x==='string'&&key(x)).map(x=>[key(x),x.trim()])).values()];
const hits = (list,text) => values(list).filter(x=>key(text).includes(key(x)));
const join = (...parts) => parts.filter(Boolean).join(' · ');
export function matchType(item){
  if(item.kind==='contest')return 'contest';
  if(item.kind==='program')return item.category==='startup'?'startup':'policy';
  if(['intern','entry'].includes(item.category))return item.category;
  if(item.tags?.includes('신입'))return 'entry';
  if(item.tags?.includes('인턴')||item.title?.includes('인턴'))return 'intern';
  return item.title?.includes('신입')?'entry':'other';
}
export function regionMatches(item, profile){
  const regions=values(profile.regions);
  const loc=key(item.location);
  return regions.length===0||regions.some(r=>loc.includes(key(r)))||/전국|완전재택|100%재택/.test(loc);
}

export function assessFit(item, profile={}){
  const main=join(item.track,item.title);
  const body=item.summary||'';
  const roleDirect=hits(profile.keywords,main);
  const roleBody=hits(profile.keywords,body).filter(x=>!roleDirect.includes(x));
  const matched=[...roleDirect,...roleBody];
  const skillHits=hits(profile.skills,join(main,body,item.eligibility,item.preferred));
  const topics=hits(profile.portfolioTopics,join(main,body));
  const docs=item.submission||'';
  const detailed=Boolean(docs)&&!/(미확인|미상|미정|공고\s*참조|별도\s*안내)/.test(docs);
  const complex=detailed&&/과제|코딩\s*테스트|시험|포트폴리오|프로젝트\s*제출/.test(docs);
  const benefits=item.benefits||'';
  const reward=!/없음|미확인|미정|미기재|회사\s*내규/.test(benefits)&&/\d[\d,.]*\s*(만\s*)?원|수상|상금|교육비\s*지원|멘토링|채용\s*연계|정규직\s*전환/.test(benefits);
  const axis=(label,points,max,evidence)=>({label,points,max,evidence});
  const breakdown=[
    axis('직무',Math.min(35,(roleDirect.length?25:roleBody.length?15:0)+Math.max(0,matched.length-1)*5),35,
      matched.length?'직무·담당업무 일치: '+matched.join(', '):'관심 직무와의 일치 근거 없음'),
    axis('역량',Math.min(25,skillHits.length*10),25,
      skillHits.length?'공고에 언급된 내 역량: '+skillHits.join(', '):values(profile.skills).length?'공고에서 등록 역량을 확인하지 못함':'설정에서 보유 역량을 입력하면 비교'),
    axis('포트폴리오',Math.min(20,topics.length*10),20,
      topics.length?'관심 포트폴리오 주제: '+topics.join(', '):values(profile.portfolioTopics).length?'담당업무에서 등록 주제를 확인하지 못함':'설정에서 쌓고 싶은 포트폴리오 주제를 입력하면 비교'),
    axis('준비 부담',detailed?(complex?3:10):0,10,
      detailed?(complex?'과제·시험·포트폴리오 등 준비 항목 있음: ':'확인된 제출물: ')+docs:'제출물 미확인 · 가점 없음'),
    axis('혜택',reward?10:0,10,reward?benefits:'정량 보상·멘토링·채용연계 등 확인된 가점 없음')
  ];
  return {points:breakdown.reduce((sum,a)=>sum+a.points,0),breakdown,matched,region:regionMatches(item,profile),
    summary:matched.length?breakdown[0].evidence+(skillHits.length?' · '+breakdown[1].evidence:''):'관심 직무나 역량과의 일치 근거를 아직 확인하지 못했어요.'};
}

export function matchesPreferences(item, profile){
  const types=values(profile.types);
  if(types.length&&!types.includes(matchType(item)))return false;
  if(profile.regionOnly&&!regionMatches(item,profile))return false;
  if(profile.experience==='zero'&&item.kind==='job'&&item.zeroExperience!==true)return false;
  const min=Number(profile.minFit)||0;
  return !min||assessFit(item,profile).points>=min;
}
