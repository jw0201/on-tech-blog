---
title: "OpenCode 총정리: Mac·Windows 설치부터 LLM 설정, 핵심 워크플로우, Claude Code·Codex CLI·Gemini CLI 비교까지"
description: "OpenCode 2는 MIT 라이선스 오픈소스 코딩 에이전트로, 하나의 백그라운드 서버를 터미널 TUI·데스크톱·웹·모바일이 함께 씁니다. 2026년 12월 18일 기준 v2.6.4의 macOS·Windows 설치 경로, /connect와 opencode.jsonc로 클라우드·라우터·로컬 모델을 연결하는 법, AGENTS.md·Plan/Build 에이전트·권한 규칙·비대화형 실행, 그리고 Claude Code·Codex CLI·Gemini CLI와의 다섯 축 비교를 공식 문서에서 직접 확인해 정리했습니다."
pubDate: 2026-12-18T21:40:00+09:00
tags: ["AI", "Coding Agent", "OpenCode", "Claude Code", "Codex CLI", "Gemini CLI", "MCP"]
draft: false
---

"코딩 에이전트를 하나만 쓴다면 무엇을 골라야 할까." 2026년 12월의 답은 1년 전과 꽤 달라졌습니다. OpenCode는 10월에 2.0으로 크게 개편됐고, Claude Code와 Codex CLI는 거의 매일 버전이 올라가며, Gemini CLI는 개인 사용자를 위한 자리를 6월에 Antigravity CLI로 넘겼습니다. 이름과 설치 명령이 비슷해 보여도 실제 구조와 요금 모델은 전혀 다릅니다.

이 글은 <strong>OpenCode</strong>를 기준으로 잡고, "무엇인지 → 어떻게 설치하는지 → 어떤 모델을 어떻게 붙이는지 → 어떻게 쓰는지 → 다른 도구와 무엇이 다른지"를 한 번에 정리합니다. 값은 2026년 12월 18일에 <strong><code>opencode.ai/docs</code></strong>의 V2 문서 핵심 페이지와 <strong><code>anomalyco/opencode</code></strong> 소스·릴리스 노트, 그리고 Claude Code·Codex·Gemini CLI(Antigravity CLI) 각 벤더의 공식 문서를 직접 열어 확인했습니다. 확인되지 않은 것은 쓰지 않았고, 바뀐 점은 "V2 문서가 이렇게 말한다"는 식으로 현재형으로 적었습니다.

먼저 한 가지 짚어 둡니다. OpenCode V2는 V1과 비교해 <strong>세 가지가 의도적으로 깨졌고</strong>(플러그인 API, 서버 API, 단말 설정 파일), 그 외에는 호환을 유지하려 합니다. 그런데 호환 목록 밖에서 실제로 사라진 기능이 두 개 있습니다. <strong>언어 서버(LSP) 실행</strong>과 <strong>세션 공유(`/share`)</strong>입니다. "OpenCode는 내장 LSP가 강점"이라는 소개 글은 대부분 V1 기준이니, 이 글에서는 그 부분을 현재 사실로 바로잡습니다.

## 한눈에 정리

- <strong>정체</strong>: OpenCode는 Anomaly(옛 SST 팀)가 운영하는 MIT 라이선스 오픈소스 코딩 에이전트입니다. 2026-12-18 기준 최신은 <strong><code>v2.6.4</code></strong>(같은 날 11:30 UTC 공개), GitHub 별 약 23.4만 개입니다. 저장소는 <strong><code>anomalyco/opencode</code></strong>이고 옛 <strong><code>sst/opencode</code></strong>는 여기로 리다이렉트됩니다.
- <strong>아키텍처</strong>: 모든 클라이언트가 <strong>하나의 로컬 백그라운드 서버</strong>에 붙습니다. 터미널 TUI, 데스크톱 앱, 브라우저 웹 UI, 휴대폰 앱, 에디터용 ACP 서버, 스크립트용 SDK가 같은 세션을 공유합니다. 서버는 TypeScript(Bun·Effect) 기반이고, 배포용 CLI는 Rust 네이티브, 데스크톱 앱은 v2.6.0에서 Electron을 버리고 Rust(Rune)로 다시 쓰였습니다.
- <strong>V1/V2/Crush 구분</strong>: <strong><code>opencode-ai</code></strong>(npm)는 V1, <strong><code>@opencode/cli</code></strong>(npm)는 V2입니다. 2025년에 보관된 동명의 Go 프로젝트 <strong><code>opencode-ai/opencode</code></strong>는 지금 <strong><code>charmbracelet/crush</code></strong>로 이어지는 별개 프로젝트입니다.
- <strong>macOS 설치</strong>: `curl -fsSL https://opencode.ai/v2/install | bash`, `brew install anomalyco/tap/opencode-v2`, `npm install -g @opencode/cli`, 독립 실행 바이너리(Apple Silicon·Intel·Intel baseline), 또는 데스크톱 앱(`brew install --cask opencode-desktop` 또는 .dmg)입니다.
- <strong>Windows 설치</strong>: 공식 문서는 <strong>"Windows 패키지 매니저는 지원하지 않는다"</strong>고 못 박습니다. 문서화된 경로는 독립 실행 zip(<strong><code>opencode-windows-x64.zip</code></strong> 등)을 풀어 PATH에 두기, `npm install -g @opencode/cli`(Node 필요), Git Bash나 WSL에서 `curl` 설치 스크립트 실행, 데스크톱 설치 파일(.exe), Docker입니다.
- <strong>모델 연결</strong>: 첫 실행 뒤 TUI에서 `/connect`로 프로바이더를 고르고 `/models`로 모델을 고릅니다. 설정은 <strong><code>opencode.jsonc</code></strong>이고, 기본 모델은 `"model": "provider/model"` 형식입니다. 모델 카탈로그는 models.dev에서 옵니다.
- <strong>클라우드·구독</strong>: API 키뿐 아니라 <strong>ChatGPT 로그인</strong>(Plus·Pro 사용량 사용), <strong>Claude Agent</strong>(로컬에 설치된 Claude Code 로그인 재사용), <strong>Google AI Ultra 파일럿</strong>, Azure·Bedrock·Vertex·GitHub Copilot을 `/connect`에서 직접 붙입니다.
- <strong>로컬 모델</strong>: OpenCode가 <strong>Ollama</strong>(`127.0.0.1:11434`), <strong>LM Studio</strong>(`1234`), <strong>vLLM</strong>(`8000`)을 자동 탐색합니다. 그 밖의 OpenAI 호환 서버는 `@opencode/ai/providers/openai-compatible` 패키지로 직접 정의합니다.
- <strong>핵심 사용법</strong>: `/init`으로 `AGENTS.md`를 만들고, 기본 에이전트는 <strong><code>build</code></strong>(기본)·<strong><code>plan</code></strong>(읽기 전용 계획)·<strong><code>general</code></strong>·<strong><code>explore</code></strong>(서브에이전트)입니다. `@`로 파일 첨부, `!`로 셸 모드, `/undo`·`/redo`로 대화와 파일을 함께 되돌립니다.
- <strong>비대화형 실행</strong>: `opencode run "…"`가 한 문장 실행용 명령입니다. `--format json`, `--model`, `--agent`, `--file`, `--continue`, `--auto`, `--standalone` 같은 플래그로 CI에서 쓸 수 있습니다.
- <strong>권한</strong>: V2는 `permissions` 배열에 `{action, resource, effect}`를 순서대로 적고 <strong>마지막 일치 규칙이 이깁니다</strong>. 기본값은 대부분 허용이고 `.env` 읽기만 물어봅니다. 셸은 OS 샌드박스 없이 사용자 권한으로 실행되며, 명령 스캐너가 Bash·Zsh·POSIX sh·PowerShell을 분석합니다.
- <strong>V2에서 사라진 것 두 가지</strong>: ① V2는 `lsp` 설정을 보존만 하고 <strong>언어 서버를 실행하지 않습니다.</strong> ② 2026년 10월에 <strong>세션 공유 서비스가 종료</strong>되어 `/share`가 없습니다. 대신 `opencode session export --sanitize`나 `opencode pair`를 씁니다.
- <strong>요금</strong>: OpenCode 자체는 무료입니다. 모델 비용은 직접 고른 경로를 따릅니다. BYOK(각 사 API 키), 로컬 모델(무료), 제한된 무료 모델, OpenCode Console 종량제, <strong>OpenCode Go</strong>(월 $10) / <strong>Go Plus</strong>(월 $40) / <strong>Go Teams</strong>(멤버당 월 $20)입니다.
- <strong>비교 결론</strong>: 모델을 갈아타며 쓰고 싶으면 OpenCode, Claude 구독의 사용량과 완성도를 그대로 쓰고 싶으면 Claude Code, OS 샌드박스를 기본값으로 원하면 Codex CLI, Google Cloud Code Assist 조직이면 Gemini CLI(개인이면 Antigravity CLI)입니다. 네 도구 모두 `AGENTS.md`를 읽거나 읽게 만들 수 있습니다.

## 1. OpenCode란 무엇인가

OpenCode는 터미널, 데스크톱 앱, 웹 앱, 휴대폰에서 쓰는 <strong>오픈소스 코딩 에이전트</strong>입니다. 저장소 라이선스는 MIT이고, 회사는 Anomaly입니다. README 첫 줄은 "The open source AI coding agent"입니다.

연혁을 짧게 정리하면 이렇습니다.

| 시점 | 사건 |
| --- | --- |
| 2025-04-30 | `sst/opencode` 저장소 생성. 같은 시기 2025-03에 올라온 Go 기반 동명 프로젝트(`opencode-ai/opencode`)와 별개로 TypeScript로 새로 작성 |
| 2025-06 | 원 Go 프로젝트 저자는 `opencode-ai/opencode`를 보관(archived) 처리하고 Charm 팀과 <strong>Crush</strong>로 계속 개발 |
| 2026-07 | OpenCode 2.0 공개 베타 |
| 2026-10-12 | Anomaly가 "OpenCode 2.0" 아키텍처 개편 공식 공개. 변경 로그가 2.x 계열로 전환 |
| 2026-12-17 | v2.6.0. 데스크톱 앱과 내장 웹 UI를 Electron·SolidJS에서 Rust(Rune)로 다시 작성 |
| 2026-12-18 | <strong>v2.6.4</strong> 공개 (이 글의 기준 버전) |

초기 저장소는 `sst/opencode`였는데 지금은 `github.com/sst/opencode`가 `github.com/anomalyco/opencode`로 리다이렉트됩니다. SST 조직 소개에도 "anomalyco로 옮겼다"고 적혀 있습니다. 코드는 계속 이어지는 같은 프로젝트이고, 이름만 바뀐 것입니다.

### 설계 철학: 세 가지를 강조합니다

1. <strong>모델·벤더 비종속</strong>. 모델 목록은 `models.dev` 카탈로그에서 옵니다. OpenAI·Anthropic·Google 같은 정면 경쟁자부터 OpenRouter 같은 라우터, Azure·Bedrock·Vertex 같은 클라우드, Ollama·LM Studio·vLLM 같은 로컬 런타임까지 같은 UI에서 고릅니다. 공짜 모델, 자체 구독 <strong>OpenCode Go</strong>, 종량제 <strong>Console</strong>도 선택지입니다.
2. <strong>클라이언트 / 서버 구조가 기본값</strong>. 예전에도 구조상 서버-클라이언트 분리는 있었지만 파워 유저만 썼습니다. 2.0부터는 <strong>한 개의 백그라운드 서비스</strong>가 사용자 계정 단위로 자동으로 떠서 세션·설정·권한·도구 실행을 소유하고, TUI·웹·데스크톱·스크립트가 모두 그 서비스에 붙습니다. 터미널에서 시작한 세션을 데스크톱이나 휴대폰에서 이어서 조종할 수 있는 이유가 이것입니다.
3. <strong>오픈소스와 확장성</strong>. 서버·코어·UI까지 공개 저장소에 있고, V2는 <strong>80여 개 기능을 내부 플러그인으로 구현</strong>해 플러그인 API가 실제로 매일 쓰이게 만들었습니다. 플러그인은 실행 중에 핫 리로드되고, 에이전트가 자기 자신을 위해 플러그인을 쓰기도 합니다.

