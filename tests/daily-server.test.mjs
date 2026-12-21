import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
test('daily reuses a matching calendar and refuses an unrelated server before scheduling',async t=>{
  const js=await readFile('src/calendar.js');
  let matching=false;
  const server=createServer((req,res)=>res.end(matching?js:'unrelated'));
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  for(matching of [false,true]){
    const child=spawn(process.execPath,['scripts/server.mjs','--daily'],{env:{...process.env,PORT:String(server.address().port)},timeout:6000});
    let log='';
    for(const stream of [child.stdout,child.stderr])stream.on('data',data=>log+=data);
    const [code]=await once(child,'close');
    assert.equal(code,matching?0:1,log);
    assert.match(log,matching?/기존 대시보드 사용/:/서버 시작 실패/);
    assert.doesNotMatch(log,/Unhandled/);
  }
});
