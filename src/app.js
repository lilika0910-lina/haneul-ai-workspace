import {deadlineDesk,moveMonth,monthDays} from './calendar.js';
let desk={kind:'intern'};
let homeDesk={month:null,day:null};
import {VIEWS,STATUSES,ACTIVE_STATUSES,newState,dateISO,daysLeft,deadlineLabel,ddayLabel,ddayTone,computeOpportunityMeta,computeCounts,sortOpportunities,filterItems,normalizeOpportunities,safeURL,isFreshRolling,isActiveOpportunity} from './model.js';
import {matchProfilePanel,mountMatchProfile} from './match-profile.js';
import {MATCH_PROFILE_FIELDS,validateMatchProfile} from './profile-model.js';
import {SOURCE_KINDS,SOURCE_GROUPS,SOURCE_ACCESS,validateSources,filterSources} from './sources.js';
import {MATCH_TYPES,matchType,matchesPreferences} from './fit.js';
import {normalizeCandidates,candidateSources} from './candidates.js';
import {SECTORS,WORK_REGIONS,TALENT_SCOPES,TALENT_MECHANISMS,defaultCareerFilters,careerMatches,employerSectors,regionalTalent,talentLabel} from './career.js';
import {demoItems} from './demo.js';
import {readState,saveState} from './storage.js';
import {cloudTracking,downloadTracking,readTrackingBackup,trackingErrorHint} from './hosted-tracking.js';
import {materialPanel,openApplicationEditor,resolveTrackedOpportunity,trackedMaterialPanel,isPendingCandidateId,openNoticeSummary} from './application-editor.js';
import {experienceView,mountExperience} from './experience.js';
import {contentView,mountContent} from './content-planner.js';

const $=s=>document.querySelector(s);
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const state=readState();
const hosted=Boolean(document.querySelector('meta[name="workspace-hosted"]'));
const hostedPublic=Boolean(document.querySelector('meta[name="workspace-public"]'));
const ownerMode=hosted&&(!hostedPublic||Boolean(document.querySelector('meta[name="workspace-owner"]')));
const sessionMode=hosted&&Boolean(document.querySelector('meta[name="workspace-session"]'));
if(hostedPublic&&!ownerMode)state.tracking.live={};
const ownerLink='<a class="text-link" href="./api/workspace?resource=sign-in">내 지원 상태 로그인 →</a>';
let trackingBusy=false, trackingReady=false;
async function syncTracking(){
  if(!ownerMode||trackingBusy)return;
  trackingBusy=true;
  try{
    state.tracking.live=await cloudTracking();
    trackingReady=true;
    if(!document.activeElement?.matches('input,select,textarea')&&!content.querySelector('details[open]'))render();
  }catch{trackingReady=false;}
  finally{trackingBusy=false;}
}

