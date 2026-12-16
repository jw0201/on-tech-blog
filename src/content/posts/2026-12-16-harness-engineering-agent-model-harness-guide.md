---
title: "하네스 엔지니어링: 2026년 12월 기준 정립 현황과 다섯 구성 요소, 실무 적용 기준"
description: "Agent = Model + Harness라는 식이 업계 공용어가 된 2026년 12월 현재, OpenAI·Martin Fowler(Thoughtworks)·Google·AWS·Anthropic의 1차 문서를 직접 대조해 하네스 엔지니어링이 프롬프트·컨텍스트 엔지니어링과 어떻게 다르고 무엇이 표준으로 굳었고 무엇이 아직 아닌지 정리합니다. 컨텍스트/규칙 계층, 도구·권한 경계, 격리된 실행 환경, Feedforward·Feedback 제어 루프, Behavioral Eval·관측성·예산이라는 다섯 축의 최소 구현과 성숙 구현, 효과가 확인된 수치와 그 한계, 가벼운 규칙만으로 충분한 경우와 본격 하네스가 필요한 경우의 판단 기준, 안티패턴 8가지까지 다룹니다."
pubDate: 2026-12-16
tags: ["Harness Engineering", "AI Agent", "컨텍스트 엔지니어링", "AGENTS.md", "Agent Skills", "Behavioral Eval"]
draft: false
---

2026년 초까지만 해도 에이전트 논의에서 "하네스(harness)"는 낯선 비유였습니다. 말에게 채우는 마구라는 뜻이 전부였고, 에이전트 논의는 대부분 모델 성능과 프롬프트 문구에서 끝났습니다. 1년이 지난 지금은 사정이 다릅니다. 2026년 2월 OpenAI가 자사 엔지니어링 블로그에 <strong>Harness engineering</strong>이라는 제목을 걸었고, 4월에는 Thoughtworks의 버지타 뵈켈러가 martinfowler.com에 개념 정리를 올렸고, 9월에는 Google이 하네스 평가론을, 12월 15일에는 AWS가 프로덕션 하네스 3부작을 마무리했습니다. 같은 날 전자신문의 ICT 시사용어 코너에 "하네스 엔지니어링"이 실렸습니다.

용어가 대중화됐다는 것과 개념이 정리됐다는 것은 다른 문제입니다. 이 글은 2026년 12월 16일 현재 공개된 1차 문서를 직접 열어, 하네스 엔지니어링이 어디까지 표준이 되었고 어디부터는 아직 관행인지 구분합니다. 그리고 팀에서 실제로 무엇부터 만들어야 하는지를 다섯 구성 요소와 판단 기준으로 정리합니다.

## 한눈에 정리

- <strong>정의는 이미 수렴했습니다.</strong> `Agent = Model + Harness`, 그리고 "모델이 아니면 전부 하네스"라는 한 줄이 LangChain(2026-03), OpenAI(2026-02), AWS(2026-12)에서 사실상 같은 문장으로 반복됩니다.
- <strong>표준화된 것은 부품이고, 표준화되지 않은 것은 총합입니다.</strong> `AGENTS.md`, Agent Skills, MCP, A2A, OpenSandbox 같은 부품은 2025년 12월부터 Linux Foundation 산하 AAIF로 모였습니다. 반면 "하네스 전체를 어떻게 설계하고 어떻게 측정하는가"에 대한 규격은 아직 없습니다.
- <strong>하네스 엔지니어링은 컨텍스트 엔지니어링의 상위 개념이 아니라 확장입니다.</strong> 뵈켈러는 "컨텍스트 엔지니어링이 가이드와 센서를 에이전트에게 보이게 하는 수단이고, 코딩 에이전트용 사용자 하네스를 만드는 일은 그 특수한 형태"라고 정리합니다. 정보를 넣는 일에서, 결과를 검증하고 교정하는 장치까지 설계 범위가 넓어진 것입니다.
- <strong>실무에서 갈리는 지점은 하나입니다.</strong> "이 규칙이 반드시 참이어야 하는가, 아니면 대체로 참이면 되는가." 반드시 참이어야 하는 것은 프롬프트가 아니라 훅·권한·테스트로 강제합니다.
- <strong>효과는 측정됐지만 조건부입니다.</strong> LangChain은 모델을 고정하고 하네스만 바꿔 Terminal-Bench 2.0 점수를 52.8%에서 66.5%로 올렸습니다. 반대로 같은 모델·같은 과제에서도 하네스에 따라 과제당 토큰 비용이 약 3배 벌어졌다는 2026년 12월 프리프린트도 있습니다. 하네스는 공짜 성능이 아니라 <strong>비용을 지불하고 신뢰를 사는 거래</strong>입니다.
- <strong>가벼운 규칙만으로 충분한 구간이 넓습니다.</strong> 2026년 12월 한 국내 실무자의 45회 비교 실험에서는 `CLAUDE.md`에 개발 규칙만 적은 구성이 기존 대형 하네스와 거의 같은 품질을 냈습니다. 본격 하네스는 실패가 조용히 지나가면 안 되는 조건이 있을 때 투자합니다.
- <strong>가장 흔한 실패는 하네스 부재가 아니라 하네스 비대입니다.</strong> 하나의 거대한 `AGENTS.md`, 결정적 검증 없는 LLM 판사 의존, 단일 평가 실행으로 PR 차단이 대표적입니다.

## 1. Agent = Model + Harness: 용어의 출처와 경계

정의는 짧습니다. 모델은 토큰을 넣으면 토큰이 나오는 부분이고, 그 밖의 모든 것 — 시스템 프롬프트, 도구, 스킬, MCP 서버, 샌드박스, 서브에이전트 오케스트레이션, 훅, 컨텍스트 압축, 트레이스, 예산 상한, 승인 게이트 — 이 하네스입니다.

LangChain의 비벡 트리베디는 2026년 3월 10일 글에서 이렇게 씁니다. "날것의 모델은 에이전트가 아니다. 하네스가 상태, 도구 실행, 피드백 루프, 강제 가능한 제약을 주는 순간 에이전트가 된다." 이 글의 식 `Agent = Model + Harness`와 "모델이 아니면 전부 하네스"라는 문장이 이후 여러 곳에서 인용됩니다.

