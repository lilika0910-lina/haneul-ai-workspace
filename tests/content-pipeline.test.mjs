import test from 'node:test';
import assert from 'node:assert/strict';
import {CHANNELS,PIPELINES,PIPELINE_STAGES,ALL_STAGES,CHECKLIST_MAX,blankContent,makePost,validateContent,mergeContentBackup,stageGroup,isPublishedStage} from '../src/content-model.js';
import {handleContent} from '../server/content.mjs';
import {contentView} from '../src/content-planner.js';

const origin='https://test.example';
const request=(method='GET',body,headers={})=>new Request(origin+'/api/workspace?resource=content',{method,headers:{'content-type':'application/json',origin,...headers},...(body?{body:JSON.stringify(body)}:{})});
const handlers={json:(body,status=200)=>Response.json(body,{status}),ownOrigin:r=>r.headers.get('origin')===origin};

test('크리에이터 파이프라인: 채널 필터 4종과 상태 단계가 정의되고 기존 단계는 읽기 호환된다',()=>{
 assert.deepEqual(Object.values(PIPELINES),['인스타 릴스/피드','블로그','체험단/협찬','서포터즈']);
 assert.deepEqual(PIPELINE_STAGES,['아이디어','촬영·작성','발행 대기','발행 완료']);
 assert.deepEqual(Object.keys(CHANNELS),['instagram','blog']);
 // 기존 저장값(이전 단계 이름)은 그대로 유효
 for(const legacy of ['기획 중','촬영·작성 중','게시 준비','게시 완료'])assert.ok(ALL_STAGES.includes(legacy));
 assert.equal(stageGroup('기획 중'),'아이디어');
 assert.equal(stageGroup('촬영·작성 중'),'촬영·작성');
 assert.equal(stageGroup('게시 준비'),'발행 대기');
 assert.equal(stageGroup('게시 완료'),'발행 완료');
 assert.equal(stageGroup('촬영·작성'),'촬영·작성');
 assert.equal(stageGroup('발행 대기'),'발행 대기');
 assert.equal(stageGroup('발행 완료'),'발행 완료');
 assert.equal(isPublishedStage('게시 완료'),true);
 assert.equal(isPublishedStage('발행 완료'),true);
 assert.equal(isPublishedStage('발행 대기'),false);
 assert.equal(isPublishedStage('아이디어'),false);
 assert.match(contentView({hosted:true,ownerMode:true}),/서포터즈/);
 assert.match(contentView({hosted:true,ownerMode:true}),/체험단\/협찬/);
});

test('새 선택 필드(파이프라인·캠페인 마감일·협찬/제공·가이드 체크리스트)를 검증·저장한다',()=>{
 const data=blankContent(),row=makePost('creator-1','instagram',1);
 assert.equal(row.pipeline,'');
 assert.equal(row.campaignDeadline,'');
 assert.equal(row.sponsor,'');
 assert.deepEqual(row.checklist,[]);
 Object.assign(row,{title:'겨울 립 체험단 릴스',stage:'촬영·작성',pipeline:'sponsor',campaignDeadline:'2027-01-20',sponsor:'립 2종 제공 · 원고료 미확인',checklist:[{text:'지정 해시태그 3개 포함',done:true},{text:'제품 컷 3장 이상',done:false}]});
 data.posts=[row];
 const saved=validateContent(data);
 assert.deepEqual(saved,data);
 assert.equal(saved.posts[0].pipeline,'sponsor');
 assert.equal(saved.posts[0].campaignDeadline,'2027-01-20');
 assert.equal(saved.posts[0].sponsor,'립 2종 제공 · 원고료 미확인');
 assert.deepEqual(saved.posts[0].checklist,[{text:'지정 해시태그 3개 포함',done:true},{text:'제품 컷 3장 이상',done:false}]);
 // 문자열 체크리스트 항목은 {text, done:false}로 정규화
 const stringChecklist=validateContent({...data,posts:[{...row,checklist:['필수 문구 포함']}]});
 assert.deepEqual(stringChecklist.posts[0].checklist,[{text:'필수 문구 포함',done:false}]);
 // 잘못된 값 거부
 for(const change of [
  {pipeline:'unknown'},{pipeline:123},{campaignDeadline:'2027-02-30'},{campaignDeadline:20270120},{sponsor:'가'.repeat(601)},
  {checklist:Array.from({length:CHECKLIST_MAX+1},()=>({text:'x',done:false}))},
  {checklist:[{text:'x',done:'yes'}]},{checklist:[{text:123,done:false}]},{checklist:[{text:'가'.repeat(201),done:false}]},
  {stage:'없는 단계'}
 ])assert.throws(()=>validateContent({...data,posts:[{...row,...change}]}));
 // 새 단계 이름이 저장 가능
 for(const stage of PIPELINE_STAGES)assert.equal(validateContent({...data,posts:[{...row,stage}]}).posts[0].stage,stage);
});

