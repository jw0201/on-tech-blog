---
title: "멀티 에이전트 오케스트레이션 실전 설계: 슈퍼바이저·핸드오프·컨텍스트 격리와 권한 경계"
description: "멀티 에이전트는 에이전트를 여러 개 띄우는 일이 아니라 제어권·컨텍스트·권한을 어디에 둘지 정하는 일입니다. 단일 에이전트로 끝낼 선, 오케스트레이터-워커·핸드오프/스웜·라우터+서브에이전트 격리의 구조와 트레이드오프, Anthropic·LangGraph·OpenAI Agents SDK·Claude Agent SDK의 1차 문서와 MAST 연구로 확인한 수치, 핸드오프 루프 가드와 권한 봉투를 로컬에서 실행해 검증한 Python 구현으로 정리합니다."
pubDate: 2026-12-18T19:20:00+09:00
tags: ["AI Agent", "멀티 에이전트", "오케스트레이션", "Supervisor", "Handoff", "컨텍스트 격리", "Least Privilege", "LangGraph", "OpenAI Agents SDK", "Claude Agent SDK", "Python"]
draft: false
---

"환불이 왜 이렇게 오래 걸리는지 고객에게 설명해 줄 답 좀 만들어 줘." 이 한 줄짜리 질문에 서브에이전트가 열 개 떴습니다. 청구 에이전트가 고객지원 에이전트에게 넘기고, 고객지원이 다시 청구로 넘기고, 그 핑퐁은 열 번 넘게 이어졌습니다. 토큰은 채팅 대화의 열다섯 배를 썼고, 답은 길어진 만큼 틀렸습니다. 문서 조사 워커가 없는 사실을 지어냈는데 아무도 검증하지 않았고, 로그 어디에도 왜 그랬는지 남지 않았습니다.

멀티 에이전트가 실패하는 이유는 대개 "에이전트가 부족해서"가 아닙니다. <strong>제어권이 어디에 있는지, 컨텍스트가 누구에게 가는지, 권한이 어디서 좁아지는지</strong>를 정하지 않았기 때문입니다. 이 글은 에이전트를 여러 개 띄우는 방법이 아니라, 그 세 가지 경계를 코드와 스키마로 고정하는 방법을 다룹니다.

앞선 글들에서 하네스 총론, 도구 실패 복구와 재시도 예산, 메모리 계층 설계, MCP 무상태 스펙, PydanticAI와 LangGraph의 기본 비교는 이미 다뤘으므로 여기서 반복하지 않습니다. 이 글은 <strong>에이전트 사이의 경계</strong>, 즉 분기 기준·오케스트레이션 패턴·컨텍스트 전달·권한 봉투·루프 상한에 집중합니다.

글에 인용한 수치와 기본값은 2026년 12월 18일에 Anthropic(멀티 에이전트 리서치 시스템·효과적인 컨텍스트 엔지니어링·효과적인 에이전트 구축·Claude Managed Agents), LangChain/LangGraph 문서(멀티 에이전트·서브에이전트·핸드오프·라우터·스웜 레퍼런스), OpenAI Agents SDK 문서(핸드오프·도구·오케스트레이션·에이전트 실행), Claude Code·Claude Agent SDK 서브에이전트 문서, Cognition의 "Don't Build Multi-Agents"(2025-06-12), MAST 연구(arXiv 2503.13657v3, NeurIPS 2025 Datasets and Benchmarks Track)를 직접 열어 확인한 값입니다. 벤더 내부 평가와 문서 예시는 그렇게 표시했습니다. 마지막 장의 Python 구현은 이 글을 쓰면서 로컬에서 실제로 실행해 출력까지 확인했습니다.

## 한눈에 정리

- <strong>먼저 단일 에이전트로 끝낼 수 있는지 봅니다.</strong> LangChain 문서는 "모든 복잡한 작업에 멀티 에이전트가 필요한 것은 아니며, 올바른 도구와 프롬프트를 가진 단일 에이전트가 비슷한 결과를 내는 경우가 많다"고 적습니다. Anthropic도 가장 단순한 해법에서 시작하라고 말합니다. 멀티 에이전트는 <strong>컨텍스트, 병렬화, 권한 분리</strong> 중 하나가 실제 병목일 때만 값을 합니다.
- <strong>비용은 이미 측정되어 있습니다.</strong> Anthropic 자료에서 에이전트는 채팅보다 약 4배, 멀티 에이전트는 약 <strong>15배</strong> 많은 토큰을 씁니다. BrowseComp 분석에서는 토큰 사용량 하나가 성능 분산의 80%, 도구 호출 수와 모델 선택까지 세 요인이 95%를 설명했습니다.
- <strong>세 패턴은 제어권의 위치가 다릅니다.</strong> Supervisor(오케스트레이터-워커)는 중앙 에이전트가 도구로 서브에이전트를 부르고 결과를 모아 최종 답을 씁니다. Handoffs/Swarm은 대화의 제어권 자체를 다른 에이전트에게 넘깁니다. Router+서브에이전트 격리는 분류 단계가 일을 나눠 보내고, 각 워커는 깨끗한 컨텍스트에서 일한 뒤 요약만 돌려줍니다.
- <strong>문서에 적힌 호출 수 차이도 분명합니다.</strong> LangChain 문서의 비교에서 단발 요청은 Subagents 4회, Handoffs·Router·Skills 3회 호출입니다. 같은 요청을 반복하면 Handoffs는 5회로 끝나지만 Subagents는 8회이고, 다영역 병렬 조사에서는 Subagents가 약 9K 토큰, Handoffs가 14K+ 토큰, Skills가 15K 토큰입니다.
- <strong>Anthropic Research의 수치는 내부 평가입니다.</strong> Opus 4 리드 + Sonnet 4 서브에이전트가 단일 Opus 4보다 내부 리서치 평가에서 90.2% 더 높은 점수를 냈고, 서브에이전트 3–5개와 도구 3개 이상을 병렬로 돌려 복잡한 질의의 조사 시간을 최대 90% 줄였습니다. 단, 공개 벤치마크 수치가 아니라 자사 내부 평가입니다.
- <strong>실패의 대부분은 모델이 아니라 설계에서 옵니다.</strong> MAST 연구는 7개 프레임워크의 1,642개 트레이스를 분석해 14개 실패 모드를 3개 범주로 정리했습니다(인간 주석자 일치도 κ=0.88). 분석 대상 오픈소스 멀티 에이전트 시스템의 실패율은 41%에서 86.7%였고, 비중이 큰 모드에는 단계 반복(15.7%), 추론-행동 불일치(13.2%), 종료 조건 미인지(12.4%), 과업 명세 위반(11.8%)이 있었습니다.
- <strong>병렬 격리의 반대 논거도 유효합니다.</strong> Cognition은 "컨텍스트를 공유하고 전체 트레이스를 공유하라", "행동은 암묵적 결정을 담는다"는 두 원칙을 내세워 병렬 서브에이전트의 결정 충돌을 경고합니다. <strong>조사·요약 같은 읽기 작업은 격리</strong>하고, <strong>일관된 결정이 필요한 쓰기 작업은 한 스레드나 오케스트레이터에 모으는</strong> 것이 안전합니다.
- <strong>브리프에는 네 가지가 들어가야 합니다.</strong> 목표, 출력 형식, 도구·출처 지침, 명확한 작업 경계. Anthropic은 짧고 모호한 지시 때문에 서브에이전트가 같은 조사를 중복하거나 엉뚱한 범위를 파고든 사례를 기록했습니다. 여기에 <strong>노력 예산</strong>(툴 호출 수·시간)을 명시해 과잉 투입을 막습니다.
- <strong>권한은 프롬프트가 아니라 봉투로 좁힙니다.</strong> 자식 도구 집합은 <strong>부모 도구 ∩ 요청 도구 − 금지 도구</strong>로 계산하고, 깊이와 호출 수에 상한을 둡니다. 자격증명은 자식 컨텍스트에 넣지 않습니다. OpenAI Agents SDK는 핸드오프 목적지의 입력 가드레일을 기본으로 건너뛰므로 <code>run_handoff_input_guardrails=True</code>를 따로 켜야 합니다.
- <strong>루프 가드는 기본값이 이미 있습니다.</strong> OpenAI Agents SDK의 <code>max_turns</code> 기본값은 10이고, LangGraph의 <code>recursion_limit</code>은 Python 1.1.4부터 기본 10,007 슈퍼스텝(JS는 25)입니다. Claude Code는 서브에이전트 중첩을 기본 3단계, 동시 실행을 세션당 최소 20개로 제한합니다. 여기에 <strong>쌍별 hop·에이전트 재방문·전체 hop 상한</strong>을 애플리케이션 코드로 얹습니다.
- <strong>구현은 작습니다.</strong> 권한 봉투, 격리 실행 함수, 핸드오프 원장, 결정적 스크립트 에이전트로 이뤄진 258줄짜리 Python 예제를 로컬에서 돌려 격리(103단어 vs 전체 이력 공유 2,803단어), 봉투 밖 도구 차단, 깊이 초과 거부, 툴 예산 초과 중단, 핸드오프 재방문 차단까지 출력으로 확인했습니다.

## 1. 단일 에이전트로 끝낼 선

멀티 에이전트 도입에서 가장 비싼 실수는 잘못된 패턴을 고르는 것이 아니라, 애초에 필요 없는 분해를 하는 것입니다. Anthropic의 "Building effective agents"는 워크플로(코드가 정한 경로)와 에이전트(모델이 스스로 경로를 정함)를 나누고, 가장 단순한 해법에서 시작해 필요할 때만 복잡도를 올리라고 권합니다. 이유는 명확합니다. 에이전트 구조는 <strong>지연과 비용을 내주고 과제 성능을 사는 거래</strong>이고, 그 거래가 성립하지 않는 과제가 많습니다.

LangChain의 멀티 에이전트 문서도 같은 선에서 시작합니다. "복잡한 작업이라고 모두 멀티 에이전트가 필요한 것은 아니며, 올바른(때로는 동적인) 도구와 프롬프트를 가진 단일 에이전트가 비슷한 결과를 내는 경우가 많다"고 적고, 멀티 에이전트가 확실히 값을 하는 순간을 세 가지로 정리합니다.

1. <strong>컨텍스트 관리</strong>: 한 모델의 컨텍스트 창을 넘거나 흩어지는 지식·도구를 나눠서 다뤄야 할 때.
2. <strong>분산 개발</strong>: 서로 다른 팀이 각자 에이전트를 만들고 경계를 유지해야 할 때.
3. <strong>병렬화</strong>: 독립적인 하위 작업을 동시에 돌려 지연을 줄일 때.

그리고 "단일 에이전트가 도구가 너무 많아 어떤 도구를 써야 할지 잘못 고를 때, 전용 지식과 긴 프롬프트가 필요할 때, 선행 조건을 만족해야 기능이 열리는 순차 제약을 강제해야 할 때"가 특히 값한다고 덧붙입니다.

### 1.1 다섯 가지 신호로 분기한다

