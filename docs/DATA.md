# 데이터 입력 계약

## 수동 입력 및 파이프라인

1. 공식 공고 상세 페이지에서 제목, 기관, 지역, 직무, 마감일을 직접 확인합니다.
2. data/imports.json에 배열 항목을 추가합니다. 같은 공고는 기존 ID를 유지하고 필드만 갱신합니다.
3. npm run refresh로 형식 검증 및 중복 검사를 실행합니다. 입력이 유효하지 않을 경우 기존 출력은 수정하지 않습니다.
4. npm run check로 테스트와 생성 결과 일치 여부를 확인합니다.
5. 실제 모드에서 원문 링크와 확인일을 확인하고 PR을 만듭니다.

## 필드

| 필드 | 규칙 |
|---|---|
| id | 안정적인 고유 ID, 영문/숫자/하이픈/언더스코어 |
| kind | job 또는 contest |
| organization | 기관명 |
| title | 원문에 있는 공고명 |
| location | 근무 지역 또는 전국·온라인 |
| track | 사용자 분류에 쓰는 분야 |
| deadline | YYYY-MM-DD (한국 기준 마감일), 미확인/상시라면 null |
| tags | 관련 키워드 배열 |
| sourceUrl | 실제 공식 상세 페이지 HTTPS URL |
| verifiedAt | 원문을 확인한 날짜 YYYY-MM-DD |

형식 설명용으로만 아래 예시를 제공합니다. 주소/기관/제목은 가상이며 입력 JSON에 복사하여 실제 공고로 사용하면 안 됩니다.

```json
{
  "id": "example-001",
  "kind": "job",
  "organization": "가상 기관",
  "title": "가상 채용 공고",
  "location": "전국",
  "track": "데이터",
  "deadline": null,
  "tags": ["데이터", "인턴"],
  "sourceUrl": "https://example.com/example",
  "verifiedAt": "2026-01-01"
}
```

출력은 schemaVersion=1, updatedAt(실제 내용 변경 시 갱신 시간), items 배열을 갖습니다. 수동 입력이 비어 있으면 실제 모드는 빈 상태로 표시됩니다. 검증기는 필드 구조를 검사하며 링크 접속·실제 진위는 검증하지 않습니다.

## 출처와 수집 대상

탐색 출처 등록부는 [data/sources.json](../data/sources.json), 인턴·경력 미요구 신입·공모전 선정 및 검수 기준은 [SOURCES.md](SOURCES.md)에 있습니다. 공고의 공식 상세 출처와 탐색 사이트 URL을 구분합니다. 수집기는 아직 미구현이며 기존 공고 입력 스키마는 유지합니다.

## 자동 수집 확장 방향

수집 어댑터 → 원문 파싱 → 식별자/중복 제거 → 출처·확인일 보존 → 검증 → data/imports.json → refresh → opportunities.json.

공식 API, 공개 데이터 제공 방식, 서비스 이용 조건 및 요청 제한을 확인하고 연결하세요. 사이트가 차단되면 우회하지 말고 수집 대상에서 제외하거나 공식 경로를 요청합니다. 키가 필요한 경우 GitHub Secrets 등 비공개 주입을 사용하고 커밋하지 않습니다.

**운영 권장**: 충분한 테스트 후 수동 실행부터 시작하고, 데이터 품질을 확인한 뒤 예약 실행을 승인받습니다. 예약 작업이 원격 main을 직접 수정할 때는 브랜치 보호·권한·동시 실행을 별도로 설계해야 합니다.

## 지역인재 및 기관 분류 (선택 필드; schemaVersion 1 유지)

- `employerSectors`: 공식 확인된 범주 배열. `public`(공공기관·공기업), `bank`(은행), `finance`(공제회·기타 금융). 한 기관이 여러 범주에 속할 수 있습니다. 기존 자료는 공공 공시 도메인과 명확한 기관명으로 화면에서 분류하고, 모호한 기관은 전체 채용 목록에 유지합니다.
- `regionalTalent`: 원문에서 확인한 `{scope, mechanism, evidence}` 배열. `scope`는 `jeonbuk`, `jeonnam`(전남 포함), `honam`, `noncapital`, `other`, `unknown`; `mechanism`은 `quota`(채용목표제), `bonus`(가점·우대), `restricted`(지역 제한전형), `mentioned`(언급만 확인). evidence에 해당 대상(학교·거주 기준), 적용 직렬/단계, 비율 또는 점수 및 공식 공고 근거를 간결하게 기록합니다.
- 근무지와 지역인재 자격은 별개입니다. 일반전형의 지역 우대는 제한전형으로 분류하지 않으며, 조건 미확인 시 다른 지역에 해당한다고 가정하거나 합격 가능성·개인 자격을 계산하지 않습니다. 후보 대기열은 기존 규칙 유지. 지역별 필터는 화면 전용입니다.

