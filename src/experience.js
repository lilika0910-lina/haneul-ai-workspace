import {EXPERIENCE_FIELDS,JOB_FIELDS,newExperienceData,makeExperienceRow,validateExperienceData,mergeExperienceData} from './experience-model.js';
import {createExperienceXlsx,readExperienceXlsx,XLSX_MIME} from './experience-xlsx.js';
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>globalThis.crypto?.randomUUID?.()||('exp-'+Date.now()+'-'+Math.random().toString(36).slice(2));
const endpoint='./api/workspace?resource=experience';
let records=newExperienceData(),revision=null,loaded=false,loading=false,busy=false,dirty=false,message='',container=null;
export function experienceView({hosted,ownerMode,mode,ownerLink}){
 const title='<div class="page-title"><div><h1>경험 정리</h1><p>자기소개서와 면접에 재사용할 경험·직무 정보를 정리하세요.</p></div></div>';
 if(!hosted||mode!=='live')return title+'<section class="panel"><p>개인 경험은 실제 모드의 배포 웹에 로그인한 후 비공개로 관리할 수 있습니다.</p></section>';
 if(!ownerMode)return title+'<section class="panel"><p>경험 기록은 개인 정보이므로 로그인 후에만 볼 수 있습니다.</p>'+ownerLink+'</section>';
 return title+'<div id="experience-workspace" aria-live="polite"></div>';
}
function active(){return container&&container.isConnected;}
async function call(body){
 const response=await fetch(endpoint,{cache:'no-store',...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
 if(!response.ok)throw Error(response.status===409?'다른 기기에서 수정되었습니다. 먼저 현재 작업을 XLSX로 백업하고 새로 불러오세요.':response.status===401?'워크스페이스 로그인 후 경험 정리를 이용하세요.':'비공개 경험 기록에 연결하지 못했습니다. 연결을 확인해 주세요.');
 const result=await response.json();
 if(!(result.revision===null||typeof result.revision==='string'))throw Error('저장 응답을 확인하지 못했습니다.');
 return {data:validateExperienceData(result.data),revision:result.revision};
}
function ensureRows(data){
 for(const kind of ['experiences','jobs'])if(!data[kind].length)data[kind].push(makeExperienceRow(kind,uid()));
 return data;
}
function exportData(data){
 const out=newExperienceData();
 for(const [kind,fields] of [['experiences',EXPERIENCE_FIELDS],['jobs',JOB_FIELDS]])out[kind]=data[kind].filter(row=>fields.some(([k])=>row[k].trim()));
 return validateExperienceData(out);
}
async function load(reload=false){
 if(loading||busy)return;
 if(reload&&dirty&&!window.confirm('저장하지 않은 변경을 버리고 다른 기기의 저장 기록을 불러올까요? 먼저 XLSX로 백업할 수 있습니다.'))return;
 loading=true;message='비공개 기록을 불러오는 중…';render();
 try{const result=await call();records=ensureRows(result.data);revision=result.revision;loaded=true;dirty=false;message='기록을 불러왔어요. 수정 후 비공개 저장하세요.';}
 catch(e){message=e.message;}
 finally{loading=false;render();}
}
async function save(){
 if(busy||loading||!loaded)return;
 let data;try{data=exportData(records);}catch(e){message=e.message;render();return;}
 busy=true;message='비공개 저장 중…';render();
 try{const result=await call({data,revision});records=ensureRows(result.data);revision=result.revision;dirty=false;message='비공개 저장했어요. 다른 기기에서 로그인해 확인할 수 있습니다.';}
 catch(e){message=e.message;}
 finally{busy=false;render();}
}
function table(kind,fields,rows){
 const disabled=busy||loading?'disabled':'';
 const name=kind==='experiences'?'경험':'직무';
 return `<section class="panel experience-panel"><div class="panel-head"><div><h2>${name} 정리 <span class="count">${rows.filter(r=>fields.some(([k])=>r[k].trim())).length}건</span></h2><p>${kind==='experiences'?'경험별 실제 상황, 역할, 행동, 결과를 구체적으로 기록합니다.':'관심 직무의 업무와 필요 지식·기술 및 인성·태도를 정리합니다.'}</p></div><button class="ghost" data-exp-add="${kind}" type="button" ${disabled}>+ ${name} 추가</button></div><div class="table-wrap experience-table-wrap"><table class="experience-table"><thead><tr>${fields.map(([,label])=>'<th>'+escape(label)+'</th>').join('')}<th>관리</th></tr></thead><tbody>${rows.map((row,i)=>`<tr>${fields.map(([key,label,max])=>`<td><textarea data-exp-kind="${kind}" data-exp-id="${escape(row.id)}" data-exp-key="${key}" aria-label="${i+1}번째 ${escape(label)}" rows="${key==='how'||key==='duties'?6:4}" maxlength="${max}" placeholder="${escape(label)} 입력" ${disabled}>${escape(row[key])}</textarea></td>`).join('')}<td><button class="ghost" type="button" data-exp-delete="${kind}" data-exp-id="${escape(row.id)}" ${disabled}>삭제</button></td></tr>`).join('')}</tbody></table></div></section>`;
}
function render(){
 if(!active())return;
 if(!loaded){container.innerHTML=`<section class="panel"><p role="status">${escape(message||'비공개 경험 기록을 불러오는 중…')}</p>${loading?'':'<button class="ghost" type="button" data-exp-reload>다시 불러오기</button>'}</section>`;return;}
 const unavailable=busy||loading?'disabled':'';
 container.innerHTML=`<section class="panel experience-toolbar"><div class="material-actions"><button type="button" class="primary" data-exp-save ${unavailable}>비공개 저장</button><button type="button" class="ghost" data-exp-reload ${unavailable}>다시 불러오기</button><button type="button" class="ghost" data-exp-xlsx ${unavailable}>XLSX 다운로드</button><button type="button" class="ghost" data-exp-print ${unavailable}>PDF 저장/인쇄</button><label class="draft-file">XLSX 가져오기<input type="file" accept=".xlsx,${XLSX_MIME}" data-exp-import ${unavailable}></label></div><small>개인 경험과 직무 기록은 공개 공고 데이터와 분리해 저장합니다. XLSX 가져오기는 새 행만 추가하며 기존 기록을 덮어쓰지 않습니다.</small><p role="status" data-exp-status>${escape(message)}${dirty?' · 저장하지 않은 변경 있음':''}</p></section>`+table('experiences',EXPERIENCE_FIELDS,records.experiences)+table('jobs',JOB_FIELDS,records.jobs);
}
function status(text){message=text;if(active()){const p=container.querySelector('[data-exp-status]');if(p)p.textContent=text+(dirty?' · 저장하지 않은 변경 있음':'');}}
const download=(bytes)=>{const url=URL.createObjectURL(new Blob([bytes],{type:XLSX_MIME})),a=document.createElement('a');a.href=url;a.download='경험정리.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
const printTable=(label,fields,rows)=>`<section><h2>${escape(label)}</h2>${rows.length?`<table><thead><tr>${fields.map(([,l])=>'<th>'+escape(l)+'</th>').join('')}</tr></thead><tbody>${rows.map(r=>'<tr>'+fields.map(([k])=>'<td>'+escape(r[k])+'</td>').join('')+'</tr>').join('')}</tbody></table>`:'<p>입력된 기록 없음</p>'}</section>`;
function printRecord(){
 if(document.querySelector('.experience-print-dialog'))return;
 const data=exportData(records),dialog=document.createElement('dialog');
 dialog.className='experience-print-dialog';
 dialog.innerHTML=`<header><h1>경험 정리 · 직무 정리</h1><div class="material-actions"><button class="ghost" type="button" data-close>닫기</button><button class="primary" type="button" data-print>PDF 저장/인쇄</button></div></header><div class="experience-print-body">${printTable('경험 정리',EXPERIENCE_FIELDS,data.experiences)}${printTable('직무 정리',JOB_FIELDS,data.jobs)}</div>`;
 dialog.querySelector('[data-close]').onclick=()=>dialog.close();
 dialog.querySelector('[data-print]').onclick=()=>window.print();
 dialog.addEventListener('close',()=>dialog.remove());document.body.append(dialog);dialog.showModal();
}
async function importWorkbook(input){
 if(!loaded||busy||loading)return;
 const file=input.files?.[0];if(!file)return;
 busy=true;message='개인 XLSX 읽는 중…';render();
 try{
  if(!/\.xlsx$/i.test(file.name)||file.size>4*1024*1024)throw Error('4MB 이하의 XLSX 파일을 선택해 주세요.');
  const incoming=await readExperienceXlsx(await file.arrayBuffer(),uid);
  const merged=mergeExperienceData(exportData(records),incoming,uid);
  if(!merged.count){message='추가할 신규 기록이 없습니다. 기존 기록을 유지했습니다.';return;}
  if(!window.confirm('기존 기록은 유지하고 새 기록 '+merged.count+'건을 추가할까요?')){message='가져오기를 취소했어요.';return;}
  records=ensureRows(merged.data);dirty=true;message=merged.count+'건을 가져왔어요. 확인 후 비공개 저장하세요.';
 }catch(e){message=e.message||'XLSX 파일을 읽지 못했습니다.';}
 finally{busy=false;render();}
}
export function mountExperience(node){
 if(!node)return;
 container=node;
 node.oninput=e=>{
  const t=e.target;if(!t?.dataset?.expKind||busy||loading)return;
  const kind=t.dataset.expKind,fields=kind==='experiences'?EXPERIENCE_FIELDS:kind==='jobs'?JOB_FIELDS:null;
  const row=fields&&records[kind].find(x=>x.id===t.dataset.expId);
  if(!row||!fields.some(([k])=>k===t.dataset.expKey))return;
  row[t.dataset.expKey]=t.value;dirty=true;status('작성 중 · 비공개 저장을 누르세요.');
 };
 node.onchange=e=>{if(e.target?.hasAttribute('data-exp-import'))void importWorkbook(e.target);};
 node.onclick=e=>{
  const b=e.target.closest?.('button');if(!b||busy||loading)return;
  if(b.hasAttribute('data-exp-reload')){void load(true);return;}
  if(!loaded)return;
  if(b.hasAttribute('data-exp-save')){void save();return;}
  if(b.hasAttribute('data-exp-xlsx')){try{download(createExperienceXlsx(exportData(records)));status('현재 기록을 XLSX로 다운로드했어요.');}catch(e){status(e.message);}return;}
  if(b.hasAttribute('data-exp-print')){try{printRecord();}catch(e){status(e.message);}return;}
  const add=b.dataset.expAdd,del=b.dataset.expDelete;
  if(['experiences','jobs'].includes(add)){
   if(records[add].length>=100){status('종류별 최대 100개까지 정리할 수 있습니다.');return;}
   records[add].push(makeExperienceRow(add,uid()));dirty=true;message='새 입력 행을 추가했어요.';render();return;
  }
  if(['experiences','jobs'].includes(del)){
   const row=records[del].find(x=>x.id===b.dataset.expId);
   if(!row)return;
   const fields=del==='experiences'?EXPERIENCE_FIELDS:JOB_FIELDS;
   if(fields.some(([k])=>row[k].trim())&&!window.confirm('이 기록을 삭제할까요? 비공개 저장 후 전체 기기에 반영됩니다.'))return;
   records[del]=records[del].filter(r=>r.id!==row.id);ensureRows(records);dirty=true;message='기록을 삭제했어요. 비공개 저장하면 반영됩니다.';render();
  }
 };
 render();if(!loaded&&!loading)void load();
}
if(typeof window!=='undefined')window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
