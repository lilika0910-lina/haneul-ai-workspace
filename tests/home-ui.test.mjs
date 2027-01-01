import test from 'node:test';
import assert from 'node:assert/strict';
import {dateISO,addDays} from '../src/model.js';
import {moveMonth} from '../src/calendar.js';

const today=dateISO();
const mk=(id,days,extra={})=>({id,kind:'job',category:'intern',title:id+' 공고',organization:'기관 '+id,location:'서울',track:'데이터',deadline:addDays(today,days),tags:['인턴'],sourceUrl:'https://example.com/job/'+id,verifiedAt:today,summary:id+' 데이터 대시보드',...extra});
const items=[
 mk('today0',0),
 mk('hot2',2),
 mk('soon6',6),
 mk('later20',20),
 mk('closed',-1,{title:'closed 공고'}),
 mk('mail10',10,{summary:'데이터 대시보드 Python',benefits:'월 250만원',applyUrl:'https://example.com/apply/mail10',scoreBreak:{job:30,skill:20,portfolio:15,burden:10,benefit:7},mailResult:{status:'서류 합격',subject:'서류 결과 안내',receivedAt:today,summary:'면접 일정 안내'}})
];
const between=(html,start,end)=>{const a=html.indexOf(start),b=html.indexOf(end,a+start.length);return a<0?'':html.slice(a,b<0?undefined:b);};

