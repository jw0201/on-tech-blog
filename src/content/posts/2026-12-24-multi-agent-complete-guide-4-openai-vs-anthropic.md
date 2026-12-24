---
title: "[멀티에이전트 완전 정리 4/4] OpenAI vs Anthropic, 멀티에이전트를 바라보는 두 가지 시각 비교"
description: "OpenAI(Agents SDK·A practical guide to building agents)와 Anthropic(Building effective agents·멀티에이전트 Research·Claude Managed Agents)의 멀티에이전트 설계 철학, 공통 원칙, 실무 선택 기준을 비교합니다."
pubDate: 2026-12-24T20:21:00+09:00
tags: ["AI", "Agent", "Multi-Agent", "OpenAI", "Anthropic", "Architecture"]
draft: false
---

[1/4편](https://jw0201.github.io/on-tech-blog/posts/2026-12-24-multi-agent-complete-guide-1-definition-usecases/)은 멀티에이전트의 정의와 쓰임새를, [2/4편](https://jw0201.github.io/on-tech-blog/posts/2026-12-24-multi-agent-complete-guide-2-architecture-patterns/)은 여섯 가지 패턴을, [3/4편](https://jw0201.github.io/on-tech-blog/posts/2026-12-24-multi-agent-complete-guide-3-pros-cons-decision/)은 장단점과 도입 기준을 다뤘습니다. 마지막 편은 두 회사가 문서에 적어 둔 말을 맞붙여 보겠습니다.

결론부터 말하면 출발점은 같고 기본값이 다릅니다. 둘 다 "단일 에이전트부터"라고 말하거든요. OpenAI는 코드와 프리미티브(Manager·Handoffs)를, Anthropic은 워크플로우·에이전트 구분과 격리된 서브에이전트·Managed Agents를 꺼냅니다.

루프 가드·권한 봉투·MAST·Research 수치는 [멀티 에이전트 오케스트레이션 실전 설계](https://jw0201.github.io/on-tech-blog/posts/2026-12-18-multi-agent-orchestration-supervisor-handoff-isolation/)와 앞선 편에 있으니 링크로 대신합니다. 날짜는 2026-12-24 기준입니다.

<figure>
  <img src="/on-tech-blog/images/multi-agent-2026/04-openai-vs-anthropic-multi-agent.png" alt="OpenAI의 Manager·Handoffs와 Anthropic의 Orchestrator-Workers·Managed Agents 격리 구조를 비교한 다이어그램" width="1920" height="1080" loading="lazy" decoding="async" />
  <figcaption>OpenAI와 Anthropic의 다섯 축 비교와 공통 원칙. (2026-12-24 공개 문서 기준 직접 제작)</figcaption>
</figure>

## 핵심 요약(TL;DR)

- <strong>두 회사 모두 "단일 에이전트 역량을 먼저 최대화하고, 정말 필요할 때만 멀티로"라고 말합니다.</strong> OpenAI의 "maximize a single agent’s capabilities first"와 Anthropic의 "find the simplest solution possible..."가 같은 뜻입니다.
- <strong>OpenAI의 기본 위임 단위는 Manager(Agents as tools)와 Handoffs입니다.</strong> 매니저가 전문가를 도구처럼 부르거나(<code>Agent.as_tool()</code>) 대화·제어를 넘기고, 흐름은 선언적 그래프 대신 코드로 짭니다.
- <strong>Anthropic의 기본 위임 단위는 Orchestrator-Workers와 격리된 서브에이전트입니다.</strong> 워크플로우와 에이전트를 구분하고, Managed Agents는 스레드 격리·다이내믹 워크플로·어드바이저·자격증명 격리를 제품화합니다.

## 1. OpenAI와 Anthropic은 멀티에이전트를 어디서부터 보나요?

<strong>둘 다 단일 에이전트에서 출발합니다.</strong> 갈리는 것은 그다음 기본값입니다.

### OpenAI — 단일 에이전트 역량을 먼저 최대화

OpenAI의 [A practical guide to building agents](https://openai.com/business/guides-and-resources/a-practical-guide-to-building-ai-agents/)는 2025년 4월 공개돼 지금은 2026년 1월 15일자입니다.

에이전트를 모델·도구·지시문 세 요소로 정의하고 종료 조건까지 도는 루프로 설명합니다.

> "Our general recommendation is to maximize a single agent’s capabilities first." — 점진적 접근이 더 자주 성공한다.

쪼개는 기준도 증상입니다. 프롬프트에 조건문이 많아 템플릿 관리가 어려울 때(Complex logic), 도구가 겹쳐 오선택이 반복될 때(Tool overload)입니다.

도구는 개수보다 겹침이 문제라서, 15개 이상을 잘 쓰는 구현도 겹치는 10개 미만에서 고전하는 구현도 있다고 적습니다.

### Anthropic — 가장 단순한 해법부터, 복잡도는 필요할 때만

[Building effective agents](https://www.anthropic.com/engineering/building-effective-agents)(2024-12-19)는 워크플로우(정해진 코드 경로)와 에이전트(모델이 스스로 정함)를 먼저 가르고, 다섯 워크플로우(Prompt chaining·Routing·Parallelization·Orchestrator-workers·Evaluator-optimizer)와 에이전트 루프를 제시합니다.

> "find the simplest solution possible, and only increasing complexity when needed"

원칙은 단순함 유지, 계획 단계 노출(투명성), 도구 문서와 테스트로 에이전트-컴퓨터 인터페이스(ACI) 다듬기입니다. 프레임워크 추상화가 디버깅을 어렵게 하니 LLM API에서 직접 시작하라고 합니다. 글 상단에는 지금의 접근은 Managed Agents 문서를 보라는 안내가 있습니다.

Anthropic의 ["멀티에이전트를 언제 쓰나"](https://claude.com/blog/building-multi-agent-systems-when-and-how-to-use-them) 글은 더 직설적입니다. "정교한 멀티에이전트를 몇 달 만들고 나서, 단일 에이전트의 프롬프트 개선만으로 같은 결과가 나왔다는 팀을 봤다"고 적습니다.

멀티가 이기는 조건은 셋(컨텍스트 오염, 병렬 가능, 전문화)으로 좁히며, 동등한 과제에서 토큰은 보통 3–10배 더 든다고 밝힙니다.

## 2. OpenAI의 기본 위임 단위는 무엇인가요?

<strong>Manager(Agents as tools)와 Handoffs, 두 가지입니다.</strong> [Agents SDK 문서](https://openai.github.io/openai-agents-python/multi_agent/)는 최종 답을 한 에이전트가 쥐고 결과를 합치면 Agents as tools, 라우팅 자체가 워크플로우이고 전문가가 사용자와 직접 대화하면 Handoffs라고 정리합니다.

### Manager — 매니저가 끝까지 통제합니다

매니저가 <code>Agent.as_tool()</code>로 감싼 전문가를 도구처럼 부르고 최종 답을 직접 씁니다. 통제하는 에이전트 하나가 사용자 접근까지 가질 때 맞고, 공유 가드레일을 한곳에서 강제하기도 쉽습니다.

### Handoffs — 대화와 제어권을 넘깁니다

triage가 주제를 판별해 전문가에게 넘기면 그 전문가가 활성 에이전트로 사용자와 대화합니다. SDK에서 핸드오프는 도구(함수)의 한 종류이고 최신 대화 상태를 함께 넘깁니다(필터로 축소는 [앞선 글](https://jw0201.github.io/on-tech-blog/posts/2026-12-18-multi-agent-orchestration-supervisor-handoff-isolation/) 4장). 다만 문서가 강조하는 함정이 있습니다.

> "A handoff does not automatically return control to the previous agent." — 되돌아오려면 역핸드오프를 등록하고 전문가가 최종 출력 전에 요청하게 해야 합니다.

어느 핸드오프가 일어났는지는 결과의 <code>HandoffOutputItem.target_agent</code>로 확인할 수 있습니다.

### 코드 우선(code-first) 오케스트레이션과 SDK 기본 부품

가이드는 그래프를 미리 선언하는 방식과 코드로 흐름을 짜는 방식을 비교하며 Agents SDK가 code-first를 택했다고 밝힙니다. SDK 문서도 "LLM에 맡기기"와 "코드로 정하기" 두 갈래를 제시합니다.

코드 쪽은 구조화 출력으로 분류한 뒤 다음 에이전트 고르기, 체이닝, 생성-평가 루프, <code>asyncio.gather</code> 병렬이고 속도·비용·성능에서 더 결정적이라고 적습니다.

가드레일은 계층 방어입니다. 관련성·안전 분류기, PII 필터, 규칙 기반 차단과 함께 <strong>도구 위험 등급</strong>(읽기 전용 여부, 되돌릴 수 있는지, 권한, 금전 영향)을 매겨 고위험 도구는 실행 전 검사·승인으로 보냅니다.

SDK는 낙관적 실행이 기본이라 출력 생성과 동시에 가드레일을 돌리고 위반 시 예외를 던집니다. 사람 개입 트리거는 실패 한도 초과와 고위험 행동(주문 취소·큰 환불·결제)입니다. [트레이싱](https://openai.github.io/openai-agents-python/tracing/)은 기본 켜짐으로 LLM 생성·도구 호출·핸드오프·가드레일을 한 트레이스의 스팬으로 남깁니다(ZDR 조직은 사용 불가).

```python
from agents import Agent

refund = Agent(name="Refund", instructions="환불 규정을 확인해 처리합니다.")
order = Agent(name="Order", instructions="배송·주문 문의를 처리합니다.")

# ① Manager(Agents as tools): 매니저가 도구처럼 부르고 최종 답을 직접 쓴다
manager = Agent(name="Manager", instructions="최종 답은 당신이 씁니다.",
                tools=[refund.as_tool(tool_name="ask_refund", tool_description="환불 가능 여부 확인")])
# ② Handoffs: 제어권을 넘긴다. 자동 복귀는 없으니 역핸드오프를 등록한다
triage = Agent(name="Triage", instructions="주제를 판별해 전문가에게 넘깁니다.", handoffs=[order])
```

## 3. Anthropic의 기본 위임 단위는 무엇인가요?

<strong>오케스트레이터-워커(리드 + 서브에이전트)이고, 격리는 컨텍스트와 자격증명 두 층에서 다룹니다.</strong> Building effective agents의 Orchestrator-workers에서 시작해 Research 시스템을 거쳐 Claude Managed Agents로 제품화됐습니다.

### Orchestrator-workers — 작업을 입력에 따라 쪼갭니다

중앙 LLM이 하위 작업을 <strong>동적으로</strong> 분해해 워커에게 위임하고 결과를 합성합니다. 하위 작업이 미리 정해진 병렬화와 달리 입력을 보고 쪼갭니다. 여러 파일을 고치는 코딩, 여러 출처를 모아 비교하는 검색이 예입니다.

### Research 시스템 — 서브에이전트는 압축과 분리를 위해 돕니다

[How we built our multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system)(2025-06-13)에서 리드는 서브에이전트를 병렬로 만들어 각자 다른 측면을 조사하게 합니다. 서브에이전트는 자기 컨텍스트 창에서 조사해 핵심 토큰만 리드로 돌려주고(압축), 탐색 경로가 달라 경로 의존성도 줄어듭니다. 수치와 운영 팁은 [앞선 글](https://jw0201.github.io/on-tech-blog/posts/2026-12-18-multi-agent-orchestration-supervisor-handoff-isolation/) 3장에 있습니다.

이 글은 같은 컨텍스트를 공유해야 하는 영역은 멀티에 잘 맞지 않고, 대부분의 코딩 작업은 리서치보다 병렬화할 거리가 적다고 경고합니다.

### Claude Managed Agents — 격리와 위임을 제품으로

2026년 [멀티에이전트 오케스트레이션 문서](https://platform.claude.com/docs/en/managed-agents/multiagent-orchestration)는 한 세션 안의 협업을 셋으로 정리합니다.

1. <strong>서브에이전트 위임</strong> — 서브에이전트마다 자기 세션 스레드(대화 이력·모델·시스템 프롬프트·도구·MCP·스킬)를 갖고, 아카이브 전까지 후속 메시지를 보낼 수 있습니다. 위임은 1단계만, 동시 자식 스레드는 25개(대기 중 포함)까지입니다.
2. <strong>다이내믹 워크플로</strong> — 에이전트가 여러 에이전트를 단계별로 돌리는 프로그램을 직접 씁니다. 서버가 백그라운드 워크플로 런으로 실행하고 런의 스레드에는 후속 메시지를 보낼 수 없습니다. 감사·마이그레이션·딥 리서치에 권합니다.
3. <strong>어드바이저</strong> — 계획·최종 검토 같은 순간에만 더 강한 모델에 자문하고 어드바이저 요율로 과금됩니다.

설정은 <code>multiagent</code> 블록(<code>type: multiagent_20261001</code>)에서 켜고 끕니다. 인라인 에이전트까지 기본 허용, 허용 목록은 목록당 20개까지, 참조 에이전트는 정의 시점 버전으로 고정됩니다. 워크플로도 토큰을 쓰니 세션 예산으로 상한을 걸라고 합니다.

격리 구조는 [Scaling Managed Agents](https://www.anthropic.com/engineering/managed-agents)(2026-04-08)에 있습니다. 모델과 하네스("뇌"), 샌드박스와 도구("손"), 세션 로그를 분리했고, 배경과 효과 수치는 [앞선 글](https://jw0201.github.io/on-tech-blog/posts/2026-12-18-multi-agent-orchestration-supervisor-handoff-isolation/)에 있습니다.

[보안 경계 문서](https://platform.claude.com/docs/en/managed-agents/secure-deployment-risks) 표를 보면 에이전트 루프·세션 이력·볼트 자격증명은 Anthropic 서버에, bash·파일 도구는 세션별 격리 컨테이너에, MCP 자격증명은 샌드박스 밖에 있습니다. 다만 "샌드박스 밖으로 절대 나가면 안 되는 데이터는 넣지 말라"는 경고가 있고 ZDR·HIPAA 대상이 아니니, 규제 산업은 이 줄부터 확인해야 합니다.

## 4. 두 회사의 시각을 한눈에 비교하면?

| 비교 축 | OpenAI | Anthropic |
| --- | --- | --- |
| 철학·출발점 | 단일 에이전트 역량을 먼저 최대화. 조건문 많은 프롬프트, 도구 겹침이 쪼개는 신호 | 가장 단순한 해법부터. 워크플로우·에이전트를 구분하고 복잡도는 증명될 때만 |
| 기본 위임 단위 | Manager(Agents as tools)와 Handoffs, 두 프리미티브 | Orchestrator-Workers(리드 + 서브에이전트). Managed Agents의 스레드·워크플로·어드바이저 |
| 제어권 | 코드 우선(code-first). 선언적 그래프 대신 코드로 흐름을 짜고 LLM 위임과 섞음 | 워크플로우는 코드 경로, 에이전트는 모델 자기 주도. 미리 정해지면 병렬화, 아니면 Orchestrator-Workers |
| 컨텍스트·권한 격리 | 매니저는 요약 회수, 핸드오프는 대화 상태 이관. 가드레일·도구 위험 등급·사람 개입 | 서브에이전트는 독립 컨텍스트로 요약만 반환. Managed Agents는 스레드·샌드박스·볼트 격리 |
| 실무 적합 시나리오 | 대화형 분류·라우팅(Handoffs), 최종 답의 주인이 분명한 매니저 구조, 기존 코드와 붙는 흐름 | 열린 리서치·병렬 조사, 컨텍스트 오염이 큰 업무, 호스팅·격리·감사가 필요한 장기 실행 |

## 5. 두 회사가 합의하는 공통 원칙은 무엇인가요?

<strong>"단일 에이전트 + 좋은 도구부터 최대한 버티고, 정말 필요할 때만 멀티로 간다"입니다.</strong> 표현과 근거만 다를 뿐 순서는 같습니다.

| 원칙 | OpenAI의 표현 | Anthropic의 표현 | 실무 해석 |
| --- | --- | --- | --- |
| 단일부터 | "maximize a single agent’s capabilities first" | "find the simplest solution possible, and only increasing complexity when needed" | 쪼개기 전에 도구를 늘려 단일 기준선을 먼저 측정 |
| 쪼개는 신호 | 조건문이 많은 프롬프트, 겹치는 도구 | 컨텍스트 오염, 병렬 가능, 전문화가 도구 선택을 돕는 경우 | 에이전트 수가 아니라 증상으로 판단 |
| 복잡도는 증거로 | 점진적 접근이 더 자주 성공, 모델은 평가로 고르기 | "add complexity only when it demonstrably improves outcomes" | 평가 세트 전후 비교 없이 구조를 바꾸지 않음 |
| 사람 게이트 | 실패 한도 초과·고위험 행동에서 사람 개입, 가드레일 계층 방어 | 샌드박스 테스트, 승인 체크포인트, 최대 반복 같은 중지 조건 | 되돌리기 어려운 행동은 승인 대기 |
| 도구가 곧 프롬프트 | 도구 이름·파라미터·설명을 명확히 | ACI를 문서화와 테스트로 정성껏 설계 | 도구 설명 품질이 성능을 좌우 |

빠진 항목도 짚으면, OpenAI는 가드레일·사람 개입·트레이싱 같은 운영 부품이 더 구체적이고 Anthropic은 컨텍스트·자격증명 격리를 더 깊게 다룹니다.

## 6. 실무에서는 어느 쪽을 골라야 할까요?

<strong>제품의 대화 구조, 작업의 병렬성, 격리·호스팅 요구 세 가지로 나누면 대개 답이 나옵니다.</strong> 팀 규모보다 "최종 답을 누가 쓰는가"와 "어디서 실행·감사되는가"가 더 큰 기준입니다.

| 상황 | 먼저 볼 패턴 | 왜 | 조심할 점 |
| --- | --- | --- | --- |
| 고객지원 분류·라우팅(전문가 직접 응대) | OpenAI Handoffs | 넘긴 뒤 전문가가 활성 에이전트로 대화 | 자동 복귀 없음. 역핸드오프 등록과 핑퐁 상한 |
| 매니저가 최종 답을 쓰고 합성 | Manager(Agents as tools) 또는 Orchestrator-Workers | 최종 답의 주인이 분명하고 공유 가드레일을 한곳에 | 모호한 위임의 중복·누락, 매니저를 한 번 더 거치는 지연 |
| 열린 리서치·병렬 조사(컨텍스트가 넘침) | Orchestrator-Workers, Managed Agents 다이내믹 워크플로 | 독립 갈래를 병렬로 돌리고 요약만 회수 | 토큰·지연 배수, 세션 예산 상한 필수 |
| 기존 코드와 붙는 순차·분기·평가 루프 | OpenAI code-first와 SDK 트레이싱 | 코드로 흐름을 고정해 예측 가능하게 | 흐름이 커지면 구조가 코드에 숨어 테스트·문서화 필요 |
| 장기 실행 + 격리·감사(자격증명 분리, 세션 로그) | Claude Managed Agents | 스레드·샌드박스·볼트 격리와 세션 예산을 제품이 제공 | ZDR·HIPAA 대상 아님, 위임 1단계·동시 25 스레드, 벤더 호스팅 전제 |
| 규제 산업·온프레미스·자체 샌드박스 | 패턴만 가져와 자체 런타임(양쪽 문서가 권하는 기본 부품) | 데이터·자격증명 위치를 직접 통제 | 직접 만들면 예산·트레이스·가드레일도 직접 붙여야 |

두 회사 모두 프레임워크를 얇게 쓰라고 합니다. 이름만 다른 에이전트를 늘리거나 도구 설명을 대충 쓰거나 예산 상한 없이 여는 게 흔한 실수입니다. 안티패턴과 예산 가드는 [3/4편](https://jw0201.github.io/on-tech-blog/posts/2026-12-24-multi-agent-complete-guide-3-pros-cons-decision/) 6–7장에 있습니다.

## 7. 4부작을 마무리하며

네 편을 한 줄씩 줄이면, [1/4편](https://jw0201.github.io/on-tech-blog/posts/2026-12-24-multi-agent-complete-guide-1-definition-usecases/)은 정의와 쓰임새, [2/4편](https://jw0201.github.io/on-tech-blog/posts/2026-12-24-multi-agent-complete-guide-2-architecture-patterns/)은 여섯 패턴, [3/4편](https://jw0201.github.io/on-tech-blog/posts/2026-12-24-multi-agent-complete-guide-3-pros-cons-decision/)은 장단점·도입 기준·Cognition 반론·안티패턴·예산 가드레일, 이번 편은 두 회사 시각 비교입니다.

OpenAI는 "코드가 흐름을 쥐고, LLM이 필요할 때 위임한다", Anthropic은 "모델이 스스로 계획하고, 격리된 워커가 병렬로 돕는다" 쪽입니다. 옳고 그름보다 기본값이 다릅니다.

둘 다 단일에서 시작하고 평가로 개선이 증명될 때만 복잡도를 올리라고 말합니다. 트레이스와 평가 세트, 예산 상한 없이 붙인 멀티에이전트는 어느 패턴이든 비용만 늘리기 쉽습니다.

## 자주 묻는 질문(FAQ)

### Q1. OpenAI가 멀티에이전트에 더 적극적인가요?

아닙니다. OpenAI 가이드도 "단일 에이전트 역량을 먼저 최대화하라"고 적습니다. 차이는 그다음 기본값입니다.

OpenAI는 SDK 프리미티브와 가드레일·트레이싱을 코드로 쓰게 하고, Anthropic은 워크플로우·에이전트 구분 뒤에 격리된 서브에이전트와 Managed Agents를 둡니다.

### Q2. Handoffs와 Orchestrator-Workers의 실질 차이는 무엇인가요?

제어권과 최종 답의 주인입니다. Handoffs는 대화와 제어를 전문가에게 넘기고 자동으로 돌아오지 않습니다.

Orchestrator-Workers는 리드가 제어를 쥐고 서브에이전트에서 요약만 회수해 합성합니다. 라우팅·상담에는 Handoffs, 조사·합성에는 Orchestrator-Workers가 먼저 맞습니다.

### Q3. Claude Managed Agents의 격리는 어디까지 보장되나요?

에이전트 루프·세션 이력·볼트 자격증명은 Anthropic 서버에, bash·파일 도구는 세션별 격리 컨테이너에, MCP 자격증명은 샌드박스 밖에 있습니다.

다만 샌드박스 밖으로 절대 나가면 안 되는 데이터는 넣지 말라는 경고가 있고 ZDR·HIPAA 대상도 아니라, 규제 산업은 별도 검토가 필요합니다.

## 정리

두 회사의 문서를 나란히 놓고 보면 방향은 같습니다. 단일 에이전트와 좋은 도구로 먼저 버티고, 평가로 이득이 증명될 때만 쪼개라는 것입니다.

OpenAI는 그 단위를 코드와 두 프리미티브로, Anthropic은 워크플로우·에이전트 구분과 서브에이전트·호스팅 플랫폼으로 구현했습니다. 내 제품의 대화 구조와 최종 답의 주인, 격리·감사 요구를 먼저 적고 그다음에 패턴을 고르면 됩니다.

### 참고한 자료

- 기준일 2026-12-24, 아래 원문을 직접 확인했습니다.
- OpenAI: A practical guide to building agents (2025-04) https://openai.com/business/guides-and-resources/a-practical-guide-to-building-ai-agents/ · Agents SDK https://openai.github.io/openai-agents-python/multi_agent/ · Tracing https://openai.github.io/openai-agents-python/tracing/
- Anthropic: Building effective agents (2024-12-19) https://www.anthropic.com/engineering/building-effective-agents · Multi-agent research system (2025-06-13) https://www.anthropic.com/engineering/multi-agent-research-system · Scaling Managed Agents (2026-04-08) https://www.anthropic.com/engineering/managed-agents
- Anthropic: Building multi-agent systems https://claude.com/blog/building-multi-agent-systems-when-and-how-to-use-them
- Claude Platform Docs: Multiagent orchestration https://platform.claude.com/docs/en/managed-agents/multiagent-orchestration · Security boundaries https://platform.claude.com/docs/en/managed-agents/secure-deployment-risks
