import test from 'node:test';
import assert from 'node:assert/strict';
import {createCloudFeed,combineCloud,readCloudPayload} from '../scripts/cloud-feed.mjs';
const item={id:'fixture',title:'채용',organization:'테스트기관',location:'서울',track:'데이터',kind:'job',sourceUrl:'https://example.org/jobs/1',deadline:'2099-01-01',verifiedAt:'2026-12-21',tags:['인턴']};
const json=items=>JSON.stringify({schemaVersion:1,updatedAt:'2026-12-21T00:00:00Z',items});
test('cloud feed validates strictly and preserves local records and IDs',()=>{
 const parsed=readCloudPayload(json([item,{...item,id:'expired',sourceUrl:'https://example.org/2',deadline:'2025-12-21'}]));
 const local={...item,id:'local-id',sourceUrl:item.sourceUrl+'?utm_campaign=test'};
 assert.deepEqual(combineCloud([local],parsed.items,'2026-12-21'),[local]);
 assert.equal(combineCloud([],parsed.items,'2026-12-21')[0].id,item.id);
 assert.throws(()=>readCloudPayload(json([{...item,sourceUrl:'http://example.org/'}])));
});
test('background fetch is rate limited and keeps last good data on loss of auth or malformed data',async()=>{
 let current=null,time=0,fail=false,fetches=0;
 const feed=createCloudFeed('.',{
  now:()=>time,run:async(command,args,options)=>{
   assert.equal(command,'git'); assert.equal(options.env.GIT_TERMINAL_PROMPT,'0');
   if(args[0]==='fetch'){
    fetches++; assert.ok(args.includes('--no-write-fetch-head'));
    if(fail)throw Error('authentication');
    current=json([item]); return {stdout:''};
   }
   if(!current)throw Error('not found');
   return {stdout:current};
 }});
 await Promise.all([feed.refresh(),feed.refresh()]);
 assert.equal(feed.current.items[0].id,item.id);
 await feed.refresh(); assert.equal(fetches,1);
 fail=true; current='{broken'; time=60001;
 await feed.refresh(); assert.equal(fetches,2);
 assert.equal(feed.current.items[0].id,item.id);
});