| 신호 | 단일 에이전트가 나은 경우 | 멀티 에이전트가 나은 경우 | 판단 근거와 확인된 수치 |
| --- | --- | --- | --- |
| 도구 수와 혼동 | 도구가 서로 겹치지 않고 한 흐름으로 쓰임 | 도구가 많아 오선택이 반복되고, 도메인별 도구 집합이 다름 | LangChain: "도구가 너무 많아 모델이 잘못 고를 때" 멀티 에이전트가 값함. Anthropic의 MCP 도구 사용 실험은 도구 설명을 고치자 향후 과제 완료 시간이 40% 줄었다고 보고 |
| 컨텍스트 양과 오염 | 대화 연속성이 중요하고 총량이 창 안에 들어옴 | 원문·로그·검색 결과가 창을 압도하거나 서로 무관함 | Anthropic: 서브에이전트는 수만 토큰을 탐색하고 보통 1,000–2,000토큰 요약만 반환. 컨텍스트가 길수록 회상 정확도가 떨어지는 context rot과 어텐션 예산(n² 쌍 관계) 지적 |
| 병렬화 가능성 | 단계가 직렬 의존적임 | 독립 조사 가지가 3개 이상이고 동시에 실행 가능 | Anthropic Research: 리드는 서브에이전트 3–5개를, 서브에이전트는 도구 3개 이상을 병렬로 실행해 복잡한 질의 조사 시간을 최대 90% 단축 |
| 권한 분리 | 모두 같은 쓰기·읽기 권한으로 충분 | 읽기 전용 조사, 쓰기 작업, 고객 응대가 서로 다른 도구 집합을 요구 | Claude Code: 서브에이전트에 <code>tools</code>로 읽기 전용 도구만 줄 수 있고, 깊이 기본 3단계·동시 최소 20개 제한 |
| 비용 임계값 | 과제 가치가 토큰 비용과 비슷하거나 낮음 | 과제 가치가 토큰 증가를 정당화함 | Anthropic: 에이전트 약 4×, 멀티 에이전트 약 15× 채팅 토큰. "과제 가치가 높은 작업이어야 경제성이 있다" |
| 일관된 결정 | 여러 작업이 같은 가정·스타일을 공유해야 함 | 각자 독립적으로 사실만 조사하고 마지막에 한 곳에서 합쳐도 됨 | Cognition: "행동은 암묵적 결정을 담고, 충돌하는 결정은 나쁜 결과를 낳는다". 코드 수정·스타일 결정은 병렬 격리에 부적합 |

표에서 확인할 수 있듯이 멀티 에이전트의 정당화는 <strong>"모델이 약해서"가 아니라 "컨텍스트·병렬성·권한이 구조적으로 문제"</strong>일 때 성립합니다. Anthropic도 멀티 에이전트가 가치 있는 영역을 "무거운 병렬화, 단일 컨텍스트 창을 넘는 정보, 여러 복잡한 도구와의 인터페이스"로 꼽으면서, "대부분의 코딩 작업은 리서치보다 실제로 병렬화 가능한 작업이 적고, LLM 에이전트는 실시간으로 서로에게 위임하고 조율하는 능력이 아직 뛰어나지 않다"고 적었습니다.

### 1.2 실무 분기 질문 다섯 개

순서대로 묻고, 앞에서 걸리면 뒤로 가지 않습니다.

1. <strong>도구와 프롬프트를 다듬은 단일 에이전트로 같은 품질이 나오는가?</strong> 나온다면 거기서 끝냅니다. Anthropic은 멀티 에이전트 시스템 평가를 약 20개 질의 세트로 시작했습니다. 초기 개발 단계에서는 프롬프트 한 줄 수정이 성공률을 30%에서 80%로 올릴 만큼 효과가 커서(문서에 든 예시), 큰 평가 세트를 기다리지 말고 작은 표본으로 바로 시작하라고 권합니다.
2. <strong>독립적으로 읽을 수 있는 조사 가지가 3개 이상인가?</strong> 그렇다면 Supervisor 또는 Router+격리를 고려합니다. 직렬 의존이 강하면 오히려 단일 루프가 빠릅니다.
3. <strong>결과물이 하나의 일관된 결정(같은 스타일, 같은 가정, 같은 편집 계획)을 요구하는가?</strong> 그렇다면 병렬 워커가 각자 결정을 내리게 두지 않습니다. 조사만 격리하고 결정은 한 곳에서 합니다.
4. <strong>권한이 다른 도구 집합이나 승인 단계가 필요한가?</strong> 그렇다면 자식 봉투로 좁힙니다. 이때 자식이 부모보다 넓은 권한을 가질 수 없게 코드로 강제합니다.
5. <strong>예상 작업 가치가 15배 토큰 비용을 넘는가?</strong> 넘지 않으면 단일 에이전트나 결정론적 워크플로로 되돌립니다.

## 2. 세 패턴의 실제 구조

멀티 에이전트 패턴은 이름이 많지만, 제어권이 어디에 있고 상태가 누구에게 보이는지로 나누면 세 갈래로 정리됩니다. 프레임워크별 1차 프리미티브를 먼저 대응시켜 두면 문서를 읽을 때 길을 잃지 않습니다.

| 패턴 | 제어권 소유자 | 컨텍스트 기본값 | LangChain / LangGraph | OpenAI Agents SDK | Claude Agent SDK / Claude Code |
| --- | --- | --- | --- | --- | --- |
| Orchestrator-Worker / Supervisor | 중앙 리드 에이전트 | 서브에이전트는 호출마다 새 컨텍스트(stateless), 리드에 요약만 반환 | <code>create_agent</code> + 도구로 감싼 서브에이전트. <code>langgraph-supervisor</code>는 더 이상 적극 유지보수되지 않아 이 패턴으로 이전 권고 | Agents as tools: <code>Agent.as_tool()</code>. 매니저가 대화와 최종 답을 소유 | <code>AgentDefinition</code> 서브에이전트. 기본은 백그라운드 실행이고 필요할 때 대기 |
| Handoffs / Swarm | 대화 중인 특정 에이전트 | 기본은 전체 대화 이력 공유. <code>input_filter</code> 등으로 축소 가능 | <code>active_agent</code>/<code>current_step</code> 상태 변수 + <code>Command</code>. 스웜은 <code>langgraph-swarm</code> | <code>handoffs=[...]</code>, <code>handoff()</code>, <code>transfer_to_&lt;agent&gt;</code> 도구. 새 에이전트가 대화를 인수 | 1급 핸드오프 프리미티브 대신 서브에이전트와 도구 조합으로 구성 |
| Router + Subagent Isolation | 분류 단계(코드 또는 분류 LLM 1회), 이후 각 워커 | 워커는 임무 설명만 받는 깨끗한 컨텍스트 | 라우터 패턴: <code>Command</code> 단일 라우팅, <code>Send</code> 병렬 팬아웃. 서브에이전트 입력은 isolated가 기본 | 분류는 구조화 출력으로 코드가 판단하고, 작업은 <code>Agent.as_tool()</code> 또는 별도 실행 | 서브에이전트가 부모 대화 이력을 받지 않고 위임 메시지로 시작 |

### 2.1 Orchestrator-Worker / Supervisor: 중앙 제어와 결과 집계

가장 널리 쓰이는 구조이고, 가장 많이 연구된 구조이기도 합니다. Anthropic의 Research 기능은 이 패턴입니다. 리드 리서처가 질문을 분석해 계획을 세우고, 그 계획을 메모리에 저장한 뒤(컨텍스트 창이 200,000토큰을 넘으면 잘리기 때문에 계획을 보존), 전문 서브에이전트를 만들어 병렬로 조사하게 하고, 결과를 종합해 추가 조사가 필요한지 판단합니다. 마지막에는 CitationAgent가 인용 위치를 정리합니다.

Anthropic이 공개한 운영상의 교훈은 패턴 자체보다 <strong>위임의 품질</strong>에 있습니다.

- <strong>위임 지침을 가르쳐야 합니다.</strong> 서브에이전트에게는 목표, 출력 형식, 도구·출처 지침, 명확한 작업 경계가 필요합니다. 초기에는 "반도체 부족 조사해 봐"처럼 짧게 맡겼다가, 한 서브에이전트는 2021년 자동차 칩 위기를, 둘은 2025년 공급망을 중복 조사하는 일이 생겼습니다.
- <strong>노력 예산을 프롬프트에 심습니다.</strong> 단순 사실 확인은 에이전트 1개와 툴 호출 3–10회, 직접 비교는 서브에이전트 2–4개와 각 10–15회, 복잡한 리서치는 책임이 나뉜 서브에이전트 10개 이상. 초기 에이전트가 간단한 질의에 서브에이전트 50개를 띄우던 실패를 이 규칙으로 막았습니다.
- <strong>병렬 호출이 속도를 바꿉니다.</strong> 리드가 서브에이전트 3–5개를 동시에 띄우고, 서브에이전트가 도구 3개 이상을 병렬 호출하자 복잡한 질의의 조사 시간이 최대 90% 줄었습니다.
- <strong>동기 실행은 병목입니다.</strong> 리드는 서브에이전트 묶음이 끝날 때까지 기다립니다. 그 사이 리드가 서브에이전트를 조정할 수 없고, 서브에이전트끼리 협의할 수 없으며, 느린 하나가 전체를 막습니다. Anthropic은 비동기 실행이 병렬성을 더 늘리겠지만 결과 조율·상태 일관성·오류 전파 문제가 커진다고 적었습니다.

LangChain/LangGraph는 이 패턴을 "서브에이전트(Subagents)"라고 부르고, 정의를 이렇게 정리합니다. 중앙 메인 에이전트(흔히 슈퍼바이저)가 <strong>서브에이전트를 도구로 호출</strong>해 어떤 일을 맡길지, 어떤 입력을 줄지, 결과를 어떻게 합칠지 결정합니다. 기본적으로 서브에이전트는 무상태(stateless)라 이전 상호작용을 기억하지 못하고, 대화 기억은 메인 에이전트가 유지합니다. 핵심 특징은 중앙 집중 제어, 사용자와 직접 대화하지 않음(필요하면 <code>interrupt</code>로 서브에이전트 안에서 질문 가능), 도구를 통한 호출, 한 턴에 여러 서브에이전트 병렬 호출입니다. 그리고 <strong>슈퍼바이저와 라우터의 차이</strong>를 따로 적어 둡니다. 슈퍼바이저는 대화 컨텍스트를 유지하며 여러 턴에 걸쳐 동적으로 호출을 결정하고, 라우터는 보통 대화 상태 없이 한 번 분류하는 단계입니다.

중요한 변화가 하나 있습니다. <strong><code>langgraph-supervisor</code> 패키지는 더 이상 적극적으로 유지보수되지 않습니다.</strong> LangChain 문서는 <code>create_supervisor</code>의 워커 노드 그래프 대신 <code>create_agent</code>와 도구로 감싼 서브에이전트를 쓰라고 안내합니다. 중첩 슈퍼바이저는 서브에이전트를 다시 도구로 감싸거나, 정적 서브그래프 탐색·계층별 체크포인트 네임스페이스·공유 상태 키가 필요하면 커스텀 <code>StateGraph</code>를 쓰라고 구분합니다. <code>interrupt</code>가 중첩 <code>create_agent</code>를 뚫고 올라오려면 <strong>가장 바깥 그래프에만 체크포인터를 붙이고</strong> 서브에이전트에는 붙이지 말며, <code>thread_id</code>를 넘겨야 합니다.