출처 표기는 조금 엇갈립니다. Google Cloud는 2026년 9월 25일 Agent Factory 팟캐스트 회고에서 OpenAI에서 Google Cloud로 옮긴 라이언 로포폴로를 "agent harness라는 용어를 만든 사람"으로 소개합니다. 반면 애디 오스마니는 저서와 블로그에서 식 자체를 트리베디의 것으로 적습니다. 어느 한 사람이 특허를 가진 용어라기보다, 2026년 상반기에 여러 곳에서 동시에 같은 정리가 나왔다고 보는 편이 정확합니다. 실무적으로 중요한 것은 출처가 아니라 경계입니다.

| 구분 | 모델이 하는 일 | 하네스가 하는 일 |
| --- | --- | --- |
| 추론 | 요구 해석, 계획, 코드 생성, 요약 | 계획을 강제할지, 중간에 멈춰 승인받을지 결정 |
| 상태 | 대화 한 창 안의 문맥만 | 세션 간 기억, 파일 외부화, 진행 로그, 재시작 복구 |
| 행동 | 텍스트 출력 | 도구 호출 실행, 파일 쓰기, 네트워크 접근, 권한 집행 |
| 검증 | 자기 보고 | 결정적 린터·타입체커·테스트, 독립 평가 에이전트 |
| 통제 | 없음 | 훅, 예산 상한, 파괴적 명령 차단, 샌드박스 격리 |
| 관측 | 없음 | 트레이스, 토큰·지연·비용 계량, 실패 원인 귀속 |

AWS의 스테이시 체루토는 2026년 12월 4일 Builder Center 글에서 프레임워크와 하네스를 이렇게 갈라 놓습니다. "프레임워크는 무엇으로 만드는가이고, 하네스는 에이전트가 무엇 안에서 동작하는가이다." 둘은 경쟁 관계가 아니고, 프레임워크를 골랐다는 사실이 하네스를 설계했다는 뜻은 아니라는 지적입니다. 이 구분이 실무에서 유용한 이유는, 프레임워크 선택을 "1주차에 끝낸 체크박스"로 착각하는 순간 나머지가 비기 때문입니다.

## 2. 프롬프트 → 컨텍스트 → 하네스: 무엇이 확장됐고, 경계는 어디인가

세 용어는 흔히 진화 단계처럼 나열되지만, 실제로는 질문이 달라진 것입니다.

| 단계 | 중심 질문 | 다루는 대상 | 한계 |
| --- | --- | --- | --- |
| 프롬프트 엔지니어링 | 모델에게 무엇이라고 말할 것인가 | 지시 문구, 예시, 출력 형식 | 모델이 지시를 어겨도 막을 방법이 없음 |
| 컨텍스트 엔지니어링 | 무엇을 언제 얼마나 보여 줄 것인가 | 검색, 파일 외부화, 압축, 스킬 온디맨드 로딩, 서브에이전트 분리 | 좋은 입력을 줘도 결과의 참·거짓을 판정하지는 못함 |
| 하네스 엔지니어링 | 어떤 환경에서 일하게 하고, 무엇으로 검증하고, 무엇을 허용할 것인가 | 규칙 계층, 도구·권한, 샌드박스, 피드백 루프, 평가·관측·예산 | 모델 자체의 능력을 올려 주지는 않음. 요구사항이 모호하면 검증 대상도 없음 |

컨텍스트 엔지니어링이라는 말은 2025년 중반 개발자 커뮤니티에서 퍼졌고, Anthropic이 2025년 9월 "Effective context engineering for AI agents"로 정리하면서 문서 수준의 공통 어휘가 됐습니다. 이 글에서 인용하는 "컨텍스트 창의 토큰이 늘수록 모델이 그 안의 정보를 정확히 되살리는 능력은 떨어진다(context rot)"는 문장도 여기서 나옵니다. AWS는 2026년 11월 4일 이 개념을 아키텍처·프롬프트·도구·검증의 네 층으로 재정리했습니다.

하네스 엔지니어링은 그 위에 판정과 통제를 얹습니다. 뵈켈러의 정리가 가장 명확합니다.

> Context engineering provides us with the means to make guides and sensors available to the agent. Engineering a user harness for a coding agent is a specific form of context engineering.
> — Birgitta Böckeler, "Harness engineering for coding agent users", 2026-04-02

그는 여기에 중요한 단서를 붙입니다. 하네스는 사람 개발자가 암묵적으로 가져오는 것 — 관례, 복잡도에 대한 통증 기억, "우리는 여기서 그렇게 안 한다"는 감각, 조직 맥락 — 을 외부화하려는 시도이고, 그 외부화는 끝까지 갈 수 없다는 것입니다. 그래서 좋은 하네스의 목표는 사람의 개입을 없애는 것이 아니라 <strong>개입이 가장 중요한 지점으로 사람을 밀어 넣는 것</strong>이어야 합니다.

경계는 두 가지입니다. 첫째, 하네스는 모델 능력을 대체하지 않습니다. 뵈켈러는 유지보수성 축에서는 결정적 센서가 구조적 문제를 안정적으로 잡지만, 오진·과잉 엔지니어링·지시 오해 같은 고영향 문제는 어떤 센서도 안정적으로 잡지 못한다고 적습니다. 둘째, <strong>사람이 "무엇이 옳은지"를 명시하지 않았다면 정확성은 어떤 센서의 책임 범위 밖</strong>입니다. 하네스를 아무리 잘 만들어도 애매한 스펙에서 나온 "그럴듯한 오답"은 걸러지지 않습니다.

## 3. 2026년 12월 기준, 무엇이 정립됐나

### 3.1 연표로 보는 정착 과정

아래는 이 글에서 직접 확인한 문서만 시간순으로 모은 것입니다.

