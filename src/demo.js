import {dateISO,addDays} from './model.js';
export function demoItems(today=dateISO()) {
  const rows=[
    ['demo-1','job','가상 공공기관 A','데이터 분석 청년인턴','전북','공공기관',3,['데이터','통계','인턴','행정']],
    ['demo-2','job','가상 디지털 기업 B','퍼포먼스 마케팅 인턴','서울','마케팅',8,['마케팅','데이터','인턴']],
    ['demo-3','job','가상 금융기관 C','금융 데이터 직무 체험형 인턴','서울','금융',12,['데이터','통계','인턴']],
    ['demo-4','contest','가상 데이터 지원센터','공공데이터 활용 아이디어 공모전','전국','데이터',18,['데이터','공공기관','통계']],
    ['demo-5','contest','가상 창업센터','AI 서비스 창업 아이디어 경진대회','전국','창업',25,['데이터','마케팅']],
    ['demo-6','job','가상 연구기관 D','행정 지원 인턴','인천','공공기관',15,['행정','인턴','공공기관']]
  ];
  return rows.map(([id,kind,organization,title,location,track,days,tags])=>({id,kind,organization,title,location,track,deadline:addDays(today,days),tags,sourceUrl:null,verifiedAt:null,isDemo:true}));
}
