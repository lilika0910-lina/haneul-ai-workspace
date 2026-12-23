# 공식 상세 구조화 추출 (검수 보조)

이 단계는 후보 수집 후 원문 검증 직전에 선택적으로 실행한다. 기존
`scripts/bulk-candidates.mjs`의 목록 수집 경로·범위와 09시 운영 자동화의
고정 revision·쓰기 범위는 그대로다. 자동 승인/공개/수정/삭제/추가 유료 API 호출은 없다.

1. 기존 전체 후보 중 우선 검증 대상의 기관·직무명으로 공식 채용처를 찾거나,
   기관이 게시한 상세 공고에 연결된 공식 링크를 확인한다.
2. 실제 공식 채용처/기관의 공고 URL과 후보 ID 일치 여부를 독립적으로 확인한다.
   공식 ATS의 기업별 주소는 직접 확인한 경우만 기록한다. 검색 결과 URL 추정 금지.
3. 해당 페이지를 공개 접근·이용약관·robots·요청 제한을 지키는 기존 경로로 확인한다.
   공개 HTML을 얻을 수 있을 때만 임시 로컬 JSON에 담는다. 로그인·요청 제한·캡차
   우회 또는 비공개 API 호출은 하지 않는다. 원문 HTML은 공개 피드, 저장소에 커밋하지 않는다.
4. 아래 CLI로 구조화 필드를 추출한다. 정확한 제목/기관 일치 검사는 필수다.
   기관·공고의 표기가 다를 경우 공식 원문으로 검증한 별칭만 명시한다.
   날짜의 시간대를 무단 가정하지 않으며, 모호한 날짜·상시채용·자격 미기재·
   공고번호/주소 불일치 등의 사례는 검수에 남긴다.
5. 결과에서 `metadata_complete_review`를 먼저 검수할 수 있다.
   JSON-LD의 `datePosted`는 게시일이지 접수 시작일인 것은 아니다.
   모든 결과는 원문에 표시된 자격·일정·현재 접수 가능 여부,
   일반/특별전형과 신입/경력 요건을 확인한 후 기존 운영 규칙으로 승격한다.
   구조화 데이터가 없거나 완전하지 않으면 기존 상세 HTML/PDF/브라우저 판독을 이어간다.

## 실행

Node.js 20 이상. 네트워크 없이 로컬에 준비한 manifest를 읽고 JSON 보고서를 stdout으로 반환한다.

```bash
node scripts/official-detail-shadow.mjs --input /tmp/official-shadow-input.json
```

아래는 **가상 예시**이며 실제 채용공고가 아니다.

```json
{
  "candidates": [{
    "id":"linkareer-123",
    "kind":"job",
    "organization":"예시회사",
    "title":"AI 서비스기획 인턴",
    "deadline":"2027-01-03"
  }],
  "officialSources":[{
    "candidateId":"linkareer-123",
    "url":"https://careers.example.com/job/123",
    "publicAccessConfirmed":true,
    "confirmedDate":"2026-12-24",
    "organizationAliases":[],
    "titleAliases":[]
  }],
  "snapshots":[{
    "candidateId":"linkareer-123",
    "url":"https://careers.example.com/job/123",
    "publicAccessConfirmed":true,
    "observedAt":"2026-12-23T18:00:00Z",
    "html":"<script type=\"application/ld+json\">{\"@type\":\"JobPosting\",\"title\":\"AI 서비스기획 인턴\",\"hiringOrganization\":{\"name\":\"예시회사\"},\"datePosted\":\"2026-12-23\",\"validThrough\":\"2027-01-03\",\"qualifications\":\"예시 지원 자격\"}</script>",
    "discoveryMs":1234,
    "fetchMs":456
  }]
}
```

`officialSources`는 HTML에서 가져온 주장과 별개로 작업자가 확인한 URL 매핑이다.
`publicAccessConfirmed`와 `confirmedDate`는 실제 사실 확인 후에만 기록한다.
`snapshots`의 관측일은 실행 당일 한국 날짜여야 한다. 공식 상세 주소가 바뀌면
새 주소를 재확인해야 한다. `discoveryMs`, `fetchMs`는 선택 필드이며 실측값만
넣는다. 측정하지 않았다면 생략한다(0으로 가정하지 않는다).

## 지표 해석

- `total`: 대상 전체, 공식 링크 탐색 실패/HTML 미확보도 분모에서 제외하지 않음.
- `identityMatched`: JSON-LD 안에서 직무/기관이 정확히 매칭된 건수.
- `metadataComplete`, `metadataCompleteRate`: 날짜·정형화 자격 필드 등 검수 보조
  정보의 추출 준비 건수 및 비율(0–1). **자동 검증 성공률이나 지원 가능률이 아니다.**
- `manualReviewRequired`: 전체 건수. 일치하는 JSON-LD도 실제 공고의 현재 상태·
  화면 일치·자격의 정확성 검증이 별도 필요하다.
- `localWallMs`, `meanLocalWallMsPerCandidate`: 코드 로컬 배치 실제 시간 및
  건당 시간. 링크 탐색, 웹 요청, 사람 판독 시간은 미포함.
- `upstreamTiming`: 입력에 실측된 탐색·공개 HTML 확보 시간(선택)이 모두 있으면
  각 공고의 단계 합계와 평균/중앙값을 계산한다. 입력이 없는 대상은 미측정으로 분리.
  병렬 실행 경과 시간이나 최종 원문 검수 소요 시간으로 해석하면 안 된다.
- `reasonCounts`: 중복 가능 실패/추가 검수 사유별 건수. 원문 본문은 출력하지 않는다.

37건 비교 평가 시 동일 후보·동일 접수 판단일·동일 최종 승인 기준을 고정하고,
독립적으로 판독한 실제 원문 결과와 대조한다. 두 경로의 검색·확보·추출/판독·
최종 검수 시간을 따로 측정하고, 동일 결과까지 소요된 시간만 비교한다.
이 파일에서 계산한 로컬 파서 시간은 웹 원문 검증 전체 시간과 비교하지 않는다.

## 테스트

`node --test tests/official-detail-shadow.test.mjs`로 가상 fixture 기반 안전장치와
실제 CLI 동작을 검증한다. 라이브 성공률·소요시간은 별도 실측해야 하며,
미실측은 운영 자동화 활성화 근거로 사용하지 않는다.
