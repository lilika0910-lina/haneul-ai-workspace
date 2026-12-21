import test from 'node:test';
import assert from 'node:assert/strict';
import {monthDays,moveMonth,deadlineDesk} from '../src/calendar.js';
import {dateISO,DEFAULT_PROFILE} from '../src/model.js';
test('윤년, 주 단위 정렬과 연도 이동',()=>{
  assert.equal(monthDays('2028-02').filter(Boolean).length,29);
  assert.equal(monthDays('2026-12')[2],'2026-12-01');
  assert.equal(monthDays('2026-08').length,42);
  assert.equal(moveMonth('2026-12',1),'2027-01');
  assert.equal(moveMonth('2027-01',-1),'2026-12');
});
test('당일 지원 표시, 유형 분리와 적합도 근거',()=>{
  const x={kind:'job',tags:['인턴'],organization:'기관',track:'분석',location:'서울',deadline:dateISO(),id:'a',title:'인턴제목',reason:'추천근거'};
  const show=kind=>deadlineDesk([x,{...x,kind:'contest',id:'b',title:'대회제목'}],{a:{status:'지원 완료'}},DEFAULT_PROFILE,{kind},String,()=>'' );
  assert.match(show('intern'),/지원 1건/);
  assert.match(show('intern'),/직무·담당업무 일치: 인턴/);
  assert.doesNotMatch(show('intern'),/대회제목/);
  assert.match(show('contest'),/대회제목/);
  assert.match(show('entry'),/공고가 없습니다/);
});
