import {deadlineDesk,moveMonth} from './calendar.js';
let desk={kind:'intern'};
import {VIEWS,STATUSES,DEFAULT_PROFILE,dateISO,daysLeft,deadlineLabel,score,filterItems,normalizeOpportunities,safeURL} from './model.js';
import {SOURCE_KINDS,SOURCE_GROUPS,SOURCE_ACCESS,validateSources,filterSources} from './sources.js';
import {demoItems} from './demo.js';
import {readState,saveState} from './storage.js';

const $=s=>document.querySelector(s);
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const state=readState();
const content=$('#content'), notice=$('#notice');
let live=[], updated=null, loadError='';
let sources=[], sourceError='', sourcesLoading=true;
let sourceKind='all',sourceGroup='all';
const demo=demoItems();
let view='overview';
let filters={query:'',track:'all',includeClosed:false,sort:'match'};
const entries=()=>state.mode==='demo'?demo:live;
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
  notify(saveState(state)?message:message+' (브라우저 저장을 사용할 수 없어 새로고침 시 변경사항이 사라질 수 있습니다.)');
}
function statusSelect(id,status){
  return `<label class="sr-only" for="status-${escape(id)}">지원 상태</label><select class="status-select" id="status-${escape(id)}" data-status="${escape(id)}"><option value="">미등록</option>${STATUSES.map(s=>`<option value="${s}" ${s===status?'selected':''}>${s}</option>`).join('')}</select>`;
}
function urgency(item) {
  const d=daysLeft(item.deadline);
  return d!==null&&d>=0&&d<=7?'urgent':d!==null&&d<0?'muted':'';
}
function deadline(item){return `<span class="deadline ${urgency(item)}">${deadlineLabel(item.deadline)}</span><small>${formatDate(item.deadline)}</small>`;}
function opportunityTable(items){
  if(!items.length)return empty(state.mode==='live'?'조건에 맞는 실제 공고가 없습니다. 검증된 출처 데이터가 추가되면 표시됩니다.':'조건에 맞는 예시 공고가 없습니다.');
  return `<div class="table-wrap"><table><thead><tr><th scope="col">공고</th><th scope="col">지역 · 분야</th><th scope="col">키워드 점수</th><th scope="col">마감</th><th scope="col">지원 상태</th></tr></thead><tbody>${items.map(o=>{
    const match=score(o,state.profile), url=safeURL(o.sourceUrl), t=own(tracked(),o.id);
    return `<tr><td><div class="org">${escape(o.organization)} ${o.isDemo?'<span class="tag tiny">예시</span>':''}</div><strong>${url?`<a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(o.title)} ↗</a>`:escape(o.title)}</strong>${o.reason?`<p class="why">${o.isDemo?"예시":"GPT"} 매칭 · ${escape(o.reason)}</p>`:""}<div class="tags">${o.tags.slice(0,3).map(tag=>`<span class="tag">${escape(tag)}</span>`).join('')}</div>${o.verifiedAt?`<small>출처 확인일 ${escape(o.verifiedAt)}</small>`:''}</td><td>${escape(o.location)}<small>${escape(o.track)}</small></td><td><div class="score"><span>${match.points}</span><div class="bar" aria-label="키워드 점수 ${match.points}점"><i style="width:${match.points}%"></i></div></div></td><td>${deadline(o)}</td><td>${statusSelect(o.id,t?.status||'')}</td></tr>`;
  }).join('')}</tbody></table></div>`;
}
function summaryCard(label,value,detail,cl=''){
  return `<article class="metric ${cl}"><span>${label}</span><strong>${value}<small>건</small></strong><p>${detail}</p></article>`;
}
function overview(){
  const list=filterItems(entries(),{},state.profile);
  const open=Object.values(tracked());
  const due=list.filter(x=>daysLeft(x.deadline)!==null&&daysLeft(x.deadline)<=7);
  const upcoming=filterItems(entries(),{sort:'deadline'},state.profile).filter(x=>x.deadline).slice(0,5);
  const done=open.filter(x=>['지원 완료','면접','종료'].includes(x.status)).length;
  return `${title('오늘의 워크스페이스','채용부터 지원 일정까지, 한곳에서 관리하세요.')}
    <div class="metrics">${summaryCard('진행 중 채용',list.filter(x=>x.kind==='job').length,'현재 데이터 기준')}${summaryCard('진행 중 공모전',list.filter(x=>x.kind==='contest').length,'현재 데이터 기준')}${summaryCard('7일 이내 마감',due.length,'마감 일정 확인','accent')}${summaryCard('지원 경험',done,'지원 완료 · 면접 · 종료')}</div>
    <div class="columns"><section class="panel main-panel"><div class="panel-head"><div><h2>추천 공고</h2><p>설정한 관심 키워드로 정렬</p></div>${link('jobs','전체 채용')}</div>${opportunityTable(list.slice(0,5))}</section>
    <section class="panel side-panel"><div class="panel-head"><div><h2>다가오는 마감</h2><p>${dateISO()} 기준</p></div></div>${upcoming.length?`<ul class="deadline-list">${upcoming.map(o=>`<li><span class="date-pill ${urgency(o)}">${deadlineLabel(o.deadline)}</span><div><strong>${escape(o.title)}</strong><small>${escape(o.organization)} · ${formatDate(o.deadline)}</small></div></li>`).join('')}</ul>`:empty('다가오는 마감 일정이 없습니다.')}
    <div class="panel-foot">${link('tasks','일정 · 할 일 관리')}</div></section></div>
    <section class="panel progress-panel"><div class="panel-head"><div><h2>지원 진행 현황</h2><p>등록된 공고 상태</p></div>${link('applications','지원 현황')}</div><div class="stages">${STATUSES.map(s=>`<div><span>${s}</span><strong>${open.filter(x=>x.status===s).length}</strong></div>`).join('')}</div></section>`;
}
function listing(){
  const kind=view==='jobs'?'job':'contest';
  const tracks=[...new Set(entries().filter(x=>x.kind===kind).map(x=>x.track))];
  return `${title(view==='jobs'?'채용 공고':'공모전', '분야와 키워드로 검색하고 지원 상태를 기록하세요.')}
  <section class="panel"><div class="filters"><label class="search"><span aria-hidden="true">⌕</span><input id="search" type="search" placeholder="기업명, 공고명, 키워드 검색" aria-label="공고 검색" value="${escape(filters.query)}"></label><label>분야 <select id="track"><option value="all">전체</option>${tracks.map(t=>`<option value="${escape(t)}" ${filters.track===t?'selected':''}>${escape(t)}</option>`).join('')}</select></label><label>정렬 <select id="sort"><option value="match" ${filters.sort==='match'?'selected':''}>키워드 점수순</option><option value="deadline" ${filters.sort==='deadline'?'selected':''}>마감 임박순</option></select></label><label class="check"><input id="closed" type="checkbox" ${filters.includeClosed?'checked':''}> 마감 포함</label></div><div id="results"></div></section>`;
}
function renderResults(){
  const node=$('#results');if(!node)return;
  const items=filterItems(entries(),{...filters,kind:view==='jobs'?'job':'contest'},state.profile);
  node.innerHTML=`<p class="result-count">검색 결과 <strong>${items.length}</strong>건</p>${opportunityTable(items)}`;
}
function sourceView(){
  return `${title('수집 출처','인턴 · 신입(경력 미요구) · 공모전 탐색에 사용할 사이트 목록입니다.')}
  <section class="panel settings-panel"><div class="panel-head"><h2>공고 선정 기준</h2></div><p>인턴: 체험형·채용연계형 중 필수 경력이 없는 공고. 신입: 실무 경력 0년으로 지원할 수 있는 전형만 포함. 경력 필수, 신입·경력 구분 불명확, 자격 미확인은 보류 또는 제외. 공모전: 접수 가능한 대회·해커톤·아이디어 공모만 포함하고 일반 교육·서포터즈는 제외합니다.</p><p>출처 목록은 예시/실제 모드에 공통 적용됩니다. npm.cmd run collect 실행 시 웹 검색 후보로 사용합니다. 탐색 결과는 공식 상세 공고의 모집 자격과 마감일을 확인한 뒤 등록합니다.</p></section>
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
  const rows=Object.entries(tracked());
  return `${title('지원 현황','관심 공고부터 면접까지 상태를 관리하세요.')}
  <section class="panel"><div class="panel-head"><h2>등록된 공고 <span class="count">${rows.length}</span></h2>${link('jobs','공고 찾아보기')}</div>
  ${rows.length?`<div class="table-wrap"><table><thead><tr><th>공고</th><th>마감일</th><th>상태</th></tr></thead><tbody>${rows.map(([id,x])=>`<tr><td><div class="org">${escape(x.organization)}</div><strong>${escape(x.title)}</strong></td><td>${escape(x.deadline||'미정')}</td><td>${statusSelect(id,x.status)}</td></tr>`).join('')}</tbody></table></div>`:empty('채용·공모전 화면에서 지원 상태를 선택해 등록하세요.')}</section>`;
}
function taskView(){
  const list=[...tasks()].sort((a,b)=>Number(a.done)-Number(b.done)||(a.date||'9999').localeCompare(b.date||'9999'));
  return `${title('일정 · 할 일','마감일과 준비할 일을 직접 기록하세요.')}
  <section class="panel"><div class="panel-head"><h2>할 일 추가</h2></div><form id="task-form" class="entry-form"><label>할 일<input name="title" required maxlength="100" placeholder="예: 자기소개서 초안 작성"></label><label>목표일<input name="date" type="date"></label><button class="primary" type="submit">추가</button></form></section>
  <section class="panel"><div class="panel-head"><h2>내 할 일 <span class="count">${list.filter(x=>x.done).length}/${list.length}</span></h2></div>${list.length?`<ul class="task-list">${list.map(t=>`<li><label class="${t.done?'completed':''}"><input type="checkbox" data-task-check="${escape(t.id)}" ${t.done?'checked':''}><span>${escape(t.title)}</span></label><small>${escape(t.date||'날짜 미정')}</small><button class="ghost" data-remove-task="${escape(t.id)}" aria-label="${escape(t.title)} 삭제">삭제</button></li>`).join('')}</ul>`:empty('아직 등록한 할 일이 없습니다.')}</section>`;
}
function projectView(){
  return `${title('프로젝트','포트폴리오, 창업 아이디어, 데이터 분석 프로젝트를 기록하세요.')}
  <section class="panel"><div class="panel-head"><h2>프로젝트 추가</h2></div><form id="project-form" class="entry-form"><label>프로젝트명<input name="title" required maxlength="80" placeholder="예: 취업 자동화 대시보드"></label><label>다음 목표<input name="detail" maxlength="200" placeholder="예: 데이터 수집기 개발"></label><button class="primary" type="submit">추가</button></form></section>
  <div class="project-grid">${projects().length?projects().map(p=>`<article class="panel project-card"><h2>${escape(p.title)}</h2><p>${escape(p.detail||'목표 미정')}</p><button class="ghost" data-remove-project="${escape(p.id)}">삭제</button></article>`).join(''):`<section class="panel">${empty('프로젝트를 추가하면 여기에 표시됩니다.')}</section>`}</div>`;
}
function settings(){
  return `${title('설정','추천 기준을 직접 수정하세요. 점수는 합격 확률이 아니라 단순 키워드 일치 점수입니다.')}
  <section class="panel settings-panel"><div class="panel-head"><h2>관심 조건</h2></div><form id="settings-form"><label>관심 키워드<textarea name="keywords" rows="3" placeholder="데이터, 통계, 마케팅">${escape(state.profile.keywords.join(', '))}</textarea><small>쉼표로 구분. 키워드 한 개 일치 시 20점, 최대 80점.</small></label><label>희망 지역<textarea name="regions" rows="2" placeholder="서울, 전북">${escape(state.profile.regions.join(', '))}</textarea><small>지역 일치 시 20점 추가.</small></label><div class="form-actions"><button class="primary" type="submit">설정 저장</button><button class="ghost" type="button" id="restore-profile">기본값 복원</button></div></form></section>
  <section class="panel settings-panel"><div class="panel-head"><h2>데이터 및 저장 방식</h2></div><p>실제 공고 <strong>${live.length}건</strong> · 데이터 갱신 ${updated?escape(updated.slice(0,10)):'아직 없음'}</p><p>실제 공고와 예시 데이터는 분리되어 있습니다. 지원 상태, 할 일, 프로젝트, 설정은 현재 브라우저에 저장됩니다. 다른 기기와 동기화되지 않습니다.</p><p>프로젝트 폴더에서 npm.cmd run collect 실행 후 새로고침하세요.</p></section>`;
}
function render(){
  $('#mode').value=state.mode;
  const active=VIEWS.find(v=>v[0]===view)||VIEWS[0];
  $('#crumb').textContent='워크스페이스 / '+active[1];
  $('#nav').innerHTML=VIEWS.map(([v,name,icon])=>`<a href="#${v}" class="nav-link ${view===v?'active':''}" ${view===v?'aria-current="page"':''}><span class="nav-icon" aria-hidden="true">${icon}</span>${name}</a>`).join('')+'<a class="nav-link" href="./agents.html"><span class="nav-icon" aria-hidden="true">◎</span>AI 개발팀</a>';
  const banner=state.mode==='demo'?'<div class="banner"><span class="dot"></span><strong>예시 데이터</strong><span>시연용 가상 공고이며 실제 채용 정보가 아닙니다.</span></div>':`<div class="banner live"><span class="dot"></span><strong>실제 데이터</strong><span>${loadError?escape(loadError):live.length?'수집된 공고의 마감 시각과 자격은 원문에서 확인하세요.':'등록된 실제 공고가 아직 없습니다.'}</span></div>`;
  const pages={overview,calendar:()=>deadlineDesk(entries(),tracked(),state.profile,desk,escape,statusSelect),jobs:listing,contests:listing,sources:sourceView,applications,tasks:taskView,projects:projectView,settings};
  content.innerHTML=banner+pages[view]();
  if(['jobs','contests'].includes(view))renderResults();
  if(view==='sources')renderSourceResults();
}
function setView(){
  const target=location.hash.slice(1);
  view=VIEWS.some(v=>v[0]===target)?target:'overview';
  filters={query:'',track:'all',includeClosed:false,sort:'match'};
  document.querySelector('.shell').classList.remove('menu-open');$('#mobile-menu').setAttribute('aria-expanded','false');
  render();
}
window.addEventListener('hashchange',setView);
$('#mobile-menu').addEventListener('click',()=>{const open=document.querySelector('.shell').classList.toggle('menu-open');$('#mobile-menu').setAttribute('aria-expanded',String(open));});
$('#mode').addEventListener('change',e=>{desk={kind:desk.kind};state.mode=e.target.value;filters={query:'',track:'all',includeClosed:false,sort:'match'};persist('데이터 모드를 변경했습니다.');render();});
content.addEventListener('input',e=>{if(e.target.id==='search'){filters.query=e.target.value;renderResults();}});
content.addEventListener('change',e=>{
  const el=e.target;
  if(el.id==='source-kind'||el.id==='source-group'){if(el.id==='source-kind')sourceKind=el.value;else sourceGroup=el.value;renderSourceResults();return;}
  if(el.id==='track'||el.id==='sort'||el.id==='closed'){
    if(el.id==='closed')filters.includeClosed=el.checked;else filters[el.id]=el.value;
    renderResults();return;
  }
  if(el.dataset.status){
    const id=el.dataset.status;
    if(!el.value)delete tracked()[id];
    else if(STATUSES.includes(el.value)){
      const o=entries().find(item=>item.id===id)||own(tracked(),id);
      if(!o)return;
      tracked()[id]={status:el.value,title:o.title,organization:o.organization,deadline:o.deadline};
    }
    persist('지원 상태를 저장했습니다.');render();return;
  }
  if(el.dataset.taskCheck){const item=tasks().find(t=>t.id===el.dataset.taskCheck);if(item){item.done=el.checked;persist('할 일 상태를 저장했습니다.');render();}}
});
content.addEventListener('submit',e=>{
  e.preventDefault();const form=e.target,data=Object.fromEntries(new FormData(form));
  if(form.id==='task-form'&&data.title.trim()){tasks().push({id:uid(),title:data.title.trim(),date:data.date,done:false});persist('할 일을 추가했습니다.');}
  else if(form.id==='project-form'&&data.title.trim()){projects().push({id:uid(),title:data.title.trim(),detail:data.detail.trim()});persist('프로젝트를 추가했습니다.');}
  else if(form.id==='settings-form'){for(const key of ['keywords','regions'])state.profile[key]=[...new Set(data[key].split(',').map(x=>x.trim()).filter(Boolean))];persist('추천 조건을 저장했습니다.');}
  render();
});
content.addEventListener('click',e=>{
  const el=e.target.closest('button');if(!el)return;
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
  else if(el.id==='restore-profile'){state.profile={keywords:[...DEFAULT_PROFILE.keywords],regions:[...DEFAULT_PROFILE.regions]};persist('기본 추천 조건을 복원했습니다.');}
  else return;
  render();
});
setView();
const sourcesRequest=fetch('./data/sources.json',{cache:'no-store'}).then(async resp=>{
  if(!resp.ok)throw Error('출처 데이터 응답 오류');
  sources=validateSources(await resp.json());
}).catch(()=>{sourceError='출처 목록을 불러오지 못했습니다. 로컬 서버와 data/sources.json을 확인하세요.';}).finally(()=>{sourcesLoading=false;if(view==='sources')renderSourceResults();});
try{
  const resp=await fetch('./data/opportunities.json',{cache:'no-store'});
  if(!resp.ok)throw Error('데이터 응답 오류');
  const payload=await resp.json();
  if(payload.schemaVersion!==1)throw Error('지원하지 않는 데이터 버전');
  live=normalizeOpportunities(payload.items);updated=payload.updatedAt;
} catch {loadError='실제 데이터 파일을 불러오지 못했습니다. 서버 실행 및 데이터 형식을 확인하세요.';}
render();
await sourcesRequest;

// Refresh only passive views. Never replace an active form or status selector.
setInterval(async()=>{
  if(document.hidden||state.mode!=='live'||!['overview','calendar','jobs','contests'].includes(view))return;
  try{
    const response=await fetch('./data/opportunities.json',{cache:'no-store'});
    if(!response.ok)return;
    const payload=await response.json();
    if(payload.schemaVersion!==1||state.mode!=='live'||!['overview','calendar','jobs','contests'].includes(view))return;
    if(document.activeElement?.matches('select,input,textarea')||content.querySelector('details[open]'))return;
    const next=normalizeOpportunities(payload.items);
    if(payload.updatedAt===updated&&JSON.stringify(next)===JSON.stringify(live))return;
    live=next;updated=payload.updatedAt;loadError='';render();
  }catch{ /* Keep the last readable collection during a server restart. */ }
},60000);
