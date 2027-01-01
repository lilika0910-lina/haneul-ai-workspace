import test from 'node:test';
import assert from 'node:assert/strict';
import {MATCH_PROFILE_FIELDS,MATCH_PROFILE_NOTICE,blankMatchProfile,validateMatchProfile,isBlankMatchProfile,filledMatchProfileFields} from '../src/profile-model.js';
import {matchProfilePanel,matchProfileFields} from '../src/match-profile.js';
import {readState,saveState} from '../src/storage.js';
import {makeHandler} from '../api/workspace.mjs';

const password='test-only-24-character-password';
const env={OPEN_PUBLIC_FEED:'1',GITHUB_FEED_TOKEN:'test-public-fixture',WORKSPACE_PASSWORD:password};
const auth='Basic '+Buffer.from('workspace:'+password).toString('base64');
const origin='https://example.invalid';
const req=(resource,opts={})=>new Request(origin+'/api/workspace?resource='+resource,opts);
const profileRequest=(method='GET',body,headers={})=>req('profile',{method,headers:{authorization:auth,origin,'content-type':'application/json',...headers},...(body?{body:JSON.stringify(body)}:{})});

function privateStore(){
 const objects=new Map();let count=0;
 return {
  objects,
  sdk:async()=>({
   get:async path=>{const saved=objects.get(path);return saved?{blob:{etag:saved.etag},stream:new Response(JSON.stringify(saved.value)).body}:null;},
   put:async(path,payload,options)=>{assert.equal(options.access,'private');const value=JSON.parse(payload);count++;objects.set(path,{value,etag:'rev-'+count});return {etag:'rev-'+count};}
  })
 };
}

test('맞춤 프로필 모델: 기본값은 빈 값, 길이·형식 검증, 알 수 없는 필드는 버림',()=>{
 const blank=blankMatchProfile();
 assert.equal(blank.schemaVersion,1);
 for(const [key] of MATCH_PROFILE_FIELDS)assert.equal(blank[key],'');
 assert.equal(isBlankMatchProfile(blank),true);
 assert.deepEqual(filledMatchProfileFields(blank),[]);
 const filled=validateMatchProfile({...blank,name:'홍길동',major:'경영학',skills:'데이터 분석',unknownField:'무시'});
 assert.equal(filled.name,'홍길동');
 assert.equal(filled.major,'경영학');
 assert.equal('unknownField' in filled,false);
 assert.equal(isBlankMatchProfile(filled),false);
 assert.throws(()=>validateMatchProfile({...blank,name:'가'.repeat(81)}),/이름/);
 assert.throws(()=>validateMatchProfile({...blank,schemaVersion:2}));
 assert.throws(()=>validateMatchProfile('not-an-object'));
 assert.throws(()=>validateMatchProfile({...blank,name:123}));
});

test('맞춤 프로필은 브라우저 localStorage에만 선택적으로 저장되고 기존 상태를 깨지 않는다',()=>{
 let raw=JSON.stringify({mode:'live',profile:{keywords:['기존']},tracking:{live:{demo1:{status:'관심'}}}});
 const storage={getItem:()=>raw,setItem:(_k,v)=>raw=v};
 const before=readState(storage);
 assert.deepEqual(before.matchProfile,blankMatchProfile()); // 예전 저장값에는 없음 → 빈 값
 const state=readState(storage);
 state.matchProfile=validateMatchProfile({...blankMatchProfile(),name:'홍길동',desiredFields:'데이터 분석'});
 assert.equal(saveState(state,storage),true);
 const restored=readState(storage);
 assert.equal(restored.matchProfile.name,'홍길동');
 assert.equal(restored.profile.keywords[0],'기존');
 assert.equal(restored.tracking.live.demo1.status,'관심');
 // 손상된 맞춤 프로필은 빈 값으로 복구
 raw=JSON.stringify({mode:'live',profile:{keywords:['기존']},matchProfile:{name:['broken']}});
 assert.deepEqual(readState(storage).matchProfile,blankMatchProfile());
});