### 아키텍처: 무엇이 어디에서 도나

<figure>
  <img src="/on-tech-blog/images/opencode/architecture-overview.png" alt="OpenCode V2 아키텍처: 127.0.0.1:49374의 로컬 백그라운드 서버를 터미널 TUI, 미니 TUI, 에디터 ACP, 데스크톱 앱, 웹 UI, 모바일 앱, SDK가 공유하는 구조" width="1600" height="900" loading="lazy" decoding="async" />
  <figcaption>OpenCode V2 아키텍처 — 터미널·데스크톱·웹·모바일·에디터·SDK가 127.0.0.1:49374의 로컬 백그라운드 서버 하나를 공유합니다. (opencode.ai/docs 기준 직접 제작)</figcaption>
</figure>

| 구성 요소 | 패키지 | 역할 |
| --- | --- | --- |
| 코어 런타임 | `@opencode/core` | 세션, 실행 스케줄러, 도구, 권한, 이벤트 버스, 플러그인. Effect 기반 |
| 모델 계층 | `@opencode/ai` (TS) · `opencode-ai` (Rust) | 요청·이벤트 통일 형식, 여러 프로바이더 프로토콜, 이미지·음성·영상·전사 |
| 프로토콜·서버 | `@opencode/protocol` · `@opencode/server` | Effect `HttpApi`로 정의한 HTTP 계약과 구현 |
| 클라이언트 | `@opencode/client` | 자동 생성 클라이언트. 로컬 서비스 발견·기동 담당 |
| 단말 UI | `@opencode/cli` · `@opencode/tui` | `opencode` 명령과 전체 화면 TUI, `opencode mini` |
| Code Mode | `@opencode/codemode` | MCP 도구·OpenAPI 엔드포인트를 JavaScript로 조합 실행하는 경량 인터프리터 |
| 네이티브 CLI | `packages/cli-rs` | Rust로 빌드한 배포용 바이너리 |
| 데스크톱 | `packages/desktop` | v2.6.0부터 Rust(Rune) 기반. 내장 브라우저·터미널·리뷰 플러그인 |
| SDK | `@opencode/sdk` | CLI와 같은 코드를 라이브러리로. Cloudflare Durable Objects 같은 환경에 내장 가능 |
| 상태 저장 | SQLite | 기본 데이터베이스 `~/.local/share/opencode/opencode.db` (`OPENCODE_DB`로 변경) |
| 서비스 등록 | `~/.local/state/opencode/service.json` | 공유 백그라운드 서버의 주소·인증 정보 |

저장소 언어 비중은 Rust가 가장 크고(네이티브 CLI·데스크톱), 서버와 코어는 TypeScript(Bun 워크스페이스)입니다. 2026년 12월 18일 기준 최근 릴리스는 하루 사이에 v2.6.0 → v2.6.1 → v2.6.3 → v2.6.4로 올라갔을 정도로 배포가 잦습니다. 버전을 고정하지 않고 쓰려면 업데이트 정책을 알아 두는 게 좋습니다.

### 무엇으로 쓸 수 있나

| 표면 | 실행 방법 | 용도 |
| --- | --- | --- |
| 터미널 TUI | `opencode` | 전체 화면 대화형 인터페이스. 기본 |
| 미니 TUI | `opencode mini` | 스크롤백에 결과를 남기는 최소 인터페이스 |
| 원샷 실행 | `opencode run "…"` | 스크립트·CI. 대화형 UI 없음 |
| 웹 UI | `opencode pair` 링크·QR | 서버가 직접 서빙하는 브라우저 UI. 세션 쿠키 인증 |
| 데스크톱 앱 | macOS·Windows·Linux 설치 파일 | 탭으로 여러 에이전트 병렬, diff 리뷰, 내장 브라우저 |
| 휴대폰 앱 | iOS·Android + `opencode pair --remote` | 컴퓨터에서 도는 세션을 조종, 음성 대화 |
| 에디터 | `opencode acp` (Agent Client Protocol, stdio) | ACP를 지원하는 에디터 연동 |
| 내 코드 | `@opencode/client`, `@opencode/sdk` | 자동화, 자기만의 클라이언트·에이전트 |
| 독립 서버 | `opencode serve --hostname 0.0.0.0 --port 4096` | 원격 호스트·컨테이너·systemd |

### 자주 틀리는 세 가지 사실 (V2 기준)

- <strong>LSP는 아직 실행하지 않습니다.</strong> V1 문서에는 34종 내장 언어 서버 목록과 `"lsp": true` 설정이 있었고 기본값은 꺼짐이었습니다. V2 마이그레이션 문서는 "V2는 `lsp` 설정을 받아 보존하지만 언어 서버를 실행하지 않고, LSP 도구를 노출하지 않으며, LSP 진단을 만들지 않는다. 프로젝트의 lint·typecheck·컴파일러 명령으로 대체하라"고 적습니다. 복원 작업은 이슈 <strong>#38528</strong>("V2: port LSP and formatter services", 2026-07-23 등록)로 추적 중입니다. 즉 `AGENTS.md`에 `bun typecheck` 같은 명령을 적어 에이전트가 직접 돌리게 하는 쪽이 현재의 정석입니다.
- <strong>세션 공유는 없습니다.</strong> 2026-10-15 PR #55716으로 공유 백엔드가 종료됐고 V2의 `/share` 명령도 삭제됐습니다. 남은 방법은 `opencode session export ses_… --sanitize`(민감한 대화·파일 내용을 가린 JSON 내보내기)나 `opencode pair`(같은 서버에 브라우저·앱을 붙이는 일회용 링크)입니다.
- <strong>Windows 패키지 매니저는 공식 지원이 아닙니다.</strong> 문서 첫 화면에 "Windows package managers are not supported"라고 적혀 있습니다. 독립 바이너리·npm·Git Bash/WSL의 curl 스크립트·데스크톱 설치 파일·Docker가 공식 경로입니다.

## 2. 설치: macOS와 Windows는 경로가 다릅니다

### 시스템 요구사항 (공통)

OpenCode는 macOS, Linux, Windows에서 ARM64와 x64를 지원합니다. x64 CPU는 <strong>SSE4.2와 POPCNT</strong>(Intel Nehalem 이상, AMD Bulldozer 이상)가 있어야 합니다. Intel Mac은 <strong>AVX</strong>(Sandy Bridge 이상)도 필요합니다. <strong>AVX2가 없는 x64 CPU</strong>를 위한 `baseline` 빌드가 따로 있고, 설치 스크립트와 npm 패키지가 자동으로 고릅니다. Core 2, Athlon II, Phenom II 같은 CPU에서는 실행 파일 자체가 없습니다.

### macOS

| 방법 | 명령 | 메모 |
| --- | --- | --- |
| curl 스크립트 (권장) | `curl -fsSL https://opencode.ai/v2/install \| bash` | 바이너리를 설치하고 셸 설정 파일 PATH 수정 |
| Homebrew 탭 | `brew install anomalyco/tap/opencode-v2` | 문서 소개 경로, 항상 최신 |
| Homebrew 공식 | `brew install opencode` | 업데이트가 덜 자주 됨 (README 안내) |
| npm 계열 | `npm install -g @opencode/cli` | postinstall 스크립트가 플랫폼용 네이티브 바이너리를 고름 |
| bun·pnpm·yarn | `bun install -g --trust @opencode/cli` · `pnpm add -g --allow-build=@opencode/cli @opencode/cli` | 설치 스크립트를 명시적으로 허용해야 함 |
| mise | `mise use -g opencode` | mise 2026.10.9 이상. 옛 버전은 OpenCode 1을 설치 |
| 독립 바이너리 | macOS: Apple silicon · Intel · Intel(baseline) zip | PATH에 옮겨 씀 |
| 데스크톱 앱 | `brew install --cask opencode-desktop` 또는 .dmg | Apple silicon·Intel |

설치 후 확인은 간단합니다.

```bash
opencode --version
opencode service status     # 백그라운드 서버 주소 (예: http://127.0.0.1:49374)
opencode debug paths        # 설정·데이터·캐시 경로 전체
```

### Windows

공식 문서는 Windows 패키지 매니저를 지원하지 않는다고 밝힙니다. 그래서 아래 다섯 경로 중 하나를 씁니다.

| 방법 | 절차 | 메모 |
| --- | --- | --- |
| 독립 실행 zip (네이티브) | `opencode-windows-x64.zip`(또는 `-arm64`, AVX2 없는 CPU용 `-x64-baseline`) 압축 해제 → `opencode.exe`를 PATH 폴더(예: `%USERPROFILE%\.opencode\bin`)에 | 문서의 Windows 바로 설치 경로 |
| npm (네이티브) | Node 설치 후 PowerShell에서 `npm install -g @opencode/cli` | 패키지 이름이 V2다. `opencode-ai`는 V1이니 주의 |
| Git Bash / WSL에서 curl | Git Bash 또는 WSL 터미널에서 `curl -fsSL https://opencode.ai/v2/install \| bash` | 설치 스크립트가 MINGW·MSYS·CYGWIN을 Windows로 인식해 `opencode.exe`를 설치 |
| 데스크톱 앱 | Windows x64·ARM64용 .exe 설치 | 데스크톱은 별도 서버 프로세스를 띄움 |
| Docker | `ghcr.io/anomalyco/opencode:<버전>` 이미지에 `serve` 인자 | 서버로만 실행. 데이터·설정 볼륨 마운트 필수 |

Windows에서 헷갈리는 지점을 몇 가지 짚습니다.

- <strong>PowerShell에 붙여넣는 `curl … | bash`는 실패합니다.</strong> Windows PowerShell 5.1에서 `curl`은 `Invoke-WebRequest`의 별칭이라 `-fsSL`을 모르고, 설령 받아도 `bash`가 없습니다. 설치 스크립트는 bash 스크립트이므로 Git Bash나 WSL에서 실행해야 합니다. PowerShell 7에서 `.exe`를 명시해 파이프하는 경우에도 5.1은 텍스트를 파이프하며 BOM을 붙일 수 있다는 보고가 이슈 #70402에 있습니다. 가장 안전한 방법은 zip 또는 npm입니다.
- <strong>zip으로 설치한 경우 업그레이드에 Git Bash가 필요합니다.</strong> 이슈 #63352의 안내에 따르면 `opencode upgrade`는 `%USERPROFILE%\.opencode\bin\opencode.exe`에 있는 바이너리만 관리 대상으로 보고, 업데이트할 때 Git Bash(를 통해 설치 스크립트)를 실행합니다. `OPENCODE_GIT_BASH_PATH`로 경로를 지정할 수 있습니다. npm 설치라면 npm이 관리합니다.
- <strong>기본 포트가 다릅니다.</strong> 웹 UI·서버의 기본 포트는 macOS·Linux·WSL이 <strong>49374</strong>, Windows가 <strong>28894</strong>입니다(Windows는 49152 이상 예약 포트가 많음). `opencode service status`로 실제 주소를 확인합니다.
- 셸 권한 스캐너는 <strong>PowerShell 명령도 분석</strong>합니다. WSL2에서 돌리면 Linux 쪽 동작·경로를 그대로 따릅니다.

### 설치 후 확인과 관리

