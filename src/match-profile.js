import {MATCH_PROFILE_FIELDS,MATCH_PROFILE_NOTICE,blankMatchProfile,validateMatchProfile,isBlankMatchProfile} from './profile-model.js';
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const PLACEHOLDERS={
  name:'예: 홍길동',
  major:'예: 전공명',
  skills:'예: Python, R, SQL, 데이터 시각화',
  desiredFields:'예: 데이터 분석, 마케팅, 사업기획',
  industries:'예: 금융, 커머스, 공공기관',
  regions:'예: 서울, 부산, 온라인',
  intro:'예: 데이터로 의사결정을 돕는 분석가'
};
const MULTILINE=new Set(['skills','desiredFields','industries','intro']);
const endpoint='./api/workspace?resource=profile';
let data=blankMatchProfile(),revision=null,loaded=false,loading=false,busy=false,dirty=false,message='',node=null;
export function matchProfileFields(values,{disabled=false,idPrefix='match-profile'}={}){
  return `<div class="match-profile-grid">${MATCH_PROFILE_FIELDS.map(([key,label,max])=>{
    const value=String(values?.[key]??'');
    const attrs=`id="${idPrefix}-${key}" data-match-field="${key}" maxlength="${max}" ${disabled?'disabled':''}`;
    const control=MULTILINE.has(key)
      ?`<textarea rows="2" ${attrs} placeholder="${escape(PLACEHOLDERS[key]||'')}">${escape(value)}</textarea>`
      :`<input type="text" ${attrs} placeholder="${escape(PLACEHOLDERS[key]||'')}" value="${escape(value)}">`;
    return `<label for="${idPrefix}-${key}" class="${MULTILINE.has(key)?'wide':''}">${escape(label)}${control}</label>`;
  }).join('')}</div>`;
}
export function matchProfilePanel({hosted,ownerMode,ownerLink,data:localData}){
  const notice=`<p class="match-profile-notice" role="note"><strong>비공개 저장</strong> ${escape(MATCH_PROFILE_NOTICE)}</p>`;
  const head=`<div class="panel-head"><div><h2>맞춤 프로필</h2><p>공고 매칭 문구와 지원 준비에 참고할 개인 정보를 직접 적어 두세요. 비워 두어도 기본 추천은 그대로 동작합니다.</p></div></div>`;
  if(hosted&&!ownerMode)return `<section class="panel settings-panel match-profile-panel" id="match-profile-panel">${head}${notice}<p>맞춤 프로필은 개인 정보이므로 로그인 후에만 볼 수 있습니다.</p>${ownerLink}</section>`;
  if(hosted)return `<section class="panel settings-panel match-profile-panel" id="match-profile-panel">${head}${notice}<div id="match-profile-workspace" aria-live="polite"><p>비공개 맞춤 프로필을 불러오는 중…</p></div></section>`;
  const values=localData||blankMatchProfile();
  return `<section class="panel settings-panel match-profile-panel" id="match-profile-panel">${head}${notice}<form id="match-profile-form" data-match-form="local">${matchProfileFields(values,{idPrefix:'local-match-profile'})}<div class="form-actions"><button class="primary" type="submit">맞춤 프로필 저장</button><button class="ghost" type="button" id="match-profile-clear">빈 값으로 지우기</button></div><small>기본값은 비어 있으며, 입력한 내용은 이 브라우저에만 저장됩니다.</small></form></section>`;
}
function active(){return node&&node.isConnected;}
function statusLine(){return message+(dirty?' · 저장하지 않은 변경 있음':'');}
function setStatus(text){message=text;if(active())for(const el of node.querySelectorAll('[data-profile-status]'))el.textContent=statusLine();}
function render(){
  if(!active())return;
  if(!loaded){
    node.innerHTML=`<p role="status">${escape(message||'비공개 맞춤 프로필을 불러오는 중…')}</p>${loading?'':'<button class="ghost" type="button" data-profile-reload>다시 불러오기</button>'}`;
    return;
  }
  const disabled=busy||loading?'disabled':'';
  node.innerHTML=`<form data-match-form="blob">${matchProfileFields(data,{disabled:busy||loading,idPrefix:'blob-match-profile'})}<div class="form-actions"><button class="primary" type="submit" data-profile-save ${disabled}>비공개 저장</button><button class="ghost" type="button" data-profile-reload ${disabled}>다시 불러오기</button></div><small>${isBlankMatchProfile(data)?'아직 입력한 맞춤 프로필이 없습니다. 비워 두어도 됩니다.':'로그인한 기기끼리 비공개 저장소로 동기화됩니다.'}</small><p role="status" data-profile-status>${escape(statusLine())}</p></form>`;
}
async function call(body){
  const response=await fetch(endpoint,{cache:'no-store',...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
  if(!response.ok)throw Error(response.status===409?'다른 기기에서 맞춤 프로필을 수정했어요. 다시 불러온 뒤 저장해 주세요.':response.status===401?'워크스페이스 로그인 후 맞춤 프로필을 이용하세요.':response.status===413?'맞춤 프로필 용량을 줄여 주세요.':'비공개 맞춤 프로필 저장소에 연결하지 못했어요.');
  const result=await response.json();
  if(!(result.revision===null||typeof result.revision==='string'))throw Error('저장 응답을 확인하지 못했어요.');
  return {data:validateMatchProfile(result.data),revision:result.revision};
}
async function load(reload=false){
  if(loading||busy)return;
  if(reload&&dirty&&!confirm('저장하지 않은 변경을 버리고 다른 기기의 맞춤 프로필을 불러올까요?'))return;
  loading=true;message='비공개 맞춤 프로필을 불러오는 중…';render();
  try{const result=await call();data=result.data;revision=result.revision;loaded=true;dirty=false;message='비공개 맞춤 프로필을 불러왔어요.';}
  catch(error){message=error.message;}
  finally{loading=false;render();}
}
async function save(){
  if(busy||loading||!loaded)return;
  let valid;try{valid=validateMatchProfile(data);}catch(error){message=error.message;render();return;}
  busy=true;message='비공개 저장 중…';render();
  try{const result=await call({data:valid,revision});data=result.data;revision=result.revision;dirty=false;message='비공개 맞춤 프로필을 저장했어요. 다른 기기에서 로그인해 확인할 수 있습니다.';}
  catch(error){message=error.message;}
  finally{busy=false;render();}
}
export function mountMatchProfile(container){
  if(!container)return;
  if(container.dataset.matchMounted==='1'&&loaded){node=container;render();return;}
  node=container;container.dataset.matchMounted='1';
  container.oninput=e=>{
    const target=e.target;if(!target?.dataset?.matchField||busy||loading||!loaded)return;
    if(!MATCH_PROFILE_FIELDS.some(([key])=>key===target.dataset.matchField))return;
    if(data[target.dataset.matchField]===target.value)return;
    data[target.dataset.matchField]=target.value;dirty=true;setStatus('작성 중 · 비공개 저장을 눌러 주세요.');
  };
  container.onclick=e=>{
    const button=e.target.closest?.('button');if(!button||busy||loading)return;
    if(button.hasAttribute('data-profile-reload')){void load(true);return;}
    if(!loaded)return;
  };
  container.onsubmit=e=>{
    e.preventDefault();
    if(busy||loading||!loaded)return;
    void save();
  };
  render();
  if(!loaded&&!loading)void load();
}
