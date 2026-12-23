import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeMaterials,draftRequest,parseDraftImport,draftAssistanceAllowed} from '../src/application-materials.js';
import {materialPanel,resolveTrackedOpportunity,trackedMaterialPanel,noticeSummaryText} from '../src/application-editor.js';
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

test('tracked verified documents show actual formats, original links, and private draft controls',()=>{
 const ctx={hosted:true,ownerMode:true,mode:'live'};
 const markup=trackedMaterialPanel(item.id,item,null,ctx);
 assert.match(markup,/공고 원문 · 온라인 지원/);assert.match(markup,/입사지원서 · PDF/);assert.match(markup,/직무기술서 · HWP/);
 assert.match(markup,/data-application-editor="test-draft"/);assert.match(markup,/공고 요약 인쇄\/PDF \(비공식\)/);
 assert.doesNotMatch(markup,/javascript:/);
 const official={...item,applicationMaterials:[{label:'채용공고문',type:'guide',format:'pdf',url:'https://example.org/guide.pdf'}]};
 assert.doesNotMatch(trackedMaterialPanel(item.id,official,null,ctx),/data-notice-summary/);
 assert.match(trackedMaterialPanel(item.id,official,null,ctx),/채용공고문 · PDF/);
 assert.match(trackedMaterialPanel(item.id,official,null,ctx),/공식 지원서 파일 미확인/);
 const online={...item,applicationMaterials:[{label:'온라인 지원서',type:'form',format:'other',url:'https://example.org/application'}]};
 assert.match(trackedMaterialPanel(item.id,online,null,ctx),/온라인 지원서 · 온라인 양식/);
 assert.doesNotMatch(trackedMaterialPanel(item.id,online,null,ctx),/온라인 지원서 · OTHER|공식 지원서 파일 미확인/);
 assert.doesNotMatch(trackedMaterialPanel(item.id,item,null,{...ctx,ownerMode:false}),/data-application-editor/);
 assert.equal(trackedMaterialPanel(item.id,item,null,{...ctx,mode:'demo'}),'');
 assert.match(noticeSummaryText(item),/비공식 공고 요약 \(공식 PDF\/입사지원서 아님\)/);
 assert.match(noticeSummaryText(item),/https:\/\/example.org\/notice/);
});
test('pending tracked candidates resolve by exact ID, not title; only verified items expose materials or drafts',()=>{
 const ctx={hosted:true,ownerMode:true,mode:'live'};
 const c={id:'alio-123',source:'alio',sourceUrl:'https://job.alio.go.kr/recruitview.do?idx=123',kind:'job',title:item.title};
 const alias={...item,id:'cloud-alio-123',sourceUrl:c.sourceUrl};
 const chosen=resolveTrackedOpportunity(c.id,[item],[c]);
 assert.equal(chosen.item,null);assert.equal(chosen.candidate,c);
 const html=trackedMaterialPanel(c.id,chosen.item,chosen.candidate,ctx);
 assert.match(html,/원문 검증 대기/);assert.match(html,/잡알리오 후보 원문/);
 assert.doesNotMatch(html,/data-application-editor|data-notice-summary|입사지원서 · PDF/);
 assert.equal(resolveTrackedOpportunity(c.id,[alias],[c]).item,alias);
 assert.equal(resolveTrackedOpportunity(c.id,[alias,{...alias,id:'other'}],[c]).item,null);
 assert.deepEqual(resolveTrackedOpportunity('alio-124',[item],[c]),{item:null,candidate:null});
 assert.doesNotMatch(trackedMaterialPanel(c.id,null,null,ctx),/data-application-editor/);
 assert.match(trackedMaterialPanel(item.id,null,null,ctx),/보관된 내 초안/);
});