<figure>
  <img src="/on-tech-blog/images/opencode/install-verify-terminal.png" alt="macOS와 Windows에서 OpenCode를 설치한 뒤 opencode --version(v2.6.4), opencode service status(http://127.0.0.1:49374), opencode debug paths로 확인하는 터미널 화면" width="1600" height="900" loading="lazy" decoding="async" />
  <figcaption>설치 후 확인 — macOS·Windows 모두 <code>opencode --version</code>(v2.6.4), <code>opencode service status</code>(기본 주소 http://127.0.0.1:49374), <code>opencode debug paths</code>로 버전·서버 주소·경로를 확인합니다. (2026-12-18 기준 직접 제작)</figcaption>
</figure>

| 목적 | 명령 |
| --- | --- |
| 첫 실행 | 프로젝트 폴더에서 `opencode` |
| 버전 업그레이드 | `opencode upgrade` (별칭 `update`), 특정 버전은 `opencode upgrade 2.0.21 --method bun` |
| 자동 업데이트 정책 | 전역 설정 `"update": "notify"`(기본) · `"auto"` · `"disable"` |
| 서비스 상태·재시작 | `opencode service status` · `opencode service restart` |
| 설정 다시 읽기 | `opencode reload` (서버 재시작 없이, 다음 스텝 경계부터 반영) |
| 제거 | `opencode uninstall --dry-run` 후 `opencode uninstall` (세션·설정은 남김) |

참고로 V1과 V2는 이제 기본적으로 나란히 설치되지 않습니다. 패키지 매니저로 깐 V1이 있다면 지우고 V2를 설치하세요. V1의 `tui.json` 설정은 V2 첫 실행 때 `~/.config/opencode/cli.json`으로 자동 이전됩니다.

Docker로 서버만 띄우는 예는 이런 모양입니다.

```bash
docker run -d --name opencode -p 4096:4096 \
  -e OPENCODE_PASSWORD="a-long-secret" \
  -e ANTHROPIC_API_KEY \
  -v opencode-data:/root/.local/share/opencode \
  -v opencode-config:/root/.config/opencode \
  -v "$PWD":/workspace -w /workspace \
  ghcr.io/anomalyco/opencode:<version> serve --hostname 0.0.0.0 --port 4096
```

데이터 볼륨을 마운트하지 않으면 컨테이너를 지울 때 세션 SQLite DB가 같이 사라집니다. 준비 확인은 `curl -u opencode:a-long-secret http://127.0.0.1:4096/api/info`입니다.

## 3. LLM과 프로바이더 설정

### 3.1 연결 흐름: `/connect` → `/models`

TUI에서 `opencode`를 켜고 `/connect`를 실행하면 프로바이더 목록이 뜹니다. 프로바이더를 고르고 자격 증명을 넣은 뒤(API 키 입력, 브라우저 OAuth, ChatGPT·Google 로그인 등) `/models`로 쓸 모델을 고르면 끝입니다.

```text
/connect
/models
```

<figure>
  <img src="/on-tech-blog/images/opencode/llm-connect-command-palette.webp" alt="OpenCode TUI 명령 팔레트에서 /connect, /models 등 슬래시 명령을 고르는 화면" width="800" height="500" loading="lazy" decoding="async" />
  <figcaption>TUI 명령 팔레트에서 <code>/connect</code>로 프로바이더를 연결하고 <code>/models</code>로 모델을 고릅니다. 출처: opencode.ai/terminal 공식 화면</figcaption>
</figure>

같은 일을 CLI에서도 합니다.

```bash
opencode auth login anthropic              # 프로바이더 로그인
opencode auth login anthropic --method key # 특정 인증 방식으로
opencode auth list                         # 연결된 계정 목록
opencode models                            # 사용 가능한 모델 ID 전체
```

자격 증명은 프로젝트 설정 파일이 아니라 OpenCode가 관리하는 저장소에 보관됩니다. 계정을 여러 개 붙일 때는 `opencode auth switch anthropic work`로 활성 계정을 바꾸고, 다른 장비로 옮길 때는 `opencode auth export anthropic > credentials.json` · `opencode auth import credentials.json`을 씁니다(파일에 비밀이 들어갑니다).

### 3.2 설정 파일 위치와 우선순위

설정은 JSON 또는 주석·후행 콤마를 허용하는 JSONC입니다. 편집기 자동 완성을 위해 `$schema`를 넣습니다.

| 위치 | 범위 |
| --- | --- |
| `%ProgramData%\opencode` (Windows) · `/Library/Application Support/opencode` (macOS) · `/etc/opencode` (Linux) | 시스템 전역. 여기에 `agents/`, `commands/`, `skills/`, `plugins/`도 놓을 수 있음 |
| macOS MDM `ai.opencode.managed` plist, Windows HKLM `SOFTWARE\Policies\opencode`의 `Config` 값 | 관리자가 배포. 가장 강한 우선순위 |
| `~/.config/opencode/opencode.json(c)` | 사용자 전역 |
| 프로젝트 `opencode.json(c)` 또는 `.opencode/opencode.json(c)` | 프로젝트. 상위 폴더에서 현재 폴더 순으로 합쳐지고, 같은 깊이면 `.opencode/` 쪽이 일반 파일보다 위 |

어느 쪽이 이기느냐는 "낮은 우선순위부터 적용"입니다. 예를 들어 `~/projects/acme/packages/web`에서 실행하면 전역 → acme/`opencode.json` → web/`opencode.json` → 시스템 설정 순으로 덮어씁니다. 충돌하지 않는 값은 보존됩니다. 보안 제한을 관리자가 강제하려면 `permissions`가 아니라 `policies`를 써야 합니다(설정만으로는 사용자가 프로바이더·MCP·플러그인을 추가하는 것을 막을 수 없음).

### 3.3 최소 설정과 모델 참조

가장 작은 파일은 이것입니다.

```jsonc
// opencode.jsonc (프로젝트 루트 또는 ~/.config/opencode/)
{
  "$schema": "https://opencode.ai/config.json",
  "model": "anthropic/claude-sonnet-5-5",
}
```

모델 참조 형식은 `provider/model`이고, 추론 강도 같은 옵션을 고르려면 `#variant`를 붙입니다. 실행 시 한 번만 바꾸려면 `--model`을 씁니다.

```bash
opencode run --model anthropic/claude-sonnet-5-5 "parseToken을 리팩터링해 줘"
opencode run --model openai/gpt-6.1-sol#high "이 마이그레이션 계획을 검토해 줘"
```

- `model`에 설정한 모델은 사용 가능하면 기본이 되고, 아니면 사용 가능한 최신 지원 모델로 떨어집니다.
- 세션에서 이미 고른 모델이 설정보다 우선합니다. `/models`로 바꿔도 설정 파일은 다시 쓰이지 않습니다.
- 루트 `model`에는 `#variant`가 붙지 않습니다. 변형은 에이전트나 명령의 모델 참조에서 고릅니다.
- 변형 이름은 모델 카탈로그 메타데이터에서 오고, 모르는 이름을 쓰면 모델 해석 오류가 납니다. 직접 변형을 정의하거나 카탈로그 변형을 같은 ID로 바꾸려면 모델의 `variants` 배열을 씁니다.

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "providers": {
    "openai": {
      "models": {
        "gpt-6.1-sol": {
          "settings": { "reasoningEffort": "medium" },
          "variants": [
            { "id": "fast", "settings": { "reasoningEffort": "low" } },
            { "id": "deep", "settings": { "reasoningEffort": "high", "reasoningSummary": "auto" } }
          ]
        }
      }
    }
  }
}
```

### 3.4 클라우드·구독 연결

`/connect`가 기본으로 다루는 주요 경로입니다. "구독으로 쓰기"와 "API 키로 쓰기"가 둘 다 있는 경우가 많고, 요금·데이터 조건이 다릅니다.

| 프로바이더 | `/connect` 선택 | 메모 |
| --- | --- | --- |
| OpenAI | API 키 또는 <strong>Sign in with ChatGPT</strong>(Plus·Pro 사용량 차감) | ChatGPT·레거시 Codex 로그인 시 Codex 기본 입력 한도를 따름: Astra와 GPT-6.1 이전 모델 272,000토큰, GPT-6.1 이상 500,000토큰. 직접 API 키의 GPT-6.1 이상 Sol·Terra도 500,000 창을 쓰지만 272,000 초과분에는 OpenAI 롱컨텍스트 요금이 적용 |
| Anthropic | API 키 또는 <strong>Claude Agent</strong> | Claude Agent는 사용자 컴퓨터에서 Claude Code를 실행하는 방식. Claude Code 2.1.248 이상 설치 후 `claude auth login`이 먼저 필요. 모델 목록은 Claude Code에서 옴, 추론 강도는 `claude-agent/opus#high` 같은 변형 |
| Google | Gemini API 키 또는 Google AI Ultra 플랜 | AI Ultra 로그인은 파일럿이며 월 한도가 다른 Google 앱과 별도. 이 경로는 Google의 <strong>무료 서비스 약관</strong>을 따라 프롬프트·코드·도구 호출이 모델 개선과 사람 검토에 쓰일 수 있음. 유료 데이터 조건이 필요하면 Gemini API 키 사용 |
| Azure | 리소스 이름 + API 키 또는 Microsoft Entra ID(Azure CLI) | 배포(deployment)를 리소스에서 읽어옴. `AZURE_RESOURCE_NAME` 또는 `settings.resourceName` |
| Amazon Bedrock | AWS 기본 자격 증명 체인(프로필·SSO 등) | `settings.profile`, `settings.region`. `AWS_BEARER_TOKEN_BEDROCK`도 지원 |
| Google Vertex | Application Default Credentials | `settings.project`, `settings.location`. V2는 `google-vertex` 하나로 통합 |
| GitHub Copilot | 디바이스 OAuth | Copilot Chat 권한 필요. 무료 Copilot도 가능 |
| OpenCode | OpenCode Console 계정 | Go 구독·종량제 모델·무료 모델·팀 워크스페이스 |

프로바이더별 컨텍스트 상한은 OpenCode가 카탈로그 가격이 처음 오르는 지점에서 잘라 두기도 합니다. 예를 들어 OpenAI 모델은 위의 창에서 캡이 걸리고, 이 자동 캡을 끄려면 `"plugins": ["-opencode.provider.openai-context-caps"]`로 내장 플러그인 하나를 끕니다. 앞의 `-`는 내장 플러그인을 끄는 접두사입니다.

### 3.5 라우터, 게이트웨이, OpenAI 호환 엔드포인트

모델 라우터나 사내 게이트웨이를 쓰는 방법은 세 가지입니다.

**① 카탈로그 프로바이더를 게이트웨이로 돌리기**. `settings.baseURL`만 바꾸면 기존 패키지·모델·연결이 그대로 재사용됩니다.

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "providers": {
    "anthropic": {
      "settings": { "baseURL": "https://llm-proxy.example.com/anthropic" }
    }
  }
}
```

**② 없는 프로바이더를 OpenAI 호환으로 정의하기**. 키를 환경 변수에서 받고, 요청 헤더나 본문을 덧붙일 수 있습니다.

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "providers": {
    "acme": {
      "name": "Acme Gateway",
      "env": ["ACME_API_KEY"],
      "package": "@opencode/ai/providers/openai-compatible",
      "settings": { "baseURL": "https://llm.acme.example/v1" },
      "headers": { "X-Gateway-Tenant": "engineering" },
      "models": {
        "qwen3-coder": { "name": "Qwen 3 Coder" }
      }
    }
  }
}
```

모델 참조는 `acme/qwen3-coder`가 됩니다. `package`에는 네이티브 패키지(`@opencode/ai/providers/openai`, `…/openai/responses`, `…/anthropic`, `…/google`, `…/openrouter`, `…/xai`, `…/azure`, `…/amazon-bedrock` 등)나 npm 패키지 `@acme/opencode-provider`, 절대 `file://` 경로도 올 수 있습니다. OpenRouter는 전용 프로바이더 패키지가 있습니다. `models`의 `modelID`는 프로바이더에 실제로 보내는 ID, 키는 OpenCode가 부르는 이름입니다.

**③ 전용 게이트웨이 통합**. Kong AI Gateway는 `/connect`에서 선택해 라우트 URL과 키를 넣습니다. Bifrost와 Portkey는 실험 기능이고 릴리스 빌드에서는 `"experimental": { "bifrost": true }` 또는 `OPENCODE_FLAGS=bifrost`로 켭니다. Kong은 요청 본문 상한 기본값이 8KB(Kong 3.9)라 코딩 에이전트 요청이 거절될 수 있으니 `max_request_body_size`를 올려야 한다고 문서가 경고합니다.

### 3.6 로컬 LLM: Ollama, LM Studio, vLLM

OpenCode V2는 세 로컬 런타임을 <strong>자동 탐색</strong>합니다. 설치·계정 연결 없이 서버가 떠 있으면 `/models`에 등장합니다.

| 런타임 | 기본 주소 | 모델 참조 예 |
| --- | --- | --- |
| Ollama | `http://127.0.0.1:11434` (`/v1` OpenAI 호환) | `ollama/qwen3:8b` |
| LM Studio | `http://127.0.0.1:1234/v1` | `lmstudio/google/gemma-4-26b-a4b` |
| vLLM | `http://127.0.0.1:8000/v1` | `vllm/Qwen/Qwen3-Coder-30B-A3B-Instruct` |

