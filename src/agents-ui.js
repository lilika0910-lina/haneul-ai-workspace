const $=id=>document.getElementById(id);
const states={idle:'미실행',running:'실행 중',failed:'중단',validated:'로컬 검증 완료',completed:'초안 PR 생성', 'demo-completed':'시뮬레이션 완료'};
const stepStates={running:'실행 중',done:'완료',failed:'실패',skipped:'건너뜀'};
function element(tag,text,cls){const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;}
function render(status){
  const state=states[status.state]||'상태 확인 필요';
  $('run-badge').textContent=state;$('run-badge').className='run-badge '+(status.state==='failed'?'failed':status.state==='running'?'running':['completed','validated','demo-completed'].includes(status.state)?'done':'');
  $('run-meta').textContent=status.id?((status.mode==='demo'?'예시 실행 · ':'실제 실행 · ')+status.id):'아직 실행 기록이 없습니다.';
  const info=$('run-info');info.replaceChildren();
  if(status.mode==='demo')info.append(element('p','시뮬레이션: 실제 AI 호출·Git 변경·PR 생성은 수행하지 않았습니다.','run-note'));
  if(status.branch)info.append(element('p','작업 브랜치: '+status.branch,'run-note'));
  if(status.error)info.append(element('p',status.error,'run-note error'));
  if(typeof status.pr==='string'&&/^https:\/\/github\.com\/lilika0910-lina\/haneul-ai-workspace\/pull\/\d+$/i.test(status.pr)){
    const a=element('a','GitHub 초안 PR 열기 ↗','text-link pr-link');a.href=status.pr;a.target='_blank';a.rel='noopener noreferrer';info.append(a);
  }
  const list=$('run-steps');list.replaceChildren();
  const steps=Array.isArray(status.steps)?status.steps:[];
  if(!steps.length){list.append(element('li','터미널에서 npm run agents:demo 를 실행하면 흐름을 확인할 수 있습니다.','empty'));return;}
  for(const step of steps){
    const li=element('li');const marker=element('span',step.status==='done'?'✓':step.status==='failed'?'!':step.status==='skipped'?'–':'·','step-marker '+(step.status in stepStates?step.status:''));
    const detail=element('div',undefined,'step-detail');detail.append(element('strong',String(step.role||'')),element('span',String(step.label||'')));
    const badge=element('span',stepStates[step.status]||'확인 필요','step-badge '+(step.status in stepStates?step.status:''));
    li.append(marker,detail,badge);list.append(li);
  }
}
let last='';
async function refresh(){
  try{
    const r=await fetch('./api/agent-status',{cache:'no-store'});if(!r.ok)throw Error();
    const s=await r.json();const next=JSON.stringify(s);if(last!==next){render(s);last=next;}
  }catch{$('run-meta').textContent='로컬 서버 상태를 확인하세요. npm start로 실행해야 합니다.';$('run-badge').textContent='연결 안 됨';last='';}
}
$('reload').addEventListener('click',refresh);
for(const b of document.querySelectorAll('.copy'))b.addEventListener('click',async()=>{
  try{await navigator.clipboard.writeText(b.dataset.copy);$('copy-status').textContent='명령어를 복사했습니다.';}catch{$('copy-status').textContent='복사할 수 없습니다. 명령어를 직접 선택하세요.';}
});
refresh();setInterval(refresh,2000);