## 지원서 준비 자료 (선택 필드, schemaVersion 1 유지)
- `applicationMaterials`: 공식 상세 공고에서 실제로 찾고 다운로드 형식까지 확인한 `{label,url,type,format}` 배열(최대 12개). `type`은 `form`(입사지원서·자기소개서 양식), `guide`(공고문·작성 안내), `description`(직무기술서). `format`은 pdf, hwp, hwpx, docx, xlsx, jpg, png, zip, other. PDF가 아니면 실제 확장자로 표시하고, 공고문/직무기술서를 지원서 PDF라고 잘못 표시하지 않습니다. 공식 사이트가 온라인 입력만 제공하면 파일을 만들지 않으며 확인하지 않은 링크는 추가하지 않습니다.
- `applicationMethod`: 공식 안내로 확인한 `online`, `file`, `both`. 불명확하면 미기재합니다. 양식 확인이 되지 않았다고 공고 자체를 제거하지 않습니다.
- 공고 피드에는 공개 양식 링크만 포함합니다. 개인 초안·지원자 개인정보·문항 답변은 GitHub 또는 공개 피드에 절대 쓰지 않습니다. 초안 작성 요청은 해당 공고별 제공 양식/작성 규정(자기작성, AI, 블라인드, 길이 등)을 먼저 확인한 뒤 허용 범위 내에서만 진행하고, 사용자 확인 사실만 사용합니다.

## 공식 문항·글자 수 (선택 필드)
- 공개 공고의 `applicationQuestions`는 `{sourceUrl,instructions,items:[{id,label,prompt,maxChars}]}` 형식. 실제 양식/공식 채용 화면을 열어 문항별 작성 제한과 적용 전형을 확인한 경우에만 기록합니다. `prompt`는 원문 질문 요지, `maxChars`는 숫자 또는 미확인 시 null. 일반전형과 AI 직무 전용처럼 적용 범위가 다른 질문은 혼동하지 않습니다. 공백 포함 여부와 소제목 포함 등의 규정은 instructions로 기록합니다. 사용자 답변/개인정보/초안은 공개 데이터에 절대 포함하지 않습니다.
- 개인 초안 가져오기 v2: `{schemaVersion:2,opportunityId,answers:{문항ID:답변},notes}`. 해당 공고 문항 ID만 허용합니다. 기존 v1 및 일반 텍스트 초안은 손실 없이 메모에 보존하고, 공식 문항이 없는 공고는 기존 단일 편집기입니다. 비공개 Blob의 기존 형식(텍스트)과 충돌 방지 저장 로직을 유지합니다.

- `applicationDraftPolicy: "self-authored"`는 공식 채용 공고가 AI 대필을 금지하거나 본인 직접 작성을 요구하는 경우에만 저장합니다. 상세 규정의 근거는 `submission` 등 공개 공고 메타데이터에 남깁니다. 이 정책이 있는 공고에선 자동 초안 요청·JSON 가져오기를 숨기되 개인 직접 작성·비공개 저장은 허용합니다.
- 지원 현황은 활성 검증 공고의 ID 또는 검증된 `sourceUrl`에서 얻은 정확한 후보 ID만 연결하여 자료를 표시합니다. 미확인 후보는 정규화된 후보 ID가 정확히 일치하는 출처만 연결하며, PDF·지원서·초안을 제공하지 않습니다. 공식 PDF가 없는 검증 공고의 자체 요약을 인쇄할 수 있으나 공식 양식으로 표시하지 않습니다.

## 비공개 문항 템플릿(v3)
- 공식 로그인 화면에서 확인한 비공개 문항은 공개 공고 피드·수집 자료·저장소에 포함하지 않습니다. 기존 개인 공고별 Private Blob의 `text` 필드에 JSON `{schemaVersion:3,opportunityId,template:{sourceUrl,instructions,items:[{id,label,prompt,maxChars,maxBytes}]},answers:{문항ID:답변},notes}`로 저장합니다. 템플릿과 답변은 별도 객체이며, `maxBytes`는 원문 Byte 제한 숫자로 `maxChars`와 분리합니다. 템플릿과 답변 전체 문자열의 기존 30,000자 저장 제한을 유지합니다.
- v1/v2 기존 초안은 그대로 사용합니다. v3 템플릿을 적용할 때 변경 내용을 확인하며 정확히 같은 문항 ID와 질문의 기존 답변을 유지하고 다른 문항의 답변을 별도 메모로 보존합니다. 직접 작성 필수 공고의 경우 빈 질문 템플릿만 가져올 수 있습니다. 문항 양식 인쇄는 답변과 메모를 제외하며 공식 제출 양식을 대체하지 않습니다.