OpenAI Agents SDK의 대응물은 "Agents as tools"입니다. 매니저 에이전트가 대화 제어권과 최종 답을 소유하고, 전문 에이전트는 <code>Agent.as_tool()</code>으로 감싸 도구처럼 부릅니다. SDK 문서는 이 패턴이 "한 에이전트가 최종 답을 소유하고 여러 전문가의 출력을 합치거나, 공유 SDK 가드레일을 한 곳에서 강제하고 싶을 때" 맞는다고 적습니다. <code>as_tool()</code>은 <code>max_turns</code>, <code>run_config</code>, <code>hooks</code>, <code>session</code>, <code>needs_approval</code> 같은 런타임 옵션과 구조화 입력(<code>parameters</code>, <code>input_builder</code>, <code>include_input_schema</code>)을 지원합니다.

| 트레이드오프 | 내용 |
| --- | --- |
| 장점 | 제어와 정책을 한 곳에서 강제. 감사·승인·가드레일을 매니저에 모을 수 있음. 병렬 팬아웃과 결과 합성에 적합. 서브에이전트가 무상태라 동시 실행에 안전 |
| 비용 | 결과가 매니저를 한 번 더 거치므로 모델 호출이 한 번 더 듦(LangChain 비교: 단발 요청 4회 vs 3회). 서브에이전트가 매번 새로 시작해 부모가 이미 아는 것을 다시 도출함. 매니저 컨텍스트는 요약이 쌓여 자람 |
| 실패 지점 | 모호한 위임으로 일 중복·누락. 매니저가 결과를 다시 해석하다 왜곡. 동기 대기로 느린 워커가 전체를 막음 |
| 맞는 곳 | 여러 출처를 병렬로 읽는 리서치, 광범위한 사실 수집 뒤 한 곳에서 답을 쓰는 작업, 중앙 정책 강제가 필요한 워크플로 |

### 2.2 Handoffs / Swarm: 제어권 자체를 넘긴다

핸드오프는 "위임"이 아니라 <strong>인수인계</strong>입니다. OpenAI가 <code>transfer_to_sales_agent</code>처럼 도구 호출로 제어권을 넘기는 방식을 핸드오프라고 부르며 시작했고, LangChain 문서도 용어의 출처를 OpenAI로 적습니다.

OpenAI Agents SDK에서 핸드오프는 LLM에게 도구로 보입니다. <code>Refund Agent</code>로의 핸드오프 도구 이름은 기본 <code>transfer_to_refund_agent</code>이고, 새 에이전트가 대화를 인수해 <strong>기본적으로 이전 대화 이력 전체를 봅니다</strong>. SDK 문서가 강조하는 동작 몇 가지는 실무에서 자주 놓칩니다.

- <strong>핸드오프는 자동으로 원래 에이전트에게 돌아오지 않습니다.</strong> 같은 실행 안에서 돌아오게 하려면 되돌아가는 핸드오프를 등록하고, 전문가가 최종 출력 전에 요청하도록 지시해야 합니다. 한 에이전트가 최종 출력을 내면 실행이 끝납니다.
- <strong>가드레일 기본값이 다릅니다.</strong> 입력 가드레일은 기본으로 <strong>첫 에이전트에만</strong> 적용됩니다. 각 목적지 에이전트의 첫 모델 호출 전에 검사하려면 <code>RunConfig(run_handoff_input_guardrails=True)</code>를 켜야 합니다. 출력 가드레일은 최종 출력을 만든 에이전트에만 적용되고, 함수 도구별 검사는 도구 가드레일을 써야 합니다.
- <strong>핸드오프 인자는 별도 스키마입니다.</strong> <code>input_type</code>으로 <code>reason</code>·<code>priority</code> 같은 메타데이터 스키마를 넘길 수 있고, SDK가 JSON을 로컬에서 검증해 <code>on_handoff</code>에 전달합니다. 그런데 <code>is_enabled</code>는 모델이 인자를 돌려주기 <strong>전에</strong> 평가되므로 인자 값에 따라 권한을 판단해야 하면 <code>on_handoff</code> 시작 시점에서 검사하고, 거부 시에는 반환하지 말고 예외를 던져야 합니다. 도구 입력 가드레일은 함수 도구에만 적용되고 핸드오프에는 적용되지 않습니다.
- <strong>서버 관리 대화는 필터를 지원하지 않습니다.</strong> <code>conversation_id</code>, <code>previous_response_id</code>, <code>auto_previous_response_id</code>를 쓰는 대화에서는 핸드오프 입력 필터가 동작하지 않습니다. 목적지가 서버 관리 이력을 상속하면 안 될 때는 명시적 입력으로 별도 실행을 만들고 원래 ID를 재사용하지 않아야 합니다.

LangGraph의 핸드오프는 상태 기반입니다. 도구가 <code>current_step</code>이나 <code>active_agent</code> 같은 상태 변수를 갱신하고, 시스템이 그 변수를 읽어 다른 설정(시스템 프롬프트·도구)을 적용하거나 다른 에이전트로 라우팅합니다. 문서는 구현을 두 갈래로 나눕니다.

1. <strong>미들웨어를 쓴 단일 에이전트</strong>: 에이전트는 하나이고, <code>wrap_model_call</code> 미들웨어가 <code>current_step</code>에 따라 시스템 프롬프트와 도구를 바꿉니다. 상태에는 예를 들어 <code>current_step="triage"</code>, <code>warranty_status</code> 같은 필드가 있고, 도구가 <code>Command(update={...})</code>로 상태를 갱신합니다.
2. <strong>여러 에이전트 서브그래프</strong>: 에이전트들이 별도 노드이고, 핸드오프 도구가 <code>Command(goto="sales_agent", graph=Command.PARENT, update={"active_agent": ..., "messages": [...]})</code>로 부모 그래프의 다음 노드를 지정합니다. 이때 <strong>핸드오프를 촉발한 <code>AIMessage</code>와 그 응답인 <code>ToolMessage</code> 쌍을 반드시 함께 넘겨야</strong> 받는 쪽에서 대화 이력이 온전합니다. 하나라도 빠지면 도구 호출과 응답의 짝이 깨져 모델이 오류를 내거나 이상하게 행동합니다.

여기서 또 하나 짚을 점은 <strong>부모 그래프의 메시지 리듀서는 새 메시지를 기존 목록에 병합하지, 목록을 대체하지 않는다</strong>는 것입니다. 핸드오프가 건너뛰는 것은 현재 서브에이전트 실행의 중간 메시지일 뿐, 이미 부모 그래프에 저장된 이전 에이전트의 대화는 남습니다. 받는 쪽에 더 적은 컨텍스트를 주고 싶으면 공유 트랜스크립트를 바꾸지 말고 <strong>에이전트 호출 전에 메시지를 필터링하거나 미들웨어로 모델 입력을 거르고</strong>, 남긴 도구 호출에는 반드시 짝이 맞는 응답을 남겨야 합니다. 받는 쪽에 핸드오프 맥락이 필요하면 전체 이력을 복사하는 대신 <code>ToolMessage</code>에 요약을 넣으라고 안내합니다.

스웜(<code>langgraph-swarm</code>)은 이 핸드오프를 여러 에이전트 사이의 동적 이양으로 확장한 라이브러리입니다. <code>create_swarm([alice, bob], default_active_agent="Alice")</code>로 묶고, 시스템이 <strong>마지막으로 활성화된 에이전트를 기억</strong>해 다음 상호작용을 그 에이전트로 이어 갑니다. 문서가 강조하는 함정이 셋 있습니다.

- <strong>체크포인터 없이 컴파일하면 스웜이 마지막 활성 에이전트를 잊습니다.</strong> 다중 턴 대화라면 반드시 <code>workflow.compile(checkpointer=checkpointer)</code>로 컴파일해야 합니다.
- <strong>기본 핸드오프 도구는 전체 메시지 이력을 넘깁니다.</strong> <code>create_handoff_tool</code>은 지금까지 스웜에서 생성된 모든 메시지와 성공 안내 <code>ToolMessage</code>를 함께 전달합니다.
- <strong>기본적으로 모든 에이전트가 단일 <code>messages</code> 키를 공유합니다.</strong> 한 에이전트의 내부 이력을 다른 에이전트에게 노출하고 싶지 않으면 <code>alice_messages</code> 같은 별도 상태 스키마를 정의하고 부모 상태와 자식 상태를 변환하는 래퍼를 써야 합니다.

LangChain의 패턴 선택표는 핸드오프의 성격을 잘 요약합니다. 핸드오프는 <strong>사용자와 직접 상호작용</strong>하는 점수가 가장 높고(5/5), 병렬화와 분산 개발은 해당 없음으로 표시됩니다. 다영역 질의 비교에서는 Subagents가 5회 호출·약 9K 토큰인데 핸드오프는 <strong>7회 이상 호출·14K+ 토큰</strong>이었습니다. 순차로만 실행할 수 있어 여러 영역을 동시에 조사하지 못하고, 대화 이력이 쌓이면서 오버헤드가 커지기 때문입니다. 반대로 같은 요청을 반복하는 대화에서는 상태가 유지되어 2회차 호출이 2회로 줄어 총 5회(Subagents는 8회)가 되고, 문서는 "상태 기반 패턴이 반복 요청에서 호출 수를 40–50% 절약한다"고 정리합니다.

| 트레이드오프 | 내용 |
| --- | --- |
| 장점 | 각 에이전트가 사용자와 직접 대화해 자연스러운 인계 경험. 상태가 턴 사이에 유지되어 반복 요청에서 호출 수 절약. 순차 제약(예: 보증 번호 확인 후 환불)을 강제하기 좋음 |
| 비용 | 이력이 누적되어 토큰이 커지고, 병렬화가 어려움. 공유 이력을 통한 정보 노출과 암묵적 결정 충돌 가능. 핑퐁 루프 위험 |
| 실패 지점 | 되돌아오는 핸드오프 미등록, 도구 호출/ToolMessage 짝 누락, 체크포인터 누락, 목적지 가드레일 미실행, 서버 관리 대화에서 필터 무시 |
| 맞는 곳 | 고객지원 티켓 라우팅, 단계별로 자격을 열어 주는 대화 흐름, 전문가가 직접 사용자에게 답하는 멀티스테이지 대화 |

### 2.3 Router + Subagent Isolation: 깨끗한 창으로 나눠 맡긴다

라우터는 제어권을 넘기지 않습니다. 분류 단계가 입력을 보고 어떤 전문 에이전트(들)에게 보낼지 정하고, 결과를 합칩니다. LangChain 문서의 정의는 간단합니다. 라우터는 질의를 분해하고, 0개 이상의 전문 에이전트를 병렬로 호출하고, 결과를 하나의 응답으로 합성합니다. LangGraph에서는 단일 라우팅에 <code>Command(goto=...)</code>, 병렬 팬아웃에 <code>Send</code>를 씁니다.