```bash
ollama serve
ollama pull qwen3:8b
opencode          # /models에서 ollama/qwen3:8b 선택
```

- Ollama는 `/models` 목록에서 `completion` 기능이 있는 모델만 보여 줍니다. 다른 호스트·포트는 `"providers": { "ollama": { "settings": { "baseURL": "http://127.0.0.1:5678/v1" } } }`처럼 `/v1`을 포함해 지정합니다. 탐색은 같은 접두사의 `/api/tags`·`/api/show`를 씁니다. 탐색을 끄려면 `"plugins": ["-opencode.provider.ollama"]`.
- LM Studio는 `/api/v1/models`에서 언어 모델을 찾고 인증이 없으면 `apiKey`를 생략합니다. 탐색 끄기는 `-opencode.provider.lmstudio`.
- vLLM은 `/health`를 확인한 뒤 `/v1/models`를 읽는데, <strong>도구 지원 여부를 추론하지 못해 탐색된 모델을 도구 비활성으로 시작</strong>합니다. 도구를 쓰려면 모델 설정에서 `capabilities.tools: true`를 명시합니다.
- Ollama 쪽 문서는 OpenCode에 <strong>64k 이상 컨텍스트</strong>를 요구합니다. 로컬 모델은 프롬프트가 길어서 컨텍스트가 짧으면 대화 앞부분이 잘립니다.

그 밖의 OpenAI 호환 서버(예: llama.cpp 서버)는 3.5의 커스텀 프로바이더로 정의합니다. 이때 OpenCode는 카탈로그에 없는 모델에 대해 <strong>JSON 도구 지원, 텍스트·이미지 입력, 텍스트 출력, 컨텍스트 200,000토큰, 출력 32,000토큰</strong>을 가정합니다. 이는 감지된 값이 아니라 기본 가정이므로 실제 서버 값에 맞게 `capabilities`와 `limit`을 적어 주세요. 추론 내용을 `reasoning_content` 같은 사용자 정의 필드로 보내는 서버라면 `compatibility.reasoningField`를 지정합니다.

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "model": "local/coder",
  "providers": {
    "local": {
      "name": "Local server",
      "package": "@opencode/ai/providers/openai-compatible",
      "settings": { "baseURL": "http://127.0.0.1:8080/v1" },
      "models": {
        "coder": {
          "modelID": "model-name-on-server",
          "capabilities": { "tools": true, "input": ["text"], "output": ["text"] },
          "limit": { "context": 32768, "output": 8192 }
        }
      }
    }
  }
}
```

### 3.7 에이전트·역할별 모델 분리

V2에서 모델은 세션·에이전트·명령 세 군데에서 정해집니다.

- <strong>기본 모델</strong>: 루트 `"model"`
- <strong>기본 에이전트</strong>: 루트 `"default_agent"`. 없으면 `build`, 그다음 첫 번째 기본 에이전트
- <strong>에이전트별 모델</strong>: `agents.<id>.model`, `provider/model#variant` 또는 `{ providerID, model, variant }` 객체
- <strong>서브에이전트</strong>: 자기 모델을 설정하지 않으면 부모 세션 모델을 상속
- <strong>내부 에이전트</strong>: `compaction`(대화 요약), `title`(세션 제목)도 모델을 따로 가질 수 있음. 예: `agents.compaction.model`에 저렴한 모델, `agents.title.model`에 소형 모델
- <strong>명령별 모델</strong>: 명령의 `model`이 최우선, 없으면 그 명령이 고른 에이전트의 모델, 그것도 없으면 현재 세션 모델

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "model": "anthropic/claude-sonnet-5-5",
  "default_agent": "build",
  "agents": {
    "reviewer": {
      "description": "변경 사항을 읽기 전용으로 리뷰",
      "mode": "subagent",
      "model": "openai/gpt-6.1-sol#high",
      "permissions": [{ "action": "edit", "resource": "*", "effect": "deny" }]
    },
    "compaction": { "model": "anthropic/claude-haiku-5-5" }
  }
}
```

세션은 고른 모델을 따로 저장합니다. 메인 에이전트를 바꿔도 세션 모델이 저절로 바뀌지는 않습니다.

### 3.8 무료 모델, Console 종량제, OpenCode Go

OpenCode는 도구는 무료지만 모델 비용은 경로에 따라 다릅니다. 공식 문서와 가격 페이지에 있는 현재 조건입니다.

| 경로 | 비용 | 특징 |
| --- | --- | --- |
| 직접 BYOK | 각 사 단가 | API 키를 직접 관리. 프라이버시·청구는 그 회사 조건 |
| 로컬 모델 | 0원 | 하드웨어 비용만. 64k 안팎 컨텍스트 권장 |
| 무료 모델(OpenCode Console 경유) | 0원, 기간 한정 | 문서 정의는 `opencode`·`opencode-go` 프로바이더에서 입력 가격이 0인 모델. 로테이션되며 이름에 Free가 붙는 경우가 많음. OpenCode 클라이언트에서만 동작. 일부는 지역 제한·자체 일일 한도·데이터 보존 조건이 다름. `OPENCODE_DISABLE_FREE_MODELS=1`로 숨김 |
| OpenCode Console 종량제 | 모델별 입력·출력 단가 | 예: Claude Sonnet 5.5 입력 $2·출력 $10, Claude Opus 5.5 $4/$20, GPT-6.1 Sol $2/$10, Gemini 3.8 Flash $1.50/$7.50, GLM-5.3 60% 할인 $0.56/$1.76, DeepSeek V4.1 Flash 1214 60% 할인 $0.12/$0.48 (1M 토큰당, 2026-12-18 기준). 기본은 제로 리텐션(예외 있음), 학습 사용 여부·리전 선택 가능 |
| OpenCode Go | 월 $10 | 오픈 웨이트 모델 위주 31종. 5시간·주간·월간 공유 한도. 한도에 닿으면 무료 모델은 계속 사용 가능 |
| OpenCode Go Plus | 월 $40 | 같은 모델, 더 높은 한도와 적은 중단 |
| OpenCode Go Teams | 멤버당 월 $20 | SSO·예산·모델 접근 제어 포함 |

Go 구독은 OpenCode 말고도 Claude Code, Codex, Hermes, Pi 같은 다른 코딩 에이전트에서도 검증됐습니다(자체 사용자 에이전트와 세션 ID를 보내는 클라이언트여야 함). 기본으로 학습에 사용하는 유료 엔드포인트는 막혀 있고, 워크스페이스 소유자가 설정에서 바꿉니다. 계정 난이도가 부담이면 무료 모델과 BYOK만으로 시작하고, 한도가 필요해지면 Go를 붙이는 순서가 현실적입니다.

### 3.9 타임아웃, 재시도, 프롬프트 캐시

- <strong>타임아웃</strong>: 응답 헤더까지 기본 5분(Gemini·DeepSeek 모델은 10분), 스트림 청크 사이 기본 15분. 프로바이더 `settings.headerTimeout`·`chunkTimeout`에 밀리초를 넣거나 `false`로 끕니다. 요청 전체를 제한하는 `settings.timeout`은 기본값이 없습니다. WebSocket 전송에서 `chunkTimeout`은 프레임 사이 간격이고 기본 30분입니다. 타임아웃된 요청은 최대 3번 재시도합니다.
- <strong>요청 압축</strong>: `settings.encoding`에 `"zstd"`·`"gzip"`·`"none"`. 엔드포인트가 해독하는 경우에만 켜야 합니다. ChatGPT 로그인 상태의 OpenAI는 기본 `zstd`, API 키는 평문 JSON, `baseURL`을 직접 지정하면 평문입니다.
- <strong>프롬프트 캐시</strong>: Anthropic처럼 캐시 중단점이 필요한 경로는 OpenCode가 자동으로 표시합니다. LiteLLM 같은 OpenAI 호환 프록시 뒤의 Claude 모델은 OpenCode가 알 수 없으므로 `compatibility.cacheFormat: "anthropic"`을 지정합니다. 캐시 수명은 기본 제공자 기본값(Anthropic 5분)이고, `settings.cache.ttl`로 `"1h"`·`"24h"` 등을 요청할 수 있습니다. Anthropic은 1시간 쓰기 비용이 입력 단가의 2배, 5분이 1.25배입니다.

## 4. 핵심 사용법과 실전 워크플로우

<figure>
  <img src="/on-tech-blog/images/opencode/tui-hero-terminal-landscape.webp" alt="OpenCode TUI 실행 화면: 입력창에 현재 에이전트 Build와 모델이 표시되고 아래에 단축키 안내가 보이는 시작 화면" width="1280" height="800" loading="lazy" decoding="async" />
  <figcaption>OpenCode TUI 실행 화면 — 입력창 아래에서 현재 에이전트(<code>Build</code>)와 모델을 확인하고, <code>Shift+Tab</code>으로 에이전트를, <code>Ctrl+P</code>로 명령 팔레트를 엽니다. 출처: opencode.ai/terminal 공식 화면</figcaption>
</figure>

### 4.1 첫 세션: `/init`과 `AGENTS.md`

프로젝트 폴더에서 `opencode`를 켜고 `/init`을 실행하면 모델이 저장소를 살펴 <strong><code>AGENTS.md</code></strong>를 만들거나 갱신합니다. V2 문서의 TUI 페이지에는 `/init`이 따로 보이지 않지만, 현재 소스(`packages/core/src/plugin/command.ts`)에는 "guided AGENTS.md setup" 내장 명령으로 남아 있습니다. 프롬프트는 매니페스트·빌드/CI/린트 설정·기존 지침 파일(`AGENTS.md`, `CLAUDE.md`, `.cursor/rules/`, `.cursorrules`, `.github/copilot-instructions.md`)을 먼저 읽고, "에이전트가 도움 없이 놓쳤을 법한 것"만 짧게 적으라고 지시합니다.

`AGENTS.md`를 만드는 방법은 `/init` 말고도 문서화된 것들이 있습니다.

| 위치·방식 | 동작 |
| --- | --- |
| `~/.config/opencode/AGENTS.md` | 모든 프로젝트에 적용되는 전역 지침 |
| 작업 디렉터리에서 홈 디렉터리 방향으로 올라가며 찾는 `AGENTS.md` | 전역 다음에 <strong>가까운 파일부터</strong> 합쳐짐. 홈 밖 워크스페이스는 프로젝트 루트에서 멈춤 |
| `CLAUDE.md` 대체 | `AGENTS.md`가 없는 디렉터리에서 `CLAUDE.md`를 읽음. 전역 파일이 없으면 `~/.claude/CLAUDE.md`. 같은 디렉터리에 둘 다 있으면 `AGENTS.md`가 이김 |
| `opencode.jsonc`의 `"instructions": [...]` | 경로·글롭·`~/`·`http(s)` URL을 추가. `AGENTS.md` 뒤에 나열 순으로 로드 |
| 하위 폴더의 `AGENTS.md` | 에이전트가 그 영역을 읽거나 목록을 볼 때 그 시점에 로드(가까운 것부터, 중복 제거) |

로드 순서는 ① 에이전트·프로바이더 시스템 프롬프트 → ② Code Mode 도구 안내 → ③ MCP·참조·스킬 안내 → ④ 전역·프로젝트 `AGENTS.md`와 `instructions` → ⑤ 날짜·환경 컨텍스트 → ⑥ API로 전달된 세션 지침입니다. 합쳐질 뿐 서로 덮어쓰지 않습니다.

V2의 달라진 점도 있습니다. V1은 트리 전체에서 처음 만난 파일 이름 하나를 골랐지만, V2는 <strong>디렉터리마다</strong> `AGENTS.md`가 없으면 그 폴더의 `CLAUDE.md`를 씁니다. 또 세션이 실행 중일 때 전역·상위 `AGENTS.md`를 고치면 다음 모델 요청 전에 "지침 변경"으로 반영됩니다. 단, 아래쪽에 이미 로드된 하위 `AGENTS.md` 편집은 자동 감지되지 않습니다.

프로젝트 설정을 건너뛰려면 `OPENCODE_DISABLE_PROJECT_CONFIG=1`, 모든 `CLAUDE.md`를 건너뛰려면 `OPENCODE_DISABLE_CLAUDE_CODE_PROMPT=1`(`.claude` 스킬까지면 `OPENCODE_DISABLE_CLAUDE_CODE=1`)입니다. 백그라운드 서비스는 셸 환경을 상속하지 않으므로 이 환경 변수는 `opencode service set env …` 후 `opencode service restart`로 서비스에도 넣어야 합니다.

### 4.2 에이전트: Plan과 Build

V2는 "모드(mode)"라는 별도 개념 대신 <strong>에이전트</strong>로 통일하고, 각 에이전트에 `mode`(`primary`·`subagent`·`all`)를 지정합니다. 내장 에이전트는 네 개입니다.

| 에이전트 | 모드 | 하는 일 | 기본 권한 차이 |
| --- | --- | --- | --- |
| `build` | primary | 기본 코딩 에이전트. 수정·셸 실행 | 기본 정책. 질문 도구 허용 |
| `plan` | primary | 일반 프로젝트 파일을 수정하지 않고 탐색·계획 | 질문 허용. `~/.opencode/plan` 아래 계획 파일 외 편집 거부. 셸은 권한 규칙대로 |
| `general` | subagent | 조사·다단계 작업. 넓은 도구 접근 | 질문·서브에이전트 실행 거부 |
| `explore` | subagent | 코드·웹을 읽고 검색만. 수정 없음 | 셸·읽기·glob·grep·웹 도구·외부 디렉터리만 허용. `.env`는 질문 |

숨김 에이전트 `compaction`·`title`·`summary`가 유지보수용으로 돌고, V2에는 V1의 `scout`이 없습니다. 전환은 `/agents`, `Ctrl+X` 뒤 `A`, 또는 `Shift+Tab` 순환입니다. 커스텀 에이전트는 `.opencode/agents/<name>.md` 또는 `~/.config/opencode/agents/`에 둡니다. 파일 본문이 시스템 프롬프트가 됩니다.

```md
---
description: 변경 사항을 정확성과 회귀 관점에서 리뷰한다
mode: subagent
model: anthropic/claude-sonnet-5-5#high
permissions:
  - action: edit
    resource: "*"
    effect: deny
  - action: shell
    resource: "*"
    effect: deny
