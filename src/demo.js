import {dateISO,addDays} from './model.js';
export function demoItems(today=dateISO()) {
  const rows=[
    ['demo-1','job','가상 공공기관 A','데이터 분석 청년인턴','전북','공공기관',3,['데이터','통계','인턴','행정']],
    ['demo-2','job','가상 디지털 기업 B','퍼포먼스 마케팅 인턴','서울','마케팅',8,['마케팅','데이터','인턴']],
    ['demo-3','job','가상 금융기관 C','금융 데이터 직무 체험형 인턴','서울','금융',12,['데이터','통계','인턴']],
    ['demo-4','contest','가상 데이터 지원센터','공공데이터 활용 아이디어 공모전','전국','데이터',4,['데이터','공공기관','통계']],
    ['demo-5','contest','가상 창업센터','AI 서비스 창업 아이디어 경진대회','전국','창업',25,['데이터','마케팅']],
    ['demo-6','job','가상 연구기관 D','행정 지원 신입','인천','공공기관',15,['행정','신입','공공기관']]
  ];
  return rows.map(([id,kind,organization,title,location,track,days,tags])=>({id,kind,organization,title,location,track,deadline:addDays(today,days),tags,sourceUrl:null,verifiedAt:null,isDemo:true,summary:kind==='contest'?'데이터로 지역 문제를 해결할 서비스 제안':'데이터 정리와 팀별 성과 보고 지원',reason:kind==='contest'?'분석한 결과를 서비스 아이디어로 연결해 기획 역량을 보여줄 수 있어요.':'분석 결과를 팀이 활용할 수 있는 보고서로 만드는 역량을 보여줄 수 있어요.',tip:'제출 양식과 마감 시간을 먼저 확인하세요.',portfolio:'문제와 지표, 제안 내용을 한 페이지로 정리해 보세요.' }));
}