라우터의 핵심 설계 선택은 상태를 갖느냐입니다. 문서는 이렇게 구분합니다.

- <strong>무상태 라우터</strong>: 요청마다 독립적으로 분류해 보냅니다. 입력 범주가 명확하고 분류가 가볍거나 결정론적이면 이걸 씁니다.
- <strong>다중 턴 대화와 함께 쓰기</strong>: 가장 단순한 방법은 무상태 라우터를 도구로 감싸 대화형 에이전트가 부르게 하는 것입니다. 대화 기억과 컨텍스트는 대화형 에이전트가 맡고 라우터는 무상태로 둡니다. 라우터 자체에 이력을 유지시키는 전체 영속화는 직접 관리할 부분이 많아지고, 에이전트가 바뀔 때 말투가 달라져 대화가 어색해질 수 있어 핸드오프나 서브에이전트 패턴을 검토하라고 권합니다.

라우터와 슈퍼바이저의 차이도 분명합니다. 라우터는 보통 한 번의 분류 호출이나 규칙 기반 논리로 입력을 분류해 보내는 전처리 단계이고, 슈퍼바이저는 대화 컨텍스트를 유지하면서 진화하는 맥락을 보고 다음 행동을 정하는 완전한 에이전트입니다. 문서는 "입력 범주가 명확하고 결정론적이거나 가벼운 분류를 원할 때 라우터를, 대화 인식형의 유연한 오케스트레이션이 필요할 때 슈퍼바이저를" 쓰라고 정리합니다.

여기에 <strong>서브에이전트 격리</strong>가 붙으면 이 패턴의 성격이 완성됩니다. Claude Code 문서에 따르면 비포크 서브에이전트는 <strong>새롭고 격리된 컨텍스트 창</strong>에서 시작합니다. 대화 이력도, 이미 호출한 스킬도, 메인이 이미 읽은 파일도 보지 못합니다. 대신 자기 시스템 프롬프트와 환경 정보, Claude가 작성한 위임 메시지, CLAUDE.md 계층, 시작 시점의 git status 스냅샷을 받습니다. 예외는 포크(fork)로, 부모 대화를 상속합니다.

Claude Agent SDK 문서의 표는 서브에이전트가 받는 것과 받지 않는 것을 더 명시적으로 나눕니다.

| 서브에이전트가 받는 것 | 서브에이전트가 받지 않는 것 |
| --- | --- |
| 자기 시스템 프롬프트(<code>prompt</code>)와 Agent 도구의 프롬프트 | 부모의 전체 대화 이력 |
| 프로젝트 CLAUDE.md(설정 소스에 따라 로드). <code>omitClaudeMd</code>를 켜면 제외 | <code>skills</code>에 명시하지 않은 사전 로드 스킬 내용 |
| 도구 정의(부모에서 상속하거나 <code>tools</code>의 부분집합, 백그라운드 실행용 필터 적용) | 부모의 시스템 프롬프트 |
| 메인 세션의 확장 사고 설정 | |

LangChain 문서도 서브에이전트 입력을 두 모드로 나눕니다. <strong>Isolated(기본)</strong>는 임무 설명만 받아 깨끗하게 시작하고, <strong>Forked</strong>는 부모의 전체 메시지 이력(Deep Agents에서는 시스템 프롬프트까지)을 받습니다. 표의 요약은 이렇습니다. 격리는 "선행 맥락이 거의 필요 없는 집중 작업"에 맞고, 대가는 "부모가 이미 해 둔 것을 다시 도출한다"는 점입니다. 포크는 "부모가 이미 시작한 일을 이어 하는 것"에 맞고, 대가는 "프롬프트가 커지고 격리가 줄어든다"는 점입니다.

Router+격리 조합의 전형적인 구조는 이렇게 됩니다.

1. <strong>분류</strong>: 규칙, 임베딩, 또는 구조화 출력을 내는 분류 LLM 한 번으로 입력을 범주와 하위 질의로 나눕니다. 분류 결과는 코드가 검증합니다.
2. <strong>팬아웃</strong>: 범주별로 격리된 서브에이전트를 병렬 실행합니다. 각 워커는 자기 도메인의 읽기 전용 도구와 짧은 브리프만 받습니다.
3. <strong>합성</strong>: 워커의 요약과 출처만 모아 결정론적 코드나 별도 작성자 에이전트가 최종 답을 만듭니다. 이 작성자도 도구 없이, 받은 요약만으로 씁니다.

| 트레이드오프 | 내용 |
| --- | --- |
| 장점 | 워커당 컨텍스트가 가장 작아 토큰이 절약됨(LangChain: Skills 대비 Subagents가 전체 토큰 67% 적음). 병렬 실행. 범주가 명확하면 분류가 싸고 예측 가능. 워커 권한을 읽기 전용으로 좁히기 쉬움 |
| 비용 | 워커가 부모 맥락을 모르므로 브리프 품질에 의존. 분류 오류가 전체를 잘못 보냄. 워커끼리 결정이 충돌할 수 있음(쓰기 작업에 부적합) |
| 실패 지점 | 브리프에 범위·출력 형식 누락, 라우터의 과신, 워커 결과를 부모가 다시 해석하다 정보 손실, 동일 사실의 중복 조사 |
| 맞는 곳 | 다출처 사실 조사, 문서 Q&A 라우팅, 분류가 명확한 고객 문의 초기 분기, 읽기 전용 병렬 분석 |

## 3. 숫자로 검증한 비용과 효과

멀티 에이전트를 도입할지 판단하려면 "좋아진다"가 아니라 <strong>얼마나 좋아지고 얼마를 내는지</strong>를 봐야 합니다. 2026년 12월 18일 기준으로 1차 문서와 논문에서 확인한 수치를 성격과 함께 정리했습니다.

| 주장 | 확인된 수치 | 출처 | 성격과 주의 |
| --- | --- | --- | --- |
| 멀티 에이전트가 단일 에이전트보다 Research 품질이 높다 | Opus 4 리드 + Sonnet 4 서브에이전트가 단일 Opus 4보다 내부 리서치 평가에서 90.2% 우세 | Anthropic, How we built our multi-agent research system (2025-06-13) | <strong>자사 내부 평가</strong>. 공개 벤치마크 점수가 아니며 다른 벤더·모델과 비교할 수 없음 |
| 성능 차이를 설명하는 요인 | BrowseComp 평가 분산의 95%를 세 요인이 설명, <strong>토큰 사용량 하나가 80%</strong>, 나머지는 도구 호출 수와 모델 선택 | 같은 글 | 분석 결과. "토큰을 더 쓸수록 좋아진다"는 뜻에 가깝고 아키텍처 우월성의 증거가 아님 |
| 토큰 비용 | 에이전트 약 <strong>4×</strong>, 멀티 에이전트 약 <strong>15×</strong> 채팅 대화 | 같은 글 | Anthropic 데이터. 과제 가치가 이 비용을 정당화해야 함 |
| 병렬화의 속도 효과 | 리드가 서브에이전트 3–5개 병렬, 서브에이전트가 도구 3개 이상 병렬 → 복잡한 질의 조사 시간 최대 90% 단축 | 같은 글 | 초기 순차 검색 대비 개선 폭 |
| 서브에이전트가 돌려주는 양 | 수만 토큰을 탐색한 뒤 보통 <strong>1,000–2,000토큰</strong>의 압축 요약 반환 | Anthropic, Effective context engineering for AI agents (2025-09-29) | 문서상 일반적인 크기. 작업에 따라 달라짐 |
| 도구 설명 개선 효과 | 도구를 수십 번 시험해 설명을 다시 쓴 테스트 에이전트가 이후 에이전트의 과제 완료 시간을 약 40% 단축 | Anthropic 멀티 에이전트 글 | 도구 설명·위임 품질이 성능에 직접 영향 |
| 패턴별 호출 수 | 단발 요청: Subagents 4회 / Handoffs·Skills·Router 3회. 반복 요청: Subagents 8회(4+4) / Handoffs 5회(3+2) / Router 6회(3+3) | LangChain 멀티 에이전트 문서 | 문서의 예시 워크플로 기준. 상태 기반 패턴은 반복 요청에서 호출 40–50% 절약 |
| 다영역 조사 토큰 | 언어별 문서 약 2,000토큰 × 3개: Subagents 5회 호출·약 9K 토큰 / Handoffs 7+회·14K+ / Skills 3회·15K / Router 5회·9K | 같은 문서 | Subagents는 Skills보다 전체 토큰 약 67% 적음 |
| 멀티 에이전트 실패율 | 7개 오픈소스 SOTA 멀티 에이전트 프레임워크에서 <strong>41%–86.7%</strong> 실패율 | MAST, arXiv 2503.13657v3 (NeurIPS 2025 D&B) | 벤치마크 과제·연구용 프레임워크 기준(GPT-4 계열·Claude 3 계열 등). 회사 시스템의 실패율이 아님 |
| 지연 개선 사례 | 하네스·샌드박스·세션을 분리한 뒤 p50 TTFT 약 60%, p95 90% 이상 감소 | Anthropic, Scaling Managed Agents (2026-04-08) | 자사 호스팅 서비스 사례. 멀티 에이전트 수치가 아니라 아키텍처 분리의 효과 |

### 3.1 MAST: 멀티 에이전트는 왜 실패하는가

MAST 연구는 멀티 에이전트의 성능 향상이 종종 미미하다는 관찰에서 출발해, 7개 인기 멀티 에이전트 프레임워크의 <strong>1,642개 실행 트레이스</strong>를 주석했습니다. 트레이스 하나는 평균 15,000줄이 넘었고, 150개 트레이스를 6명의 전문 주석자가 근거이론 방식으로 분석해 14개 실패 모드를 3개 범주로 묶었습니다. 세 주석자가 15개 트레이스를 독립적으로 반복 주석해 만든 합의는 κ=0.88이었고, o1 기반 LLM 주석자는 사람과 κ=0.77(보지 못한 2개 시스템·벤치마크에서 0.79)의 일치도를 보였습니다.

| 범주 | 실패 모드와 비중 | 실무 의미 |
| --- | --- | --- |
| 1. 시스템 설계 문제 (44.2%) | 과업 명세 위반 11.8%, 역할 명세 위반 1.5%, <strong>단계 반복 15.7%</strong>, 대화 이력 손실 2.80%, <strong>종료 조건 미인지 12.4%</strong> | 프롬프트·역할·상태 관리·종료 규칙의 설계 결함. "모델이 못해서"가 아니라 설계에서 자주 발생 |
| 2. 에이전트 간 불일치 (32.4%) | 대화 리셋 2.20%, 명확화 질문 실패 6.80%, 과업 이탈 7.40%, 정보 은닉 0.85%, 다른 에이전트 입력 무시 1.90%, <strong>추론-행동 불일치 13.2%</strong> | 정보 전달과 조율의 단절. 프로토콜만으로는 부족하고 더 깊은 "사회적 추론"이 필요하다고 저자들은 봅니다 |
| 3. 과업 검증 (23.5%) | 조기 종료 6.20%, 검증 없음·불완전 8.20%, <strong>잘못된 검증 9.10%</strong> | 최종 단계의 저수준 검사만으로는 부족. 다층 검증이 필요 |