---

현재 변경 사항을 리뷰한다. 발견 사항은 심각도 순으로, 파일과 줄 번호를 붙여 나열한다.
```

- <strong>서브에이전트는 항상 백그라운드</strong>로 돌고 자체 자식 세션·새 컨텍스트를 씁니다. 부모는 자식이 유휴가 되면 결과를 받고, 이후 작업 라운드마다 다시 받습니다. 기본 중첩 깊이는 1단계입니다. 누가 어떤 서브에이전트를 띄울 수 있는지는 부모의 `subagent` 권한이 정합니다.
- 커스텀 서브에이전트는 <strong>부모 권한의 부분집합이 아니라 자기 권한</strong>을 씁니다. 부모보다 넓게 설정하면 실제로도 넓어집니다.
- `steps`는 모델 스텝 최대치를 정합니다. 마지막 스텝에서는 도구를 빼고 요약을 요구하며, 새 사용자 입력이 오면 다시 허용됩니다.
- `hidden: true`는 목록에서만 숨깁니다. 보안은 `permissions`로 겁니다.

### 4.3 TUI에서 매일 쓰는 것들

| 동작 | 방법 |
| --- | --- |
| 파일 첨부 | 프롬프트에 `@`를 치고 파일 검색·선택. 줄 범위는 `@src/auth.ts#20-45` |
| 셸 모드 | 빈 프롬프트에서 `!`로 시작 → `!git status`. 출력은 세션에 남음. `Esc`로 이탈 |
| 작업 중 개입 | 작업 중 `Enter`는 활성 세션에 빼앗아 지시(steer). `Ctrl+X` 뒤 `Enter`는 나중을 위해 대기(queue) |
| 줄바꿈 | `Shift+Enter`, `Ctrl+Enter`, `Alt+Enter`, `Ctrl+J` |
| 모델 고르기 | `/models`, `Ctrl+X` 뒤 `M`, 최근 모델 순환은 `F2` |
| 명령 목록 | `/` 또는 `Ctrl+P` 명령 팔레트 |
| 새 세션 | `/new` 또는 `Ctrl+X` 뒤 `N`. `/sessions`·`Ctrl+X L`로 돌아가기 |
| 최근 세션·프로젝트 | `Ctrl+O`. 프로젝트에서 `Right`→워크트리 목록, `Ctrl+N`→새 워크트리 |
| 탭 | 기본 활성. `Ctrl+Tab`·`Ctrl+Shift+Tab` 이동, `Ctrl+X W` 닫기, `Ctrl+Shift+T` 복원 |
| 곁가지 질문 | `/btw <질문>`. 세션 컨텍스트로 답하지만 대화에는 들어가지 않음. `C`로 복사 |
| 편집기로 프롬프트 편집 | `EDITOR`·`VISUAL` 지정 후 `/editor` 또는 `Ctrl+X E` |

리더 키 기본값은 `Ctrl+X`이고 `~/.config/opencode/cli.json`에서 바꿉니다. "디렉터리 하나 = 프로젝트"이고, 같은 Git 저장소의 워크트리들은 한 프로젝트로 묶입니다. TUI에는 탭·세션·워크트리 관리가 들어 있어, 작업 하나를 워크트리 하나로 격리하는 흐름이 자연스럽습니다.

### 4.4 되돌리기: `/undo`와 `/redo`

OpenCode의 스냅샷은 <strong>대화와 파일을 함께</strong> 되돌립니다.

```text
/undo    → 마지막 사용자 메시지와 그 뒤 작업을 되돌릴 준비(stage). 파일 복원, 프롬프트가 입력창으로 돌아옴
/redo    → 준비된 되돌리기를 취소하고 이전 대화·파일 복원
```

프롬프트를 고쳐 다시 보내면 되돌리기가 확정됩니다. 이전 메시지를 골라 "Revert"를 눌러 그 지점까지 되돌릴 수도 있습니다. 동작 방식과 한계를 알아 두면 사고를 줄입니다.

| 항목 | 내용 |
| --- | --- |
| 캡처 시점 | 모델 스텝마다 호출 직전과 성공·실패 기록 시점에 스냅샷을 시도. 스텝이 바꾼 경로를 메시지에 기록 |
| 대상 | 활성 디렉터리 안의 추적 파일 + 무시되지 않은 추적되지 않은 파일(파일당 2MiB까지) |
| 제외 | Git 무시 파일, 2MiB 초과 미추적 파일, 활성 디렉터리 밖, Git 메타데이터·프로세스·DB 등 부작용 |
| 요건 | 파일 스냅샷은 Git 저장소 필요. 밖이면 대화만 되돌림 |
| 저장 | 데이터 디렉터리 밑 별도 내부 Git 오브젝트 DB. 저장소의 커밋·브랜치·인덱스는 건드리지 않음 |
| 복원 범위 | 선택 지점 이후 도우미 스텝이 건드린 경로만. 그 스텝이 만든 새 파일은 삭제 |
| 한계 | 트랜잭션이나 백업이 아님. 셸이 바꾼 서비스·DB·네트워크·Git 상태는 되돌리지 못함. 현재 편집 내용을 덮어쓸 수 있음 |
| 끄기 | `"snapshots": false` (기존 스냅샷은 남고, 대화 되돌리기만 가능) |

중요한 작업은 커밋하거나 백업한 뒤 `/undo`를 쓰라고 문서도 권합니다.

### 4.5 명령과 스킬

<strong>명령</strong>은 프롬프트 템플릿을 슬래시 명령으로 묶는 기능입니다. `.opencode/commands/review.md`에 두면 `/review src/auth.ts`로 실행됩니다. 중첩 경로는 `/team/review`처럼 `/`가 들어간 이름이 됩니다. V1의 `command/`도 읽힙니다.

```md
---
description: 정확성 관점에서 코드 리뷰
agent: plan
model: anthropic/claude-sonnet-5-5#high
subagent: true
---
Review $ARGUMENTS. 버그를 먼저 보고한다.
```

- `$ARGUMENTS`는 전체 인자, `$1`·`$2`는 위치 인자(따옴표로 묶은 구는 하나로 처리). 가장 큰 번호의 자리표시자가 자기 인자와 그 뒤 전부를 먹습니다. 자리표시자가 없으면 빈 줄 뒤에 인자를 붙여 제출합니다.
- `` !`git diff --stat` ``처럼 `!`+백틱 블록은 제출 전에 셸 출력으로 치환됩니다. 단, 이 셸 블록은 <strong>에이전트 도구 권한 흐름 밖에서</strong> 실행되므로 신뢰하는 명령에만 쓰라고 문서가 경고합니다.
- 저장된 템플릿 안의 `@path`는 확장되지 않습니다. 파일을 붙이려면 명령을 부를 때 입력창에 첨부합니다.
- `subagent: true`는 백그라운드 자식 세션에서 실행하고 결과를 부모에 돌려줍니다. `false`는 현재 세션 강제, 생략하면 에이전트의 `mode`에 따릅니다. V2는 `subtask`가 `subagent`의 별칭으로 남아 있습니다.

<strong>스킬</strong>은 Agent Skills 형식(`SKILL.md`)을 따릅니다. OpenCode는 스킬을 항상 통째로 프롬프트에 넣지 않고, <strong>ID·이름·설명만 목록에 보여 주고</strong> 모델이 필요할 때 `skill` 도구로 본문을 불러오게 합니다. 사용자가 `@skill-id`로 직접 부를 수도 있습니다.

| 위치 | 비고 |
| --- | --- |
| `~/.config/opencode/skills`, `.opencode/skills` | 네이티브. `<id>/SKILL.md` 권장 |
| `~/.claude/skills`, `.claude/skills` | Claude Code 호환 |
| `~/.agents/skills`, `.agents/skills` | 호환 |
| `"skills": ["./team-skills", "https://example.com/skills/"]` | 추가 로컬 경로와 HTTP 카탈로그(`index.json` 필요) |

같은 ID가 여러 곳에 있으면 나중에 등록된 소스가 이깁니다(내장 → `.claude` → `.agents` → 전역 → 프로젝트 `.opencode` → 설정 `skills`). 스킬 권한은 `skill` 액션 + 스킬 ID로 겁니다. `metadata.opencode/autoinvoke: false`(또는 `disable-model-invocation: true`)는 모델 목록에는 안 보이되 직접 호출은 가능하게 둡니다.

### 4.6 MCP와 Code Mode

MCP 서버는 CLI로 추가하거나 설정으로 직접 적습니다.

