import test from 'node:test';import assert from 'node:assert/strict';import {readVersionedBlob} from '../server/blob-revision.mjs';import {makeHandler} from '../api/workspace.mjs';import {trackingErrorHint} from '../src/hosted-tracking.js';
const fixture={status:'관심',title:'테스트',organization:'기관',deadline:null};
test('missing delivery ETag still uses metadata ETag and retains existing rows on conditional write',async()=>{
 let records={prior:fixture},revision='"storage-1"';let reads=0,heads=0;
 const store={get:async(_key,opts)=>{reads++;assert.equal(opts.useCache,false);return {blob:{etag:''},stream:Response.json(records).body}},
 head:async()=>{heads++;return{etag:revision}},put:async(_key,raw,opts)=>{assert.equal(opts.ifMatch,revision);assert.equal(opts.allowOverwrite,true);assert.equal(opts.access,'private');records=JSON.parse(raw);revision='"storage-2"';return {etag:revision};}};
 const password='test-storage-only-1234567890abcd';const origin='https://example.invalid';const auth='Basic '+Buffer.from('workspace:'+password).toString('base64');
 const handle=makeHandler({env:{WORKSPACE_PASSWORD:password},sdk:async()=>store});
 const req=new Request(origin+'/api/workspace?resource=tracking',{method:'POST',headers:{authorization:auth,origin,'Content-Type':'application/json'},body:JSON.stringify({op:'merge',rows:{prior:{...fixture,status:'종료'},newOne:fixture}})});
 const response=await handle(req);assert.equal(response.status,200);assert.deepEqual(Object.keys((await response.json()).rows),['prior','newOne']);assert.equal(records.prior.status,'관심');assert.equal(reads,2);assert.equal(heads,2);
});
test('metadata changes between uncached reads are retried before accepting a version',async()=>{
 let i=0,j=0;const data=[{one:1},{one:2},{one:3}];const tags=['"old"','"new"','"new"'];
 const result=await readVersionedBlob({get:async()=>({blob:{etag:'W/"cdn"'},stream:Response.json(data[i++]).body}),head:async()=>({etag:tags[j++]})},'fixture');
 assert.equal(result.revision,'"new"');assert.equal(result.value.one,3);
});
test('missing metadata never permits unconditional overwrite of existing document',async()=>{
 await assert.rejects(()=>readVersionedBlob({get:async()=>({blob:{etag:''},stream:Response.json({}).body}),head:async()=>({etag:''})},'fixture'),/Missing authoritative/);
 assert.match(trackingErrorHint({status:409}),/409/);assert.match(trackingErrorHint({status:503,code:'BlobAccessError'}),/BlobAccessError/);
});