| 시점 | 문서 | 이 문서가 남긴 것 |
| --- | --- | --- |
| 2025-11-26 | Anthropic, "Effective harnesses for long-running agents" | 초기화 에이전트 + 코딩 에이전트, 진행 로그와 git 이력으로 세션 간 상태 이어 붙이기 |
| 2025-12-09 | Linux Foundation, AAIF 출범 | MCP·goose·`AGENTS.md`를 중립 거버넌스로. 창립 49개 멤버, Platinum에 AWS·Anthropic·Google·Microsoft·OpenAI 등 |
| 2025-12-18 | Anthropic, Agent Skills 오픈 표준 공개 | `SKILL.md` 폴더 규격과 점진적 공개(메타데이터 → 본문 → 참조 파일) |
| 2026-02-04 | OpenAI, "Unlocking the Codex harness" | 하네스를 제품 아키텍처 경계로 설명(App Server, JSON-RPC) |
| 2026-02-11 | OpenAI, "Harness engineering: leveraging Codex in an agent-first world" | 수동 코드 0줄 실험. 저장소 지식 체계, 기계적 아키텍처 강제, 에이전트 간 리뷰 루프 |
| 2026-02-17 | LangChain, "Improving Deep Agents with harness engineering" | 모델 고정·하네스만 변경으로 Terminal-Bench 2.0 52.8% → 66.5% |
| 2026-03-10 | LangChain, "The Anatomy of an Agent Harness" | `Agent = Model + Harness` 정의와 부품 분해 |
| 2026-04-02 | martinfowler.com, "Harness engineering for coding agent users" | Guides/Sensors, Computational/Inferential, 스티어링 루프, 하네스 가능성 |
| 2026-06 | Amazon Bedrock 에이전트 하네스 정식 출시 | 하네스를 관리형 서비스로 제공(모델·도구·스킬·지시 설정) |
| 2026-09-09 | Google Developers Blog, "The Anatomy of Harness Engineering" | Behavioral evaluation을 하네스 개선의 단위로 제시 |
| 2026-10-22 | AAIF, Agent Skills 등 4개 프로젝트 추가 | 10개 프로젝트. Agent Skills·Open Responses·OpenEnv·OpenSandbox |
| 2026-11-07 | Google Codelab, "Practical Harness Engineering with Google Antigravity" | 하네스를 "모델 주변의 결정적 접착 코드"로 규정, 실습 절차 |
| 2026-12-04 | AWS Builder Center, "Your agent doesn't need a framework. It needs a harness." | 7계층 구분(루프·훅·스킬·스티어링·세션·호스팅·평가) |
| 2026-12-15 | AWS ML Blog, "Harness engineering in practice" | 운영 환경 설계를 하네스의 일부로 포함(격리·스토리지·계층 보안) |
| 2026-12-15 | 전자신문 ICT 시사용어 | 국내 IT 전문지 시사용어 코너까지 용어 진입 |

### 3.2 표준이 된 부품

부품 수준에서는 2026년 12월 현재 사실상의 표준이 있습니다. 핵심은 이들이 모두 AAIF로 모였다는 점입니다.

| 표준 | 담당하는 하네스 계층 | 현재 상태(2026-12) |
| --- | --- | --- |
| `AGENTS.md` | 규칙·컨텍스트 진입점 | OpenAI가 2025년 8월 공개, AAIF 창립 프로젝트. 2025년 12월 기준 6만 개 이상 오픈소스 프로젝트가 채택 |
| Agent Skills | 절차 지식의 온디맨드 로딩 | 2025년 10월 출시, 12월 18일 오픈 표준, 2026년 10월 22일 AAIF 기증. 70개 이상 플랫폼 통합 |
| MCP | 도구·데이터 연결 | AAIF 창립 프로젝트. 2025년 12월 기준 1만 개 이상 서버 공개 |
| A2A | 에이전트 간 통신 | AAIF 호스팅. 멀티 에이전트 경계에서 쓰임 |
| Open Responses | 제공자 간 에이전트 API 형식 | 2026년 10월 22일 AAIF 추가 |
| OpenSandbox | 실행 격리 | 2026년 10월 22일 AAIF 추가 |

### 3.3 아직 표준이 아닌 것

과장하지 않기 위해 분명히 해 둡니다.

- <strong>하네스 전체를 정의하는 규격은 없습니다.</strong> AWS도 7계층을 제시하면서 "업계 표준도, 모든 에이전트가 이렇게 만들어져야 한다는 처방도 아니다"라고 못 박습니다.
- <strong>하네스 품질을 재는 공용 지표도 없습니다.</strong> Terminal-Bench, DeepSWE 같은 종단 벤치마크는 "어디에 도착했는가"만 알려 주고 "왜 점수가 움직였는가"는 알려 주지 않습니다. 그래서 Google은 행동 단위 평가를 제안합니다.
- <strong>벤더 하네스는 서로 다릅니다.</strong> 같은 모델이라도 Codex, Claude Code, Antigravity, Strands의 기본값이 다르고, 그 차이가 결과를 지배합니다.

## 4. 다섯 구성 요소: 최소 구현과 성숙 구현

실무에서 하네스를 만들 때 실제로 손대는 지점은 다섯 축으로 정리됩니다. 각 축마다 "오늘 바로 할 수 있는 최소 구현"과 "팀 단위로 굴릴 때의 성숙 구현", 그리고 "이 축이 비어 있을 때 나타나는 증상"을 함께 적었습니다.

| 구성 요소 | 최소 구현 | 성숙 구현 | 비어 있을 때의 증상 |
| --- | --- | --- | --- |
| 컨텍스트·규칙 계층 | 100줄 이내 진입 문서 + 저장소 내 docs | 지도형 진입점, 점진적 공개, 문서 신선도 린트, 문서 정원사 에이전트 | 같은 실수를 반복, 오래된 규칙을 사실로 신봉 |
| 도구·권한 경계 | 승인 정책 + 파괴적 명령 거부 목록 | 샌드박스 모드와 승인 정책 분리, 최소 권한, 1회성 결정에 사람 게이트 | 권한 밖 행동, 되돌릴 수 없는 변경 |
| 격리된 실행 환경 | 작업 디렉터리 한정 쓰기, 네트워크 기본 차단 | 세션별 microVM, 워크트리별 인스턴스, 시크릿 분리 주입, 사설망 | 로컬에서는 되는데 운영에서 무너짐, 시크릿 노출 |
| 제어 루프 | 린터·타입체커·테스트를 커밋 전에 실행 | Feedforward/Feedback × 결정적/추론적 조합, 교정 지시를 담은 린트 메시지 | 지적은 하는데 고치지 않음, 같은 지적의 반복 |
| 평가·관측·예산 | 트레이스 저장 + 토큰·비용 기록 | 행동 단위 평가 배치, 회귀 게이트, 시간·토큰 예산 주입, 실패 원인 귀속 | 모델 교체 때마다 품질이 흔들림, 비용이 설명되지 않음 |

### 4.1 컨텍스트·규칙 계층

OpenAI의 경험이 가장 구체적입니다. 그들은 "하나의 거대한 `AGENTS.md`"를 먼저 시도했다가 네 가지 이유로 실패했다고 적습니다.

