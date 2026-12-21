import {collect} from './collect.mjs';
import {dateISO} from '../src/model.js';
import {readFile,writeFile,mkdir} from 'node:fs/promises';

export function slot(now){
  const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Seoul',hour:'2-digit',hourCycle:'h23'}).format(now));
  const due=[18,15,12,8].find(h=>hour>=h);
  return dateISO(now)+'-'+(due??'initial');
}
export function schedule(){
  const dir=new URL('../.agent-local/collection/',import.meta.url);
  const file=new URL('last-slot.txt',dir);
  let busy=false,last='';
  async function tick(){
    if(busy)return;
    busy=true;
    try{
      const now=new Date(),key=slot(now);
      if(!last)last=await readFile(file,'utf8').catch(e=>{if(e.code==='ENOENT')return '';throw e;});
      if(last===key||(last&&key.endsWith('initial')))return;
      last=key;
      await mkdir(dir,{recursive:true});
      console.log('한국 시간 기준 수집 시작',key);
      await collect();
      await writeFile(file,key);
    }catch(e){console.error('자동 수집 오류',e.message);}
    finally{busy=false;}
  }
  tick();
  setInterval(tick,30000);
}

if(process.argv.includes('--daily')){
  const {ready}=await import('./server.mjs');
  if(await ready){
    // An OS-managed local listener prevents duplicate schedulers across ports.
    const {createServer}=await import('node:net');
    const {createHash}=await import('node:crypto');
    const key=createHash('sha256').update(import.meta.url).digest('hex').slice(0,24);
    const name=process.platform==='win32'?'\\\\.\\pipe\\haneul-'+key:{host:'127.0.0.1',port:30000+parseInt(key.slice(0,4),16)%20000};
    const guard=createServer(socket=>socket.destroy());
    guard.once('error',e=>{
      console.error(e.code==='EADDRINUSE'?'자동 수집이 이미 실행 중입니다.':'자동 수집 시작 실패 '+e.code);
      process.exit(e.code==='EADDRINUSE'?0:1);
    });
    guard.listen(name,()=>{
      console.log('자동 수집 대기 중 · 한국 시간 08 / 12 / 15 / 18시');
      schedule();
    });
  }
}