test('self-authored-only policy is normalized and never emits a ghostwriting request',()=>{
 const restricted=normalizeOpportunities([{...item,applicationDraftPolicy:'self-authored'}])[0];
 assert.equal(restricted.applicationDraftPolicy,'self-authored');
 assert.equal(normalizeMaterials({...item,applicationDraftPolicy:'invalid'}).applicationDraftPolicy,undefined);
 assert.equal(draftAssistanceAllowed(restricted),false);assert.equal(draftAssistanceAllowed(item),true);
 assert.equal(draftAssistanceAllowed({...item,sourceUrl:null}),false);
 assert.match(draftRequest(restricted),/본인 직접 작성용/);
 assert.doesNotMatch(draftRequest(restricted),/지원서 초안을 준비해줘|"schemaVersion"/);
 const markup=materialPanel(restricted,{hosted:true,ownerMode:true,mode:'live'});
 assert.match(markup,/직접 작성 필수 · AI 자기소개서 대필 금지/);
 assert.match(markup,/data-application-editor/);assert.match(markup,/입사지원서 · PDF/);
});

test('private v3 question templates retain byte limits and preserve prior work without exposing private data',async()=>{
 const {normalizeQuestionTemplate,parsePrivateTemplateDraft,serializePrivateTemplateDraft,mergePrivateTemplateDraft,questionReferenceText,draftLimitLabel,countDraftBytes}=await import('../src/application-materials.js');
 const template={sourceUrl:'https://example.org/private-form',instructions:'확인한 Byte 제한',items:[{id:'q1',label:'문항 1',prompt:'가상 질문 1',maxChars:null,maxBytes:2000},{id:'q2',label:'문항 2',prompt:'가상 질문 2',maxChars:null,maxBytes:2000}]};
 const raw=JSON.stringify({schemaVersion:3,opportunityId:item.id,template,answers:{q1:'',q2:''},notes:''});
 const imported=parsePrivateTemplateDraft(raw,item.id);
 assert.equal(imported.template.items[0].maxBytes,2000);assert.equal(imported.template.items[0].maxChars,null);
 assert.match(draftLimitLabel(imported.template.items[0]),/2000 Bytes/);assert.doesNotMatch(draftLimitLabel(imported.template.items[0]),/2000자/);
 assert.equal(countDraftBytes('가 A'),5);
 assert.equal(parsePrivateTemplateDraft(serializePrivateTemplateDraft(imported,item.id),item.id).template.items.length,2);
 assert.throws(()=>parsePrivateTemplateDraft(raw,'wrong'));
 assert.throws(()=>parsePrivateTemplateDraft(JSON.stringify({...JSON.parse(raw),template:{...template,sourceUrl:'javascript:alert(1)'}}),item.id));
 assert.throws(()=>parsePrivateTemplateDraft(JSON.stringify({...JSON.parse(raw),answers:{q1:'직접 작성 제한 시험'}}),item.id,{allowAnswers:false}));
 assert.equal(parsePrivateTemplateDraft(raw,item.id,{allowAnswers:false}).answers.q1,'');
 const old={answers:{q1:'기존 작성 답변',q2:'보존할 예전 답변'},notes:'내 메모'};
 const oldTemplate=normalizeQuestionTemplate({...template,items:[template.items[0],{...template.items[1],prompt:'달랐던 예전 질문'}]});
 const merged=mergePrivateTemplateDraft(old,oldTemplate,imported,item.id);
 assert.equal(merged.answers.q1,'기존 작성 답변');assert.equal(merged.answers.q2,'');
 assert.match(merged.notes,/보존할 예전 답변/);assert.match(merged.notes,/내 메모/);
 assert.match(mergePrivateTemplateDraft('예전 초안',null,imported,item.id).notes,/예전 초안/);
 const pdf=questionReferenceText(imported.template);
 assert.match(pdf,/가상 질문 1/);assert.match(pdf,/2000 Bytes/);assert.doesNotMatch(pdf,/기존 작성 답변|내 메모/);
 const publicRecord=normalizeOpportunities([{...item,privateTemplate:imported.template,answers:{q1:'PRIVATE'}}])[0];
 assert.doesNotMatch(JSON.stringify(publicRecord),/가상 질문|PRIVATE|private-template/);
});