```bash
opencode mcp add context7 --url https://mcp.context7.com/mcp        # 프로젝트 설정에 기록, 원격은 기본 OAuth
opencode mcp add everything --global -- npx -y @modelcontextprotocol/server-everything
opencode mcp add everything --env LOG_LEVEL=info -- npx -y @modelcontextprotocol/server-everything
opencode mcp list
```

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "everything": {
        "type": "local",
        "command": ["npx", "-y", "@modelcontextprotocol/server-everything"],
        "environment": { "MCP_API_KEY": "{env:MCP_API_KEY}" }
      },
      "sentry": {
        "type": "remote",
        "url": "https://mcp.sentry.dev/mcp"
      }
    }
  }
}
```

| 구분 | 핵심 |
| --- | --- |
| V2 구조 | 서버 이름은 `mcp.servers` 아래. V1처럼 `mcp` 바로 밑에 두지 않음 |
| 필드 | `type`(`local`·`remote`), 로컬은 `command`·`cwd`·`environment`, 원격은 `url`·`headers`·`oauth`(`false`면 비활성). 끄기는 `disabled: true` |
| 비밀 | `{env:NAME}` 치환만 지원. `$NAME` 같은 셸 표현은 JSON 문자열에서 확장되지 않음 |
| OAuth | 원격은 기본 활성. PKCE로 인증, 토큰 갱신. `/mcps`에서 서버를 골라 로그인. 자격 증명은 프로젝트 설정 밖에 저장 |
| 프로토콜 | `protocol`이 `auto`(기본)·`legacy`·`2026-07-28`. 무상태 2026-07-28 스펙까지 명시 가능 |
| 연결 공유 | `pool`: 로컬 기본 `false`, 원격 기본 `true`(디렉터리 간 연결 공유) |
| <strong>Code Mode</strong> | 기본 `true`. MCP 도구를 `execute` 도구 안의 JavaScript에서 `tools.<server>.<tool>()`로 불러 조합. 도구 정의를 매 요청 컨텍스트에 다 넣지 않아 컨텍스트 폭증을 줄임 |
| 직접 노출 | `codemode: false`로 그 서버 도구를 직접 노출. `execute`를 거부하면 Code Mode가 꺼지고 모든 도구가 직접 나열됨 |

Code Mode의 JavaScript는 파일 시스템·import·타이머가 없는 제한 환경이고 `fetch`와 카탈로그의 도구만 씁니다. 도구 호출 권한은 중첩된 도구마다 그대로 검사됩니다. MCP 도구는 권한에서 서버 이름과 도구 이름으로 매칭되고, 서버 이름의 하이픈은 유지됩니다(`mcp-atlassian_*`).

### 4.7 권한과 승인

V2의 권한은 순서 있는 규칙 목록입니다. 각 규칙은 `action`(도구/동작), `resource`(경로·명령·URL·질의·스킬 ID·에이전트 ID), `effect`(`allow`·`ask`·`deny`) 세 문자열입니다. <strong>마지막 일치 규칙이 이기므로</strong> 넓은 규칙을 먼저, 예외를 뒤에 둡니다. 일치하는 규칙이 없으면 `ask`입니다.

<figure>
  <img src="/on-tech-blog/images/opencode/permissions-diff-approval.webp" alt="코드 변경 diff와 함께 Permission required 안내와 Allow once, Always allow, Reject 선택지가 표시된 OpenCode 승인 화면" width="800" height="500" loading="lazy" decoding="async" />
  <figcaption>편집 diff와 실행 승인 화면 — 셸 명령 실행 전 <code>Permission required</code>와 함께 <code>Allow once</code>·<code>Always allow</code>·<code>Reject</code>를 고릅니다. 출처: opencode.ai/terminal 공식 화면</figcaption>
</figure>

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "permissions": [
    { "action": "shell", "resource": "*", "effect": "ask" },
    { "action": "shell", "resource": "git status *", "effect": "allow" },
    { "action": "shell", "resource": "git diff *", "effect": "allow" },
    { "action": "shell", "resource": "git push *", "effect": "deny" },
    { "action": "external_directory", "resource": "*", "effect": "ask" },
    { "action": "read", "resource": "*.env", "effect": "deny" }
  ]
}
```

| 동작 | 대상 |
| --- | --- |
| `read`, `edit` | 읽기, `edit`·`write`·`patch` 도구의 대상 경로 |
| `glob`, `grep` | 글롭 패턴, 정규식(<em>검색 경로가 아님</em>) |
| `shell` | 스캐너가 뽑은 명령 문자열. 복합 명령은 여러 개일 수 있음 |
| `subagent`, `skill` | 대상 에이전트 ID, 스킬 ID |
| `webfetch`, `websearch` | 요청 URL, 검색 질의 |
| `question`, `generate_image` | `*`, 이미지 모델 ID |
| `external_directory` | 프로젝트 밖 디렉터리 경계 |
| `execute` | Code Mode. 거부하면 도구 직접 노출로 전환 |

- <strong>기본 정책</strong>: 모든 에이전트가 `*/* allow`로 시작하고, `*.env`와 `*.env.*` 읽기만 `ask`, `*.env.example`은 `allow`입니다.
- <strong>V2의 큰 변화</strong>: V1은 프로젝트 밖 경로 접근 전에 물어봤지만 <strong>V2는 `external_directory`가 기본 허용</strong>입니다. V1처럼 묻게 하려면 위 예시처럼 `ask` 규칙을 직접 넣어야 합니다.
- <strong>액션 이름</strong>: V1의 `bash`·`task`·`write`·`patch`는 각각 `shell`·`subagent`·`edit`으로 통합됐습니다. `doom_loop`·`lsp`는 현재 V2 권한 액션이 아닙니다.
- <strong>여러 리소스</strong>: 패치처럼 여러 파일을 건드리면 하나라도 `deny`면 거부, 아니면 하나라도 `ask`면 질문, 아니면 허용입니다.
- <strong>승인 응답</strong>: `once`(이번만), `always`(도구가 제안한 패턴을 프로젝트 범위 `allow` 규칙으로 저장. 예: `shell: git status * → allow`), `reject`(요청과 그 세션의 다른 대기 요청 모두 거부).
- <strong>셸은 OS 샌드박스가 아닙니다.</strong> 문서는 "셸은 호스트 사용자의 파일 시스템·프로세스·네트워크 권한으로 실행된다. 명령 텍스트에서 디렉터리를 추론하는 것은 최선 노력이므로, 모든 위험한 명령을 알아보는 패턴보다 좁은 셸 허용 목록을 쓰라"고 적습니다. 스캐너는 Bash·Zsh·POSIX sh·PowerShell을 분석하지만 `eval`이나 문법이 깨진 명령은 분석하지 못합니다. `shell` 거부 규칙이 있고 명령을 분석할 수 없으면 스캐너 오류로 실행이 실패합니다.
- <strong>디렉터리 밖 접근</strong>: 활성 위치와 워크트리 밖 경로는 `external_directory`를 먼저 검사합니다. `~`·`$HOME`은 `read`·`edit`·`external_directory` 리소스에서 확장되지만 `shell` 리소스에서는 확장되지 않습니다.

### 4.8 비대화형 실행: `opencode run`과 CI

`opencode run`은 대화형 화면을 열지 않고 프롬프트 하나를 보내 결과를 출력합니다.

```bash
opencode run "Explain this repository"
opencode run --model anthropic/claude-sonnet-5-5 "Refactor parseToken"
opencode run --continue "Now handle the expired case"
opencode run --format json "List the TODO comments"
opencode run --file src/server.ts --file src/client.ts "Review these for bugs"
opencode run --agent build "Fix the failing test"
```

| 플래그 | 의미 |
| --- | --- |
| `--model` | 이 실행에서만 모델 지정 (`provider/model#variant`) |
| `--agent` | 사용할 에이전트 |
| `--continue`, `--session ses_…` | 직전 세션 이어가기, 특정 세션 이어가기 |
| `--file` | 파일 첨부(반복) |
| `--format json` | 줄 단위 JSON(NDJSON) 출력 |
| `--auto` | 명시적으로 거부하지 않은 권한을 자동 승인 |
| `--standalone` | 공유 서비스 대신 이 프로세스 전용 서버 사용. CI에서 API 키를 비밀로 넘길 때 권장 |
| `--archived` | 세션을 보관 상태로 만들어 세션 목록·받은편지함에 뜨지 않게 함 |

CI에서 리뷰 작업을 돌리는 공식 예시는 이런 모양입니다.

```yaml
name: OpenCode review
on: [pull_request]

jobs:
  review:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: npm install --global @opencode/cli
      - run: opencode run --standalone --model anthropic/claude-sonnet-5-5 "Review this repository for correctness and summarize any issues."
        env:
          ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}
```

`--auto`는 편리하지만 셸이 사용자 권한으로 도는 만큼 무인 환경에서는 `--standalone`과 함께 저장소·컨테이너 경계를 먼저 정해 두는 것이 안전합니다.

### 4.9 서버·웹·모바일·원격 접속

| 목적 | 명령·설정 |
| --- | --- |
| 공유 서버 확인 | `opencode service status` → `http://127.0.0.1:49374` (Windows 28894) |
| 브라우저·앱 연결 | `opencode pair`: 일회용 링크 1개 이상과 첫 링크 QR 출력. 5분 만료·1회 사용. 브라우저는 세션 쿠키로 로그인(쿠키 400일) |
| 다른 네트워크에서 연결 | `opencode pair --remote`: OpenTunnel 공개 릴레이로 노출. 처음 한 번 인터넷 노출 동의를 물음(비대화형은 `--yes`). 트래픽은 종단 간 암호화되고 서버 비밀번호 필요 |
| 같은 Wi-Fi의 휴대폰 | `opencode service set hostname 0.0.0.0` 한 번 → `opencode pair` |
| 독립 서버 | `opencode serve --hostname 0.0.0.0 --port 4096 [--cors https://app.example.com]` |
| 인증 | HTTP Basic. 사용자 이름은 항상 `opencode`, 비밀번호는 `OPENCODE_PASSWORD` 또는 서비스 설정 `opencode service set password …` |
| 클라이언트 연결 | `opencode --server http://127.0.0.1:4096` (비밀번호는 `OPENCODE_PASSWORD`) |
| 서버 설정 | `opencode service set hostname 0.0.0.0` · `set port 49374` · `set cors …` · `set env OPENCODE_LOG_LEVEL DEBUG` |
| 원격 CLI 호출 | `opencode api GET /api/session`, `opencode api session.list --param limit=10` |
| SSH 터널 | `ssh -L 49374:127.0.0.1:49374 my-server` 후 로컬에서 링크 열기 |
| 에디터 연동 | `opencode acp` (stdin/stdout ACP 서버) |
| 로그·진단 | `~/.local/share/opencode/log/opencode.log`, `opencode debug heap-dump`, `OTEL_EXPORTER_OTLP_ENDPOINT`로 OTLP 로그·트레이스 내보내기 |

원격·웹·모바일은 모두 "내 컴퓨터에서 도는 세션을 다른 화면에서 조종"하는 구조입니다. 모델 키는 서버 쪽에만 있고, 휴대폰 앱은 `--remote` 링크로 컴퓨터에 접속합니다.

### 4.10 알아 두면 좋은 설정들

| 기능 | 설정·동작 |
| --- | --- |
| <strong>컴팩션</strong> | 기본 자동. `compaction.auto: true`, 최근 약 15,000토큰(`keep.tokens`)을 요약 옆에 유지, `buffer` 기본 15%(최소 16k)만큼 창을 비워 둠. `background: true`면 미리 요약을 써 둠. 요약은 기본 세션 모델, `agents.compaction.model`로 변경 |
| <strong>포매터</strong> | 기본 꺼짐. `"formatter": true`로 내장 20여 종(gofmt, prettier, biome, ruff, rustfmt 등) 활성. `write`·`edit`·`patch` 뒤 실행. 입자 `command`는 인자 배열 |
| <strong>플러그인</strong> | `"plugins": ["pkg", "./plugins/local", {"package": "@acme/x", "options": {…}}]`. `.opencode/plugins/`의 `.ts`·`.js`·패키지 디렉터리 자동 발견. `opencode plugin add/list/check/update/remove` |
| <strong>세션 내보내기</strong> | `opencode session export ses_4f2a1c --sanitize` · `session import session.json` |
| <strong>통계</strong> | `opencode stats --days 7 --models --cost --json` |
| <strong>도구 출력 상한</strong> | `tool_output.max_lines`(기본 2000)·`max_bytes`(기본 51200) |
| <strong>파일 감시</strong> | `watcher.ignore: ["dist/**", "coverage/**"]` |
| <strong>이미지</strong> | `media.image`의 `auto_resize`·`max_width`·`max_height`·`max_base64_bytes` |
| <strong>쉘</strong> | `"shell": "/bin/zsh"` (셸 도구·터미널이 사용) |
| <strong>기업 정책</strong> | `policies` 배열(`provider.use`, `tool.use` 등), Console 워크스페이스 규칙이 약 1분 안에 클라이언트 정책으로 전달 |

## 5. 다른 코딩 에이전트와의 다각도 비교

비교 대상은 2026년 12월 18일 기준의 <strong>연산 코딩 에이전트 네 갈래</strong>입니다. Claude Code, Codex CLI, Gemini CLI(와 그 개인 사용자 후속인 Antigravity CLI)입니다. Codex CLI의 모델 15종 카탈로그와 단가는 2026-12-16 이 블로그의 다른 글에서 이미 다뤘으므로 여기서는 되풀이하지 않고 구조와 요금 모델을 비교합니다.

### 5.1 현재 버전과 배포 형태

