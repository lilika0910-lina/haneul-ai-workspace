import {dateISO,daysLeft,deadlineLabel,score,safeURL} from './model.js';

export function monthDays(month){
  const first=new Date(month+'-01T00:00:00Z');
  const n=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
  const days=Array.from({length:n},(_,i)=>month+'-'+String(i+1).padStart(2,'0'));
  const cells=[...Array(first.getUTCDay()).fill(null),...days];
  return cells.concat(Array((7-cells.length%7)%7).fill(null));
}
export function moveMonth(month,offset){
  const d=new Date(month+'-01T00:00:00Z');
  d.setUTCMonth(d.getUTCMonth()+offset);
  return d.toISOString().slice(0,7);
}
export function category(x){
  return x.kind==='program'?'program':x.kind==='contest'?'contest':x.tags.includes('신입')?'entry':x.tags.includes('인턴')||x.title.includes('인턴')?'intern':x.title.includes('신입')?'entry':null;
}
const names={intern:'인턴',contest:'공모전',entry:'신입',program:'창업·정책'};
export function deadlineDesk(items,tracking,profile,state,escape,statusSelect){
  const today=dateISO();
  const list=items.filter(x=>typeof x.deadline==='string'&&category(x)===state.kind&&x.deadline>=today).sort((a,b)=>a.deadline.localeCompare(b.deadline));
  const month=state.month||list[0]?.deadline.slice(0,7)||today.slice(0,7);
  const rows=list.filter(x=>x.deadline.startsWith(month));
  const selected=state.day||rows[0]?.deadline||month+'-01';
  const applied=x=>['지원 완료','면접','종료'].includes(tracking[x.id]?.status);
  const tone=d=>daysLeft(d,today)<=3?'soon':daysLeft(d,today)<=7?'week':'later';
  const tabs=Object.entries(names).map(([k,v])=>`<button data-kind="${k}" aria-pressed="${k===state.kind}">${v}</button>`).join('');
  const grid=monthDays(month).map(d=>{
    if(!d)return '<span></span>';
    const events=rows.filter(x=>x.deadline===d);
    const sent=events.filter(applied).length;
    return `<button data-day="${d}" aria-label="${d} 마감 ${events.length}건, 지원 ${sent}건" aria-pressed="${selected===d}" ${d===today?'aria-current="date"':''}>
      <b>${Number(d.slice(-2))}</b>${events.length?`<small>${events.length}건</small><span class="dots">${events.sort((a,b)=>Number(applied(b))-Number(applied(a))).slice(0,4).map(x=>`<i class="${tone(d)} ${applied(x)?'sent':''}"></i>`).join('')}</span>`:''}</button>`;
  }).join('');
  const visible=state.all?rows:rows.filter(x=>x.deadline===selected);
  const cards=visible.map(x=>{
    const url=safeURL(x.sourceUrl);
    const match=score(x,profile);
    return `<article class="posting ${tone(x.deadline)}">
      <div class="desk-row"><strong>${escape(x.organization)}</strong><b class="due">${deadlineLabel(x.deadline,today)}</b></div>
      <h3>${escape(x.title)}</h3>
      <p>${escape(x.location)} · ${escape(x.track)} · ${x.deadline} ${escape(x.closeTime||'시각 미확인')} 마감</p>
      <p><mark>${escape(x.summary||x.tags.join(' · '))}</mark></p>
      <div class="desk-row"><strong>적합도 ${match.points}/100</strong>${statusSelect(x.id,tracking[x.id]?.status||'')}</div>
      <p class="why"><b>매칭 근거</b>　${escape(match.summary)}</p>
      <div class="fit-chips fit-breakdown">${match.breakdown.map(a=>`<span>${escape(a.label)} <b>${a.points}/${a.max}</b></span>`).join('')}</div>
      <details><summary>자격 · 제출물 · 준비 팁</summary><dl>${[['지원 자격',x.eligibility],['제출물',x.submission],['준비 팁',x.tip],['포트폴리오',x.portfolio],['마감 근거',x.closingEvidence]].map(([k,v])=>`<dt>${k}</dt><dd>${escape(v||'정보 없음')}</dd>`).join('')}</dl></details>
      ${url?`<a class="text-link" href="${escape(url)}" target="_blank" rel="noopener noreferrer">공고 원문 ↗</a> · ${escape(x.verifiedAt)} 수집 · 마감과 자격은 원문 확인`:'가상 예시 공고'}
    </article>`;
  }).join('');
  return `<section class="desk"><div class="desk-row"><h1>달력</h1><div class="desk-tabs">${tabs}</div></div>
    <div class="desk-stats">${[['마감 예정',list.length],['7일 이내',list.filter(x=>daysLeft(x.deadline,today)<=7).length],['지원 표시',list.filter(applied).length]].map(([k,v])=>`<div>${k}<b>${v}</b></div>`).join('')}</div>
    <p>다음 마감　${list.length?`<button data-day="${list[0].deadline}"><mark>${list[0].deadline.slice(5)} · ${escape(list[0].organization)} (${deadlineLabel(list[0].deadline,today)})</mark></button>`:'예정된 공고 없음'}</p>
    <div class="desk-layout"><section class="paper"><div class="desk-row"><h2>${month.replace('-','.')} <small>${rows.length}건</small></h2><div><button data-month="-1" aria-label="이전 달">‹</button><button data-month="0">오늘</button><button data-month="1" aria-label="다음 달">›</button></div></div>
    <div class="days">${[...'일월화수목금토'].map(d=>`<strong>${d}</strong>`).join('')}${grid}</div>
    <p class="legend"><i class="soon"></i> D-3 이내　<i class="week"></i> D-7 이내　<i class="later"></i> 이후　<i class="sent"></i> 지원 표시</p></section>
    <section><div class="desk-row"><h2>${state.all?'월 전체':selected.slice(5).replace('-','월 ')+'일'} · ${visible.length}건</h2><button data-month-list="1">${state.all?'선택일 보기':'월 전체 보기'}</button></div>
    ${cards||'<p class="paper">해당 기간에 마감하는 공고가 없습니다.</p>'}</section></div></section>`;
}

