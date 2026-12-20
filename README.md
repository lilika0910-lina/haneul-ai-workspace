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
- 수집 출처: 인턴·경력 미요구 신입·공모전 18개 탐색 URL과 유형별 필터, 수집 선정 기준 ([출처 가이드](docs/SOURCES.md)). 자동 수집은 미연결.
- 추천 점수: 관심 키워드 일치 최대 80점 + 관심 지역 일치 20점. 합격 확률이 아닌 규칙 기반 점수
- 지원 상태: 관심 → 지원 준비 → 지원 완료 → 면접 → 종료 (미등록 선택 시 제거)
- 일정·할 일 및 프로젝트: 추가·완료/삭제, 브라우저 저장
- 설정: 관심 키워드와 희망 지역 편집
- 예시/실제 모드: 가상 예시 공고와 실제 공고를 분리. 기본 화면은 예시 모드

기본 공고 데이터는 비어 있습니다. 예약 실행, 웹 배포, 기기간 계정 동기화는 아직 구현하지 않았습니다. 예시 공고의 기관명과 마감일은 가상이며 지원 가능한 공고가 아닙니다. 개인 상태와 설정은 현재 브라우저의 localStorage에 저장됩니다. 브라우저 저장 데이터 삭제 시 기록도 삭제될 수 있습니다.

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

## 실공고 검색과 검수

서버와 별도로 같은 프로젝트 폴더에서 PowerShell을 열고 `npm.cmd run collect`를 실행합니다. 기존 ChatGPT와 Claude 구독 로그인 필요. 외부 API 키 없이 CLI 사용량이 차감됩니다. 양쪽 계정의 추가 유료 사용을 끄고 실행하세요. 로컬에서 실행을 제어하며 공개 공고와 검색어는 각 모델 서비스로 전송됩니다.

Codex 웹 검색 → Claude 검색 및 공식 페이지 대조 → 승인 건 로컬 저장. 인턴·신입·공모전 유형별 최대 2건 요청, 총 6건 한도. 18개 URL은 탐색 후보이며 전수 검색을 보장하지 않습니다. collectionEnabled=false는 사이트 직접 크롤링 비활성화를 뜻합니다. 마감일 미상·당일 마감은 제외합니다. 원문 확인은 모델 판단이므로 지원 전 직접 확인하세요.

실행 후 브라우저 새로고침 → 실제 모드. 승인 목록과 판정 기록은 .agent-local/collection 아래에만 저장됩니다. 오류·승인 0건이면 이전 목록 유지. 이전 승인 건은 재확인되지 않아도 마감 전까지 남을 수 있습니다. 예약 실행은 설정하지 않습니다.