const content=$('#content'), notice=$('#notice');
let live=[], candidates=[], candidatePage=1, updated=null, cloudUpdated=null, loadError='';
let sources=[], sourceError='', sourcesLoading=true;
let sourceKind='all',sourceGroup='all';
const demo=demoItems();
let view='overview';
let careerFilters=defaultCareerFilters();
const isListing=()=>['jobs','careers','rolling','contests','programs'].includes(view);
let filters={query:'',track:'all',includeClosed:false,verification:'all',sort:view==='programs'?'deadline':'match',all:true};
const entries=()=>state.mode==='demo'?demo:live.filter(o=>o.deadline!==null||isFreshRolling(o));
const tracked=()=>state.tracking[state.mode];
const tasks=()=>state.tasks[state.mode];
const projects=()=>state.projects[state.mode];
const formatDate=d=>d?d.slice(5).replace('-','.'):'미정';
const uid=()=>globalThis.crypto?.randomUUID?.()||('id-'+Date.now()+'-'+Math.random().toString(36).slice(2));
const own=(obj,id)=>Object.hasOwn(obj,id)?obj[id]:undefined;
const title=(name,subtitle='')=>`<div class="page-title"><div><h1>${name}</h1>${subtitle?`<p>${subtitle}</p>`:''}</div></div>`;
const empty=(message)=>`<div class="empty"><span aria-hidden="true">○</span><p>${message}</p></div>`;
const hrefView=v=>`#${v}`;
const link=(v,label)=>`<a class="text-link" href="${hrefView(v)}">${label} <span aria-hidden="true">→</span></a>`;
function notify(message){notice.textContent=message;notice.classList.add('show');}
function persist(message){
  notify(saveState(hosted?{...state,tracking:{...state.tracking,live:{}}}:state)?message:message+' (브라우저 저장을 사용할 수 없어 새로고침 시 변경사항이 사라질 수 있습니다.)');
}
function statusSelect(id,status){
  if(hostedPublic&&!ownerMode&&state.mode==='live')return ownerLink;
  return `<label class="sr-only" for="status-${escape(id)}">지원 상태</label><select class="status-select" id="status-${escape(id)}" data-status="${escape(id)}"><option value="">미등록</option>${STATUSES.map(s=>`<option value="${s}" ${s===status?'selected':''}>${s}</option>`).join('')}</select>`;
}
function urgency(item) {
  const tone=ddayTone(item.deadline);
  return tone==='hot'?'hot':tone==='soon'?'soon':tone==='closed'?'muted':'';
}
function deadline(item){if(isFreshRolling(item))return `<span class="deadline rolling">채용 시 마감</span><small>확인 ${escape(item.verifiedAt)}</small>`;const tone=ddayTone(item.deadline);return `<span class="deadline ${tone}">${ddayLabel(item.deadline)}</span><small>${formatDate(item.deadline)}</small>`;}
const BREAKDOWN_LABELS={job:'직무',skill:'역량',portfolio:'포트폴리오',burden:'준비 부담',benefit:'혜택'};
const BREAKDOWN_MAX={job:35,skill:25,portfolio:20,burden:10,benefit:10};
function scoreBreakChips(item,fit){
  if(item.scoreBreak){
    const rows=Object.entries(BREAKDOWN_LABELS).filter(([key])=>item.scoreBreak[key]!==undefined).map(([key,label])=>`<span>${label} <b>${item.scoreBreak[key]}/${BREAKDOWN_MAX[key]}</b></span>`);
    if(rows.length)return rows.join('');
  }
  return fit.breakdown.map(x=>`<span>${escape(x.label)} <b>${x.points}/${x.max}</b></span>`).join('');
}
// P0-3 카드 위계: ① 순번·기관·D-day ② 제목·메타 ③ 한 줄 하이라이트 ④ 태그 ⑤ 접기 상세
function opportunityCards(items){
  if(!items.length)return empty('이 조건에 맞는 공고가 없습니다. 전체 공고를 보거나 설정에서 조건을 조정해보세요.');
  const today=dateISO(),tracking=tracked();
  return `<ol class="fit-list">${items.map((o,i)=>{
    const {meta}=computeOpportunityMeta(o,{today,profile:state.profile});
    const fit=meta.fit, url=safeURL(o.sourceUrl), apply=safeURL(o.applyUrl), status=own(tracking,o.id)?.status||'';
    const talent=view==='careers'?regionalTalent(o):[];
    const careerTags=view==='careers'?employerSectors(o).map(k=>SECTORS[k]):[];
    const burden=fit.breakdown.find(x=>x.label==='준비 부담');
    const core=[['왜 맞나',o.reason||fit.summary||'미확인'],['역량 매칭',o.matchNote||fit.summary||'미확인'],['포트폴리오',o.portfolio||'미확인'],['준비 부담',o.prep||burden?.evidence||'미확인']];
    const extra=[...talent.map(t=>[talentLabel(t),t.evidence]),['담당 업무·과제',o.summary],['필수 자격',o.eligibility],['우대 조건',o.preferred],['학력',o.education],['접수·제출물',o.submission],['마감 근거',o.closingEvidence],['준비 팁',o.tip]].filter(([,value])=>typeof value==='string'&&value.trim());
    const mail=o.mailResult;
    return `<li class="fit-card tone-${meta.tone}" data-tone="${meta.tone}"><article>
      <div class="fit-head"><span class="fit-org"><b class="fit-rank${i<3?' top':''}">${String(i+1).padStart(2,'0')}</b> ${escape(o.organization)}${o.isDemo?' · 예시':''}</span><b class="dday ${meta.tone}">${escape(meta.ddayLabel)}</b></div>
      <h3>${escape(o.title)}</h3>
      <p class="fit-meta">${escape(o.location)} · ${MATCH_TYPES[matchType(o)]} · ${isFreshRolling(o)?'채용 시 마감 · 확인 '+escape(o.verifiedAt):'마감 '+escape(o.deadline||'미정')+(o.deadline?' '+escape(o.closeTime||'시각 미확인'):'')}</p>
      ${(o.summary||o.tags.length)?`<p class="fit-highlight"><mark>${escape(o.summary||o.tags.join(' · '))}</mark></p>`:''}
      <div class="fit-chips"><b class="fit-score">적합도 ${fit.points}/100</b><span class="chip-cat">${escape(o.track)}</span>${careerTags.map(x=>'<span class="career-sector">'+escape(x)+'</span>').join('')}${view==='careers'?(talent.length?talent.map(t=>'<span class="career-talent">'+escape(talentLabel(t))+'</span>').join(''):'<span class="career-unknown">지역인재 정보 미확인</span>'):''}${o.education?`<span>${escape(o.education)}</span>`:''}${o.benefits?`<span class="chip-benefit">${escape(o.benefits)}</span>`:''}<span class="chip-status${status?' on':''}">${escape(status||'미등록')}</span>${meta.urgent?'<span class="chip-urgent">마감 임박</span>':''}</div>
      <div class="fit-actions"><div>지원 상태 ${statusSelect(o.id,status)}</div>${url?`<a href="${escape(url)}" target="_blank" rel="noopener noreferrer">공고 원문 ↗</a>`:''}${apply?`<a href="${escape(apply)}" target="_blank" rel="noopener noreferrer">지원 페이지 ↗</a>`:''}</div>
      ${materialPanel(o,{hosted,ownerMode,mode:state.mode})}
      ${mail?`<div class="mailbox"><span class="mh">결과 메일${mail.receivedAt?' · '+escape(mail.receivedAt):''}</span><strong>${escape(mail.subject||mail.status||'결과 업데이트')}</strong>${mail.summary?`<p>${escape(mail.summary)}</p>`:''}</div>`:''}
      <details data-fit="${escape(o.id)}"><summary>왜 맞나 · 역량 매칭 · 포트폴리오 · 준비 부담</summary>
        <dl>${core.map(([label,value])=>`<dt>${label}</dt><dd>${escape(value)}</dd>`).join('')}${extra.map(([label,value])=>`<dt>${label}</dt><dd>${escape(value)}</dd>`).join('')}${fit.breakdown.map(x=>`<dt>${escape(x.label)} 근거</dt><dd>${escape(x.evidence)}</dd>`).join('')}</dl>
        <strong class="fit-breakdown-title">${o.scoreBreak?'공고 세부 배점':'적합도 항목'}</strong>
        <div class="fit-chips fit-breakdown" aria-label="${o.scoreBreak?'세부 배점':'적합도 항목'}">${scoreBreakChips(o,fit)}</div>
        <p>데이터 확인일 ${escape(o.verifiedAt)} · 필수 자격과 마감은 원문에서 확인하세요. 적합도는 지원 자격이나 합격 가능성을 뜻하지 않습니다.</p>
      </details>
    </article></li>`;
  }).join('')}</ol>`;
}
function kpiCard(label,value,detail,cl=''){
  return `<article class="metric kpi ${cl}"><span>${label}</span><strong>${value}<small>건</small></strong><p>${detail}</p></article>`;
}
// P0-2 인턴 대시보드 스타일: KPI 4개 → 01 마감 캘린더 → 02 우선순위 공고 → 03 지원 진행 현황
function overview(){
  const today=dateISO(),tracking=tracked();
  const active=sortOpportunities(entries().filter(o=>isActiveOpportunity(o,today)),{sort:'match',profile:state.profile,today});
  const counts=computeCounts(entries(),{today,tracking});
  const recommended=filterItems(active,{},state.profile,today);
  const dated=active.filter(o=>!isFreshRolling(o)).sort((a,b)=>a.deadline.localeCompare(b.deadline)||a.id.localeCompare(b.id));
  const month=homeDesk.month||today.slice(0,7);
  const monthRows=dated.filter(o=>o.deadline.startsWith(month));
  const selected=homeDesk.day||(monthRows.some(o=>o.deadline===today)?today:monthRows[0]?.deadline||today);
  const applied=id=>ACTIVE_STATUSES.includes(tracking[id]?.status);
  const cells=monthDays(month).map(d=>{
    if(!d)return '<span class="home-day blank" aria-hidden="true"></span>';
    const rows=monthRows.filter(o=>o.deadline===d),tone=ddayTone(d,today);
    return `<button type="button" class="home-day ${rows.length?tone:''}" data-home-day="${d}" aria-pressed="${selected===d}" ${d===today?'aria-current="date"':''} aria-label="${d} 마감 ${rows.length}건"><b>${Number(d.slice(-2))}</b>${rows.length?`<span class="home-dots">${rows.slice(0,4).map(o=>`<i class="${tone}${applied(o.id)?' sent':''}"></i>`).join('')}</span><small>${rows.length}건</small>`:''}</button>`;
  }).join('');
  const dayItems=dated.filter(o=>o.deadline===selected);
  const dayList=dayItems.length?`<ul class="home-day-list">${dayItems.map(o=>{const m=computeOpportunityMeta(o,{today,profile:state.profile}).meta;return `<li class="tone-${m.tone}"><b class="dday ${m.tone}">${escape(m.ddayLabel)}</b><div><strong>${escape(o.title)}</strong><small>${escape(o.organization)} · ${escape(o.location)} · 적합도 ${m.fit.points}/100</small></div></li>`;}).join('')}</ul>`:'<p class="home-empty">이 날 마감하는 공고가 없습니다.</p>';
  const upcoming=dated.slice(0,5);
  const upcomingList=upcoming.length?`<ol class="home-upcoming">${upcoming.map(o=>{const m=computeOpportunityMeta(o,{today,profile:state.profile}).meta;return `<li><span class="home-up-date">${formatDate(o.deadline)}</span><div><strong>${escape(o.title)}</strong><small>${escape(o.organization)} · ${escape(m.ddayLabel)}</small></div></li>`;}).join('')}</ol>`:'<p class="home-empty">다가오는 마감 일정이 없습니다.</p>';
  const open=Object.values(tracking);
  const hotCount=active.filter(o=>!isFreshRolling(o)&&ddayTone(o.deadline,today)==='hot').length;
  return `${title('대시보드','마감과 지원 현황을 달력 중심으로 한눈에 확인하세요.')}
  <div class="home-desk">
    <section class="home-kpis" aria-label="핵심 지표">${kpiCard('신규·활성 공고',counts.total,counts.closed?'마감 지난 '+counts.closed+'건 제외':'지금 확인할 수 있는 공고','')}${kpiCard('마감 임박(≤7일)',counts.urgent,'D-3 이내 '+hotCount+'건 우선 확인','hotv')}${kpiCard('지원·참여 완료',counts.applied,'지원 완료 · 면접 · 종료','okv')}${kpiCard('결과·업데이트',counts.results,'결과 메일 반영','')}</section>
    <section class="home-sec"><div class="home-sec-head"><h2><i>01</i> 마감 캘린더</h2><span>${month.replace('-','.')} · ${monthRows.length}건</span></div>
      <div class="home-cal-layout">
        <div class="home-paper home-cal"><div class="home-cal-head"><h3>${month.replace('-','.')}</h3><div class="home-cal-nav"><button type="button" data-home-month="-1" aria-label="이전 달">‹</button><button type="button" data-home-month="0">오늘</button><button type="button" data-home-month="1" aria-label="다음 달">›</button></div></div><div class="home-days">${[...'일월화수목금토'].map(d=>`<strong>${d}</strong>`).join('')}${cells}</div><p class="home-legend"><i class="hot"></i> D-3 이내 <i class="soon"></i> D-7 이내 <i class="later"></i> 이후 <i class="sent"></i> 지원 표시</p></div>
        <div class="home-paper home-day-panel"><div class="home-cal-head"><h3>${selected.slice(5).replace('-','월 ')}일 <small>${dayItems.length}건</small></h3>${link('calendar','전체 달력')}</div>${dayList}<h4 class="home-upcoming-title">다가오는 마감 5건</h4>${upcomingList}<div class="panel-foot">${link('tasks','할일 관리')}</div></div>
      </div>
    </section>
    <section class="home-sec"><div class="home-sec-head"><h2><i>02</i> 우선순위 공고</h2><span>적합도↓ · 마감↑</span></div><div class="home-paper">${opportunityCards(recommended.slice(0,5))}</div></section>
    <section class="home-sec"><div class="home-sec-head"><h2><i>03</i> 지원 진행 현황</h2></div><div class="home-paper"><div class="stages">${STATUSES.map(s=>`<div><span>${s}</span><strong>${open.filter(x=>x.status===s).length}</strong></div>`).join('')}</div></div></section>
  </div>`;
}
const viewType=()=>['jobs','careers','rolling'].includes(view)?'job':view==='programs'?'program':'contest';
function careerControls(){
  const select=(key,label,options)=>`<label>${label}<select data-career-filter="${key}">${Object.entries(options).map(([v,t])=>`<option value="${escape(v)}" ${careerFilters[key]===v?'selected':''}>${escape(t)}</option>`).join('')}</select></label>`;
  const sectors=Object.entries(SECTORS).map(([key,label])=>`<button data-sector="${key}" aria-pressed="${careerFilters.sector===key}">${label} <span data-sector-count="${key}"></span></button>`).join('');
  return `<div class="career-controls"><p class="career-intro">기관 유형, 실제 근무지, 지역인재 지원 요건을 따로 구분합니다. 근무지가 전북이라고 전북 지역인재 전형인 것은 아니에요.</p><div class="fit-tabs career-tabs" role="group" aria-label="기관 유형">${sectors}</div><div class="career-grid">${select('workRegion','근무지',WORK_REGIONS)}${select('jobType','고용 유형',{all:'전체',intern:'인턴',entry:'신입'})}${select('talentScope','지역인재 범위',{all:'전체',target:'전북·전남·호남·비수도권 모아보기',...TALENT_SCOPES})}${select('mechanism','지역인재 방식',TALENT_MECHANISMS)}</div><div class="career-foot"><small>지역 조건을 확정할 수 없는 공고는 ‘권역 미확인’ 또는 ‘정보 미확인’으로 남겨요. 확인 중인 후보에는 자격을 추정하지 않습니다.</small><button type="button" class="ghost" id="career-reset">필터 초기화</button></div></div>`;
}
function listing(){
  return `${title(VIEWS.find(v=>v[0]===view)?.[1]||'공모전',view==='rolling'?'공식 상세에서 채용 시 마감과 현재 접수 상태를 최근 3일 이내 확인한 공고입니다. 지원 전 원문을 다시 확인하세요.':view==='careers'?'공공기관과 금융권의 일반 모집, 지역 우대 및 근무지를 비교하세요.':view==='programs'?'창업지원과 청년정책의 지원 대상, 신청 조건, 마감일을 확인하세요.':view==='jobs'?'기존 전체 채용 공고를 확인하세요. 공공기관·금융권은 공기업 탭, 날짜 없이 채용 시 마감하는 공고는 상시모집 탭에서 확인하세요.':'전체 수집 공고를 보거나, 설정한 내 조건만 적용해 볼 수 있어요.')}
  <section class="panel fit-panel">${view==='careers'?careerControls():''}<div class="filters"><label class="search"><span aria-hidden="true">⌕</span><input id="search" type="search" placeholder="기업명, 공고명, 키워드 검색" aria-label="공고 검색" value="${escape(filters.query)}"></label><label>보기 <select id="fit-scope"><option value="mine">내 조건 적용</option><option value="all" ${filters.all?'selected':''}>전체 공고</option></select></label>${state.mode==='live'&&view!=='rolling'?'<label>검증 상태 <select id="verification"><option value="all">전체 수집</option><option value="verified">원문 확인 완료</option><option value="pending">원문 확인 중</option></select></label>':''}<label>정렬 <select id="sort"><option value="match" ${filters.sort==='match'?'selected':''}>적합도순</option>${view!=='rolling'?`<option value="deadline" ${filters.sort==='deadline'?'selected':''}>마감 임박순</option>`: ''}</select></label>${view!=='rolling'?`<label class="check"><input id="closed" type="checkbox" ${filters.includeClosed?'checked':''}> 마감 포함</label>`: ''}${link('settings','내 조건 설정')}</div><div id="results"></div></section>`;
}
const CANDIDATE_PAGE_SIZE=25;
function pendingList(rows){
  const pages=Math.max(1,Math.ceil(rows.length/CANDIDATE_PAGE_SIZE));
  candidatePage=Math.min(Math.max(1,candidatePage),pages);
  const slice=rows.slice((candidatePage-1)*CANDIDATE_PAGE_SIZE,candidatePage*CANDIDATE_PAGE_SIZE);
  return '<section class="pending-section"><h2>원문 확인 중 · '+rows.length+'건</h2><p>출처 목록에서 찾은 공고예요. 현재 접수 여부·자격이 아직 확정되지 않아 적합도, 마감 달력, 알림에 넣지 않아요.</p>'+
    (slice.length?'<ul class="pending-list">'+slice.map(o=>'<li><div><strong>'+escape(o.title)+'</strong><small>'+escape([candidateSources[o.source].label,o.organization,o.deadline?'목록 마감 '+o.deadline:'마감 미확인'].filter(Boolean).join(' · '))+'</small></div><a href="'+escape(o.sourceUrl)+'" target="_blank" rel="noopener noreferrer">출처 공고 ↗</a></li>').join('')+'</ul>':empty('이 조건에 해당하는 원문 확인 중 공고가 없습니다.'))+
    (pages>1?'<div class="pending-pages"><button class="ghost" data-candidate-page="'+(candidatePage-1)+'" '+(candidatePage===1?'disabled':'')+'>이전</button><span>'+candidatePage+' / '+pages+'</span><button class="ghost" data-candidate-page="'+(candidatePage+1)+'" '+(candidatePage===pages?'disabled':'')+'>다음</button></div>':'')+
    '</section>';
}
function renderResults(){
  const node=$('#results');if(!node)return;
  const verification=$('#verification');if(verification)verification.value=filters.verification;
  const query=filters.query.trim().toLowerCase();
  const career=view==='careers', rolling=view==='rolling';
  const pool=state.mode==='live'&&!rolling?candidates.filter(o=>o.kind===viewType()&&(!career||careerMatches(o,careerFilters,{pending:true}))):[];
  const pending=pool.filter(o=>!query||[o.title,o.organization,candidateSources[o.source].label].join(' ').toLowerCase().includes(query)).sort((a,b)=>filters.sort==='deadline'?(a.deadline||'9999').localeCompare(b.deadline||'9999'):0);
  const pendingOnly=state.mode==='live'&&!rolling&&filters.verification==='pending';
  const showPending=state.mode==='live'&&!rolling&&filters.verification!=='verified'&&filters.all&&(pendingOnly||pool.length>0);
  const open=new Set([...node.querySelectorAll('details[open]')].map(d=>d.dataset.fit));
  const listingEntries=entries().filter(o=>rolling?isFreshRolling(o):o.rolling!==true);
  const baseItems=filterItems(listingEntries,{...filters,track:'all',kind:viewType(),usePreferences:!filters.all},state.profile);
  const items=career?baseItems.filter(o=>careerMatches(o,careerFilters)):baseItems;
  if(career)for(const el of content.querySelectorAll('[data-sector-count]')){
    el.textContent=baseItems.filter(o=>careerMatches(o,{...careerFilters,sector:el.dataset.sectorCount})).length;
  }
  const tracks=new Map();
  for(const item of items)tracks.set(item.track,(tracks.get(item.track)||0)+1);
  if(filters.track!=='all'&&!tracks.has(filters.track))filters.track='all';
  const visible=items.filter(o=>filters.track==='all'||filters.track===o.track);
  const chips=[['all','전체',items.length],...[...tracks].map(([k,v])=>[k,k,v])];
  const verifiedMarkup=`<div class="fit-tabs" role="group" aria-label="분야 필터">${chips.map(([k,label,n])=>`<button data-fit-track="${escape(k)}" aria-pressed="${filters.track===k}">${escape(label)} <span>${n}</span></button>`).join('')}</div><p class="result-count">원문 확인 완료 <strong>${visible.length}</strong> / 전체 확인 완료 ${listingEntries.filter(o=>o.kind===viewType()&&(!career||careerMatches(o,defaultCareerFilters()))).length}건</p>${opportunityCards(visible)}`;
  const careerPendingNote=career&&state.mode==='live'&&filters.verification!=='verified'&&['workRegion','talentScope','mechanism'].some(k=>careerFilters[k]!=='all')?'<p class="result-count">근무지·지역인재 조건을 선택하면 확인 중 후보는 제외합니다. 원문 확인 완료 공고만 비교할 수 있어요.</p>':'';
  node.innerHTML=careerPendingNote+(state.mode==='live'&&filters.all&&filters.verification==='all'&&pool.length?'<div class="candidate-jump"><b>원문 확인 완료 '+items.length+'건</b> <button class="ghost" data-open-pending>원문 확인 중 '+pending.length+'건 보기 →</button></div>':'')+(pendingOnly?'':verifiedMarkup)+(showPending?pendingList(pending):'')+
    (state.mode==='live'&&!rolling&&!filters.all&&filters.verification!=='verified'?'<p class="result-count">원문 확인 중 공고에는 내 조건을 아직 적용할 수 없어요. 보기를 ‘전체 공고’로 바꾸면 확인할 수 있어요.</p>':'');
  for(const d of node.querySelectorAll('details[data-fit]'))if(open.has(d.dataset.fit))d.open=true;
}
function sourceView(){
  return `${title('수집출처','인턴·신입 채용, 공모전, 창업·정책의 공식 확인 경로입니다.')}
  <section class="panel settings-panel"><div class="panel-head"><h2>공고 선정 기준</h2></div><p>매일 한국시간 오전 9시에 인턴·신입, 공모전·해커톤, 창업지원 및 청년정책 신청 공고를 탐색합니다. 채용은 일반전형과 전남·전북이 포함된 지역인재 제한전형을 수집합니다. 직무 선호는 설정에서 화면에 적용합니다.</p><p>포털에서 찾은 공고는 ‘원문 확인 중’으로 따로 보여줍니다. 기업·기관·주최자의 상세 원문에서 신청 기간과 필수 자격을 확인한 공고만 마감 달력에 넣습니다. 공모전과 보조금·입주·사업화 지원은 구분합니다.</p></section>
  <section class="panel"><div class="filters"><label>공고 유형 <select id="source-kind"><option value="all">전체</option>${Object.entries(SOURCE_KINDS).map(([k,v])=>`<option value="${k}" ${k===sourceKind?'selected':''}>${v}</option>`).join('')}</select></label><label>출처 구분 <select id="source-group"><option value="all">전체</option>${Object.entries(SOURCE_GROUPS).map(([k,v])=>`<option value="${k}" ${k===sourceGroup?'selected':''}>${v}</option>`).join('')}</select></label></div><div id="source-results"></div></section>`;
}
function renderSourceResults(){
  const node=$('#source-results');if(!node)return;
  if(sourcesLoading){node.innerHTML=empty('출처 목록을 불러오는 중…');return;}
  if(sourceError){node.innerHTML=empty(escape(sourceError));return;}
  const filtered=filterSources(sources,sourceKind,sourceGroup);
  const groups=Object.entries(SOURCE_GROUPS).map(([key,name])=>{
    const list=filtered.filter(s=>s.group===key);
    if(!list.length)return '';
    return `<section class="source-group"><h2>${name} <span class="count">${list.length}</span></h2><ul class="source-list">${list.map(s=>`<li><div class="source-main"><div class="org">${s.priority===1?'우선 탐색':'추가 탐색'} · ${escape(SOURCE_ACCESS[s.access])}</div><a class="source-title" href="${escape(s.url)}" target="_blank" rel="noopener noreferrer">${escape(s.name)} ↗</a><small class="source-url">${escape(s.url)}</small><div class="tags">${s.kinds.map(k=>`<span class="tag">${escape(SOURCE_KINDS[k])}</span>`).join('')}</div><p>${escape(s.notes)}</p><small>${s.verification==='page'?'페이지 확인':'공식 안내 또는 검색 결과 확인 · 직접 재확인 필요'} ${escape(s.checkedAt)}</small></div><span class="source-status">웹 검색 후보</span></li>`).join('')}</ul></section>`;
  }).join('');
  node.innerHTML=`<p class="result-count">등록 출처 <strong>${filtered.length}</strong> / ${sources.length}개</p>${groups||empty('조건에 맞는 출처가 없습니다.')}`;
}
function applications(){
  if(hostedPublic&&!ownerMode&&state.mode==='live')return title('지원서','내 기록은 로그인 후에만 볼 수 있어요.')+ownerLink;
  const today=dateISO();
  const rows=Object.entries(tracked()).sort(([,a],[,b])=>Number(Boolean(a.deadline&&a.deadline<today))-Number(Boolean(b.deadline&&b.deadline<today))||(a.deadline||'9999-12-31').localeCompare(b.deadline||'9999-12-31'));
  const ctx={hosted,ownerMode,mode:state.mode};
  return `${title('지원서','관심 공고부터 면접까지 상태를 관리하세요.')}
  <section class="panel"><div class="panel-head"><h2>등록된 공고 <span class="count">${rows.length}</span></h2>${link('jobs','공고 찾아보기')}</div>
  ${rows.length?`<div class="table-wrap"><table><thead><tr><th>공고</th><th>마감일</th><th>상태</th></tr></thead><tbody>${rows.map(([id,x])=>{const {item,candidate}=resolveTrackedOpportunity(id,entries(),state.mode==='live'?candidates:[]);return `<tr><td><div class="org">${escape(x.organization)}</div><strong>${escape(x.title)}</strong>${trackedMaterialPanel(id,item,candidate,ctx)}</td><td>${deadline(item||{deadline:x.deadline})}${item?.closeTime?`<small>${escape(item.closeTime)}</small>`:''}</td><td>${statusSelect(id,x.status)}</td></tr>`;}).join('')}</tbody></table></div>`:empty('채용·공모전 화면에서 지원 상태를 선택해 등록하세요.')}</section>`;
}
function taskView(){
  const list=[...tasks()].sort((a,b)=>Number(a.done)-Number(b.done)||(a.date||'9999').localeCompare(b.date||'9999'));
  return `${title('할일','마감일과 준비할 일을 직접 기록하세요.')}
  <section class="panel"><div class="panel-head"><h2>할 일 추가</h2></div><form id="task-form" class="entry-form"><label>할 일<input name="title" required maxlength="100" placeholder="예: 자기소개서 초안 작성"></label><label>목표일<input name="date" type="date"></label><button class="primary" type="submit">추가</button></form></section>
  <section class="panel"><div class="panel-head"><h2>내 할 일 <span class="count">${list.filter(x=>x.done).length}/${list.length}</span></h2></div>${list.length?`<ul class="task-list">${list.map(t=>`<li><label class="${t.done?'completed':''}"><input type="checkbox" data-task-check="${escape(t.id)}" ${t.done?'checked':''}><span>${escape(t.title)}</span></label><small>${escape(t.date||'날짜 미정')}</small><button class="ghost" data-remove-task="${escape(t.id)}" aria-label="${escape(t.title)} 삭제">삭제</button></li>`).join('')}</ul>`:empty('아직 등록한 할 일이 없습니다.')}</section>`;
}
function projectView(){
  return `${title('프로젝트','포트폴리오, 창업 아이디어, 데이터 분석 프로젝트를 기록하세요.')}
  <section class="panel"><div class="panel-head"><h2>프로젝트 추가</h2></div><form id="project-form" class="entry-form"><label>프로젝트명<input name="title" required maxlength="80" placeholder="예: 취업 자동화 대시보드"></label><label>다음 목표<input name="detail" maxlength="200" placeholder="예: 데이터 수집기 개발"></label><button class="primary" type="submit">추가</button></form></section>
  <div class="project-grid">${projects().length?projects().map(p=>`<article class="panel project-card"><h2>${escape(p.title)}</h2><p>${escape(p.detail||'목표 미정')}</p><button class="ghost" data-remove-project="${escape(p.id)}">삭제</button></article>`).join(''):`<section class="panel">${empty('프로젝트를 추가하면 여기에 표시됩니다.')}</section>`}</div>`;
}
function settings(){
  const p=state.profile;
  const field=(name,label,hint)=>`<label>${label}<textarea name="${name}" rows="2" placeholder="${hint}">${escape(p[name].join(', '))}</textarea><small>쉼표로 구분</small></label>`;
  return `${title('설정','수집 목록은 그대로 두고, 이 브라우저에서 표시할 공고와 적합도 기준을 정하세요.')}
  ${matchProfilePanel({hosted,ownerMode,ownerLink,data:state.matchProfile})}
  <section class="panel settings-panel"><div class="panel-head"><h2>내 추천 기준</h2></div><form id="settings-form">
    ${field('keywords','관심 직무·업무','데이터 분석, 마케팅, 공공행정')}
    ${field('skills','보유 역량·자격','Python, R, ADsP')}
    ${field('portfolioTopics','쌓고 싶은 포트폴리오','대시보드, A/B 테스트, 데이터 파이프라인')}
    ${field('regions','희망 지역','서울, 전북, 인천')}
    <fieldset><legend>표시할 유형 (선택하지 않으면 전체)</legend><div class="fit-setting-types">${Object.entries(MATCH_TYPES).map(([k,v])=>`<label><input type="checkbox" name="types" value="${k}" ${p.types.includes(k)?'checked':''}> ${v}</label>`).join('')}</div></fieldset>
    <label class="check"><input type="checkbox" name="regionOnly" ${p.regionOnly?'checked':''}> 희망 지역만 표시 (전국·완전 재택 포함)</label>
    <label class="check"><input type="checkbox" name="experience" value="zero" ${p.experience==='zero'?'checked':''}> 필수 근무경력 없음이 확인된 채용만 표시</label>
    <label>최소 적합도<input type="number" name="minFit" min="0" max="100" value="${p.minFit}"><small>0은 제한 없음. 근거가 없는 항목에는 가점을 주지 않아요.</small></label>
    <div class="form-actions"><button class="primary" type="submit">설정 저장</button><button class="ghost" type="button" id="restore-profile">기본값 복원</button></div></form></section>
  <section class="panel settings-panel"><div class="panel-head"><h2>데이터 및 저장 방식</h2></div><p>실제 공고 <strong>${live.length}건</strong> · 데이터 갱신 ${updated?escape(updated.slice(0,10)):'아직 없음'}</p><p>클라우드 수집 데이터: ${cloudUpdated?escape(new Date(cloudUpdated).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}))+' (한국시간)':'아직 읽어온 데이터 없음'}</p><p>${hosted?'실제 지원 상태는 비공개 웹을 열 때 기기 간 동기화됩니다. 추천 설정, 예시 기록, 할 일과 프로젝트는 기기별로 저장됩니다.':'이 주소의 기록은 현재 브라우저에 저장됩니다. 비공개 웹으로 옮기려면 여기에서 지원 상태를 내려받으세요.'}</p><div class="form-actions">${hostedPublic&&!ownerMode?ownerLink:'<button class="ghost" type="button" id="export-tracking">실제 지원 상태 내려받기</button>'}${ownerMode?`<label>기존 지원 상태 가져오기<input type="file" id="import-tracking" accept=".json,application/json"><small>이미 웹에 등록된 상태는 덮어쓰지 않습니다.</small></label>`:''}${sessionMode?'<button class="ghost" type="button" id="session-logout">비공개 로그아웃</button>':''}</div></section>`;
}
function render(){
  $('#mode').value=state.mode;
  const active=VIEWS.find(v=>v[0]===view)||VIEWS[0];
  $('#crumb').textContent='워크스페이스 / '+active[1];
  $('#nav').innerHTML=VIEWS.map(([v,name,icon])=>`<a href="#${v}" class="nav-link ${view===v?'active':''}" ${view===v?'aria-current="page"':''}><span class="nav-icon" aria-hidden="true">${icon}</span>${name}</a>`).join('')+(hosted?'':'<a class="nav-link" href="./agents.html"><span class="nav-icon" aria-hidden="true">◎</span>AI 개발팀</a>');
  const banner=state.mode==='demo'?'<div class="banner"><span class="dot"></span><strong>예시 데이터</strong><span>시연용 가상 공고이며 실제 채용 정보가 아닙니다.</span></div>':`<div class="banner live"><span class="dot"></span><strong>실제 데이터</strong><span>${loadError?escape(loadError):live.length?'수집된 공고의 마감 시각과 자격은 원문에서 확인하세요.':'등록된 실제 공고가 아직 없습니다.'}</span></div>`;
  const pages={overview,calendar:()=>deadlineDesk(entries().filter(o=>matchesPreferences(o,state.profile)),tracked(),state.profile,desk,escape,statusSelect),jobs:listing,careers:listing,rolling:listing,contests:listing,programs:listing,sources:sourceView,applications,experience:()=>experienceView({hosted,ownerMode,mode:state.mode,ownerLink}),tasks:taskView,projects:projectView,settings,content:()=>contentView({hosted,ownerMode,ownerLink})};
  content.innerHTML=banner+pages[view]();
  if(isListing())renderResults();
  if(view==='sources')renderSourceResults();
  if(view==='experience')mountExperience($('#experience-workspace'));
  if(view==='content')mountContent($('#content-planner'));
  if(view==='settings')mountMatchProfile($('#match-profile-workspace'));
}
function setView(){
  const target=location.hash.slice(1);
  view=VIEWS.some(v=>v[0]===target)?target:'overview';
  candidatePage=1;
  homeDesk={month:null,day:null};
  careerFilters=defaultCareerFilters();
  filters={query:'',track:'all',includeClosed:false,verification:'all',sort:view==='programs'?'deadline':'match',all:true};
  document.querySelector('.shell').classList.remove('menu-open');$('#mobile-menu').setAttribute('aria-expanded','false');
  render();
}
window.addEventListener('hashchange',setView);
$('#mobile-menu').addEventListener('click',()=>{const open=document.querySelector('.shell').classList.toggle('menu-open');$('#mobile-menu').setAttribute('aria-expanded',String(open));});
$('#mode').addEventListener('change',e=>{desk={kind:desk.kind};homeDesk={month:null,day:null};state.mode=e.target.value;careerFilters=defaultCareerFilters();filters={query:'',track:'all',includeClosed:false,verification:'all',sort:view==='programs'?'deadline':'match',all:true};persist('데이터 모드를 변경했습니다.');render();});
content.addEventListener('input',e=>{if(e.target.id==='search'){filters.query=e.target.value;candidatePage=1;renderResults();}});
content.addEventListener('change',async e=>{
  const el=e.target;
  if(el.dataset.careerFilter&&view==='careers'){
    careerFilters[el.dataset.careerFilter]=el.value;filters.track='all';candidatePage=1;renderResults();return;
  }
  if(el.id==='source-kind'||el.id==='source-group'){if(el.id==='source-kind')sourceKind=el.value;else sourceGroup=el.value;renderSourceResults();return;}
  if(el.id==='verification'){filters.verification=el.value;candidatePage=1;if(el.value==='pending'){filters.all=true;$('#fit-scope').value='all';}renderResults();return;}
  if(el.id==='fit-scope'){filters.all=el.value==='all';if(!filters.all&&filters.verification==='pending')filters.verification='all';candidatePage=1;filters.track='all';renderResults();return;}
  if(el.id==='sort'||el.id==='closed'){
    if(el.id==='closed')filters.includeClosed=el.checked;else filters[el.id]=el.value;
    renderResults();return;
  }
  if(el.id==='import-tracking'&&ownerMode){
    if(trackingBusy){el.value='';notify('동기화가 끝난 뒤 다시 선택해 주세요.');return;}
    trackingBusy=true;el.disabled=true;
    try{
      const rows=await readTrackingBackup(el.files?.[0]);
      state.tracking.live=await cloudTracking({op:'merge',rows});
      trackingReady=true;notify('지원 상태 백업을 가져왔습니다. 기존 웹 상태는 유지했습니다.');render();
    }catch(error){notify(trackingErrorHint(error)+' 기존 상태는 유지했습니다.');}
    finally{el.value='';el.disabled=false;trackingBusy=false;}
    return;
  }
  if(el.dataset.status){
    const id=el.dataset.status;
    let row=null;
    if(el.value){
      const o=entries().find(item=>item.id===id)||own(tracked(),id);
      if(!o||!STATUSES.includes(el.value))return;
      row={status:el.value,title:o.title,organization:o.organization,deadline:o.deadline};
    }
    if(hosted&&state.mode==='live'){
      if(trackingBusy){el.value=own(tracked(),id)?.status||'';notify('동기화가 끝난 뒤 다시 선택해 주세요.');return;}
      trackingBusy=true;el.disabled=true;
      try{state.tracking.live=await cloudTracking({op:'update',id,row});trackingReady=true;notify('지원 상태를 클라우드에 저장했습니다.');render();}
      catch(error){el.value=own(tracked(),id)?.status||'';notify(trackingErrorHint(error));}
      finally{trackingBusy=false;el.disabled=false;}
      return;
    }
    if(!row)delete tracked()[id];else tracked()[id]=row;
    persist('지원 상태를 저장했습니다.');render();return;
  }
  if(el.dataset.taskCheck){const item=tasks().find(t=>t.id===el.dataset.taskCheck);if(item){item.done=el.checked;persist('할 일 상태를 저장했습니다.');render();}}
});
content.addEventListener('submit',e=>{
  e.preventDefault();const form=e.target,data=Object.fromEntries(new FormData(form));
  if(form.id==='task-form'&&data.title.trim()){tasks().push({id:uid(),title:data.title.trim(),date:data.date,done:false});persist('할 일을 추가했습니다.');}
  else if(form.id==='project-form'&&data.title.trim()){projects().push({id:uid(),title:data.title.trim(),detail:data.detail.trim()});persist('프로젝트를 추가했습니다.');}
  else if(form.id==='settings-form'){for(const key of ['keywords','regions','skills','portfolioTopics'])state.profile[key]=[...new Set(data[key].split(',').map(x=>x.trim()).filter(Boolean))];state.profile.types=new FormData(form).getAll('types');state.profile.regionOnly=Boolean(data.regionOnly);state.profile.experience=data.experience==='zero'?'zero':'all';state.profile.minFit=Math.min(100,Math.max(0,Math.trunc(Number(data.minFit)||0)));persist('추천 조건을 저장했습니다.');}
  else if(form.id==='match-profile-form'){
    try{
      const values=Object.fromEntries(MATCH_PROFILE_FIELDS.map(([key])=>[key,String(new FormData(form).get(key)||'')]));
      state.matchProfile=validateMatchProfile(values);persist('맞춤 프로필을 이 기기에 저장했습니다. 공개 저장소·공개 피드에는 올라가지 않습니다.');
    }catch(error){notify(error.message);return;}
  }
  render();
});
content.addEventListener('click',e=>{
  const el=e.target.closest('button');if(!el)return;
  if(el.dataset.noticeSummary&&state.mode==='live'){const item=entries().find(o=>o.id===el.dataset.noticeSummary&&o.kind==='job');if(item)openNoticeSummary(item);return;}
  if(el.dataset.applicationEditor&&ownerMode&&state.mode==='live'){const id=el.dataset.applicationEditor;const record=own(tracked(),id);const item=entries().find(o=>o.id===id&&o.kind==='job')||(view==='applications'&&record&&!isPendingCandidateId(id)?{...record,id}:null);if(item)void openApplicationEditor(item);return;}
  if(view==='careers'&&el.dataset.sector){
    careerFilters.sector=el.dataset.sector;filters.track='all';candidatePage=1;
    for(const button of content.querySelectorAll('[data-sector]'))button.setAttribute('aria-pressed',String(button.dataset.sector===careerFilters.sector));
    renderResults();return;
  }
  if(view==='careers'&&el.id==='career-reset'){
    careerFilters=defaultCareerFilters();filters.track='all';candidatePage=1;render();$('#career-reset')?.focus();return;
  }
  if(el.id==='session-logout'){
    el.disabled=true;
    void fetch('./api/workspace?resource=sign-out',{method:'POST',cache:'no-store'}).then(response=>{
      if(!response.ok)throw Error('logout failed');
      state.tracking.live={};saveState(state);
      location.replace('/?signedout=1#applications');
    }).catch(()=>{el.disabled=false;notify('로그아웃하지 못했습니다. 다시 시도해 주세요.');});
    return;
  }
  if(el.id==='export-tracking'){if(hosted&&!trackingReady){notify('클라우드 상태를 아직 읽지 못했습니다. 연결을 확인해 주세요.');return;}downloadTracking(state.tracking.live);return;}
  if(el.hasAttribute('data-open-pending')){filters.verification='pending';candidatePage=1;renderResults();$('#verification')?.focus();return;}
  if(el.hasAttribute('data-candidate-page')){candidatePage=Number(el.dataset.candidatePage);renderResults();$('.pending-section')?.scrollIntoView({block:'start'});$('.pending-pages button:not([disabled])')?.focus({preventScroll:true});return;}
  if(el.hasAttribute('data-fit-track')){filters.track=el.dataset.fitTrack;renderResults();[...content.querySelectorAll('[data-fit-track]')].find(b=>b.dataset.fitTrack===filters.track)?.focus();return;}
  if(view==='overview'){
    if(el.dataset.homeDay){homeDesk={...homeDesk,day:el.dataset.homeDay};render();content.querySelector('[data-home-day][aria-pressed="true"]')?.focus({preventScroll:true});return;}
    if(el.dataset.homeMonth){const base=homeDesk.month||dateISO().slice(0,7);homeDesk=el.dataset.homeMonth==='0'?{month:null,day:null}:{month:moveMonth(base,Number(el.dataset.homeMonth)),day:null};render();return;}
  }
  if(el.id==='match-profile-clear'){state.matchProfile=newState().matchProfile;persist('맞춤 프로필을 빈 값으로 지웠습니다. 공개 저장소·공개 피드에는 올라가지 않습니다.');render();return;}
  if(view==='calendar'){
    const month=content.querySelector('[data-day][aria-pressed=true]')?.dataset.day.slice(0,7);
    if(el.dataset.kind)desk={kind:el.dataset.kind};
    else if(el.dataset.day)desk={kind:desk.kind,month:el.dataset.day.slice(0,7),day:el.dataset.day};
    else if(el.dataset.month==='0')desk={kind:desk.kind,month:dateISO().slice(0,7),day:dateISO()};
    else if(el.dataset.month)desk={kind:desk.kind,month:moveMonth(month,Number(el.dataset.month))};
    else if(el.dataset.monthList)desk.all=!desk.all;
    else return;
    render();
    content.querySelector('[data-day][aria-pressed=true]')?.focus({preventScroll:true});
    return;
  }
  if(el.dataset.removeTask){state.tasks[state.mode]=tasks().filter(x=>x.id!==el.dataset.removeTask);persist('할 일을 삭제했습니다.');}
  else if(el.dataset.removeProject){state.projects[state.mode]=projects().filter(x=>x.id!==el.dataset.removeProject);persist('프로젝트를 삭제했습니다.');}
  else if(el.id==='restore-profile'){state.profile=newState().profile;persist('기본 추천 조건을 복원했습니다.');}
  else return;
  render();
});
if(hosted){try{if(localStorage.getItem('haneul-workspace:v1')===null)state.mode='live';}catch{state.mode='live';}}
setView();
if(ownerMode){void syncTracking();window.addEventListener('focus',syncTracking);}
const sourcesRequest=fetch('./data/sources.json',{cache:'no-store'}).then(async resp=>{
  if(!resp.ok)throw Error('출처 데이터 응답 오류');
  sources=validateSources(await resp.json());
}).catch(()=>{sourceError='출처 목록을 불러오지 못했습니다. 로컬 서버와 data/sources.json을 확인하세요.';}).finally(()=>{sourcesLoading=false;if(view==='sources')renderSourceResults();});
try{
  const resp=await fetch('./data/opportunities.json',{cache:'no-store'});
  if(!resp.ok)throw Error('데이터 응답 오류');
  const payload=await resp.json();
  if(payload.schemaVersion!==1)throw Error('지원하지 않는 데이터 버전');
  live=normalizeOpportunities(payload.items).filter(o=>o.deadline!==null||isFreshRolling(o));candidates=normalizeCandidates(payload.candidates,live);updated=payload.updatedAt;cloudUpdated=payload.cloudUpdatedAt||null;
} catch {loadError='실제 데이터 파일을 불러오지 못했습니다. 서버 실행 및 데이터 형식을 확인하세요.';}
render();
const requestedDraft=new URLSearchParams(location.search).get('draft');
if(ownerMode&&requestedDraft){
  const item=live.find(o=>o.id===requestedDraft&&o.kind==='job');
  if(item){state.mode='live';view=isFreshRolling(item)?'rolling':'jobs';render();void openApplicationEditor(item);}
  else notify('공고를 찾을 수 없습니다. 공고 목록에서 다시 선택해 주세요.');
  const nextURL=new URL(location.href);nextURL.searchParams.delete('draft');history.replaceState(null,'',nextURL);
}
await sourcesRequest;

// Refresh only passive views. Never replace an active form or status selector.
setInterval(async()=>{
  if(document.hidden||state.mode!=='live'||!['overview','calendar','jobs','careers','rolling','contests','programs'].includes(view))return;
  try{
    const response=await fetch('./data/opportunities.json',{cache:'no-store'});
    if(!response.ok)return;
    const payload=await response.json();
    if(payload.schemaVersion!==1||state.mode!=='live'||!['overview','calendar','jobs','careers','rolling','contests','programs'].includes(view))return;
    if(document.activeElement?.matches('select,input,textarea')||content.querySelector('details[open]'))return;
    const next=normalizeOpportunities(payload.items).filter(o=>o.deadline!==null||isFreshRolling(o));
    const nextCandidates=normalizeCandidates(payload.candidates,next);
    if(JSON.stringify(nextCandidates)===JSON.stringify(candidates)&&payload.updatedAt===updated&&(payload.cloudUpdatedAt||null)===cloudUpdated&&JSON.stringify(next)===JSON.stringify(live))return;
    live=next;candidates=nextCandidates;updated=payload.updatedAt;cloudUpdated=payload.cloudUpdatedAt||null;loadError='';render();
  }catch{ /* Keep the last readable collection during a server restart. */ }
},60000);