| | OpenCode | Claude Code | Codex CLI | Gemini CLI |
| --- | --- | --- | --- | --- |
| 운영 | Anomaly | Anthropic | OpenAI | Google |
| 최신 버전(2026-12-18) | <strong>v2.6.4</strong> (12-18) | <strong>v2.1.352</strong> (12-17) | <strong>0.179.0</strong> (12-17) | <strong>v0.74.1</strong> (12-17) |
| 라이선스 | MIT | 비공개(저장소에 라이선스 없음) | Apache-2.0 | Apache-2.0 |
| 구현 | TypeScript(Bun·Effect) 서버 + Rust CLI·데스크톱 | TypeScript, 바이너리 배포 | Rust | TypeScript |
| GitHub 별(참고) | 약 234k | 약 160k | 약 139k | 약 110k |

### 5.2 아키텍처·인터페이스

| 축 | OpenCode | Claude Code | Codex CLI | Gemini CLI / Antigravity CLI |
| --- | --- | --- | --- | --- |
| 중심 구조 | <strong>공유 백그라운드 서버</strong> + 다중 클라이언트 | 로컬 CLI 엔진 + 클라우드 세션(웹·모바일) | 로컬 CLI 엔진 + Cloud | 로컬 CLI + 확장 |
| 터미널 | TUI·`mini`·`run` | CLI (`claude`, `-p`) | TUI·`codex exec` | TUI·비대화형 |
| 데스크톱 | macOS·Windows·Linux. Rust(Rune), 내장 브라우저·터미널·리뷰 플러그인 | macOS·Windows. Ubuntu/Debian 베타. diff 뷰어·예약 작업 | ChatGPT 데스크톱 앱의 Codex 모드 | Antigravity 앱(별도) |
| IDE | ACP 서버(`opencode acp`) | VS Code·JetBrains 공식 확장 | Codex IDE 확장 | Antigravity IDE·CLI |
| 웹 | 서버 내장 웹 UI (`opencode pair`) | claude.ai/code (Anthropic 관리 클라우드) | Codex web | Antigravity 웹 |
| 모바일 | iOS·Android 앱, 컴퓨터 세션을 조종 | Claude 앱에서 클라우드 세션 시작·모니터링, 로컬 세션 원격 제어 | ChatGPT 앱 | Antigravity |
| SDK | `@opencode/sdk`·`@opencode/client` (JS·Effect), 서버 HTTP API | Agent SDK (Python·TS), `claude -p --output-format json` | `codex exec` + JSONL | — |
| 세션 시작 | 터미널에서 시작 → 데스크톱·웹·휴대폰에서 이어서 | CLI·데스크톱·IDE는 같은 설정·`CLAUDE.md` 공유, 웹·모바일은 클라우드 세션 | CLI·IDE·Cloud가 계정·작업 단위로 연결 | 로컬 |

한 줄 요약: <strong>OpenCode만 "서버가 주인공"인 구조</strong>입니다. 나머지는 "CLI가 주인공이고 클라우드는 별도 세션"입니다. 같은 세션을 여러 화면에서 동시에 다루는 일이 잦다면 OpenCode의 구조가 맞습니다. 긴 작업을 오프라인일 때도 클라우드에서 돌리고 싶다면 Claude Code의 웹·모바일이나 Codex Cloud가 맞습니다.

### 5.3 모델·벤더 종속성과 요금 구조

| | OpenCode | Claude Code | Codex CLI | Gemini CLI |
| --- | --- | --- | --- | --- |
| 쓸 수 있는 모델 | models.dev 카탈로그 전체 + 라우터 + 로컬 (Ollama·LM Studio·vLLM) + 무료 로테이션 모델 + OpenCode Console/Go | <strong>Claude 모델만</strong>. Claude 구독, Anthropic Console API, Amazon Bedrock, Claude Platform on AWS, Google Cloud(Anthropic 관리·Google 관리), Microsoft Foundry, LLM 게이트웨이 | <strong>OpenAI 모델 중심</strong>. ChatGPT 로그인 또는 API 키. `--oss`로 Ollama·LM Studio(Responses API 필요) | Gemini. Code Assist Standard/Enterprise 라이선스, Code Assist for GitHub, 유료 Gemini API 키·Vertex |
| 구독 요금 | 무료(도구) + Go 월 $10 / Go Plus 월 $40 / Go Teams 멤버당 월 $20. Console은 종량제 | Claude Pro 월 $20(연간 결제 시 월 $17), Max 월 $100, Ultra 월 $200. <strong>Claude Code는 모든 유료 플랜에 포함</strong>, 채팅과 사용량 한도 공유 | ChatGPT 모든 플랜(Free·Go 포함)에 Codex 포함. Codex Cloud는 Free·Go 제외. API 키는 별도 청구 | 개인 무료·AI Pro/Ultra 경로는 <strong>2026-06-18에 Antigravity CLI로 이관</strong>. Gemini CLI는 조직용 Code Assist·유료 키 중심 |
| API/종량제 | Console 29종 모델 목록 단가 | Console API 키 | API 키(모델 단가표 별도, 12-16 글 참고) | Gemini API 키 |
| 로컬 모델 | 자동 탐색 3종 + 커스텀 호환 | 없음(클라우드 제공자 경유만) | `--oss`(Ollama·LM Studio) | 없음(자체 모델) |
| 무료 사용 | 기간 한정 무료 모델(로테이션), 로컬 모델 | 유료 플랜 필요 | Free 플랜에 포함 | 개인 무료 없음 → Antigravity |

핵심 차이는 <strong>"모델을 고르는 자유"와 "한 벤더의 완성도"의 맞바꿈</strong>입니다. OpenCode는 모델을 하루 안에도 갈아 낄 수 있지만, 모델별 도구 호출·캐시·추론 강도 차이를 설정으로 흡수해야 합니다. Claude Code와 Codex CLI는 자기 모델에 맞춰 프롬프트·도구·권한을 같이 조정하므로 기본 상태의 완성도가 높습니다. Gemini CLI는 개인 시장에서 한 발 물러났기 때문에, 2026년 12월 기준으로 "무료 Google 계정으로 쓰는 CLI"라는 예전 전제는 성립하지 않습니다.

### 5.4 규칙·컨텍스트·확장성

| | OpenCode | Claude Code | Codex CLI | Gemini CLI |
| --- | --- | --- | --- | --- |
| 지침 파일 | `AGENTS.md`(전역·상위·하위) + `CLAUDE.md` 대체 + `instructions` 배열 | `CLAUDE.md` + `AGENTS.md`를 대신 읽음 + 자동 메모리(`MEMORY.md` 200줄·25KB까지) + `.claude/rules/` | `AGENTS.md`·`AGENTS.override.md` (전역 `~/.codex`, 프로젝트 루트→현재 디렉터리, 기본 32KiB 상한) | `GEMINI.md`(전역·워크스페이스·하위 JIT) + `context.fileName`으로 `AGENTS.md` 추가 가능 |
| 프로젝트 안내 자동 생성 | `/init` | 예전부터 `/init` | 대화·`AGENTS.md` 편집 루프 | `/init` 계열 |
| 슬래시 명령 | `.opencode/commands/*.md` | 지원 | 지원 | 지원 |
| 스킬 | `SKILL.md`. `.claude/skills`·`.agents/skills` 호환, HTTP 카탈로그 | Agent Skills | 스킬 지원 | — (Antigravity는 훅·스킬·MCP 지원) |
| 훅·플러그인 | 플러그인 API + 80여 내장 플러그인, 핫 리로드, TUI·GUI 플러그인 | 훅(라이프사이클), 플러그인(스킬·에이전트·훅·MCP 묶음) | MCP 중심 | 확장(Extension) |
| 서브에이전트 | 내장 `general`·`explore` + 커스텀. 항상 백그라운드 | 서브에이전트(포크·비포크), 워크트리 격리 | 멀티 에이전트 도구, 워크트리 | Antigravity 서브에이전트(`/agents` 패널) |
| MCP | `mcp.servers`, OAuth, 2026-07-28 프로토콜, <strong>Code Mode 기본</strong> | `.mcp.json`·커넥터, 도구 검색 | MCP 서버·`/mcp login` | MCP |
| LSP | <strong>V2 미실행</strong>(설정만 보존) | 없음(Bash 도구·lint 명령 활용) | 없음 | 없음 |
| 지침·확장 휴대성 | `AGENTS.md`·`.claude` 스킬·`CLAUDE.md`를 읽음 | `AGENTS.md`를 읽음 | `AGENTS.md` 표준 | `AGENTS.md` 추가 설정 가능 |

확장성은 <strong>OpenCode와 Claude Code가 양강</strong>입니다. OpenCode는 플러그인을 기능 구현의 단위로 써서 API가 매일 검증되고, Claude Code는 훅·스킬·서브에이전트·플러그인 마켓이 성숙해 있습니다. Codex CLI는 MCP·스킬·멀티 에이전트·워크트리 쪽을 강화해 왔고, Gemini CLI는 확장 단위로 MCP 서버·명령·컨텍스트를 묶습니다. `AGENTS.md`는 세 도구(OpenCode·Claude Code·Codex)에서 그대로 읽히므로, 여러 도구를 병행할 때 <strong>공통 규칙은 `AGENTS.md` 하나로 두고</strong> 도구별 고유 기능만 각자 설정에 두는 것이 관리하기 쉽습니다.

### 5.5 권한·보안·샌드박스

이 축이 네 도구의 성격 차이를 가장 크게 가릅니다.

| | OpenCode | Claude Code | Codex CLI | Gemini CLI |
| --- | --- | --- | --- | --- |
| 승인 모델 | 순서 있는 `permissions` 규칙(`allow`·`ask`·`deny`, 마지막 일치) + 실행 중 승인(`once`·`always`·`reject`) | 권한 모드 + 규칙. 기본 시작 모드가 v2.1.283부터 <strong><code>auto</code></strong>(분류 모델이 배경에서 검토) | <strong>샌드박스 모드 + 승인 정책</strong> 2층. `Auto` 프리셋 = `workspace-write` + `on-request`. 별도 검토자 <strong>auto-review</strong> | 승인 모드. `--sandbox`는 별도 |
| 모드 종류 | 에이전트별 권한 규칙. 보안 모드 개념 없음 | `default`(manual)·`acceptEdits`·`plan`·`auto`·`dontAsk`·`bypassPermissions` | 샌드박스 `read-only`·`workspace-write`·`danger-full-access`, 승인 `on-request`·`never`(`untrusted` 폐기) | 승인 모드, `--yolo`는 샌드박스 자동 활성 |
| OS 샌드박스 | <strong>없음</strong>. 셸이 사용자 권한으로 실행. 명령 스캐너로 분석·차단 | Bash 샌드박스(켜야 함, macOS·Linux·WSL2). 기본은 쓰기 범위 제한 + 네트워크 질문. 단, 문서는 "보안 경계가 아니며 컨테이너·VM을 권장" | <strong>OS 네이티브 샌드박스가 기본</strong>: macOS Seatbelt, Linux 샌드박스(WSL2 포함), Windows 네이티브 샌드박스. 기본 네트워크 차단·작업공간 쓰기 제한 | 기본 꺼짐. Docker·Podman·LXC·Windows 네이티브, macOS Seatbelt. `--sandbox` 또는 `GEMINI_SANDBOX` |
| 프로젝트 밖 접근 | `external_directory` <strong>기본 허용</strong>. `ask`·`deny` 규칙을 직접 넣어야 함 | 작업 디렉터리 기준 규칙. `--add-dir` 등으로 확장 | `workspace-write` 밖 수정·네트워크는 승인 필요 | 샌드박스 허용 경로 설정 |
| 무인 실행 | `opencode run --auto --standalone` | `claude -p --permission-mode dontAsk --allowedTools …`, 완전 무인은 컨테이너+`--dangerously-skip-permissions` | `codex exec` + `--sandbox workspace-write`. `--yolo`는 전용 VM에서만 | 비대화형 실행, `--yolo` |
| 관리자 강제 | `policies`, 시스템 설정, MDM plist·레지스트리, Console 워크스페이스 규칙 | 관리 설정 파일, Enterprise 정책 | 관리 정책·MDM | 시스템 설정 파일 |

