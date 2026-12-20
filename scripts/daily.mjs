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
if(process.argv.includes('--daily'))await import('./server.mjs').then(()=>schedule());