1. 컨텍스트는 희소 자원이라 거대한 지시 파일이 과제·코드·문서를 밀어냅니다.
2. 모든 것이 중요하면 아무것도 중요하지 않아, 에이전트가 의도적으로 탐색하지 않고 국소 패턴 매칭으로 떨어집니다.
3. 문서는 즉시 썩습니다. 모놀리식 매뉴얼은 오래된 규칙의 묘지가 되고, 사람은 유지보수를 포기합니다.
4. 덩어리 하나는 기계적 검사(커버리지, 신선도, 소유자, 상호 링크)에 걸리지 않아 드리프트가 불가피합니다.

그래서 그들은 `AGENTS.md`를 백과사전이 아니라 <strong>목차</strong>로 씁니다. 약 100줄짜리 진입점이 컨텍스트에 주입되고, 실제 지식은 `docs/` 아래 설계 문서, 실행 계획, 제품 스펙, 품질 점수, 신뢰성·보안 문서로 나뉘어 저장소 안에 버전 관리됩니다. 이 구조가 점진적 공개를 가능하게 합니다. 에이전트는 작고 안정적인 입구에서 시작해 "다음에 어디를 보라"는 지시를 따라갑니다.

여기서 실무적으로 인용할 만한 원칙이 하나 나옵니다. <strong>에이전트 입장에서 실행 중 컨텍스트로 접근할 수 없는 것은 존재하지 않는 것과 같습니다.</strong> 팀을 정렬시킨 슬랙 대화, 구글 문서, 사람 머릿속 지식은 저장소 밖에 있으므로 에이전트에게는 없는 정보입니다. 그래서 그들은 결정과 근거를 저장소 안 마크다운·스키마·실행 계획으로 끌어들였습니다.

스킬 계층도 같은 원리로 설계됩니다. Agent Skills 표준은 시작 시 이름과 설명만 로드하고, 과제가 맞을 때 `SKILL.md` 본문을 읽고, 필요하면 `references/`를 추가로 읽는 3단계 점진적 공개를 규정합니다. Anthropic은 메타데이터가 스킬당 약 100토큰이라고 안내합니다. 즉 스킬 수백 개를 붙여도 상시 비용은 작게 유지됩니다.

규칙이 늘어나면 문서 관리도 자동화 대상이 됩니다. OpenAI는 지식베이스가 최신이고 상호 링크가 맞는지 검증하는 전용 린터와 CI 작업을 두고, 오래된 문서를 찾아 수정 PR을 여는 "문서 정원사(doc-gardening)" 에이전트를 돌립니다.

### 4.2 도구·권한 경계

권한 설계의 출발점은 AWS가 던진 질문입니다. <strong>"이 규칙이 반드시 참이어야 하는가, 아니면 대체로 참이면 되는가."</strong> 반드시 참이어야 한다면 시스템 프롬프트에 적는 것으로는 부족합니다. "이 도구를 5회 넘게 호출하지 마라"는 요청이고, 6번째 호출을 거부하는 코드는 사실입니다.

2026년 12월 현재 주요 하네스의 권한 모델은 두 층으로 수렴했습니다. <strong>샌드박스 모드는 기술적으로 무엇이 가능한가</strong>를 정하고, <strong>승인 정책은 언제 사람에게 물을 것인가</strong>를 정합니다. OpenAI Codex 문서는 이 둘을 명시적으로 분리해 설명합니다. 로컬 기본값은 네트워크 차단, 현재 워크스페이스로 제한된 OS 수준 샌드박스입니다. `Auto` 프리셋은 `--sandbox workspace-write`와 `--ask-for-approval on-request`의 조합으로, 작업 디렉터리 안에서는 자동 실행하고 워크스페이스 밖 편집이나 네트워크가 필요한 명령은 승인을 요청합니다. 읽기 전용으로 계획만 세우고 싶으면 `/permissions`로 `read-only`로 전환합니다.

주목할 변화가 하나 있습니다. 2026년 12월 현재 Codex는 `approval_policy = "untrusted"`를 폐기했습니다. 남아 있는 설정이 있으면 클라이언트가 시작조차 안 될 수 있어, 문서가 마이그레이션 절차를 별도 섹션으로 안내합니다. 하네스 설정도 이제 유지보수 대상 코드라는 뜻입니다.

파괴적 행동 차단은 셸 명령에만 국한되지 않습니다. Codex는 앱·MCP 도구 호출에도 파괴적 애노테이션이 붙어 있으면 승인을 요구하고, 읽기 애노테이션이 있으면 그쪽을 우선합니다. Claude Code 쪽은 권한 모드가 더 세분화되어 있습니다.

| 모드 | 승인 없이 실행되는 것 | 용도 |
| --- | --- | --- |
| `default`(Manual) | 작업 디렉터리 내 읽기, 서브에이전트 시작 등 | 민감한 작업, 낯선 코드 |
| `acceptEdits` | 읽기, 파일 편집, `mkdir`·`mv` 같은 흔한 파일 명령 | 검토하면서 반복 수정 |
| `plan` | 읽기 중심, 필요 시 분류기 승인 | 변경 전 탐색 |
| `auto` | 대부분. 백그라운드 안전 검사가 대신 판단 | 긴 작업, 승인 피로 감소 |
| `dontAsk` | 사전 승인된 도구와 읽기만. 나머지는 거부 | 잠긴 CI·스크립트 |
| `bypassPermissions` | 거의 전부 | 격리된 컨테이너·VM 전용 |

여기서 실무자가 놓치기 쉬운 사실이 있습니다. Claude Code 문서는 v2.1.283 이후 대화형 세션의 기본 시작 모드가 `auto`라고 밝힙니다. 즉 "아무것도 안 건드렸다"가 "사람이 매번 승인한다"는 뜻이 아닙니다. 기본값을 알고 시작해야 합니다.

권한을 설계할 때 유용한 구분이 하나 더 있습니다. 되돌릴 수 있는 결정(스타일, 사소한 구현 선택)은 마찰 없이 통과시키고, 되돌릴 수 없는 결정(결제 플랫폼 선택, 프로덕션 데이터 변경)은 사람 체크포인트를 둡니다. 이 구분을 코드로 옮긴 것이 훅과 승인 규칙입니다.

### 4.3 격리된 실행 환경