괄호 안 범주 비중은 논문에 보고된 14개 모드 비중의 합산값입니다. 버그를 고치는 데도 단서가 있습니다. ChatDev에서 CPO 에이전트가 CEO 동의 없이 대화를 끝내는 "역할 명세 위반"을 고치려고 CEO가 마지막 말을 하도록 워크플로를 조정했더니, 같은 프롬프트·같은 LLM(GPT-4o)에서 전체 과제 성공률이 9.4% 올랐습니다. 반면 프레임워크 비교에서는 MetaGPT가 ChatDev보다 시스템 설계·상호 불일치 실패가 60–68% 적었지만 검증 실패는 1.56배 많았습니다. <strong>실패를 어디서 줄이는지가 설계 선택에 따라 달라진다</strong>는 뜻입니다.

이 표를 루프 가드 설계에 그대로 대응시키면 이렇게 됩니다.

| MAST 실패 모드 | 대응 가드 |
| --- | --- |
| 단계 반복(15.7%) | <code>(에이전트, 정규화 인자)</code> 지문으로 같은 호출 반복 감지, 핸드오프 재방문 상한 |
| 종료 조건 미인지(12.4%) | 최종 답을 낼 수 있는 에이전트를 지정, 전체 hop·턴·토큰 상한, 종료 조건을 프롬프트와 코드 양쪽에 명시 |
| 추론-행동 불일치(13.2%) | 도구 호출 인자와 권한 봉투를 실행 직전에 독립 검증, 계획과 다른 쓰기 호출은 승인 대기 |
| 과업 명세 위반(11.8%) | 브리프 템플릿에 목표·범위·제외·출력 형식 강제, 결과를 스키마로 검증 |
| 잘못된 검증(9.1%) | 결정론적 검사(존재성·필수 필드·출처 대조)를 LLM 검증 앞에 배치, 샘플 감사 |
| 조기 종료(6.2%) | 완료 조건 체크리스트를 별도 검증자 또는 코드로 확인 |

## 4. 컨텍스트 전달: 전체 이력이 아니라 브리프와 요약

멀티 에이전트에서 품질을 가장 많이 흔드는 결정은 패턴 선택보다 <strong>무엇을 넘기고 무엇을 돌려받는가</strong>입니다. 내려가는 흐름(부모→자식)과 올라오는 흐름(자식→부모)을 따로 설계해야 합니다.

### 4.1 내려가는 흐름: 브리프 네 요소와 예산

Anthropic은 리서치 시스템에서 위임 지침에 <strong>목표, 출력 형식, 도구·출처 지침, 명확한 작업 경계</strong>가 필요하다고 못 박았습니다. 여기에 노력 예산을 붙이면 실무 브리프가 됩니다. 예시는 이렇습니다.

```text
[목표] 환불 소요 기간이 공식 문서와 최근 티켓에서 왜 다르게 보이는지 확인
[범위] 공식 문서(정책·SLA)만. 고객 후기·커뮤니티 제외
[도구] search_docs, get_metrics만. 쓰기 도구 금지
[출력] 핵심 3줄 + 출처 id(문서 앵커 또는 티켓 번호) + 확인하지 못한 항목
[예산] 툴 호출 최대 4회, 마감 60초
```

전체 이력, 브리프, 포크 중 무엇을 넘길지는 작업 성격으로 고릅니다.

| 전달 방식 | 자식이 받는 것 | 토큰 | 충실도·위험 | 맞는 경우 |
| --- | --- | --- | --- | --- |
| 전체 대화 이력 | 부모의 모든 메시지·도구 결과 | 가장 큼. 도구 출력이 그대로 따라감 | 암묵적 결정을 공유하지만, 노출·오염·비용이 큼 | 부모가 이미 시작한 일을 이어 해야 함(포크) |
| 요약 브리프 | 목표·범위·출력 형식·예산·필요한 사실만 | 가장 작음 | 부모 맥락을 다시 도출. 브리프에 없는 것은 모름 | 독립 조사·병렬 워커·읽기 전용 작업 |
| 구조화 상태 전달 | 브리프 + 선택한 상태 키(예: 고객 id, 이전 발견) | 중간 | 계약이 명확하면 재현성 좋음 | 같은 데이터를 여러 워커가 다룰 때 |

LangChain 문서는 서브에이전트 결과를 받는 쪽에 대해서도 경고합니다. 흔한 실패는 "서브에이전트가 도구 호출과 추론을 했지만 최종 메시지에 결과를 넣지 않는 것"이고, 슈퍼바이저는 <strong>최종 출력만 본다</strong>는 점을 프롬프트에 명시하라고 합니다. 필요한 상태 키는 코드에서 <code>Command</code>로 함께 돌려주고, 결과 형식은 프롬프트가 아니라 코드로 강제할 수 있습니다.

### 4.2 Cognition의 반대 논거: 공유하지 않은 결정은 충돌한다

Cognition의 "Don't Build Multi-Agents"(2025-06-12)는 이 흐름에 대한 중요한 반대편입니다. 저자는 두 원칙을 세웁니다.

1. <strong>컨텍스트를 공유하고, 개별 메시지가 아니라 전체 에이전트 트레이스를 공유하라.</strong>
2. <strong>행동은 암묵적 결정을 담고, 충돌하는 결정은 나쁜 결과를 낳는다.</strong>

예시가 직관적입니다. "Flappy Bird 복제본을 만들어라"를 "움직이는 배경과 충돌 판정"과 "위아래로 움직이는 새"로 나눴더니, 한 워커는 마리오풍 배경을, 다른 워커는 게임 에셋과 다른 새를 만들었습니다. 원래 과제 전체를 브리프에 넣어도, 다른 워커가 무슨 결정을 내리는지 서로 볼 수 없으면 스타일과 가정이 어긋납니다. 그래서 저자는 "기본적으로 이 두 원칙을 어기는 아키텍처는 배제하라"고 말하며, 가장 단순한 해법으로 <strong>단일 스레드 선형 에이전트</strong>를, 긴 작업에는 기록을 압축하는 전용 모델을 제안합니다. 그리고 2025년 6월 시점의 Claude Code를 예로 듭니다. 당시 Claude Code는 서브에이전트를 띄우지만 병렬로 작업을 맡기지 않고, 보통 코드를 쓰게 하지 않으며 <strong>잘 정의된 질문에 답하게</strong> 합니다. 그 이유는 메인 에이전트의 맥락 없이는 코드를 쓸 수 없기 때문입니다.

이 반론은 무시할 내용이 아니라 <strong>격리의 적용 범위를 정해 줍니다</strong>. 이 글의 결론은 "격리는 읽기 전용 조사와 압축에 쓰고, 서로 다른 워커의 행동이 일관되어야 하는 쓰기·편집·스타일 결정에는 쓰지 않는다"입니다.

| 작업 성격 | 격리 여부 | 이유 |
| --- | --- | --- |
| 문서·웹·티켓·로그 조사 | 격리(브리프) | 각자 사실만 모으고, 충돌은 인용으로 대조 가능 |
| 대량 자료 요약·분류 | 격리(브리프) | 결과가 사실 요약이라 결정 충돌 위험이 작음 |
| 코드 수정·파일 편집 계획 | 공유(단일 스레드 또는 오케스트레이터 독점) | 행동이 암묵적 결정을 담음. 병렬 편집은 충돌·스타일 불일치 |
| 고객 응답 작성 | 합성 단계 1곳 | 같은 목소리·정책을 유지해야 함 |
| 승인·권한이 걸린 쓰기 | 오케스트레이터 + 사람 승인 | 격리된 워커가 권한을 결정하지 못하게 |

### 4.3 핸드오프에서 이력을 거르는 법

핸드오프는 기본값이 "전체 이력"이므로, 필요하면 명시적으로 거릅니다. OpenAI Agents SDK의 <code>input_filter</code>는 <code>HandoffInputData</code>를 받아 새 값을 반환합니다. 구성 요소는 실행 시작 전 입력 이력(<code>input_history</code>), 핸드오프 턴 이전 항목(<code>pre_handoff_items</code>), 현재 턴 항목(<code>new_items</code>), 스트리밍·세션 이력에는 남기고 모델 입력에서만 대체할 <code>input_items</code>, 활성 <code>run_context</code>입니다. 자주 쓰는 필터로 도구 관련 구조 항목을 제거하는 <code>handoff_filters.remove_all_tools</code>가 있습니다.

주의할 점이 문서에 그대로 적혀 있습니다. <code>remove_all_tools</code>는 <strong>구조화된 도구 항목만</strong> 제거하고, 일반 메시지나 중첩 이력 요약에 이미 복사된 도구 인자·결과는 지우지 않습니다. 같은 응답에서 모델이 함수 호출과 핸드오프를 함께 하면 완료된 호출과 결과가 누락되고, 승인 대기 후 <code>RunState.from_json()</code> 복원이 실패할 수도 있습니다. 중첩 핸드오프 이력(<code>RunConfig.nest_handoff_history</code>)은 <strong>기본 비활성인 베타</strong>이고, 문서가 명시하듯 <strong>마스킹 수단이 아닙니다</strong>. 도구 호출 인자와 출력이 생성된 요약에 남을 수 있습니다. 커스텀 필터가 중첩을 호출하면 <code>input_history</code>·<code>pre_handoff_items</code>·<code>new_items</code>를 먼저 정제해야 합니다. 핸드오프별 필터와 실행 전역 <code>handoff_input_filter</code>가 둘 다 있으면 핸드오프별 필터가 우선합니다.

LangGraph에서는 공유 메시지 목록을 바꾸지 않고 받는 쪽에 덜 보여 주려면 에이전트 호출 전에 메시지를 필터링하거나 미들웨어로 모델 입력을 거르고, 남긴 도구 호출마다 짝이 맞는 응답을 남깁니다. 받는 쪽에 맥락이 필요하면 전체 이력을 복사하는 대신 <code>ToolMessage</code>에 요약을 넣습니다. 공유 트랜스크립트 자체를 바꾸려면 그래프 상태에서 메시지를 삭제해야 합니다.

## 5. 권한 경계와 상태 스키마

멀티 에이전트에서 사고가 나는 방식은 대개 둘입니다. 자식이 하지 말아야 할 도구를 불렀거나, 자식이 부모의 상태나 비밀을 봤거나. 둘 다 프롬프트 문장이 아니라 <strong>실행 코드와 스키마</strong>로 막아야 합니다.

### 5.1 최소 권한: 자식 봉투는 부모보다 넓어질 수 없다

가장 단순하고 강한 규칙은 이렇습니다.

```text
child_tools = (parent_tools ∩ requested_tools) − denied_tools
```

