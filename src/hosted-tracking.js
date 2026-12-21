const endpoint='./api/workspace?resource=tracking';
export async function cloudTracking(operation){
  const response=await fetch(endpoint,{cache:'no-store',...(operation?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(operation)}:{})});
  if(!response.ok)throw Error('클라우드 지원 상태에 연결하지 못했습니다.');
  return (await response.json()).rows;
}
export function downloadTracking(rows){
  const url=URL.createObjectURL(new Blob([JSON.stringify({schemaVersion:1,tracking:rows},null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download='haneul-support-backup.json';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export async function readTrackingBackup(file){
  if(!file||file.size>145000)throw Error('작은 JSON 백업 파일을 선택해 주세요.');
  const data=JSON.parse(await file.text());
  if(data.schemaVersion!==1||!data.tracking||typeof data.tracking!=='object'||Array.isArray(data.tracking))throw Error('지원 상태 백업 파일이 아닙니다.');
  return data.tracking;
}