에이전트가 오래 일할수록 실행 환경이 병목이 됩니다. OpenAI는 애플리케이션을 git 워크트리마다 기동 가능하게 만들어 변경 하나당 인스턴스 하나를 에이전트가 직접 띄워 조작하게 했고, Chrome DevTools Protocol을 런타임에 연결해 DOM 스냅샷·스크린샷·내비게이션 스킬을 붙였습니다. 관측성도 같은 방식입니다. 워크트리마다 임시 관측 스택을 띄워 로그는 LogQL, 메트릭은 PromQL로 에이전트가 직접 질의하고, 과제가 끝나면 함께 철거됩니다. "서비스 기동이 800ms 안에 끝나게 하라", "네 개 핵심 사용자 여정에서 2초를 넘는 스팬이 없게 하라" 같은 지시가 실행 가능한 요구가 되는 이유입니다.

AWS의 2026년 12월 15일 글은 이 문제를 인프라 설계로 다룹니다. 그들이 든 세 가지 질문이 실무 판단에 바로 쓸 만합니다.

1. 에이전트가 생성한 코드는 어디에서 실행할 것인가.
2. 도구가 오래 걸릴 때 에이전트와 같은 인프라에서 돌리는 것이 효율적인가.
3. 에이전트가 30분 동안 잘못된 방향으로 갔다면 중간에 어떻게 개입할 것인가.

그들의 답은 분리입니다. 오케스트레이션과 코드 생성은 Bedrock AgentCore 런타임에 두고, 생성된 분석 코드는 AWS Fargate에서 실행합니다. 근거는 격리, 자원 요구, 확장성 세 가지입니다. AgentCore 런타임은 세션마다 독립 microVM을 주고 세션 종료 시 초기화하며, 세션을 최대 8시간까지 유지하고, I/O 대기 시간을 제외한 활성 CPU 시간만 과금합니다(에이전트는 30–70%를 I/O 대기로 보낸다고 적습니다). 민감 데이터를 다루는 시스템은 VPC 모드와 PrivateLink 엔드포인트로 사설망에 둡니다.

여기서 균형 잡힌 시각이 필요합니다. 샌드박스는 만능 보안 경계가 아닙니다. Claude Code 문서는 Bash 샌드박스에 대해 명시적으로 "보안 경계가 아니다"라고 적습니다. 샌드박스를 켜도 셸 명령은 시작 디렉터리와 임시 폴더에 쓸 수 있고, 대부분의 파일(자격 증명 포함)을 읽을 수 있으며, 네트워크는 허용 목록 밖이면 승인을 요청합니다. 그런데도 악성 저장소처럼 명령을 고를 수 있는 주체는 샌드박스 밖 재실행을 유도해 우회할 수 있습니다. 그래서 문서는 무인 실행이라면 컨테이너나 VM 안에서 돌리라고 권합니다. 반대로 `--dangerously-skip-permissions`로 승인을 모두 건너뛰는 세션은 반드시 컨테이너·VM·샌드박스 런타임 안에서 실행해야 하고, 리눅스·macOS에서는 root로는 이 플래그로 시작조차 거부합니다.

정리하면 격리는 층위가 있습니다. 셸 명령만 제한하는 샌드박스, 프로세스 전체를 감싸는 샌드박스 런타임, 컨테이너, VM, 클라우드 세션이 각각 다른 것을 격리합니다. 파일 도구·MCP 서버·훅까지 경계 안에 넣으려면 상위 층위가 필요합니다.

### 4.4 제어 루프: Feedforward와 Feedback

뵈켈러의 정리가 이 축의 표준 어휘가 됐습니다.

- <strong>가이드(Feedforward)</strong>: 행동 전에 개입해 첫 시도의 성공 확률을 높입니다. `AGENTS.md`, 스킬, 코딩 규약, 부트스트랩 스크립트.
- <strong>센서(Feedback)</strong>: 행동 후에 관찰해 스스로 고치게 합니다. 테스트, 린터, 구조 테스트, 리뷰 지침.

그는 둘 중 하나만 있으면 각각 다른 방식으로 망한다고 지적합니다. 피드백만 있으면 같은 실수를 반복하고, 피드포워드만 있으면 규칙을 적어 두고 효과가 있었는지 영원히 모릅니다.

두 번째 축은 실행 방식입니다.

| | 결정적(Computational) | 추론적(Inferential) |
| --- | --- | --- |
| 속도·비용 | 밀리초–초, 저렴 | 느리고 비쌈 |
| 결과 | 신뢰 가능, 재현 가능 | 비결정적, 확률적 |
| 대표 예 | 테스트, 린터, 타입체커, 구조 분석, mutation testing | 의미 분석, AI 코드 리뷰, LLM-as-a-judge |
| 강점 | 모든 변경에 매번 돌릴 수 있음 | 맥락 판단, 의미적 중복, 리뷰 지침 |

실무적으로 가장 값싼 개선은 <strong>린트 메시지에 교정 지시를 넣는 것</strong>입니다. OpenAI는 커스텀 린트를 직접 만들기 때문에 오류 메시지에 수정 방법을 넣어 에이전트 컨텍스트에 주입한다고 적습니다. 뵈켈러는 이를 "선의의 프롬프트 인젝션"이라고 부릅니다. 같은 실패가 두 번 나오면 하네스를 고치는 것이 스티어링 루프이고, 그 루프를 도는 것이 사람의 일로 남습니다.

품질을 왼쪽으로 당기는 원칙도 그대로 적용됩니다. 커밋 전에 돌릴 빠른 검사(린터, 빠른 테스트, 기본 리뷰 에이전트)와, 통합 이후 파이프라인에서 돌릴 비싼 검사(mutation testing, 큰 그림을 보는 리뷰)를 구분하고, 변경 주기 밖에서 상시 돌릴 드리프트 센서(죽은 코드, 테스트 커버리지 품질, 의존성 스캔)를 따로 둡니다.

### 4.5 Behavioral Eval, 관측성, 예산

Google의 2026년 9월 글이 이 축을 가장 선명하게 다룹니다. 그들의 문제의식은 이렇습니다. Terminal-Bench나 DeepSWE 같은 종단 벤치마크는 복합 점수가 몇 퍼센트 움직였는지는 알려 주지만 왜 움직였는지는 알려 주지 않습니다. 모델이 애매한 프롬프트에서 과신했는지, 제출 전에 테스트 실행을 잊었는지, CLI 플래그를 환각했는지는 벤치마크로 알 수 없습니다.