test('기존 content-planner-v1.json 데이터는 삭제·변형 없이 새 필드 기본값만 채워 읽는다',()=>{
 const legacy={schemaVersion:1,links:{instagram:'https://example.com/ref',blog:''},posts:[
  {id:'old-1',channel:'instagram',round:1,title:'기존 릴스',format:'릴스',date:'2026-12-30',stage:'게시 준비',plan:'기존 기획',references:'',publishedUrl:'',result:'',photos:[]},
  {id:'old-2',channel:'blog',round:1,title:'기존 후기',format:'리뷰',date:'2026-12-20',stage:'게시 완료',plan:'',references:'',publishedUrl:'https://example.com/post',result:'완료',photos:[{name:'old.jpg',data:'data:image/jpeg;base64,/9j/AA==',stage:'촬영·작성 중'}]}
 ]};
 const saved=validateContent(legacy);
 assert.equal(saved.posts[0].stage,'게시 준비'); // 기존 단계 값 보존
 assert.equal(saved.posts[1].stage,'게시 완료');
 assert.equal(saved.posts[1].photos[0].stage,'촬영·작성 중');
 for(const post of saved.posts){
  assert.equal(post.pipeline,'');
  assert.equal(post.campaignDeadline,'');
  assert.equal(post.sponsor,'');
  assert.deepEqual(post.checklist,[]);
 }
 assert.equal(saved.posts[0].title,'기존 릴스');
 assert.equal(saved.posts[1].publishedUrl,'https://example.com/post');
 assert.equal(saved.posts[1].result,'완료');
 // 기존 백업 병합도 새 필드를 유지
 const incoming=validateContent({...blankContent(),posts:[{...makePost('new-1','instagram',1),title:'새 체험단',stage:'발행 대기',pipeline:'sponsor',campaignDeadline:'2027-01-31',sponsor:'제품 제공',checklist:[{text:'필수 해시태그',done:false}]}]});
 const merged=mergeContentBackup(saved,incoming,()=> 'generated-id');
 assert.equal(merged.count,1);
 const added=merged.data.posts.find(p=>p.id==='new-1');
 assert.equal(added.pipeline,'sponsor');
 assert.equal(added.campaignDeadline,'2027-01-31');
 assert.equal(added.sponsor,'제품 제공');
 assert.deepEqual(added.checklist,[{text:'필수 해시태그',done:false}]);
});

test('비공개 콘텐츠 서버가 새 필드를 round-trip하고 기존 저장본을 보존한다',async()=>{
 let stored=null,putCount=0;
 const sdk=async()=>({
  get:async()=>stored?{blob:{etag:stored.revision},stream:new Response(JSON.stringify(stored.data)).body}:null,
  put:async(path,payload,options)=>{assert.equal(path,'haneul-private/content-planner-v1.json');assert.equal(options.access,'private');if(stored)assert.equal(options.ifMatch,stored.revision);putCount++;stored={data:JSON.parse(payload),revision:'rev-'+putCount};return {etag:stored.revision};}
 });
 let response=await handleContent(request(),sdk,handlers),result=await response.json();
 const post={...makePost('pipe-1','blog',1),title:'서포터즈 1차 미션',stage:'발행 대기',pipeline:'supporters',campaignDeadline:'2027-01-15',sponsor:'활동비 미확인',checklist:[{text:'미션 블로그 발행',done:true}]};
 result.data.posts.push(post);
 response=await handleContent(request('POST',result),sdk,handlers);
 assert.equal(response.status,200);
 const saved=await response.json();
 assert.deepEqual(saved.data.posts[0],post);
 const view=await handleContent(request(),sdk,handlers);
 assert.deepEqual((await view.json()).data.posts[0],post);
});

test('콘텐츠 화면: 파이프라인 필터·캠페인 마감·협찬 내역·가이드 체크리스트 UI가 렌더된다',async()=>{
 const {mountContent}=await import('../src/content-planner.js');
 const stored={schemaVersion:1,links:{instagram:'',blog:''},posts:[
  {...makePost('ui-1','instagram',1),title:'체험단 릴스',stage:'촬영·작성',pipeline:'sponsor',campaignDeadline:'2027-01-20',sponsor:'립 제공',checklist:[{text:'해시태그 포함',done:false}]},
  {...makePost('ui-2','instagram',2),title:'서포터즈 피드',stage:'게시 준비',pipeline:'supporters'}
 ]};
 const originalFetch=globalThis.fetch;
 const node={isConnected:true,innerHTML:'',oninput:null,onchange:null,onclick:null,querySelectorAll:()=>[],querySelector:()=>null};
 globalThis.fetch=async()=>({ok:true,json:async()=>({data:stored,revision:'rev-1'})});
 try{
  mountContent(node);
  for(let i=0;i<50&&!node.innerHTML.includes('체험단 릴스');i++)await new Promise(resolve=>setTimeout(resolve,5));
  const html=node.innerHTML;
  assert.match(html,/data-content-pipeline="sponsor"/);
  assert.match(html,/인스타 릴스\/피드/);
  assert.match(html,/체험단\/협찬/);
  assert.match(html,/서포터즈/);
  assert.match(html,/체험단 릴스/);
  assert.match(html,/서포터즈 피드/);
  assert.match(html,/캠페인 마감일/);
  assert.match(html,/협찬·제공 내역/);
  assert.match(html,/가이드 체크리스트 0\/1/);
  assert.match(html,/해시태그 포함/);
  assert.match(html,/value="촬영·작성" selected/);
  assert.match(html,/게시 준비 \(이전 단계\)/);
  // 파이프라인 필터를 누르면 해당 파이프라인만 표시
  node.onclick({target:{closest:()=>({dataset:{contentPipeline:'supporters'},hasAttribute:()=>false})}});
  assert.match(node.innerHTML,/서포터즈 피드/);
  assert.doesNotMatch(node.innerHTML,/data-content-card="ui-1"/);
 }finally{globalThis.fetch=originalFetch;}
});