요청은 <strong>권한이 아니라 상한</strong>입니다. 자식이 요청한 도구가 부모에게 없으면 주지 않고, \'요청하지 않았으니 다 받겠지\'도 없습니다. <code>tools</code>를 생략하면 어떻게 되는지가 프레임워크마다 다르므로 반드시 확인해야 합니다.

Claude Code와 Claude Agent SDK 문서에서 확인한 내용은 이렇습니다.

- <strong><code>tools</code>는 생략하면 상속, 나열하면 그 부분집합입니다.</strong> Claude Agent SDK의 <code>AgentDefinition</code>에서 <code>tools</code>를 생략하면 서브에이전트가 쓸 수 있는 <strong>모든 도구</strong>를 받습니다. 나열해도 <strong>사전 승인은 아니고</strong>, 권한 규칙은 그대로 적용됩니다. 빼고 싶은 도구는 <code>disallowedTools</code>로 지정하며, <code>mcp__server</code>, <code>mcp__server__*</code>, <code>mcp__*</code> 같은 MCP 서버 단위 패턴도 받습니다.
- <strong>읽기 전용 분석은 도구 조합으로 표현합니다.</strong> 문서의 예시는 <code>["Read", "Grep", "Glob"]</code>처럼 읽기만 가능한 조합을 주어 문서를 분석하되 수정하지 못하게 합니다. 내장 Explore·Plan 에이전트도 Bash와 MCP는 포함하되 Edit·Write·NotebookEdit를 제외합니다.
- <strong>깊이와 동시성에도 기본 상한이 있습니다.</strong> 서브에이전트는 기본으로 메인 대화 아래 <strong>3단계</strong>까지 서브에이전트를 낳을 수 있고, 깊이 한도에 닿으면 Agent 도구가 제거됩니다(<code>CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH</code>로 변경). 세션당 동시 실행은 기본 <strong>최소 20개</strong>이고, 한도에 닿으면 "Concurrent subagent limit reached" 오류와 함께 재시도하지 말라는 안내가 돌아옵니다(<code>CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS</code>, v2.1.217 이상). 세션 전체에서 낳을 수 있는 총 개수에는 상한이 없습니다.
- <strong><code>maxTurns</code>·<code>skill</code>·<code>autoCompactWindow</code> 같은 필드도 상한입니다.</strong> <code>maxTurns</code>에 닿으면 출력이 부분 결과(partial)로 표시되고 이어서 재개할 수 있습니다(v2.1.246 이상). <code>skills</code>는 처음 32개의 고유 이름까지만 사전 로드됩니다. <code>autoCompactWindow</code>는 100,000토큰 이상으로만 낮출 수 있고 TypeScript SDK v0.3.296 이상에서 동작하며, Python SDK의 <code>AgentDefinition</code>에는 없습니다. <code>omitClaudeMd</code>도 TypeScript v0.3.271 이상 전용입니다.
- <strong>기본 실행 방식은 백그라운드입니다.</strong> Agent SDK 문서에 따르면 메인이 띄운 서브에이전트는 기본적으로 백그라운드에서 돌고 Agent 도구 결과의 상태가 <code>async_launched</code>로 돌아오며 보고는 다음 턴에 도착합니다. 다음 행동에 보고가 필요하면 프롬프트로 기다리게 하거나 <code>background</code> 설정을 조정해야 합니다.
- <strong>출력 스캐닝은 보안 경계가 아닙니다.</strong> Claude Code는 서브에이전트의 최종 보고가 <code>&lt;system-reminder&gt;</code> 태그나 "Human:"으로 시작하는 줄, <code>bypassPermissions</code> 같은 권한 설정을 흉내 내면 백슬래시를 넣거나 경고 줄을 앞에 붙여 메인 대화가 그것을 시스템 출력으로 오인하지 않게 합니다. 하지만 문서 스스로 "스캔은 내용이 악의적인지 판단하지 않으며, 보고가 유도한 도구 호출도 세션 권한 검사와 샌드박스를 거친다. 서브에이전트가 닿을 수 있는 범위를 제한하는 것의 대체물이 아니다"라고 적습니다.

OpenAI Agents SDK에서 확인할 함정은 가드레일 기본값입니다.

| 항목 | 기본값 | 대응 |
| --- | --- | --- |
| 핸드오프 후 목적지 입력 가드레일 | 첫 에이전트에만 적용 | <code>RunConfig(run_handoff_input_guardrails=True)</code> |
| 출력 가드레일 | 최종 출력을 만든 에이전트에만 | 중간 산출물은 도구 가드레일·코드 검증으로 |
| 핸드오프 도구 가드레일 | 함수 도구에만 적용, 핸드오프는 별도 | <code>on_handoff</code> 시작 시 검증, 실패 시 예외 |
| <code>is_enabled</code> 평가 시점 | 모델이 인자를 돌려주기 전 | 인자 값 기반 인가는 <code>on_handoff</code>에서 |
| 서버 관리 대화의 핸드오프 필터 | 미지원 | 별도 실행에 명시적 입력만 넘기고 원래 대화 ID를 재사용하지 않음 |

<strong>자격증명은 아예 자식의 시야 밖에 둡니다.</strong> Anthropic의 "Scaling Managed Agents"(2026-04-08)는 이 문제를 구조로 푼 사례입니다. 초기에는 에이전트가 만든 코드를 자격증명과 같은 컨테이너에서 실행했는데, "프롬프트 인젝션이 자기 환경을 읽게 하는 것만으로 공격자는 신선한 무제한 세션을 만들어 일을 위임할 수 있었다"고 적습니다. 토큰 범위를 좁히는 것은 "모델이 제한된 토큰으로 무엇을 못 하는지에 대한 가정을 인코딩"하는 일시적 완화이고, 구조적 해법은 <strong>토큰을 코드가 실행되는 샌드박스에서 닿지 못하게 하는 것</strong>이었습니다.

- Git은 샌드박스 초기화 때 저장소 토큰으로 복제하고 로컬 원격에 연결해, 에이전트가 토큰을 만지지 않고도 push·pull이 되게 했습니다.
- MCP는 전용 프록시가 세션 토큰으로 볼트에서 자격증명을 꺼내 외부 서비스에 대신 호출하고, 하네스는 자격증명을 전혀 알지 못합니다.

에이전트 런타임에 적용하면 규칙은 간단합니다. <strong>쓰기 도구와 승인 권한은 오케스트레이터 또는 사람에게 두고, 자식은 읽기와 제안만 합니다.</strong> 자식이 반환한 결과는 \'결정\'이 아니라 \'증거\'로 취급하고, 쓰기 호출은 부모가 다시 검증하고 승인 단계를 거칩니다.

### 5.2 상태 스키마 분리: 어디에 무엇이 사는지

상태를 한 덩어리로 두면 자식의 중간 도구 출력이 부모의 대화와 캐시를 오염시키고, 핸드오프 이력에 그대로 섞입니다. 데이터 종류별로 사는 곳을 정합니다.

| 데이터 | 저장 위치 | 누가 보는가 | 수명 |
| --- | --- | --- | --- |
| 사용자 원 요청 | 부모 스레드 상태(체크포인터) | 부모, (필터 시) 자식 | 스레드 |
| 작업 브리프 | 자식 프롬프트(추적 로그에 기록) | 자식 1명 | 한 호출 |
| 자식의 내부 도구 결과·중간 추론 | 자식 컨텍스트 메모리 | 자식 1명 | 호출 종료 시 폐기(감사용으로 남기면 별도 저장소) |
| 자식 보고 요약·출처 | 부모 상태의 <code>findings</code> 같은 전용 키 | 부모 | 스레드 |
| 라우팅 변수(<code>active_agent</code>, <code>current_step</code>) | 부모 상태 | 라우터·모든 노드 | 스레드 |
| 승인·결정 기록 | 부모 상태 + 감사 로그 | 운영·감사 | 정책 기간 |
| 자격증명 | 볼트·프록시, 샌드박스 밖 | 도구 프록시만 | 비밀 정책 |

LangGraph에서 이 분리는 스키마로 드러납니다.

- 미들웨어 핸드오프 예시는 <code>SupportState(AgentState)</code>에 <code>current_step: str = "triage"</code>, <code>warranty_status: str | None = None</code>을 둡니다. 대화 메시지(<code>messages</code>)와 라우팅 상태를 같은 키에 섞지 않습니다.
- 여러 에이전트 서브그래프 예시는 <code>MultiAgentState(AgentState)</code>에 <code>active_agent: NotRequired[str]</code>만 추가합니다.
- 서브에이전트의 체크포인터 기본값은 <strong>상속 모드</strong>로, 호출마다 새 상태로 시작하고 인터럽트를 지원하며 병렬 실행에 안전합니다. 호출 사이에 대화를 누적하고 싶을 때만 <code>checkpointer=True</code>로 \'연속성 모드\'를 씁니다. 다만 서브에이전트는 도구 함수 안에서 호출되므로 LangGraph가 정적으로 발견하지 못해, <code>get_state</code>로 서브에이전트 상태를 볼 수 없습니다. 중첩 상태를 봐야 하면 커스텀 그래프의 노드 함수에서 서브에이전트를 호출해야 합니다.
- 스웜은 기본적으로 모든 에이전트가 <code>messages</code> 한 키를 공유하므로, 내부 이력을 감추려면 <code>alice_messages</code>처럼 에이전트별 키를 가진 커스텀 상태 스키마와 부모↔자식 변환 래퍼를 씁니다.

OpenAI Agents SDK에서도 두 저장소를 구분합니다. 애플리케이션 상태와 의존성은 <code>RunContextWrapper.context</code>에, 모델이 핸드오프 시점에 고르는 메타데이터는 <code>input_type</code>에 둡니다. 전자는 로컬이 아는 값이고 후자는 모델이 채우는 값이라 섞으면 안 됩니다.

### 5.3 무한 핑퐁 방지 가드

루프는 세 층에서 막습니다. 프레임워크 기본값, 애플리케이션 원장, 프롬프트의 종료 조건입니다.

| 층 | 장치 | 확인된 기본값·동작 |
| --- | --- | --- |
| 프레임워크 | OpenAI Agents SDK <code>max_turns</code> | 기본 <code>DEFAULT_MAX_TURNS = 10</code>, 초과 시 <code>MaxTurnsExceeded</code>. <code>None</code>으로 해제 가능하지만 권하지 않음. 핸드오프는 같은 실행 안에서 일어남 |
| 프레임워크 | LangGraph <code>recursion_limit</code> | Python 1.1.4부터 기본 <strong>10,007 슈퍼스텝</strong>, 1.0.6–1.1.3은 10,000. JS는 기본 25. 초과 시 <code>GraphRecursionError</code>. <code>LANGGRAPH_DEFAULT_RECURSION_LIMIT</code> 또는 최상위 <code>recursion_limit</code>으로 조정 |
| 프레임워크 | Claude Code 중첩·동시성 | 중첩 기본 3단계, 세션당 동시 최소 20개. 한도 초과 시 명확한 오류와 재시도 금지 안내 |
| 프롬프트 | 노력 예산 규칙 | Anthropic: 단순 1개·툴 3–10회, 비교 2–4개·각 10–15회, 복잡 10개 이상. 초기 "간단 질의에 50개 소환" 실패를 교정 |
| 애플리케이션 | 핸드오프 원장 | 전체 hop 상한, <code>(from, to)</code> 쌍별 상한, 에이전트 재방문 상한. 초과 시 사람 에스컬레이션 |
| 애플리케이션 | 실행 예산 | 툴 호출 수·토큰·비용·벽시계 마감. 상한 초과 시 부분 결과 반환 |
| 애플리케이션 | 반복 지문 | <code>(에이전트, 정규화 인자)</code> 또는 <code>(도구, 인자, 오류 코드)</code> 반복 감지 |
| 애플리케이션 | 종료 권한 | 최종 답은 지정된 에이전트만, 나머지는 <code>report</code>만 반환 |