그래서 그들은 <strong>행동 평가(behavioral eval)</strong>를 제안합니다. 최종 문자열 일치가 아니라 중간 실행 단계를 검사합니다. 예를 들어 "불충분한 프롬프트를 받았을 때 추측하지 않고 되묻는가", "빌드 파일을 수정한 뒤 완료를 선언하기 전에 로컬 검증기를 돌리는가", "문서를 만들 때 정본 저장소 링크를 넣는가"입니다. 이들은 사실상 하네스 운영을 위한 통합 테스트입니다.

그들이 제시한 도입 순서도 실용적입니다.

1. <strong>실패 하나를 고른다.</strong> 최근에 에이전트가 실제로 저지른 실수 하나를 대상으로 삼습니다.
2. <strong>과제 복잡도에 맞춰 단언을 조절한다.</strong> 정답 경로가 하나인 단순 과제는 엄격한 단일 턴 단언으로, 여러 경로가 정답인 복잡한 과제는 도구 순서를 강제하지 말고 결과 기반의 느슨한 판정(LLM 판사)으로 봅니다.
3. <strong>배치로 돌려 추세요.</strong> 비결정성 때문에 단일 실행으로 PR을 막지 말고, 여러 번 돌린 집계 통과율의 방향을 봅니다.

그리고 하네스 자체를 표준 소프트웨어처럼 단위·통합 테스트하라고 말합니다. 이 관점은 "벤치마크 점수를 올리는 일"과 "모델을 바꿔도 무너지지 않는 일"을 분리합니다. 실제로 LangChain은 트레이스 분석을 스킬로 만들어 실패 패턴을 병렬 분석 에이전트로 뽑고, 그 결과로 시스템 프롬프트·도구·미들웨어를 고치는 루프를 돌렸습니다. 이때 과제 하나에 과적합된 변경은 다른 과제에서 회귀를 만든다고 명시적으로 경고합니다.

예산과 관측성은 이제 하네스의 1급 구성 요소입니다. LangChain은 환경 매핑 미들웨어로 시간 예산 경고를 주입했습니다. 에이전트는 시간 추정을 못하기 때문에, 남은 시간을 알려 주지 않으면 검증으로 넘어가지 못합니다. 루프 감지 미들웨어는 같은 파일 편집 횟수를 세다가 일정 횟수를 넘으면 "접근을 재고하라"는 컨텍스트를 넣습니다. 이들은 오늘 모델의 약점을 우회하는 설계 휴리스틱이고, 모델이 좋아지면 불필요해질 수 있다고 저자들도 인정합니다.

## 5. 하네스는 실제로 얼마나 효과가 있나

수치를 인용할 때는 그 수치가 무엇을 고정하고 무엇을 바꿨는지 봐야 합니다.

| 사례 | 조건 | 결과 | 이 수치가 말해 주는 것 / 말해 주지 않는 것 |
| --- | --- | --- | --- |
| LangChain, 2026-02-17 | 모델 고정(`gpt-5.2-codex`), 하네스만 변경. Terminal-Bench 2.0 89개 과제 | 52.8% → 66.5%(+13.7점), Top 30 → Top 5 | 같은 모델에서 하네스가 점수를 크게 움직인다는 직접 증거. 단일 벤치마크·단일 모델 |
| OpenAI, 2026-02-11 | 수동 코드 0줄, 5개월 | 약 100만 줄, PR 약 1,500건, 엔지니어 3명 기준 1인당 하루 3.5건, 7명으로 늘려도 처리량 증가, 수작업 대비 약 1/10 시간 | 자사 보고. 저장소·제품·팀 구성이 공개되지 않아 일반화에는 한계 |
| Google, 2026-09-09 | 종단 벤치마크 대비 행동 평가 | 정성적 결론 | 점수가 아니라 "왜 움직였는가"를 얻는 도구. 수치 없음 |
| MiniMax 프리프린트, 2026-12-08 | 동일 체크포인트, 8개 하네스, 230개 과제 | 상위권 점수는 수렴, 과제당 토큰 비용은 약 3배 차이 | 하네스가 품질보다 비용에서 먼저 갈린다는 신호. 벤더 자체 측정(자사 57% 절감 주장 포함) |
| 국내 실무자 비교, 2026-12-05 | 3개 과제 × 3회 × 5개 구성 = 45회, Claude Code 2.1.337·Sonnet 5.5 | 규칙만 적은 구성 99–100%, 기존 대형 하네스 92–93%, 하네스 없음 87–90%. 새 하네스는 하네스 없음 대비 3.26배 비용 | "가벼운 규칙"의 가성비. 저자 본인이 과제 3개·모델 1종이라는 한계를 명시 |

마지막 두 사례가 실무적으로 더 중요합니다. 하네스의 효과는 대개 <strong>품질 상한을 올리는 것이 아니라 하한을 올리는 것</strong>입니다. 그리고 그 하한을 올리는 비용은 토큰·시간·사람의 읽기 시간으로 지불됩니다. 국내 실험에서 눈에 띄는 대목은 비용과 실행 시간은 40% 가까이 줄었는데 사람이 읽어야 하는 분량은 10%만 줄었다는 점입니다. 자동화를 늘려도 검토 부담은 잘 줄지 않습니다.

## 6. 실무 적용 기준: 가벼운 규칙으로 충분한 때와 본격 하네스가 필요한 때

판단 기준은 "팀 규모"가 아니라 <strong>실패의 성질</strong>입니다. 아래 네 단계로 나누면 대개 어디에 있을지 금방 정해집니다.

| 단계 | 전형적 상황 | 하네스 구성 | 다음 단계로 넘어가는 신호 |
| --- | --- | --- | --- |
| 0. 일회성 | 일회용 스크립트, 탐색, 초안 | 프롬프트만 | 같은 작업을 두 번째로 하게 될 때 |
| 1. 개인 반복 | 개인 저장소, 짧은 작업, 되돌리기 쉬움 | 100줄 이내 진입 문서, 스킬 2–3개, 기존 린터·테스트 그대로 | 같은 실수가 2회 이상 반복될 때 |
| 2. 팀·장기 유지 | 여러 사람이 같은 저장소, 배포가 있음 | 규칙 계층 + 커밋 전 결정적 게이트 + 훅 1–2개 + 권한 기본값 명시 | 무인 실행이나 프로덕션 접근이 생길 때 |
| 3. 자율·장시간·운영 접근 | 야간 무인 실행, 고객 데이터, 결제·배포 | 격리 런타임 + 승인 게이트 + 행동 평가 배치 + 트레이스·예산 상한 + 회귀 게이트 | (유지) 주기적 하네스 재평가 |

