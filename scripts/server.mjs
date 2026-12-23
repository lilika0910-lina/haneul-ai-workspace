import {normalizeOpportunities,dateISO,isActiveOpportunity} from '../src/model.js';
import {normalizeCandidates} from '../src/candidates.js';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {readLatest} from './agents/status.mjs';
import {createCloudFeed,combineCloud} from './cloud-feed.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const cloud=createCloudFeed(root);
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8'};
const server=createServer(async(req,res)=>{
  try{
    const pathname=new URL(req.url,'http://localhost').pathname;
    if(pathname==='/api/agent-status'){
      if(req.method!=='GET'){res.writeHead(405);res.end('Method not allowed');return;}
      const status=await readLatest(path.join(root,'.agent-local'));
      res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
      res.end(JSON.stringify(status));return;
    }
    const relative=pathname==='/'?'index.html':decodeURIComponent(pathname.slice(1));
    if(!/^((?:index|agents)\.html|src\/[\w.-]+\.(js|css)|data\/(?:opportunities|sources)\.json)$/.test(relative)){res.writeHead(404);res.end('Not found');return;}
    let body=await readFile(path.join(root,relative));
    if(relative==='data/opportunities.json'){
      const extra=await readFile(path.join(root,'.agent-local/collection/approved.json'),'utf8').catch(e=>{
        if(e.code!=='ENOENT')throw e;
        return null;
      });
      const data=JSON.parse(body);
      if(extra){
        const local=JSON.parse(extra);
        const seen=new Set(data.items.flatMap(x=>[x.id,x.sourceUrl]));
        data.items.push(...normalizeOpportunities(local.items).filter(x=>isActiveOpportunity(x)&&!seen.has(x.id)&&!seen.has(x.sourceUrl)));
        data.updatedAt=[data.updatedAt,local.updatedAt].filter(Boolean).sort().pop();
      }
      void cloud.refresh();
      const remote=cloud.current;
      data.items=combineCloud(data.items,remote.items);
      if(remote.candidates)data.candidates=normalizeCandidates(remote.candidates,data.items);
      data.cloudUpdatedAt=remote.updatedAt;
      data.updatedAt=[data.updatedAt,remote.updatedAt].filter(Boolean).sort().pop();
      body=JSON.stringify(data);
    }
    res.writeHead(200,{'Content-Type':types[path.extname(relative)],'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});
    res.end(body);
  } catch {res.writeHead(404);res.end('Not found');}
});
const port=Number(process.env.PORT||5173);

async function sameDashboard(){
  try{
    const response=await fetch('http://127.0.0.1:'+port+'/src/calendar.js',{
      redirect:'error',signal:AbortSignal.timeout(2500)
    });
    return response.ok && await response.text()===await readFile(path.join(root,'src/calendar.js'),'utf8');
  }catch{return false;}
}

export const ready=new Promise(resolve=>{
  server.once('error',async error=>{
    if(error.code==='EADDRINUSE' && process.argv.includes('--daily') && await sameDashboard()){
      console.log('기존 대시보드 사용 http://127.0.0.1:'+port+'/#calendar — 기존 서버 창도 열어 두세요.');
      resolve(true);
      return;
    }
    console.error('서버 시작 실패 ('+error.code+'). 포트 '+port+' 사용 프로그램을 확인하세요.');
    process.exitCode=1;
    resolve(false);
  });
  server.listen(port,'127.0.0.1',()=>{
    void cloud.refresh();
    console.log('Haneul Workspace: http://127.0.0.1:'+port+'/#calendar');
    resolve(true);
  });
});

