const endpoint='./api/workspace?resource=tracking';
export async function cloudTracking(operation){
  const response=await fetch(endpoint,{cache:'no-store',...(operation?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(operation)}:{})});
  if(!response.ok){
    let code='';try{const body=await response.json();if(typeof body.code==='string'&&/^[A-Za-z_]{1,60}$/.test(body.code))code=body.code;}catch{}
    const issue=Error('클라우드 지원 상태에 연결하지 못했습니다.');
    issue.status=response.status;issue.code=code;
    throw issue;
  }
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

export function trackingErrorHint(error){
 if(error?.status===401)return '비공개 로그인 세션을 다시 확인해 주세요. (401)';
 if(error?.status===403)return '보안 요청 검증에 실패했습니다. 대시보드를 새로고침해 주세요. (403)';
 if(error?.status===400)return '지원 상태 데이터 형식에 오류가 있습니다. (400)';
 if(error?.status===409)return '동시 저장 충돌입니다. 기존 기록은 유지됩니다. (409)';
 if(error?.status===503)return '비공개 저장소 연결 오류입니다. 기존 기록은 유지됩니다. (503'+(error.code?', '+error.code:'')+')';
 return error?.status?'클라우드 저장 오류 ('+error.status+')':'백업 파일이나 네트워크를 확인해 주세요.';
}