각 단계의 승격 조건을 조금 더 구체화하면 다음과 같습니다.

- <strong>되돌릴 수 있는가.</strong> 커밋 하나로 되돌아가는 변경은 가볍게, 데이터·결제·배포·외부 발송은 단계 3으로 봅니다.
- <strong>검증 신호가 결정적인가.</strong> 테스트로 판정되는 일은 결정적 센서에 맡기고, 의미 판단이 필요한 일만 추론적 센서를 씁니다.
- <strong>실패가 조용한가.</strong> 실패가 조용히 지나가면(테스트는 초록인데 기능이 깨짐) 독립 검증 구조가 필요합니다. 시끄럽게 실패하면 비용을 덜 들여도 됩니다.
- <strong>얼마나 오래 도는가.</strong> 한 세션을 넘기면 상태 이어 붙이기(진행 로그, git 이력, 계획 파일)와 컨텍스트 외부화가 필수가 됩니다.
- <strong>누가 읽어야 하는가.</strong> 사람이 결과를 읽고 판단해야 한다면, 읽는 분량 자체를 지표로 삼아야 합니다.

Anthropic의 장시간 에이전트 사례는 단계 3의 최소 형태를 잘 보여 줍니다. 첫 세션은 초기화 에이전트가 `init.sh`, 진행 로그, 초기 커밋을 만들고, 이후 세션은 기능을 하나씩만 처리하며 매번 git 커밋과 진행 요약을 남깁니다. 기능 목록은 JSON으로 두고 `passes` 필드만 바꾸게 합니다. 마크다운보다 JSON을 고른 이유가 실용적입니다. 모델이 JSON을 부적절하게 고치거나 덮어쓸 확률이 더 낮기 때문입니다. 그리고 "테스트를 지우거나 편집하는 것은 받아들일 수 없다"는 강한 문구를 넣어, 진행률을 올리려고 테스트를 약화하는 지름길을 막습니다.

## 7. 안티패턴 8가지

| 안티패턴 | 증상 | 대안 | 근거 |
| --- | --- | --- | --- |
| 거대 단일 규칙 파일 | 규칙이 늘어도 준수율이 떨어짐, 오래된 규칙이 남음 | 100줄 목차 + 저장소 내 docs, 점진적 공개 | OpenAI 2026-02 |
| 프롬프트로 강제 | "하지 마라"고 적었는데 함 | 훅·권한·테스트로 강제, 프롬프트는 확률만 올림 | AWS 2026-12-04 |
| LLM 판사 단독 의존 | 평가가 비싸고 흔들림, 커밋마다 못 돌림 | 결정적 센서 우선, 추론적 센서는 보완 | Böckeler 2026-04 |
| 단일 평가로 PR 차단 | 비결정성 때문에 무작위 실패, 결국 게이트 해제 | 배치 집계 통과율의 방향을 봄 | Google 2026-09 |
| 하네스 과적합 | 특정 과제 점수는 오르는데 다른 과제가 깨짐 | 변경을 작게, 회귀 평가로 방어 | LangChain 2026-02 |
| 멈추지 않는 루프 | 같은 도구 반복, 예산 소진 | 호출·시간·토큰 상한을 실행 계층에서 강제 | AWS 2026-12-04, LangChain 2026-02 |
| 샌드박스 만능론 | 격리했다고 믿지만 자격 증명·네트워크가 열려 있음 | 층위 구분, 무인 실행은 컨테이너·VM | Claude Code 문서 |
| 설정 방치 | 폐기된 승인 정책, 낡은 규칙, 죽은 스킬 | 설정도 코드로 리뷰, 문서 신선도 린트, 정기 재평가 | Codex 문서, OpenAI 2026-02 |

여기에 하나를 더 붙이면, <strong>하네스만 늘리고 요구사항을 명확히 하지 않는 것</strong>입니다. 뵈켈러의 표현대로 사람이 "무엇이 옳은지"를 명시하지 않았다면 정확성은 센서의 책임 범위 밖입니다. 스펙이 모호한 과제에서 하네스를 키우면 비용만 늘고 신뢰는 그대로입니다.

## 8. 도입 순서: 2주 플레이북

처음 시작한다면 아래 순서를 권합니다. 각 단계는 하루 이틀 안에 끝나고, 다음 단계는 앞 단계의 산출물을 전제로 합니다.

1. <strong>실패 목록을 만든다.</strong> 최근 2주간 에이전트가 저지른 실수를 10개 적고, 그중 반복된 것 3개를 고릅니다. 여기서 나온 것이 이후 모든 작업의 우선순위가 됩니다.
2. <strong>진입 문서를 100줄로 줄인다.</strong> 빌드·테스트·린트 명령, 디렉터리 지도, 건드리면 안 되는 영역, 커밋 규칙만 남깁니다. 나머지는 `docs/`로 옮기고 링크만 겁니다.
3. <strong>결정적 게이트를 하나 붙인다.</strong> 1단계에서 고른 실패 하나를 잡는 린트 규칙이나 테스트를 추가하고, 커밋 전 훅에 겁니다. 실패 메시지에 교정 방법을 문장으로 넣습니다.
4. <strong>권한 기본값을 명시한다.</strong> 샌드박스 모드와 승인 정책을 팀 문서에 적고, 파괴적 명령·민감 경로 거부 목록을 만듭니다. 기본값이 무엇인지 확인합니다.
5. <strong>격리 수준을 정한다.</strong> 무인 실행이 있는지 확인하고, 있다면 컨테이너·VM 또는 관리형 런타임으로 옮깁니다. 시크릿은 환경 변수 직주입 대신 실행 시점에 분리 주입합니다.
6. <strong>행동 평가 5개를 쓴다.</strong> 각 평가는 "이런 상황에서 이런 행동을 해야 한다" 한 줄과, 도구 호출·파일 변경 같은 관찰 가능한 단언으로 구성합니다. 로컬에서 몇 초 안에 돌아야 합니다.
7. <strong>트레이스와 예산을 붙인다.</strong> 실행마다 토큰·시간·도구 호출 수를 남기고, 작업 종류별 상한을 정합니다. 상한을 넘으면 중단이 아니라 "검증으로 전환"하도록 프롬프트와 훅을 함께 조정합니다.
8. <strong>주 1회 스티어링 루프를 돈다.</strong> 그 주에 반복된 실패를 하나 골라 가이드나 센서로 승격합니다. 동시에 지난달에 추가한 규칙 중 효과가 확인되지 않은 것을 하나 뺍니다.

