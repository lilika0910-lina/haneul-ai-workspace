import {normalizeOpportunities,dateISO} from '../src/model.js';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {readLatest} from './agents/status.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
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
      if(extra){
        const data=JSON.parse(body),local=JSON.parse(extra);
        const seen=new Set(data.items.flatMap(x=>[x.id,x.sourceUrl]));
        data.items.push(...normalizeOpportunities(local.items).filter(x=>x.deadline>=dateISO()&&!seen.has(x.id)&&!seen.has(x.sourceUrl)));
        data.updatedAt=[data.updatedAt,local.updatedAt].filter(Boolean).sort().pop();
        body=JSON.stringify(data);
      }
    }
    res.writeHead(200,{'Content-Type':types[path.extname(relative)],'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});
    res.end(body);
  } catch {res.writeHead(404);res.end('Not found');}
});
const port=Number(process.env.PORT||5173);
server.listen(port,'127.0.0.1',()=>console.log('Haneul Workspace: http://127.0.0.1:'+port));