특히 <strong>쌍별 상한만으로는 부족합니다.</strong> A→B, B→A는 서로 다른 쌍이라 쌍별 카운트가 각각 1로 남아 핑퐁을 못 잡습니다. 그래서 <code>(에이전트, 목적지)</code> 쌍별 카운트와 <strong>목적지 에이전트의 재방문 횟수</strong>를 함께 봐야 합니다. 이 글의 데모에서 triage→billing→support→billing으로 되돌아오는 핑퐁을 billing 재방문 2회째에서 차단한 것이 그 예다.

<code>recursion_limit</code>을 올려 루프 오류를 없애는 것은 처방이 아닙니다. 기본값에 걸렸다는 것은 루프가 있다는 신호이고, 복잡한 정상 그래프라면 그래도 상한은 업무에서 허용되는 최대 턴·비용에서 역산해야 합니다.

## 6. 실전 Python 구현: 봉투·격리·원장

표준 라이브러리만으로 네 가지를 확인하는 최소 구현을 만들었습니다. 실제 모델 호출 자리에 결정적 스크립트를 넣어, 봉투·격리·예산·원장이 코드로 동작하는지 실행으로 검증했습니다. 파일은 <code>work/multi-agent-demo/orchestration.py</code>입니다.

### 6.1 권한 봉투와 격리 실행

```python
@dataclass(frozen=True)
class Envelope:
    tools: frozenset[str]
    max_tool_calls: int
    max_depth: int
    depth: int = 0

    def child(self, *, request: Iterable[str], deny: Iterable[str] = ()) -> "Envelope":
        # 자식 봉투는 부모보다 넓어질 수 없다(교집합). 요청은 권한이 아니라 상한이다.
        if self.depth >= self.max_depth:
            raise PermissionDenied(f"자식 깊이 {self.depth + 1} > 상한 {self.max_depth}")
        allowed = (self.tools & frozenset(request)) - frozenset(deny)
        return Envelope(
            tools=frozenset(allowed),
            max_tool_calls=max(1, self.max_tool_calls // 2),
            max_depth=self.max_depth,
            depth=self.depth + 1,
        )


def run_subagent(spec: AgentSpec, brief: str, env: Envelope, *, summary_words: int = 32) -> Report:
    # 자식 컨텍스트는 [자기 시스템 프롬프트, 브리프] 둘뿐이다. 부모 히스토리는 넘기지 않는다.
    context = f"{spec.system_prompt}\n[임무] {brief}"
    prompt_words = words(context)
    tools_used: list[str] = []
    denied: list[str] = []

    for tool, arg in spec.plan(brief, env.tools):
        if len(tools_used) + len(denied) >= env.max_tool_calls:
            return Report(spec.name, "툴 호출 예산 초과로 중단", [], tools_used, denied, prompt_words, "budget_exceeded")
        if tool not in env.tools:
            # 모델이 봉투 밖 도구를 불러도 실행하지 않고 denied로 기록만 남긴다.
            denied.append(tool)
            continue
        TOOLS[tool](arg)
        tools_used.append(tool)

    summary, citations = spec.summarize(brief, tools_used)
    summary = " ".join(summary.split()[:summary_words])
    return Report(spec.name, summary, citations, tools_used, denied, prompt_words)
```

<code>run_subagent</code>가 실제 모델을 부르는 구조라면 <code>spec.plan(...)</code> 자리에 모델의 도구 호출 요청이 들어옵니다. 핵심은 <strong>도구 실행 직전에 봉투를 검사하는 것</strong>입니다. 프롬프트에 "쓰기 도구를 쓰지 마세요"라고만 적으면 모델이 어길 수 있습니다. 봉투 밖 호출은 실행하지 않고 <code>denied</code>로 기록해 관측 지표로 남깁니다.

### 6.2 핸드오프 원장

```python
class HandoffRouter:
    def __init__(self, agents, *, max_total_hops=4, max_pair_hops=1, max_visits_per_agent=1):
        self.agents = set(agents)
        self.max_total_hops = max_total_hops
        self.max_pair_hops = max_pair_hops
        self.max_visits_per_agent = max_visits_per_agent
        self.total_hops = 0
        self.pair_hops: dict[tuple[str, str], int] = {}
        self.visits: dict[str, int] = {}

    def handoff(self, state: HandoffState, to: str, reason: str) -> HandoffState:
        if to not in self.agents:
            raise PermissionDenied(f"등록되지 않은 에이전트: {to}")
        self.visits[state.active_agent] = self.visits.get(state.active_agent, 1)
        pair = (state.active_agent, to)
        revisit = self.visits.get(to, 0) + 1
        if (
            self.total_hops >= self.max_total_hops
            or self.pair_hops.get(pair, 0) >= self.max_pair_hops
            or revisit > self.max_visits_per_agent
        ):
            raise HandoffLoopDetected(...)
        self.total_hops += 1
        self.pair_hops[pair] = self.pair_hops.get(pair, 0) + 1
        self.visits[to] = revisit
        state.trace.append(f"{pair[0]}→{pair[1]} ({reason})")
        state.active_agent = to
        state.summary = f"[{to}] {reason}"
        return state
```

### 6.3 실행 결과

로컬에서 <code>python3 orchestration.py</code>로 실행한 출력입니다.

```text
=== 1) 슈퍼바이저(오케스트레이터-워커) 실행 ===
부모 봉투: tools=['delete_record', 'get_metrics', 'issue_refund', 'read_ticket', 'search_docs'] max_tool_calls=8 max_depth=1
- researcher_docs: 봉투=['get_metrics', 'search_docs'] 프롬프트=25단어 사용=['search_docs', 'get_metrics'] 차단=['delete_record']
- researcher_tickets: 봉투=['read_ticket'] 프롬프트=26단어 사용=['read_ticket'] 차단=['issue_refund', 'search_docs']
- report_writer: 봉투=[] 프롬프트=52단어
최종 답: 환불은 3~5영업일 소요되며, 지연은 승인 API 문제입니다. 보상은 별도 규정 확인이 필요합니다.
격리 모드 프롬프트 합계: 103단어 / 전체 이력 공유 시: 2803단어 (부모 이력 900단어×3)
차단된 도구 호출: ['delete_record', 'issue_refund', 'search_docs']

=== 2) 자식이 다시 자식을 부르려 할 때 ===
거부: 자식 깊이 2 > 상한 1

=== 3) 툴 예산 초과 ===
greedy: status=budget_exceeded 호출=4

=== 4) 핸드오프 루프 가드 ===
- 이양: triage→billing (결제 확인 필요) / active=billing
- 이양: billing→support (기술 로그 확인 필요) / active=support
- 핸드오프 차단: billing 재방문 2회째 → 사람 에스컬레이션
최종 상태: active=support hops=2 trace=['triage→billing (결제 확인 필요)', 'billing→support (기술 로그 확인 필요)', 'escalate→human']
```

출력에서 확인할 점 다섯 가지입니다.

1. <strong>봉투가 부모에서 자식으로 좁아집니다.</strong> 부모는 도구 5개를 갖고 있지만 문서 연구원은 <code>search_docs</code>·<code>get_metrics</code>만, 티켓 연구원은 <code>read_ticket</code>만 받았습니다. 쓰기 도구 <code>issue_refund</code>는 금지했고, 문서 연구원이 시도한 <code>delete_record</code>는 실행되지 않고 차단 목록에 남았습니다.
2. <strong>자식 컨텍스트는 작습니다.</strong> 자식 프롬프트는 자기 시스템 프롬프트와 브리프뿐이라 25–52단어입니다. 부모 이력 900단어를 세 자식에게 통째로 넘겼다면 합계는 2,803단어가 됩니다(단어 수 기준 어림치, 실제 과금은 토크나이저로 따로 셉니다). 물론 실제 작업에서는 브리프와 보고가 더 길어지므로 배수는 줄지만 방향은 같습니다.
3. <strong>깊이 상한이 코드로 막습니다.</strong> 자식이 다시 자식을 부르려 하자 깊이 2 > 상한 1로 거부됩니다. 프롬프트의 "추측하지 말 것"이 아니라 코드가 막습니다.
4. <strong>툴 예산이 상한에서 멈춥니다.</strong> 문서 연구원의 예산은 부모 8회의 절반인 4회이고, 예산을 무시하는 에이전트는 4회에서 <code>budget_exceeded</code>로 중단합니다.
5. <strong>핑퐁이 재방문에서 잡힙니다.</strong> triage→billing→support까지는 쌍이 매번 달라 쌍별 카운트로는 안 잡히지만, billing 재방문 2회째에서 차단되고 사람 에스컬레이션으로 빠집니다.

### 6.4 프레임워크에 붙이는 최소 코드

실제 프레임워크에서는 같은 원칙을 그 프리미티브로 옮기면 됩니다. OpenAI Agents SDK에서는 목적지 입력 가드레일을 켜고, 핸드오프에서 도구 구조 항목을 거르고, 턴 상한을 낮춥니다.

```python
from agents import Agent, RunConfig, Runner, handoff
from agents.extensions import handoff_filters

billing = Agent(name="Billing", instructions="결제·환불만 처리한다. 쓰기 도구는 승인 후 호출한다.", tools=[...])
support = Agent(name="Support", instructions="기술 문의만 처리한다.", tools=[...])

triage = Agent(
    name="Triage",
    instructions="환불 문의는 Billing으로, 기술 문의는 Support로 넘긴다. 두 번 이상 되돌아오면 사람에게 넘긴다.",
    handoffs=[
        handoff(billing, input_filter=handoff_filters.remove_all_tools),
        handoff(support, input_filter=handoff_filters.remove_all_tools),
    ],
)

result = Runner.run_sync(
    triage,
    "환불이 왜 오래 걸리나요?",
    max_turns=6,  # 기본 10. 이 워크플로에 맞게 낮춘다.
    run_config=RunConfig(run_handoff_input_guardrails=True),
)
```

LangGraph에서는 서브에이전트를 도구로 감싸고, 입력으로 전체 이력이 아니라 브리프만 넘기며, 핸드오프에는 상태 스키마를 분리합니다.