## 개인 경험 정리
- 경험 정리 데이터는 기존 인증 검사를 통과한 `experience` 리소스에서만 `Private Blob`의 `haneul-private/experience-v1.json`에 저장합니다. 공개 feed와 공유 상태/초안과 별도이며 unauthenticated 읽기·쓰기 및 cross-origin 쓰기를 차단하고 revision 비교로 다른 기기의 변경을 보호합니다.
- 개인 기록 구조: `{schemaVersion:1,experiences:[{id,name,why,what,how,result,skills}],jobs:[{id,name,duties,knowledge,attitude}]}`. 최대 종류별 100행/약 400KB이며 문자열 길이와 중복 ID를 검증합니다.
- XLSX 내보내기는 두 시트의 OOXML ZIP이며 사용자 입력은 문자열로 기록하고 공식 또는 악성 수식을 실행하지 않습니다. XLSX 가져오기는 브라우저 내에서만 처리하며 허용 크기로 압축 해제하고 인식된 열의 텍스트를 읽습니다. 기존 기록은 덮어쓰지 않고 중복은 제외합니다.

## 통합 피드 호환 스키마 (선택, schemaVersion 1 유지)
- `opportunities.json`의 기존 항목 형식은 그대로 유지합니다. Pickle 인턴 대시보드(`internships.json`) 형태의 항목은 `src/model.js`의 `mapOpportunityCompat`이 다음처럼 매핑한 뒤 기존 검증기를 통과시킵니다: `company`→`organization`, `job_cat`→`track`, `deadline_time`→`closeTime`(HH:mm), `score_break`→`scoreBreak{job(35),skill(25),portfolio(20),burden(10),benefit(10)}`, `mail_result`→`mailResult{status,subject,receivedAt,summary}`(`received_at` 허용), `verified_at`→`verifiedAt`, `detail_url`→`sourceUrl`, `apply_url`→`applyUrl`, `requirements`→`eligibility`, `match`→`matchNote`, `prep` 유지, `duties`→`summary`(summary가 없을 때), `pay`·`work_time`·`duration`→`benefits`(benefits가 없을 때), `deadline_note`→`closingEvidence`, `apply_method`→`submission`.
- 공개 피드 정규화(`normalizeFeedOpportunities`)는 외부 원본 키를 남기지 않고 공개 필드만 화이트리스트로 통과시킵니다. 기존 `id`는 원형을 보존하며(영문·숫자·`_`·`-`·`:`), 같은 `id`가 중복되면 먼저 나온 항목만 남깁니다. 잘못된 URL·날짜·확인일은 기존처럼 거부합니다.
- `scoreBreak`·`mailResult`·`applyUrl`·`score`는 선택 필드이며 없어도 기존처럼 동작합니다. `mailResult`에는 회사명·단계·수신일·요약만 공개하고 지원자 개인정보·메일 원문 전체는 넣지 않습니다.

## 맞춤 프로필 저장 (비공개, 공개 피드 제외)
- 맞춤 프로필은 `{schemaVersion:1,name,major,skills,desiredFields,industries,regions,intro}`(모두 문자열, 기본값 빈 값)이며 `src/profile-model.js`에서 길이를 검증합니다.
- 로컬 모드는 브라우저 `localStorage`의 기존 저장 키(`haneul-workspace:v1`) 안 `matchProfile`에만, 호스팅 로그인 모드는 `api/workspace?resource=profile`로 Vercel Private Blob `haneul-private/match-profile-v1.json`에만 저장합니다(인증 필수·same-origin POST·revision 충돌 검사). 공개 피드·GitHub 저장소·`cloud-opportunities` 브랜치에는 절대 넣지 않습니다.

## 크리에이터 콘텐츠 파이프라인 선택 필드 (비공개 `content-planner-v1.json`)
- 기존 회차 형식은 그대로이며 `pipeline`(`reels`·`blog`·`sponsor`·`supporters` 또는 빈 값), `campaignDeadline`(YYYY-MM-DD 또는 빈 값), `sponsor`(≤600자), `checklist`(`{text≤200자, done:boolean}` 최대 30개)가 선택 필드로 추가됩니다. 예전 기록에는 이 필드가 없어도 빈 기본값으로 읽습니다.
- 상태는 새 단계 `아이디어 · 촬영·작성 · 발행 대기 · 발행 완료`와 기존 저장값 `기획 중 · 촬영·작성 중 · 게시 준비 · 게시 완료`를 모두 읽을 수 있으며, 화면 필터에서는 같은 단계(아이디어/촬영·작성/발행 대기/발행 완료)로 묶어 표시합니다. 기존 값을 자동으로 바꿔 저장하지 않습니다.