test('홈 대시보드: KPI 4개·달력 중심 구성·카드 위계·마감 공고 분리 보기·맞춤 프로필 설정',async()=>{
 const makeNode=()=>({innerHTML:'',textContent:'',value:'',dataset:{},listeners:{},classList:{add(){},remove(){},toggle(){return false;}},
  querySelectorAll(){return []},querySelector(){return null},setAttribute(){},addEventListener(event,fn){this.listeners[event]=fn},focus(){}});
 const nodes=new Map(['#mode','#content','#notice','#crumb','#nav','#mobile-menu','.shell','#results'].map(k=>[k,makeNode()]));
 nodes.get('#mode').value='live';
 const storage={value:JSON.stringify({mode:'live',tracking:{live:{'applied-x':{status:'지원 완료',title:'지원 공고',organization:'기관',deadline:null}}}}),getItem(){return this.value;},setItem(k,v){this.value=v;}};
 const events={};
 const originalFetch=globalThis.fetch,originalInterval=globalThis.setInterval;
 const original={document:globalThis.document,window:globalThis.window,location:globalThis.location,localStorage:Object.getOwnPropertyDescriptor(globalThis,'localStorage')};
 try{
  globalThis.document={querySelector:s=>nodes.get(s)||null,activeElement:null,hidden:false};
  globalThis.window={addEventListener:(event,f)=>{events[event]=f;}};
  globalThis.location={hash:'#overview',search:'',href:'http://localhost/#overview'};
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:storage});
  globalThis.fetch=async path=>path.includes('sources.json')?Response.json(JSON.parse(await import('node:fs/promises').then(fs=>fs.readFile(new URL('../data/sources.json',import.meta.url),'utf8')))):Response.json({schemaVersion:1,items,updatedAt:today,candidates:[]});
  globalThis.setInterval=()=>0;
  await import('../src/app.js?homeFixture=1');
  const content=nodes.get('#content');
  const overview=content.innerHTML;

  // KPI 4개 (마감 지난 공고는 활성 집계에서 제외)
  assert.match(overview,/신규·활성 공고<\/span><strong>5<small>건/);
  assert.match(overview,/마감 임박\(≤7일\)<\/span><strong>3<small>건/);
  assert.match(overview,/지원·참여 완료<\/span><strong>1<small>건/);
  assert.match(overview,/결과·업데이트<\/span><strong>1<small>건/);
  assert.match(overview,/마감 지난 1건 제외/);

  // 섹션 순서: KPI → 01 마감 캘린더 → 02 우선순위 공고 → 03 지원 진행 현황
  const order=['home-kpis','01</i> 마감 캘린더','02</i> 우선순위 공고','03</i> 지원 진행 현황'].map(marker=>overview.indexOf(marker));
  assert.ok(order.every(i=>i>=0));
  assert.deepEqual([...order].sort((a,b)=>a-b),order);

  // 달력 날짜별 색: D-3 이내 hot, D-7 이내 soon, 이후 later
  assert.match(overview,new RegExp('class="home-day hot" data-home-day="'+addDays(today,2)+'"'));
  assert.match(overview,new RegExp('class="home-day soon" data-home-day="'+addDays(today,6)+'"'));
  assert.match(overview,new RegExp('class="home-day later" data-home-day="'+addDays(today,20)+'"'));
  // 기본 선택일은 오늘 → 오늘 마감 공고 표시
  assert.match(overview,new RegExp('data-home-day="'+today+'" aria-pressed="true"'));
  const dayPanel=()=>between(nodes.get('#content').innerHTML,'class="home-paper home-day-panel"','<h4 class="home-upcoming-title">');
  assert.match(dayPanel(),/today0 공고/);
  assert.doesNotMatch(dayPanel(),/hot2 공고/);
  // 다가오는 마감 5건
  const upcoming=between(overview,'class="home-upcoming"','</ol>');
  assert.match(upcoming,/today0 공고/);assert.match(upcoming,/hot2 공고/);
  assert.doesNotMatch(upcoming,/closed 공고/);

  // 날짜 클릭 시 해당 날짜 공고로 표시가 바뀐다
  const clickDay=day=>content.listeners.click({target:{closest:()=>({dataset:{homeDay:day},hasAttribute:()=>false,id:''})}});
  clickDay(addDays(today,2));
  assert.match(nodes.get('#content').innerHTML,new RegExp('data-home-day="'+addDays(today,2)+'" aria-pressed="true"'));
  assert.match(dayPanel(),/hot2 공고/);
  assert.doesNotMatch(dayPanel(),/today0 공고/);
  // 월 이동 버튼
  const clickMonth=offset=>content.listeners.click({target:{closest:()=>({dataset:{homeMonth:offset},hasAttribute:()=>false,id:''})}});
  clickMonth('1');
  assert.ok(nodes.get('#content').innerHTML.includes(moveMonth(today.slice(0,7),1).replace('-','.')));
  clickMonth('0');
  assert.ok(nodes.get('#content').innerHTML.includes(today.slice(0,7).replace('-','.')));

  // 카드 위계: 순번·기관·D-day 배지 / 제목·메타 / 하이라이트 / 태그 / 접기 상세
  const cards=nodes.get('#content').innerHTML.split('<li class="fit-card').slice(1).map(s=>'<li class="fit-card'+s);
  const card=cards.find(s=>s.includes('<h3>later20 공고</h3>'));
  assert.match(card,/fit-rank/);
  assert.match(card,/기관 later20/);
  assert.match(card,/<b class="dday later">D-20<\/b>/);
  assert.match(card,/<h3>later20 공고<\/h3>/);
  assert.match(card,/class="fit-meta">서울 · 인턴 · 마감 /);
  assert.match(card,/<mark>later20 데이터 대시보드<\/mark>/);
  assert.match(card,/class="fit-score">적합도 \d+\/100<\//);
  assert.match(card,/chip-cat">데이터</);
  assert.match(card,/chip-status">미등록</);
  assert.match(card,/<details data-fit="later20">/);
  assert.match(card,/<summary>왜 맞나 · 역량 매칭 · 포트폴리오 · 준비 부담<\/summary>/);
  for(const label of ['왜 맞나','역량 매칭','포트폴리오','준비 부담']){assert.ok(card.includes('<dt>'+label+'</dt>'));}
  assert.ok(card.includes('적합도 항목'));
  // 세부 배점(scoreBreak)·결과 메일·지원 페이지 버튼이 있는 카드
  const mailCard=cards.find(s=>s.includes('<h3>mail10 공고</h3>'));
  assert.match(mailCard,/class="mailbox">/);
  assert.match(mailCard,/서류 결과 안내/);
  assert.match(mailCard,/지원 페이지 ↗/);
  assert.match(mailCard,/공고 세부 배점/);
  assert.match(mailCard,/직무 <b>30\/35<\/b>/);
  assert.ok(mailCard.includes('<dt>역량 매칭</dt>'));
  // 마감 지난 공고는 홈 활성 목록에 없다
  assert.doesNotMatch(overview,/closed 공고/);

  // 마감 포함 보기(별도 필터)로는 여전히 확인 가능 — 원본 데이터는 삭제하지 않는다
  location.hash='#jobs';events.hashchange();
  assert.match(nodes.get('#results').innerHTML,/today0 공고/);
  assert.doesNotMatch(nodes.get('#results').innerHTML,/closed 공고/);
  await content.listeners.change({target:{id:'closed',checked:true,dataset:{}}});
  assert.match(nodes.get('#results').innerHTML,/closed 공고/);

  // 설정 화면: 맞춤 프로필 편집기 + 비공개 안내 (기본값 빈 값)
  location.hash='#settings';events.hashchange();
  const settings=nodes.get('#content').innerHTML;
  assert.match(settings,/<h2>맞춤 프로필<\/h2>/);
  assert.match(settings,/id="match-profile-form"/);
  assert.match(settings,/data-match-field="name"/);
  assert.match(settings,/공개 피드, GitHub 저장소, 공개 링크에는 절대 업로드하지 않습니다/);
  assert.match(settings,/placeholder="예: 홍길동" value=""/);
  const profileSection=between(settings,'id="match-profile-panel"','</section>');
  assert.ok(profileSection.includes('data-match-field="name"'));
  assert.doesNotMatch(profileSection,/value="[^"]+"/);
 }finally{
  globalThis.fetch=originalFetch;globalThis.setInterval=originalInterval;
  for(const k of ['document','window','location']){if(original[k]===undefined)delete globalThis[k];else globalThis[k]=original[k];}
  if(original.localStorage)Object.defineProperty(globalThis,'localStorage',original.localStorage);else delete globalThis.localStorage;
 }
});