test('호스팅 비공개 저장소: 인증 필수·origin 보호·revision 충돌 검사',async()=>{
 const store=privateStore();
 const handler=makeHandler({env,sdk:store.sdk,home:async()=>'<head></head>'});
 // 비로그인 접근은 인증 단계에서 차단되고 저장소를 읽지 않는다
 const anonymous=await handler(req('profile'));
 assert.equal(anonymous.status,401);
 // Basic 인증으로는 GET만 가능 — 저장소는 비공개 경로
 const initial=await handler(profileRequest());
 assert.equal(initial.status,200);
 const initialBody=await initial.json();
 assert.equal(initialBody.revision,null);
 assert.deepEqual(initialBody.data,blankMatchProfile());
 // 교차 출처 POST 차단
 const cross=await handler(profileRequest('POST',{data:{...blankMatchProfile(),name:'홍길동'},revision:null},{origin:'https://other.invalid'}));
 assert.equal(cross.status,403);
 // 너무 긴 입력은 400
 const tooLong=await handler(profileRequest('POST',{data:{...blankMatchProfile(),skills:'가'.repeat(1201)},revision:null}));
 assert.equal(tooLong.status,400);
 // 정상 저장 → 비공개 Blob 경로에 저장
 const saved=await handler(profileRequest('POST',{data:{...blankMatchProfile(),name:'홍길동',major:'경영학',desiredFields:'데이터 분석'},revision:null}));
 assert.equal(saved.status,200);
 const savedBody=await saved.json();
 assert.equal(savedBody.revision,'rev-1');
 assert.equal(savedBody.data.name,'홍길동');
 assert.deepEqual([...store.objects.keys()],['haneul-private/match-profile-v1.json']);
 // 다시 읽으면 같은 값
 const reread=await handler(profileRequest());
 assert.deepEqual(await reread.json(),savedBody);
 // 오래된 revision으로 저장하면 409
 const conflict=await handler(profileRequest('POST',{data:{...blankMatchProfile(),name:'다른 이름'},revision:null}));
 assert.equal(conflict.status,409);
 // 최신 revision으로 저장하면 성공
 const updated=await handler(profileRequest('POST',{data:{...savedBody.data,name:'새 이름'},revision:'rev-1'}));
 assert.equal(updated.status,200);
 assert.equal((await updated.json()).data.name,'새 이름');
});

test('공개 피드 응답에는 맞춤 프로필 문자열이 절대 섞이지 않는다',async()=>{
 const store=privateStore();
 const handler=makeHandler({env,sdk:store.sdk,home:async()=>'<head></head>',fetcher:async()=>Response.json({schemaVersion:1,updatedAt:'2027-01-01',items:[{id:'public-1',kind:'job',organization:'공개기관',title:'공개 공고',location:'서울',track:'데이터',deadline:'2099-01-01',verifiedAt:'2026-12-31',sourceUrl:'https://example.com/job/1',tags:['인턴']}]})});
 const marker='PRIVATE-PROFILE-MARKER-ONLY-IN-BLOB';
 const saved=await handler(profileRequest('POST',{data:{...blankMatchProfile(),name:'홍길동',major:marker},revision:null}));
 assert.equal(saved.status,200);
 // 인증된 소유자도 읽을 수 있는 공개 피드 응답에 프로필이 없어야 한다
 const feed=await handler(req('feed',{headers:{authorization:auth}}));
 assert.equal(feed.status,200);
 const text=await feed.text();
 assert.doesNotMatch(text,new RegExp(marker));
 assert.doesNotMatch(text,/홍길동/);
 const payload=JSON.parse(text);
 assert.equal(payload.items.length,1);
 for(const key of ['matchProfile','major','profile','name'])assert.equal(key in payload.items[0],false);
 assert.equal('profile' in payload,false);
});

test('설정 화면용 맞춤 프로필 편집기: 빈 값 플레이스홀더와 비공개 안내, 로그인 전에는 입력 숨김',()=>{
 const local=matchProfilePanel({hosted:false,ownerMode:false,data:blankMatchProfile()});
 assert.match(local,/id="match-profile-form"/);
 assert.match(local,/data-match-field="name"/);
 assert.match(local,/data-match-field="major"/);
 assert.match(local,/data-match-field="skills"/);
 assert.match(local,/data-match-field="desiredFields"/);
 assert.match(local,/data-match-field="industries"/);
 assert.match(local,/data-match-field="regions"/);
 assert.ok(local.includes(MATCH_PROFILE_NOTICE));
 assert.match(local,/공개 피드/);
 assert.match(local,/절대 업로드하지 않습니다/);
 assert.doesNotMatch(local,/value="[^"]+"/); // 기본값은 빈 값(플레이스홀더만)
 assert.equal(MATCH_PROFILE_FIELDS.length,7);
 const fields=matchProfileFields(blankMatchProfile());
 assert.match(fields,/placeholder="예: /);
 const owner=matchProfilePanel({hosted:true,ownerMode:true});
 assert.match(owner,/id="match-profile-workspace"/);
 assert.doesNotMatch(owner,/data-match-field=/); // 필드는 비공개 저장소에서 불러온 뒤 표시
 const publicView=matchProfilePanel({hosted:true,ownerMode:false,ownerLink:'<a href="./api/workspace?resource=sign-in">로그인</a>'});
 assert.match(publicView,/로그인 후에만 볼 수 있습니다/);
 assert.match(publicView,/resource=sign-in/);
 assert.doesNotMatch(publicView,/data-match-field=/);
});