정리하면 <strong>Codex CLI가 "기본값이 가장 보수적</strong>(OS 샌드박스가 켜져 있고 경계 밖은 승인)"이고, <strong>Claude Code는 "기본은 편하지만 샌드박스는 선택"</strong>, <strong>OpenCode는 "규칙으로 정교하게 제어하지만 격리는 직접 마련"</strong>, Gemini CLI는 샌드박스가 기본 꺼짐입니다. OpenCode로 완전 자동화를 돌릴 거라면 `external_directory`를 `ask` 또는 `deny`로 닫고, 셸 허용 목록을 좁히고, 가능하면 컨테이너나 별도 계정에서 도는 것이 안전합니다. Claude Code의 `bypassPermissions`와 Codex의 `--yolo`도 컨테이너·VM 밖에서는 쓰지 말라고 문서가 명시합니다.

### 5.6 무엇을 고를지: 상황별 선택 기준

| 상황·개발자 | 추천 | 이유 |
| --- | --- | --- |
| 여러 모델을 비교·교체하며 쓰는 개인 개발자 | <strong>OpenCode</strong> | BYOK·로컬·무료 모델·Go를 한 UI에서. 모델 참조만 바꾸면 됨 |
| 로컬 모델로 민감한 코드를 다루는 팀 | <strong>OpenCode</strong> | Ollama·LM Studio·vLLM 자동 탐색 + 커스텀 호환 + 에이전트별 모델 |
| 수년간 Claude 구독을 쓰는 개발자·팀 | <strong>Claude Code</strong> | 구독에 포함, 채팅과 같은 한도. 스킬·훅·서브에이전트·Agent SDK의 완성도 |
| OS 수준 격리를 기본값으로 원하는 보안 민감 팀 | <strong>Codex CLI</strong> | Seatbelt·Linux·Windows 샌드박스가 기본. 승인 정책·auto-review |
| ChatGPT Plus·Free 사용자 | <strong>Codex CLI</strong> | 추가 결제 없이 Codex 포함(Cloud는 Free·Go 제외) |
| Google Cloud Code Assist Standard/Enterprise 조직 | <strong>Gemini CLI</strong> | 라이선스·프로젝트 연동. Gemini 4 계열은 Antigravity가 우선 |
| Google 계정 무료/Pro/Ultra 개인 | <strong>Antigravity CLI</strong> | 2026-06-18 이후 Gemini CLI가 아닌 Antigravity CLI로 안내 |
| 터미널에서 시작해 다른 기기로 이어서 조종 | <strong>OpenCode</strong> | 서버–클라이언트 구조, `pair --remote`, 모바일 앱 |
| CI·스크립트에서 에이전트 실행 | 셋 다 가능 | OpenCode `run --format json`, Claude `-p`, Codex `exec --json` |
| 대형 모노레포에서 하위 지침을 디렉터리별로 | <strong>OpenCode</strong>·<strong>Codex</strong> | `AGENTS.md` 디렉터리별·상향 탐색 |

### 5.7 섞어 쓸 때의 실무 팁

- <strong>규칙은 `AGENTS.md`에 한 벌</strong>. OpenCode·Claude Code(AGENTS.md 대체 읽기)·Codex CLI가 모두 읽습니다. Claude Code 전용 규칙은 `CLAUDE.md`, Gemini CLI 전용은 `GEMINI.md`에 분리합니다.
- <strong>OpenCode에서 Claude 구독 쓰기</strong>. `/connect`의 Claude Agent는 로컬 Claude Code 로그인을 재사용합니다. OpenCode를 선호하지만 Claude 구독 사용량을 쓰고 싶을 때 선택지입니다.
- <strong>스킬은 상호 호환</strong>. OpenCode는 `.claude/skills`, `.agents/skills`를 그대로 읽습니다. Claude Code와 OpenCode를 같이 쓰면 스킬을 두 번 만들 필요가 없습니다.
- <strong>OpenCode Console의 Harness 메뉴</strong>. Console은 OpenCode 모델을 Claude Code, Codex, Hermes, OpenClaw, Pi 같은 다른 하네스에서 쓰는 경로도 제공합니다. Go 구독도 이들 클라이언트에서 검증돼 있습니다(세션 ID·사용자 에이전트 요구).
- <strong>요금은 하나로 모으지 말고 출처를 구분</strong>. OpenAI API 키 결제, ChatGPT Plus 사용량, Claude 구독 한도, OpenCode Console 잔액은 서로 다릅니다. 월 비용을 따질 때 "도구 비용"과 "모델 비용"을 나눠 보세요.

## 6. 도입 전 체크리스트와 함정

1. <strong>V1과 V2를 혼동하지 않았는가</strong>. npm `opencode-ai`는 V1, `@opencode/cli`는 V2입니다. 설치 후 `opencode --version`이 `2.x`인지 확인하세요. V1 플러그인과 V1 서버 API 연동은 V2에서 동작하지 않습니다.
2. <strong>Windows에서 PowerShell에 curl 설치 명령을 그대로 붙이지 않았는가</strong>. zip·npm·Git Bash·WSL·데스크톱 설치 파일 중 하나를 쓰세요. zip 설치라면 업그레이드에 Git Bash가 필요합니다.
3. <strong>LSP 진단을 기대하고 있지 않은가</strong>. V2는 언어 서버를 돌리지 않습니다. `AGENTS.md`에 `lint`·`typecheck`·테스트 명령을 적어 에이전트가 직접 실행하게 하세요.
4. <strong>세션 공유를 전제로 한 워크플로우인가</strong>. `/share`는 없습니다. `opencode session export <id> --sanitize`로 내보내되, 원문에는 파일 내용과 도구 출력이 들어 있으니 보내기 전에 검토하세요.
5. <strong>프로젝트 밖 접근이 기본 허용</strong>. V1에서 올라왔다면 `{ "action": "external_directory", "resource": "*", "effect": "ask" }`를 넣어야 예전처럼 물어봅니다.
6. <strong>셸은 샌드박스가 아니다</strong>. 좁은 `shell` 허용 목록, `.env` 거부, 필요하면 컨테이너·VM·별도 계정을 조합하세요. 무인 실행에서 `--auto`는 특히 주의합니다.
7. <strong>비밀을 설정 파일에 넣지 않았는가</strong>. `{env:NAME}` 치환과 `opencode auth`를 쓰고, `auth export` 파일과 스냅샷은 민감 데이터로 취급하세요. 스냅샷 저장소에는 파일 내용이 들어가고, 대화 되돌리기는 기록을 지우는 것이 아닙니다(보안 삭제 아님).
8. <strong>스냅샷을 백업으로 믿지 않았는가</strong>. Git 저장소 안에서만 파일 복원이 되고, 무시된 파일·2MiB 초과 미추적 파일·셸 부작용은 복원되지 않습니다. 중요 작업은 커밋 후 `/undo`.
9. <strong>프로젝트 설정과 지침 파일을 신뢰하는가</strong>. `opencode.jsonc`·`AGENTS.md`·명령의 셸 블록은 저장소와 함께 오는 코드입니다. 명령의 `` !`…` `` 블록은 도구 권한 흐름 밖에서 실행됩니다.
10. <strong>업데이트 정책을 정했는가</strong>. 기본 `update: "notify"`. 자동 설치는 실행 중 서버를 재시작하지 않으므로 필요할 때 `opencode service restart`. 급격한 변경을 싫어하면 `"disable"` 후 수동 업그레이드가 낫습니다.
11. <strong>무료 모델 한도를 이해했는가</strong>. 무료 모델은 기간 한정·로테이션이고, 일부는 지역 제한·데이터 보존·학습 사용 조건이 다릅니다. 학습에 쓰이면 안 되는 코드라면 설정에서 차단하거나 로컬·유료 경로를 쓰세요.
12. <strong>Docker에서 데이터 볼륨을 붙였는가</strong>. `/root/.local/share/opencode`와 `/root/.config/opencode`를 마운트하지 않으면 컨테이너를 지울 때 세션과 설정이 사라집니다.

## 정리

OpenCode V2의 정체는 <strong>"모델을 고를 자유가 있는 오픈소스 코딩 에이전트"</strong>라기보다, <strong>"하나의 로컬 서비스를 여러 화면과 스크립트가 공유하는 에이전트 플랫폼"</strong>에 가깝습니다. 터미널에서 켜고 데스크톱·웹·휴대폰에서 이어서 조종하고, `opencode run`으로 CI에 넣고, `@opencode/sdk`로 내 앱에 심는 것이 모두 같은 서버 위에서 동작합니다. 모델은 `provider/model#variant` 참조 하나로 바꾸며, Claude 구독이든 ChatGPT 로그인이든 Ollama의 로컬 모델이든 같은 에이전트에 꽂힙니다.

대신 V2 문서가 분명히 말하는 두 가지 한계를 잊으면 안 됩니다. <strong>언어 서버(LSP)는 아직 돌지 않고</strong>, <strong>세션 공유 서비스는 종료됐으며</strong>, <strong>셸 격리는 OS 샌드박스가 아니라 권한 규칙의 몫</strong>입니다. 이 세 가지를 `AGENTS.md`의 lint/typecheck 명령, `session export`, 좁은 `shell` 허용 목록으로 메우면, OpenCode는 모델 시장이 아무리 빠르게 바뀌어도 도구를 다시 배우지 않아도 되는 선택지가 됩니다. 반대로 Claude 모델의 완성도나 Codex의 기본 샌드박스가 더 중요하면 그쪽이 여전히 정답입니다. 중요한 건 "무엇이 최고인가"가 아니라 <strong>모델 선택·격리·요금은 어디에 두고, 무엇을 도구에 맡길 것인가</strong>를 정하는 일입니다.

### 참고한 자료

- OpenCode V2 문서 (Intro, Config, Models, Providers, Agents, Commands, Skills, Instructions, Tools, MCP servers, Permissions, Snapshots, Compaction, Formatters, Plugins, CLI, TUI, CLI commands, Web, Troubleshooting, Migrate from V1, Console, Enterprise): https://opencode.ai/docs/
- OpenCode Docs 색인 (llms.txt): https://opencode.ai/docs/llms.txt
- OpenCode Desktop: https://opencode.ai/desktop
- OpenCode Terminal: https://opencode.ai/terminal
- OpenCode Mobile: https://opencode.ai/mobile
- OpenCode Console, Models, Go: https://opencode.ai/console · https://opencode.ai/console/models · https://opencode.ai/console/go
- Anomaly, OpenCode 2.0 (2026-10-12): https://anoma.ly/notes/opencode-2-0/
- Anomaly, OpenCode Reloaded (2026-09-21): https://anoma.ly/notes/opencode-reloaded/
- anomalyco/opencode 저장소·릴리스·변경 로그 (v2.6.0, v2.6.4): https://github.com/anomalyco/opencode · https://github.com/anomalyco/opencode/blob/dev/CHANGELOG.md
- V2 LSP 미실행 관련 이슈 #38528: https://github.com/anomalyco/opencode/issues/38528
- 세션 공유 종료 PR #55716: https://github.com/anomalyco/opencode/pull/55716
- V2 내장 `/init` 소스: https://github.com/anomalyco/opencode/blob/dev/packages/core/src/plugin/command.ts
- Windows 설치 관련 이슈 #63352, #70402: https://github.com/anomalyco/opencode/issues/63352 · https://github.com/anomalyco/opencode/issues/70402
- 옛 Go 프로젝트 opencode-ai/opencode (보관, Crush로 계속): https://github.com/opencode-ai/opencode
- The New Stack, "OpenCode 2.0 puts its terminal, desktop, and web apps on one shared service" (2026-10-12): https://thenewstack.io/opencode-2-shared-service/
- Ollama 통합 문서 (OpenCode): https://docs.ollama.com/integrations/opencode
- Claude Code Docs (Overview, Plans & pricing, Permission modes, Sandboxing, Memory, Platforms, Feature availability, Agent SDK, Third-party integrations): https://code.claude.com/docs/en/overview · https://claude.com/pricing
- Codex 문서 (CLI, Sandbox, Agent approvals & security, AGENTS.md, Using Codex with your ChatGPT plan): https://learn.chatgpt.com/docs/sandboxing · https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan
- openai/codex 저장소 (rust-v0.179.0): https://github.com/openai/codex/releases/tag/rust-v0.179.0
- Gemini CLI 저장소·문서 (v0.74.1, 상태 안내, 설정): https://github.com/google-gemini/gemini-cli · https://geminicli.com/docs/
- Google Antigravity CLI: https://antigravity.google/product/antigravity-cli
