# Haneul AI Workspace

취업 자동화 대시보드 · MVP + AI 멀티 에이전트 (v0.2.0)

채용·공모전·지원 현황·일정·개인 프로젝트를 한곳에서 관리합니다. GPT/Codex와 Claude Code가 GitHub의 같은 프로젝트를 이어서 개발할 수 있도록 구성했습니다.

## 실행 (Windows / macOS / Linux)

Node.js 20 이상과 Git이 필요합니다. 별도의 AI API 키, 추가 유료 API, DB 또는 npm 패키지 설치는 필요하지 않습니다.

```bash
git clone https://github.com/lilika0910-lina/haneul-ai-workspace.git
cd haneul-ai-workspace
npm start
```

탐색기 또는 브라우저에서 http://127.0.0.1:5173 을 엽니다. 서버 종료는 터미널에서 Ctrl+C.

## 현재 기능

- 대시보드: 채용·공모전 수, 7일 이내 마감, 추천 공고, 지원 진행 상황
- 채용·공모전: 키워드 검색, 분야 및 마감 필터, 정렬, 출처 링크(실제 데이터만)
- 수집 출처: 인턴·경력 미요구 신입·공모전 18개 탐색 URL과 유형별 필터, 수집 선정 기준 ([출처 가이드](docs/SOURCES.md)). npm run daily로 주기적 검색.
- 추천 점수: 관심 키워드 일치 최대 80점 + 관심 지역 일치 20점. 합격 확률이 아닌 규칙 기반 점수
- 지원 상태: 관심 → 지원 준비 → 지원 완료 → 면접 → 종료 (미등록 선택 시 제거)
- 일정·할 일 및 프로젝트: 추가·완료/삭제, 브라우저 저장
- 설정: 관심 키워드와 희망 지역 편집
- 예시/실제 모드: 가상 예시 공고와 실제 공고를 분리. 기본 화면은 예시 모드

기본 공고 데이터는 비어 있습니다. 웹 배포, 기기간 계정 동기화는 아직 구현하지 않았습니다. 예시 공고의 기관명과 마감일은 가상이며 지원 가능한 공고가 아닙니다. 개인 상태와 설정은 현재 브라우저의 localStorage에 저장됩니다. 브라우저 저장 데이터 삭제 시 기록도 삭제될 수 있습니다.

## 데이터 갱신

검증된 수집 결과만 `data/imports.json`에 배열로 추가하고 실행합니다.

```bash
npm run refresh
npm run check
```

출처 HTTPS 주소, 실제 확인일, 중복 없는 ID와 마감일을 검증한 후 `data/opportunities.json`을 생성합니다. 원본 페이지가 실제로 존재하고 공고 내용이 정확한지는 사람이 별도로 확인해야 합니다. 입력 계약 및 향후 자동 수집 개발은 [데이터 가이드](docs/DATA.md) 참조.

## AI 멀티 에이전트 팀 (로컬)

사용자 요청 한 번으로 GPT/Codex 기획 → Codex 개발 → Claude 독립 검수 → 필요 시 Codex 수정·재검수 → 자동 테스트 → (선택) GitHub 초안 PR을 진행합니다.

```bash
npm run agents:doctor
npm run agents:demo
npm run agents:run -- --task "지원 현황 필터 개선 및 테스트" --publish
```