```python
from langchain.agents import AgentState, create_agent
from langchain.tools import tool
from langgraph.types import Command

researcher = create_agent(model=model, tools=[search_docs], system_prompt="공식 문서만 조사한다.")
researcher_report = create_agent(model=model, tools=[], system_prompt="받은 요약만으로 답을 쓴다.")

@tool("research_docs", description="공식 문서만 조사해 요약과 출처를 돌려준다.")
def call_research_docs(brief: str) -> str:
    # 부모 메시지를 넘기지 않는다. 브리프만 격리된 새 컨텍스트로 전달한다.
    result = researcher.invoke({"messages": [{"role": "user", "content": brief}]})
    return result["messages"][-1].content

supervisor = create_agent(model=model, tools=[call_research_docs], system_prompt="조사는 위임하고 최종 답만 쓴다.")
```

핸드오프를 상태 변수로 구현할 때는 부모 상태 스키마에 라우팅 키만 추가합니다.

```python
from typing import NotRequired

class SupportState(AgentState):
    active_agent: NotRequired[str]

@tool
def transfer_to_billing(runtime: ToolRuntime) -> Command:
    """결제·환불 문의를 Billing 에이전트로 넘긴다."""
    last_ai = next(m for m in reversed(runtime.state["messages"]) if isinstance(m, AIMessage))
    return Command(
        goto="billing_agent",
        update={
            "active_agent": "billing_agent",
            # 핸드오프를 촉발한 AIMessage와 응답 ToolMessage를 쌍으로 넘긴다.
            "messages": [last_ai, ToolMessage(content="Transferred to billing", tool_call_id=runtime.tool_call_id)],
        },
        graph=Command.PARENT,
    )
```

## 7. 안티패턴, 지표, 도입 순서

### 7.1 안티패턴

| 안티패턴 | 증상 | 대신 |
| --- | --- | --- |
| 모든 질의를 멀티 에이전트로 | 간단한 질문에 서브에이전트 여러 개, 비용 15× | 단일 에이전트 + eval 20문항으로 기준선부터 |
| 자식에게 부모 이력 통째로 | 서브에이전트 토큰 폭증, 도구 출력·비밀 노출 | 브리프 4요소 + 요약 회수 |
| 권한을 프롬프트 문장으로만 제한 | 모델이 쓰기 도구를 호출하고 실행됨 | 실행 직전 봉투 검사, 금지 도구는 코드에서 제거 |
| 자식이 자식 낳기 무제한 | 간단한 질의에 50개 서브에이전트 | 깊이 상한 + 노력 예산 규칙 |
| 핸드오프 쌍 상한만 | A↔B 핑퐁이 안 잡힘 | 쌍별 + 재방문 + 전체 hop 상한 |
| 결과를 전부 부모 대화로 회수 | 부모 컨텍스트 오염, 캐시 무효화 | 요약·출처만 전용 상태 키로 |
| 병렬 워커가 각자 스타일·결정 | 결과가 서로 안 맞음(Cognition 예시) | 조사만 격리, 결정·쓰기는 한 곳에서 |
| 핸드오프 후 가드레일이 켜진 줄 앎 | 목적지 입력이 검사되지 않음 | <code>run_handoff_input_guardrails=True</code> |
| <code>recursion_limit</code>만 올려 루프 해결 | 비용·지연 폭발 | 원인 되는 루프를 원장으로 차단 |
| 서브에이전트 설명을 길게 나열 | 설명 합계가 15,000토큰을 넘어 경고 | 설명은 짧게, 자세한 내용은 프롬프트 본문으로 |

### 7.2 운영 지표

| 지표 | 정의 | 나빠지는 신호 | 의미 |
| --- | --- | --- | --- |
| 서브에이전트 호출 수 | 요청당 서브에이전트 실행 수 | 증가 추세 | 과잉 분해 |
| 보고 대 트랜스크립트 비 | 자식 보고 토큰 / 자식 내부 처리 토큰 | 상승(요약이 커짐) | 격리 효과 감소 |
| 차단된 도구 호출 수 | 봉투 밖 호출로 거부된 횟수 | 0이 아닌 급증 | 프롬프트·권한 설명 불일치 |
| 핸드오프 hop·차단 수 | 요청당 평균 hop, 원장 차단 건수 | hop 상승, 차단 증가 | 종료 조건·라우팅 문제 |
| 예산 중단 비율 | <code>budget_exceeded</code>로 끝난 비율 | 상승 | 작업 분할·예산 산정 문제 |
| 재도출 비율 | 자식이 부모가 이미 아는 사실을 다시 조사한 비율 | 상승 | 브리프에 맥락 부족 |
| 요청당 토큰 | 입력·출력·캐시 토큰 합 | 15× 채팅 대비 초과 | 비용 임계값 재검토 |
| 과제 성공률·재시도율 | eval 세트 통과율, 사람 재질문 비율 | 하락 | 전체 설계 점검 |

### 7.3 도입 순서

1. <strong>단일 에이전트 기준선을 만듭니다.</strong> 실제 사용 패턴을 대표하는 약 20개 질의로 성공률·토큰·지연을 기록합니다. Anthropic이 작은 표본으로 시작한 방식입니다.
2. <strong>병목을 분류합니다.</strong> 컨텍스트 초과, 병렬화 부족, 권한 분리 필요, 비용 중 무엇인지 적습니다. 넷 중 어디에도 해당하지 않으면 멀티 에이전트를 도입하지 않습니다.
3. <strong>읽기 전용 서브에이전트 하나만 분리합니다.</strong> 봉투(<code>child = parent ∩ request − deny</code>), 깊이·툴 호출 상한, 브리프 4요소, 요약 회수를 코드로 넣습니다.
4. <strong>패턴을 고릅니다.</strong> 병렬 조사 뒤 중앙 합성이면 Supervisor나 Router+격리, 직접 대화와 순차 제약이면 핸드오프와 원장. 쓰기가 섞이면 쓰기 도구는 오케스트레이터·사람 승인으로 남깁니다.
5. <strong>관측을 붙입니다.</strong> 위 표의 지표를 요청 id·에이전트 이름·hop 번호 단위로 남깁니다. 차단된 도구 호출과 원장 차단은 샘플이 아니라 전수로 기록합니다.
6. <strong>호환성을 지키며 배포합니다.</strong> Anthropic은 에이전트가 실행 도중일 수 있기 때문에 상태를 가진 에이전트 시스템은 모든 인스턴스를 동시에 바꿀 수 없어, 구·신 버전을 함께 돌리며 트래픽을 옮기는 레인보우 배포를 쓴다고 적었습니다. 프롬프트·스키마·권한 봉투 변경도 같은 규칙을 따릅니다.

## 정리

멀티 에이전트의 성패를 가르는 것은 에이전트 수가 아니라 <strong>경계의 선명함</strong>입니다. 단일 에이전트로 끝낼 선을 먼저 긋고, 남은 병목이 컨텍스트·병렬성·권한 중 무엇인지 정하면 패턴은 따라옵니다.

- 중앙에서 통제하고 결과를 모아야 하면 <strong>Supervisor</strong>. 대가는 호출 한 번과 매니저 컨텍스트 증가입니다.
- 대화를 직접 넘겨야 하고 순차 제약·반복 요청이 있으면 <strong>Handoffs/Swarm</strong>. 대가는 누적 이력과 병렬화 상실, 핑퐁 위험입니다.
- 읽기 전용 조사를 깨끗한 창에서 병렬로 돌리고 싶으면 <strong>Router+격리</strong>. 대가는 브리프 의존과 결정 충돌 위험입니다.

숫자는 낙관과 비관을 함께 줍니다. Anthropic은 내부 평가에서 90.2% 향상과 조사 시간 최대 90% 단축을 보고했지만, 그 대가가 채팅 대비 15배 토큰임을 함께 적었습니다. MAST는 연구용 시스템의 실패율 41–86.7%와 실패의 대부분이 설계·전달·검증에서 온다는 점을 보여 줬습니다. 두 자료를 겹쳐 보면 결론은 같습니다. <strong>멀티 에이전트는 품질을 사는 대신 설계 복잡도를 사고, 그 복잡도는 브리프·봉투·스키마·원장으로만 통제된다</strong>는 것입니다.

마지막으로 한 줄. 프롬프트에 "조심해"라고 쓰는 것과 코드에 <code>if tool not in envelope.tools: deny()</code>를 쓰는 것 사이에는 15배의 토큰 차이와 한 번의 사고 차이가 있습니다. 경계는 실행되는 코드에 둡니다.

### 참고한 자료

- Anthropic, How we built our multi-agent research system (2025-06-13): https://www.anthropic.com/research/multi-agent-research-system
- Anthropic, Effective context engineering for AI agents (2025-09-29): https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents
- Anthropic, Building effective agents (2024-12-19): https://www.anthropic.com/research/building-effective-agents
- Anthropic, Scaling Managed Agents: Decoupling the brain from the hands (2026-04-08): https://www.anthropic.com/engineering/managed-agents
- Anthropic, Building agents with the Claude Agent SDK: https://www.anthropic.com/engineering/building-agents-with-the-claude-agent-sdk
- Claude Code Docs, Create custom subagents: https://code.claude.com/docs/en/sub-agents
- Claude Code Docs, Subagents in the SDK: https://code.claude.com/docs/en/agent-sdk/subagents
- LangChain Docs, Multi-agent: https://docs.langchain.com/oss/python/langchain/multi-agent
- LangChain Docs, Subagents: https://docs.langchain.com/oss/python/langchain/multi-agent/subagents
- LangChain Docs, Handoffs: https://docs.langchain.com/oss/python/langchain/multi-agent/handoffs
- LangChain Docs, Router: https://docs.langchain.com/oss/python/langchain/multi-agent/router
- LangChain Docs, Migrate from langgraph-supervisor: https://docs.langchain.com/oss/python/migrate/langgraph-supervisor
- LangChain Reference, langgraph_swarm: https://reference.langchain.com/python/langgraph-swarm
- LangChain Docs, LangGraph Graph API (Recursion limit): https://docs.langchain.com/oss/python/langgraph/graph-api
- OpenAI Agents SDK, Handoffs: https://openai.github.io/openai-agents-python/handoffs/
- OpenAI Agents SDK, Tools (Agents as tools): https://openai.github.io/openai-agents-python/tools/
- OpenAI Agents SDK, Agent orchestration: https://openai.github.io/openai-agents-python/multi_agent/
- OpenAI Agents SDK, Running agents: https://openai.github.io/openai-agents-python/running_agents/
- OpenAI Agents SDK, src/agents/run_config.py (<code>DEFAULT_MAX_TURNS = 10</code>): https://github.com/openai/openai-agents-python/blob/main/src/agents/run_config.py
- Cognition, Don't Build Multi-Agents (2025-06-12): https://cognition.ai/blog/dont-build-multi-agents
- Cemri 외, Why Do Multi-Agent LLM Systems Fail? (arXiv 2503.13657v3, NeurIPS 2025 Datasets and Benchmarks Track): https://arxiv.org/abs/2503.13657
- 이 글의 실행 예제: <code>work/multi-agent-demo/orchestration.py</code> (2026-12-18 로컬 실행 검증)
