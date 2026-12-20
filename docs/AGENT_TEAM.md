# AI 멀티 에이전트 팀 — 로컬 실행

v0.2.0 · GPT 기획 → Codex 구현 → Claude 검수 → 필요시 Codex 수정·재검수 → QA 테스트 → GitHub 초안 PR.

## 처음 한 번 준비 (Windows 기준)

1. [Git](https://git-scm.com/download/win)과 [Node.js](https://nodejs.org/) (Node 22 LTS 권장, 최소 20)를 설치합니다.
2. [Codex CLI 설치 안내](https://developers.openai.com/codex/cli/)를 참고하여 CLI를 설치하고 `codex login`으로 기존 ChatGPT 계정에 로그인합니다.
3. [Claude Code 설치 안내](https://code.claude.com/docs/en/setup)를 참고하여 네이티브 CLI를 설치한 뒤 `claude auth login`으로 기존 Claude 구독 계정에 로그인합니다. Console/API 계정 선택은 하지 않습니다.
4. [GitHub CLI](https://cli.github.com/)를 설치하고 `gh auth login`으로 저장소 접근 권한이 있는 동일 GitHub 계정에 로그인합니다. HTTPS Git 인증은 `gh auth setup-git`으로 구성할 수 있습니다.
5. Git 작성자 정보가 없다면 GitHub에서 사용할 이름과 이메일(비공개 GitHub noreply 이메일 권장)을 `git config --global user.name`, `git config --global user.email`로 설정합니다. 실제 주소를 파일이나 로그에 기록하지 마세요.

새 PowerShell(또는 macOS/Linux 터미널)을 열고 아래 명령을 실행합니다.

```powershell
git --version
node --version
codex --version
claude --version
gh --version
codex login status
claude auth status
gh auth status
```

Windows는 네이티브 실행파일 또는 공식 npm 설치의 JS 진입점을 PATH에서 찾습니다. CLI 인자와 작업 지시는 쉘 문자열로 조합하지 않습니다. 최신 CLI에서 지원되는 flags를 사용하므로 설치 버전이 오래된 경우 공식 방법으로 업데이트하세요. Windows 실제 실행은 해당 PC에서 확인해야 하며, WSL에서는 모든 CLI와 Git 인증을 동일 WSL 환경에 설치해야 합니다.

## 프로젝트 시작

```bash
git clone https://github.com/lilika0910-lina/haneul-ai-workspace.git
cd haneul-ai-workspace
npm run agents:doctor
npm run agents:demo
npm start
```

이미 clone했다면 main을 최신으로 갱신합니다(현재 멀티 에이전트 변경 PR이 병합되기 전에는 해당 feature 브랜치를 내려받아 테스트하세요). 브라우저 주소는 http://127.0.0.1:5173/agents.html 입니다. 다른 터미널에서 에이전트 명령을 실행하면 이 화면에서 최근 실행 단계가 2초마다 갱신됩니다.

- doctor: 도구 설치와 구독 로그인, GitHub CLI 로그인 상태 점검 (모델 호출 없음; 인증 상태만 확인).
- demo: 모델·GitHub 연결 없이 수정과 재검수, 테스트 및 PR 단계를 모의 실행. 실제 Git 변경/PR 생성 없음.
- run: 사용자 요청에 대해 실제 AI CLI 호출 및 작업 브랜치 생성. 추가 옵션 없이는 로컬 검증에서 종료.

## 실제 개발

먼저 소규모 작업으로 시작하세요. 사용자가 신뢰하는 코드와 이 저장소만 대상으로 합니다.

```bash
npm run agents:run -- --task "지원 현황에서 지원 준비 상태만 필터링하는 기능과 테스트를 추가해줘"
```

자동 PR까지 원할 때 명시적으로 --publish를 붙입니다.

```bash
npm run agents:run -- --task "지원 현황 필터 및 테스트를 추가해줘" --publish
```

첫 번째 명령의 결과는 로컬 worktree에 남습니다. 두 번째 명령은 **별도 새 작업**이며 검수·테스트 통과 시 원격 브랜치 push 및 GitHub 초안 PR을 생성합니다. 사람이 PR의 실제 diff 및 CI 결과를 확인한 후 병합해야 합니다. 자동 병합하지 않습니다. 스크립트가 실행 중인 PC와 터미널을 유지하세요.

긴 요청은 커밋하지 않은 로컬 텍스트 파일을 전달합니다. 예: `npm run agents:run -- --task-file private/task.txt --publish`. 개인정보나 인증 값을 요청 텍스트에 넣지 마세요.

옵션:
- `--max-revisions 0..3`: 최대 수정 횟수 (기본 2). 승인 없으면 중단.
- `--timeout-minutes 1..60`: 개별 AI 호출 시간 제한 (기본 15분).
- `--publish`: 검수와 테스트 성공 후 push + 초안 PR. 기본은 로컬 전용.

## 역할과 중단 조건

| 역할 | 도구 | 실행 방식 |
|---|---|---|
| GPT 기획 | Codex CLI | read-only, 구조화된 계획 JSON |
| Codex 개발 | Codex CLI | workspace-write, 작업 worktree에서 수정 |
| Claude 검수 | Claude Code CLI | diff·계획·요청 기반, 내장 도구·MCP 비활성화, 구조화된 검수 JSON |
| Codex 수정 | Codex CLI | 발견 사항을 참고해 수정 후 새 diff 재검수 |
| QA | Node 로컬 테스트 + 데이터 검증 | 검사된 diff가 테스트 실행 전후 동일한지 확인 |
| GitHub | Git + gh CLI | 검수·테스트 성공하고 명시적 --publish일 때만 원격 브랜치 및 Draft PR |

기획과 구현은 같은 Codex 구독을 사용하는 서로 다른 역할/호출입니다. 별도 ChatGPT 채팅 창이나 여러 계정을 자동 조작하지 않습니다. Claude는 전체 저장소 대신 검수용 diff와 기획을 전달받습니다. 독립 검수자는 수정 권한이 없고 오류가 발견되면 Codex가 고칩니다. 병렬 작업이 아닌 순차 팀이며 작업 중복 방지 잠금이 적용됩니다.

실제 구독 로그인은 `codex login status`에서 ChatGPT 로그인, `claude auth status`에서 claude.ai 인증을 요구합니다. API 키나 다른 모델 제공자 환경변수가 있으면 실행하지 않습니다. CLI가 구독 한도로 실패하면 중단하며 API에 자동 전환하지 않습니다. 계정에 추가 사용량 구매/자동 충전 기능이 활성화된 경우 청구될 수 있으므로 사용자가 이를 비활성화하고 한도를 확인해야 합니다.

## 작업 격리와 정보 보호

- 원본 폴더에 미커밋 변경이 있으면 중단. 원격 origin이 이 프로젝트인지 확인 후 최신 origin/main에서 `ai/<run-id>` 브랜치와 개별 작업 폴더 생성. 사용자 원래 브랜치를 전환하지 않습니다.
- 변경 범위는 index.html, src/, data/, docs/, tests/의 일반 텍스트 파일로 제한하며, 기존 테스트 삭제·의심스러운 키 패턴·바이너리·큰 diff·40개 초과 파일 변경을 차단합니다. 실행기, package.json, CI, .gitignore, .env, 개인 파일 등은 자동 변경 범위 밖입니다. 이런 변경은 수동 PR로 검토하세요.
- 검수 diff 120KB 한도, 검수 단계별 개인정보/비밀값 패턴 확인. 패턴 검사는 완전한 비밀 탐지기가 아닙니다. 요청, 원본 diff, 테스트 결과에 개인 지원정보 또는 키가 없는지 사용자도 주의해야 합니다.
- 실제 코드와 테스트는 신뢰하는 로컬 환경에서 실행되며 별도 VM 격리는 아닙니다. worktree는 작업 파일을 분리하지만 OS 보안 샌드박스는 아닙니다. 모델이 코드를 잘못 작성할 수 있으므로 사용자 최종 검토가 필요합니다.
- 작업·인증 실패, 승인 없는 검수, 검수 횟수 초과, 테스트 실패, 변경 diff 불일치, 원격 main 변경 시 중단합니다. 이미 push한 뒤 gh PR 생성이 실패하면 원격 branch가 남을 수 있습니다. 중복 실행하지 말고 GitHub에서 확인하세요.
- .agent-local/ 아래 plan.json, review-*.json, test-output.txt, 작업 텍스트, 단계 기록과 worktree를 보존합니다(커밋 제외). 웹 서버는 127.0.0.1에만 바인딩하고 GET /api/agent-status에서 요약만 제공하며 작업 지시 파일·검수 원문·테스트 로그는 제공하지 않습니다. 웹 UI는 실행기가 아닌 읽기 전용 상태 보기입니다.
- 비용 방지: 저장소에 LLM API 키를 요구하거나 업로드하지 않습니다. GitHub Actions에서 LLM을 자동 실행하지 않습니다. GitHub CI 테스트는 기존 플랜의 Actions 사용량에 따릅니다. 구독의 내장 사용량 한도 및 추가 사용 설정은 따로 확인하세요.

## 문제 해결 / 작업 정리

- CLI를 찾지 못함: 설치 후 터미널을 다시 열고 PATH 확인. 오래된 CLI 옵션 오류는 공식 최신 버전 설치.
- 로그인 오류: 각 CLI의 로그인 상태 확인 후 다시 로그인. API 키 관련 오류는 현재 터미널에서 해당 환경변수만 제거하거나 구독 전용 새 터미널 사용. 키 값은 채팅/저장소에 붙여넣지 않습니다.
- 테스트 실패/검수 한도/중단: .agent-local/runs/<id>/status.json 및 test-output.txt, review JSON을 로컬에서 검토. 실패 작업을 자동 삭제하지 않습니다.
- 잠금이 남았음: 실제 실행 프로세스 및 자식 CLI가 모두 종료됐음을 확인한 뒤에만 .agent-local/run.lock 디렉터리를 수동 제거합니다. 타임아웃으로 자식 프로세스가 남을 수 있습니다.
- worktree 제거: 필요한 수정이 커밋 또는 백업되었는지 먼저 확인하고 `git worktree list`에서 대상 경로를 확인한 다음 `git worktree remove <path>`로 정리합니다. --force로 변경을 잃지 마세요.
- PR 여부 확인: `gh pr list --repo lilika0910-lina/haneul-ai-workspace`. PR 생성 실패 시 실제 생성 여부와 branch push 상태부터 확인합니다.

공식 문서: [Codex non-interactive](https://developers.openai.com/codex/noninteractive/), [Codex auth](https://developers.openai.com/codex/auth/), [Claude Code headless](https://code.claude.com/docs/en/headless), [Claude CLI options](https://code.claude.com/docs/en/cli-reference), [GitHub CLI PR](https://cli.github.com/manual/gh_pr_create).