실제 실행에는 로컬 Codex CLI, Claude Code CLI, Git, GitHub CLI 및 각각의 기존 계정 로그인이 필요합니다. API 키는 요구하지 않으며 직접 API 인증은 차단합니다. 구독 사용량 및 추가 사용 설정은 사용자가 확인해야 합니다. --publish 없이 실행하면 로컬 worktree만 생성하고 자동 병합은 하지 않습니다. `npm start` 후 [AI 개발팀](http://127.0.0.1:5173/agents.html)에서 실행 상태를 확인합니다.

자세한 [Windows 설치·실행·안전장치 및 제한사항](docs/AGENT_TEAM.md)을 먼저 읽으세요. 데모·자동 테스트는 실제 모델 호출을 대체하는 것이 아니며 실제 PC의 CLI와 로그인으로 첫 실행을 확인해야 합니다.

## 공동 개발

[AGENTS.md](AGENTS.md)는 모든 개발 도구가 따르는 공통 작업 규칙입니다. [CLAUDE.md](CLAUDE.md)는 Claude Code에서 같은 규칙을 참조합니다. 개발 전 [HANDOFF](docs/HANDOFF.md)와 [ROADMAP](docs/ROADMAP.md)을 확인하세요.

- **GPT/Codex**: 이 GitHub 저장소를 연결하고 기능을 요청합니다.
- **Claude Code**: 인증된 Git 환경에서 동일 저장소를 clone하고 폴더에서 Claude Code를 실행합니다. 별도 AI 계정 인증은 사용자가 설정해야 합니다.
- 동시에 수정하는 경우 작업별 feature 브랜치에서 개발 → 테스트 → PR → 병합합니다. 먼저 작업 이슈와 변경 파일을 확인하고 충돌 시 자동 강제 덮어쓰기하지 않습니다.

```bash
git switch main
git pull --ff-only
git switch -c feat/your-task
npm run check
git add .
git commit -m "feat: describe change"
git push -u origin feat/your-task
```

새 코드 변경은 PR에서 검토 후 병합합니다. GitHub Actions 테스트 정의는 포함되어 있지만 실제 실행 가능 여부는 계정 Actions 설정에 따라 달라집니다.

## 구성

```
index.html           진입 화면
src/                 UI, 점수·데이터 모델, 브라우저 저장소
data/                검증할 입력 JSON, 표시용 생성 JSON
scripts/             로컬 서버, 데이터 검증·갱신, AI 에이전트 실행기
agents.html          AI 팀 작업 상태 화면
scripts/agents/      순차 오케스트레이션, CLI 연동, 변경 검증
tests/               Node 기본 테스트
docs/                개발 인수인계·데이터 계약·로드맵
.github/             CI 및 이슈/PR 템플릿
AGENTS.md            GPT/Codex/Claude 공통 규칙
CLAUDE.md            Claude Code 공통 규칙 연결
```

## 마감 달력과 GPT 공고 수집

프로젝트 폴더에서 npm run collect 실행 후 npm start로 서버를 열고 http://127.0.0.1:5173/#calendar 에서 실제 모드를 선택합니다. 이미 서버가 열려 있다면 수집 후 새로고침합니다. 인턴·공모전·신입별로 가장 가까운 마감일을 먼저 표시합니다. 월 이동, 날짜 선택, 월 전체 보기, 지원 상태 변경을 지원합니다. 지원 완료·면접·종료는 지원 표시로 집계합니다. 키워드 점수는 기존 설정 기준입니다.

Codex의 ChatGPT 로그인만 사용합니다. 웹 검색과 한국어 매칭 포인트·준비 팁·포트폴리오 제안을 한 번에 요청합니다. CLI 구독 사용량이 차감됩니다. Claude 공고 검수는 없습니다. AI 개발팀의 코드 검수는 유지합니다. 기본 관심 분야는 데이터·통계, 마케팅·SNS, 공공행정·금융, AI·서비스 기획입니다. 브라우저 설정은 외부에 전송하지 않습니다. 선택적으로 private/match-profile.txt에 작성한 UTF-8 소개의 앞 1500자는 수집 시 GPT로 전송됩니다. 민감한 정보는 넣지 마세요.

18개 URL을 4개 그룹으로 나눠 건수 상한 없이 검색합니다. 모든 공고 발견을 보장하지 않습니다. URL·날짜·경력 필드와 중복은 코드로 확인합니다. 공고 내용과 자격 판단은 모델이 작성하므로 지원 전에 원문을 확인하세요. 마감일 미상은 제외하고 당일 마감은 시각이 지났을 수 있어 원문을 확인하세요. 이전 수집 건은 마감일까지 남을 수 있습니다. .agent-local/collection/approved.json은 기존 호환용 파일명이며 검수 승인을 뜻하지 않습니다.

## 하루 네 차례 갱신

npm run daily는 서버와 수집기를 함께 실행합니다. 첫 실행 시 일괄 검색하고 이후 한국 시간 08·12·15·18시마다 검색합니다. 서버가 꺼지거나 절전 중이면 실행되지 않습니다. 재개 시 마지막 누락 구간 한 번만 보충합니다. 종료는 Ctrl+C, 수집 없는 서버는 npm start입니다. 조회마다 웹 검색 4회를 요청하므로 구독 한도를 확인하세요. 강제 종료 후 running 폴더가 남으면 수집 프로세스가 모두 끝난 것을 확인 후 .agent-local/collection/running 빈 폴더만 지웁니다.

5173에 같은 달력 모듈을 제공하는 서버가 있으면 daily는 기존 서버를 재사용합니다. 이 경우 서버와 자동 수집 창을 모두 유지하세요. 다른 서비스가 있으면 자동 수집 시작 전에 중단합니다.