마지막 항목이 중요합니다. 하네스는 더하기만 하면 반드시 비대해집니다. 국내 실험에서 대형 하네스의 4만 8천 줄을 683줄로 줄여도 품질이 유지된 사례가 있고, OpenAI도 문서가 썩는 문제를 린터와 정원사 에이전트로 관리합니다. <strong>빼는 절차가 없는 하네스는 1년 뒤에 아무도 읽지 않는 문서 더미가 됩니다.</strong>

## 9. 마치며

2026년 12월의 하네스 엔지니어링은 두 겹으로 이해하는 것이 정확합니다. 부품 수준에서는 표준이 있다 — `AGENTS.md`, Agent Skills, MCP, A2A, 그리고 이들을 담는 AAIF. 총합 수준에서는 표준이 없다 — 어떤 계층을 몇 개 두고, 어떤 검증을 결정적으로 하고, 얼마를 추론에 맡길지는 여전히 팀이 정합니다.

그래서 실무 판단은 결국 세 문장으로 줄어듭니다.

- 반드시 참이어야 하는 규칙은 모델 밖에서 강제합니다.
- 판정은 결정적 센서로 먼저 하고, 의미 판단은 그다음에 얹습니다.
- 하네스에 쓴 비용은 품질·토큰·사람의 읽기 시간으로 계속 재고, 효과 없는 규칙은 뺍니다.

모델은 계속 좋아질 것이고, 그때마다 지금의 가드레일 일부는 필요 없어질 것입니다. 뵈켈러의 표현대로 하네스는 사람 개발자의 경험을 외부화하려는 시도이고, 그 시도는 끝까지 갈 수 없습니다. 좋은 하네스의 목표는 사람을 빼는 것이 아니라, 사람이 가장 중요한 지점에 서도록 만드는 것입니다.

## 참고 자료

아래는 이 글에서 직접 확인한 1차 문서입니다. 괄호 안은 공개일입니다.

- OpenAI, "Harness engineering: leveraging Codex in an agent-first world" (2026-02-11) — https://openai.com/index/harness-engineering/
- OpenAI, "Unlocking the Codex harness: how we built the App Server" (2026-02-04) — https://openai.com/index/unlocking-the-codex-harness/
- OpenAI, "Agent approvals & security" (Codex 문서) — https://learn.chatgpt.com/codex/agent-approvals-security
- Birgitta Böckeler, "Harness engineering for coding agent users", martinfowler.com (2026-04-02) — https://martinfowler.com/articles/harness-engineering.html
- Vivek Trivedy, "The Anatomy of an Agent Harness", LangChain (2026-03-10) — https://blog.langchain.com/the-anatomy-of-an-agent-harness/
- LangChain, "Improving Deep Agents with harness engineering" (2026-02-17) — https://www.langchain.com/blog/improving-deep-agents-with-harness-engineering
- Taylor Mullen·Christian Gunderman, "The Anatomy of Harness Engineering", Google Developers Blog (2026-09-09) — https://developers.googleblog.com/en/the-anatomy-of-harness-engineering-how-to-evaluate-iterate-and-guard-ai-coding-agents/
- Google Codelabs, "Practical Harness Engineering with Google Antigravity" (2026-11-07) — https://codelabs.developers.google.com/harness-engineering-antigravity
- Google Cloud, "Agent Factory recap: Agent harnesses, shifting left, and autonomous coding" (2026-09-25) — https://cloud.google.com/blog/topics/developers-practitioners/agent-factory-recap-agent-harnesses-shifting-left-and-autonomous-coding
- AWS ML Blog, "Harness engineering in practice: moving Deep Insight from development to production" (2026-12-15) — https://aws.amazon.com/blogs/machine-learning/harness-engineering-in-practice-moving-deep-insight-from-development-to-production/
- AWS ML Blog, "Four layers of context engineering for production AI agents" (2026-11-04) — https://aws.amazon.com/blogs/machine-learning/four-layers-of-context-engineering-for-production-ai-agents-how-deep-insight-applies-them-in-working-code/
- AWS Builder Center, "Your agent doesn't need a framework. It needs a harness." (2026-12-04) — https://builder.aws.com/content/3N0OBWZHvsXQePP4H0V3kqTEPhX/your-agent-doesnt-need-a-framework-it-needs-a-harness
- Anthropic, "Effective harnesses for long-running agents" (2025-11-26) — https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents
- Anthropic, "Effective context engineering for AI agents" (2025-09) — https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents
- Anthropic, "Donating Agent Skills to the Agentic AI Foundation" (2026-10-22) — https://www.anthropic.com/news/donating-agent-skills-to-the-agentic-ai-foundation
- Linux Foundation, "Agentic AI Foundation Announces Four New Projects" (2026-10-22) — https://www.linuxfoundation.org/press/agentic-ai-foundation-announces-four-new-projects-agent-skills-open-responses-openenv-and-opensandbox
- Linux Foundation, "Linux Foundation Announces the Formation of the Agentic AI Foundation (AAIF)" (2025-12-09) — https://www.linuxfoundation.org/press/linux-foundation-announces-the-formation-of-the-agentic-ai-foundation
- Agentic AI Foundation, "AAIF Turns One: Building the Internet of Agents" (2026-12-09) — https://aaif.io/blog/aaif-turns-one-the-people-building-the-internet-of-agents
- Agent Skills 표준 사양 — https://agentskills.io/home
- Claude Code 문서, "Bash sandboxing overview"·"Choose a permission mode"·"Choose a sandbox environment" — https://code.claude.com/docs/en/sandboxing
- 전자신문, "[ICT 시사용어] 하네스 엔지니어링" (2026-12-15) — https://www.etnews.com/20261215000266
- MiniMax, "MiniMax Code: Harness Engineering for Agent Efficiency", arXiv:2612.13801 (2026-12-08) — https://arxiv.org/abs/2612.13801
- EdgeLog, "1년간 깎아온 하네스를 내려놓으며 알게 된 것" (2026-12-05) — https://edgelog.dev/ko/blog/harness-diet/
