import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateRawSync} from 'node:zlib';
import {newExperienceData,makeExperienceRow,validateExperienceData,mergeExperienceData} from '../src/experience-model.js';
import {createExperienceXlsx,readZipFile,importExperienceMatrices,crc32} from '../src/experience-xlsx.js';
import {makeHandler} from '../api/workspace.mjs';
let seq=0;const id=()=>String(++seq);
const example=()=>({schemaVersion:1,experiences:[{...makeExperienceRow('experiences','exp1'),name:'Synthetic experience',why:'purpose',what:'task',how:'<action>&\nsteps',result:'=1+1',skills:'skills'}],jobs:[{...makeExperienceRow('jobs','job1'),name:'Synthetic role',duties:'duties',knowledge:'knowledge',attitude:'attitude'}]});
test('experience validation limits records, rejects collisions, and strips extraneous data',()=>{
 const data=example();data.experiences[0].unexpected='PRIVATE';
 assert.doesNotMatch(JSON.stringify(validateExperienceData(data)),/unexpected|PRIVATE/);
 assert.throws(()=>validateExperienceData({...data,experiences:[data.experiences[0],data.experiences[0]]}));
 assert.throws(()=>validateExperienceData({...data,experiences:[{...data.experiences[0],how:'a'.repeat(6001)}]}));
 assert.throws(()=>validateExperienceData({...data,experiences:Array.from({length:101},(_,i)=>makeExperienceRow('experiences',String(i)))}));
});
test('genuine XLSX OOXML package contains two sheets, escaped cells, and nonformula text',async()=>{
 const zip=await readZipFile(createExperienceXlsx(example()));
 assert.ok(zip.names.includes('[Content_Types].xml'));
 assert.match(await zip.read('xl/workbook.xml'),/경험 정리/);
 assert.match(await zip.read('xl/workbook.xml'),/직무 정리/);
 const sheet=await zip.read('xl/worksheets/sheet1.xml');
 assert.match(sheet,/HOW\(상황 포함\)/);assert.match(sheet,/&lt;action&gt;&amp;/);
 assert.match(sheet,/t="inlineStr"/);assert.match(sheet,/=1\+1/);assert.doesNotMatch(sheet,/<f>/);
 const second=await zip.read('xl/worksheets/sheet2.xml');assert.match(second,/지식기술/);assert.match(second,/Synthetic role/);
});
test('ordinary deflated XLSX entries are read with CRC verification and size cap',async()=>{
 const name=Buffer.from('xl/example.xml'),raw=Buffer.from('<doc>테스트</doc>'),deflated=deflateRawSync(raw),crc=crc32(raw);
 const local=Buffer.alloc(30+name.length),central=Buffer.alloc(46+name.length),end=Buffer.alloc(22);
 local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);local.writeUInt16LE(8,8);local.writeUInt32LE(crc,14);local.writeUInt32LE(deflated.length,18);local.writeUInt32LE(raw.length,22);local.writeUInt16LE(name.length,26);name.copy(local,30);
 central.writeUInt32LE(0x02014b50,0);central.writeUInt16LE(20,4);central.writeUInt16LE(20,6);central.writeUInt16LE(8,10);central.writeUInt32LE(crc,16);central.writeUInt32LE(deflated.length,20);central.writeUInt32LE(raw.length,24);central.writeUInt16LE(name.length,28);name.copy(central,46);
 end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(1,8);end.writeUInt16LE(1,10);end.writeUInt32LE(central.length,12);end.writeUInt32LE(local.length+deflated.length,16);
 const zip=await readZipFile(Buffer.concat([local,deflated,central,end]));assert.equal(await zip.read('xl/example.xml'),raw.toString());
});
test('original workbook-style headers, merged experience names and vertical job sheet import without overwrites',()=>{
 const source=importExperienceMatrices([
 [['경험명','WHY','WHAT','HOW(상황 포함)','결과','역량'],['Synthetic group','','Task one','','',''],['','','Task two','','','']],
 [['직무 정리'],[],['업무 내용'],['duties'],[],['필요역량','지식기술','인성태도'],['','knowledge','attitude']]
 ],id);
 assert.equal(source.experiences.length,2);assert.equal(source.experiences[1].name,'Synthetic group');assert.equal(source.jobs[0].duties,'duties');assert.equal(source.jobs[0].knowledge,'knowledge');
 const merged=mergeExperienceData(example(),source,id);assert.equal(merged.count,3);assert.equal(merged.data.experiences[0].name,'Synthetic experience');
 assert.equal(mergeExperienceData(merged.data,source,id).count,0);
 assert.throws(()=>importExperienceMatrices([[['unrecognized']]],id));
});
test('experience API is authenticated, private, origin-bound and conflict-protected',async()=>{
 const env={WORKSPACE_PASSWORD:'test-only-long-workspace-password',OPEN_PUBLIC_FEED:'1',GITHUB_FEED_TOKEN:'fixture'},origin='https://example.invalid';
 const authorization='Basic '+Buffer.from('workspace:'+env.WORKSPACE_PASSWORD).toString('base64');
 const storage=new Map();let rev=0,sdkReads=0;
 const handler=makeHandler({env,fetcher:async()=>Response.json({schemaVersion:1,items:[]}),sdk:async()=>(sdkReads++,{
  get:async(key,opts)=>{assert.equal(key,'haneul-private/experience-v1.json');assert.equal(opts.access,'private');return storage.has(key)?{blob:{etag:storage.get(key).etag},stream:Response.json(storage.get(key).value).body}:null;},
  put:async(key,body,opts)=>{assert.equal(opts.access,'private');assert.equal(opts.ifMatch,storage.get(key)?.etag);const etag='rev-'+(++rev);storage.set(key,{etag,value:JSON.parse(body)});return {etag};}
 })});
 const req=(resource,body,auth=true,from=origin)=>new Request(origin+'/api/workspace?resource='+resource,{method:body?'POST':'GET',headers:{...(auth?{authorization}:{}),...(body?{origin:from,'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
 assert.equal((await handler(req('experience',null,false))).status,401);
 assert.equal((await handler(req('experience',{data:example(),revision:null},false))).status,401);assert.equal(sdkReads,0);
 assert.equal((await handler(req('experience',{data:example(),revision:null},true,'https://other.invalid'))).status,403);
 assert.deepEqual(await (await handler(req('experience'))).json(),{data:newExperienceData(),revision:null});
 const login=await handler(new Request(origin+'/api/workspace?resource=sign-in',{method:'POST',headers:{origin,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({username:'workspace',password:env.WORKSPACE_PASSWORD})}));
 assert.equal(login.status,303);const cookie=login.headers.get('set-cookie').split(';')[0];
 const cookieRead=await handler(new Request(origin+'/api/workspace?resource=experience',{headers:{cookie}}));
 assert.equal(cookieRead.status,200);
 const forged=await handler(new Request(origin+'/api/workspace?resource=experience',{headers:{cookie:cookie+'x'}}));assert.equal(forged.status,401);
 const saved=await handler(req('experience',{data:example(),revision:null}));assert.equal(saved.status,200);
 const value=await saved.json();assert.equal(value.revision,'rev-1');assert.equal(value.data.experiences[0].name,'Synthetic experience');
 assert.equal((await handler(req('experience',{data:newExperienceData(),revision:null}))).status,409);
 assert.equal((await handler(req('experience',{data:{schemaVersion:99},revision:'rev-1'}))).status,400);
 assert.equal((await (await handler(req('experience'))).json()).data.jobs[0].name,'Synthetic role');
 const publicFeed=await (await handler(req('feed',null,false))).text();assert.doesNotMatch(publicFeed,/Synthetic experience|Synthetic role/);
 const erased=await handler(req('experience',{data:newExperienceData(),revision:'rev-1'}));assert.equal(erased.status,200);
 assert.deepEqual((await erased.json()).data,newExperienceData());
});
