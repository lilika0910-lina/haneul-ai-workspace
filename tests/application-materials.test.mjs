import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeMaterials,draftRequest,parseDraftImport} from '../src/application-materials.js';
import {materialPanel} from '../src/application-editor.js';
import {normalizeOpportunities} from '../src/model.js';
import {makeHandler} from '../api/workspace.mjs';
const item={id:'test-draft',kind:'job',title:'지원서 테스트',organization:'테스트 기관',location:'전북',track:'행정',deadline:'2099-01-01',verifiedAt:'2026-12-23',sourceUrl:'https://example.org/notice',tags:['인턴'],applicationMethod:'online',applicationMaterials:[{label:'입사지원서',format:'pdf',type:'form',url:'https://example.org/download?id=1'},{label:'위험',format:'pdf',type:'form',url:'javascript:alert(1)'},{label:'직무기술서',format:'hwp',type:'description',url:'https://example.org/description.hwp'},{label:'중복',format:'pdf',type:'form',url:'https://example.org/download?id=1'}]};
test('verified metadata keeps true formats and sanitizes links',()=>{
 const normalized=normalizeOpportunities([item])[0];
 assert.equal(normalized.applicationMaterials.length,2);
 assert.equal(normalized.applicationMaterials[0].format,'pdf');
 assert.equal(normalized.applicationMaterials[1].format,'hwp');
 assert.deepEqual(normalizeMaterials({applicationMaterials:[{label:'No',url:'https://user:pw@example.org',format:'pdf',type:'form'}]}),{});
 assert.match(draftRequest(normalized),/AI 작성 제한/);
 assert.match(draftRequest(normalized),/test-draft/);
 assert.equal(parseDraftImport(JSON.stringify({schemaVersion:1,opportunityId:item.id,text:'초안'}),item.id),'초안');
 assert.throws(()=>parseDraftImport(JSON.stringify({schemaVersion:1,opportunityId:'other',text:'초안'}),item.id));
});
test('cards show actual form, original format, login or owner-only editor',()=>{
 const markup=materialPanel(item,{hosted:true,ownerMode:false,mode:'live'});
 assert.match(markup,/입사지원서 · PDF/); assert.match(markup,/직무기술서 · HWP/);
 assert.match(markup,/내 초안 로그인/);assert.doesNotMatch(markup,/data-application-editor|javascript:/);
 assert.match(materialPanel(item,{hosted:true,ownerMode:true,mode:'live'}),/data-application-editor="test-draft"/);
 assert.match(materialPanel({...item,applicationMaterials:[]},{hosted:true,ownerMode:false,mode:'live'}),/공식 지원서 파일 미확인/);
 assert.equal(materialPanel({...item,isDemo:true},{hosted:true,ownerMode:true,mode:'live'}),'');
});
test('private draft authentication, separation, origin, conflict handling and size',async()=>{
 const env={WORKSPACE_PASSWORD:'test-only-long-password-123456',OPEN_PUBLIC_FEED:'1',GITHUB_FEED_TOKEN:'fixture'};
 const authorization='Basic '+Buffer.from('workspace:'+env.WORKSPACE_PASSWORD).toString('base64');
 const origin='https://example.invalid',store=new Map();let seq=0;
 const handler=makeHandler({env,fetcher:async()=>Response.json({schemaVersion:1,items:[item]}),sdk:async()=>({
   get:async key=>store.has(key)?{blob:{etag:store.get(key).etag},stream:Response.json(store.get(key).value).body}:null,
   put:async(key,body,opts)=>{assert.equal(opts.access,'private');assert.match(key,/^haneul-private\/drafts-v1\//);assert.equal(opts.ifMatch,store.get(key)?.etag);const etag='rev-'+(++seq);store.set(key,{value:JSON.parse(body),etag});return {etag};}
 })});
 const req=(resource,id,body,auth=true,from=origin)=>new Request(origin+'/api/workspace?resource='+resource+(id?'&id='+id:''),{method:body?'POST':'GET',headers:{...(auth?{authorization}:{}),...(body?{origin:from,'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
 assert.equal((await handler(req('draft',item.id,null,false))).status,401);
 assert.equal((await handler(req('draft',item.id,{text:'bad',revision:null},false))).status,401);
 assert.equal((await handler(req('draft',item.id,{text:'bad',revision:null},true,'https://other.invalid'))).status,403);
 assert.equal((await handler(req('draft','__proto__'))).status,400);
 assert.deepEqual(await (await handler(req('draft',item.id))).json(),{text:'',revision:null});
 const result=await handler(req('draft',item.id,{text:'비공개 테스트 문항',revision:null}));
 assert.equal(result.status,200);const {revision}=await result.json();
 assert.equal((await handler(req('draft',item.id,{text:'덮어쓰기',revision:null}))).status,409);
 assert.deepEqual(await (await handler(req('draft',item.id))).json(),{text:'비공개 테스트 문항',revision});
 assert.deepEqual(await (await handler(req('draft','different'))).json(),{text:'',revision:null});
 assert.equal((await handler(req('draft',item.id,{text:'a'.repeat(30001),revision}))).status,400);
 const feedResponse=await handler(req('feed',null,null,false)); const published=await feedResponse.text();
 assert.doesNotMatch(published,/비공개 테스트 문항/);assert.match(published,/입사지원서/);
});

test('official questions are validated, support independent limits and exclude answers from public metadata',async()=>{
 const {normalizeQuestionTemplate,countDraftChars,emptyStructuredDraft,parseStructuredDraft,serializeStructuredDraft,structuredDraftText}=await import('../src/application-materials.js');
 const applicationQuestions={sourceUrl:'https://example.org/form.pdf',instructions:'공백 포함',items:[{id:'skill',label:'직무능력기술서',prompt:'관련 경험',maxChars:600,answer:'PRIVATE'},{id:'q1',label:'문항 1',prompt:'지원동기',maxChars:500},{id:'q2',label:'문항 2',prompt:'기여 방법',maxChars:null}]};
 const normalized=normalizeOpportunities([{...item,applicationQuestions}])[0];
 const template=normalized.applicationQuestions;
 assert.equal(template.items.length,3);assert.equal(template.items[0].maxChars,600);
 assert.equal(template.items[1].maxChars,500);assert.equal(template.items[2].maxChars,null);
 assert.doesNotMatch(JSON.stringify(template),/PRIVATE/);
 assert.equal(normalizeQuestionTemplate({...applicationQuestions,sourceUrl:'javascript:alert(1)'}),null);
 assert.equal(normalizeQuestionTemplate({...applicationQuestions,items:[applicationQuestions.items[0],applicationQuestions.items[0]]}),null);
 assert.equal(countDraftChars('가 나\n'),4);assert.equal(countDraftChars('🎉'),1);
 assert.match(draftRequest(normalized),/"schemaVersion":2/);
 const blank=emptyStructuredDraft(template);blank.answers.q1='가 나';blank.notes='확인 필요';
 const raw=serializeStructuredDraft(blank,item.id);
 assert.deepEqual(parseStructuredDraft(raw,item.id,template),blank);
 assert.match(structuredDraftText(blank,template),/500자 이내, 현재 3자/);
 assert.throws(()=>parseStructuredDraft(raw,'other',template));
 assert.throws(()=>parseStructuredDraft(JSON.stringify({schemaVersion:2,opportunityId:item.id,answers:{other:'무관'}}),item.id,template));
 assert.equal(parseStructuredDraft('과거 답변',item.id,template,{allowLegacy:true}).notes,'과거 답변');
 assert.equal(parseStructuredDraft(JSON.stringify({schemaVersion:1,opportunityId:item.id,text:'기존 보존'}),item.id,template).notes,'기존 보존');
});
