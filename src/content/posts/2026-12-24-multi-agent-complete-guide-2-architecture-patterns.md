---
title: "[멀티에이전트 완전 정리 2/4] 멀티에이전트 아키텍처 패턴 총정리: Manager·Handoffs·Pipeline·Parallel·Evaluator 비교"
description: "멀티에이전트 시스템을 설계할 때 자주 쓰는 6가지 아키텍처 패턴(Manager·Handoffs·Pipeline·Parallel·Evaluator-Optimizer·Graph/Hierarchical)의 동작 구조와 선택 기준, 실무 트레이드오프를 비교합니다."
pubDate: 2026-12-24T13:32:00+09:00
tags: ["AI", "Agent", "Multi-Agent", "Architecture", "LangGraph", "OpenAI", "Anthropic"]
draft: false
---

[1편](https://jw0201.github.io/on-tech-blog/posts/2026-12-24-multi-agent-complete-guide-1-definition-usecases/)에서 멀티에이전트가 무엇이고 어디에 쓰이는지 큰 그림을 그렸습니다. 이번 편은 그 안을 채우는 패턴 지도입니다. "에이전트를 어떻게 엮느냐"는 질문에 실무에서 반복되는 답이 여섯 가지로 정리되거든요.

깊은 구현은 [멀티 에이전트 오케스트레이션 실전 설계](https://jw0201.github.io/on-tech-blog/posts/2026-12-18-multi-agent-orchestration-supervisor-handoff-isolation/)에서 이미 다뤘습니다. 핸드오프 루프 가드, 권한 봉투, MAST 실패 모드, Anthropic Research 수치(90.2%, 4배·15배)는 그 글이 기준이니 반복하지 않고 링크만 겁니다. 여섯 패턴은 제어권·컨텍스트·병렬성이라는 잣대로 비교하고 고르는 기준까지 보겠습니다.

## 핵심 요약(TL;DR)

- <strong>패턴은 '제어권을 누가 쥐고 있느냐'로 갈립니다. 매니저가 쥐면 Manager, 전문가에게 넘기면 Handoffs, 코드가 순서를 쥐면 Pipeline입니다.</strong>
- <strong>하위 작업이 미리 정해져 있으면 Parallel, 입력에 따라 달라지면 Manager, 기준을 통과할 때까지 다듬으면 Evaluator-Optimizer, 조건 분기·승인이 필요하면 Graph/Hierarchical입니다.</strong>
- <strong>현업은 한 가지가 아니라 두세 개를 섞습니다.</strong> Router+Pipeline, Manager+Parallel+Evaluator가 흔하고, 루프 상한·집계 규칙·결정론 게이트를 먼저 박아 두는 쪽이 오래 갑니다.

<figure>
  <img src="/on-tech-blog/images/multi-agent-2026/02-multi-agent-architecture-patterns.png" alt="멀티에이전트 아키텍처 패턴 6가지 제어 흐름 비교 다이어그램" width="1920" height="1080" loading="lazy" decoding="async" />
  <figcaption>6가지 패턴의 제어 흐름과 한 줄 요약. 실선은 호출·전달, 점선은 반환·피드백·되돌림입니다. (2026-12-24 공개 문서 기준 직접 제작)</figcaption>
</figure>

## 1. 왜 패턴 이름보다 '제어권'을 먼저 봐야 할까요?

<strong>패턴 이름은 프레임워크마다 다르지만, 실무에서 골라야 하는 건 세 가지입니다.</strong> 다음 단계를 누가 정하는지(제어권), 각 에이전트가 무엇을 보고 기억하는지(컨텍스트), 동시에 돌릴 수 있는지(병렬성)입니다.

Anthropic은 [Building effective agents](https://www.anthropic.com/research/building-effective-agents)에서 워크플로우 다섯 가지(Prompt chaining·Routing·Parallelization·Orchestrator-workers·Evaluator-optimizer)를, OpenAI는 [A practical guide to building agents](https://openai.com/business/guides-and-resources/a-practical-guide-to-building-ai-agents/)에서 Manager와 Decentralized 두 갈래를, LangChain은 Subagents·Handoffs·Skills·Router·Custom workflow를 제시합니다. 이름은 달라도 여섯 가지로 묶으면 실무 고민이 거의 다 들어갑니다(Skills처럼 한 에이전트 안에서 지식을 부르는 기법은 제외).

## 2. 6가지 패턴 한눈에 비교

| 패턴 | 제어권 소유자 | 컨텍스트·상태 기본값 | 병렬 | 대표 프리미티브 | 핵심 함정 |
| --- | --- | --- | --- | --- | --- |
| ① Manager (Orchestrator-Worker) | 중앙 매니저가 끝까지 쥠 | 서브에이전트는 호출마다 새 창, 매니저에는 요약만 | 가능(병렬 호출) | `Agent.as_tool()`, 도구로 감싼 서브에이전트 | 모호한 위임의 중복·누락, 매니저를 한 번 더 거침 |
| ② Handoffs (Swarm) | 대화 중인 에이전트가 통째로 넘김 | 대화 이력 공유(필터로 축소 가능) | 어려움(순차) | `handoffs`·`transfer_to_<agent>`, LangGraph `Command` | 이력 누적, 핑퐁 루프, 자동 복귀 없음 |
| ③ Pipeline (Chaining) | 코드가 순서를 고정 | 단계마다 이전 출력만 받음 | 없음 | 직렬 노드·엣지, 함수 체이닝 | 앞 단계 오류가 뒤로 전파, 예상 밖 입력에 끊김 |
| ④ Parallel (Fan-out/Fan-in) | 코드 또는 분류 단계가 뿌림 | 워커마다 독립된 작은 창 | 핵심 | `Send`, `asyncio.gather`, 병렬 도구 호출 | 집계·충돌 해결 비용, 느린 워커가 전체를 막음 |
| ⑤ Evaluator-Optimizer | 루프 조건(통과·상한)이 멈춤 | 생성기·평가기가 결과물과 피드백만 교환 | 없음(반복) | 생성-평가 루프, 최대 반복·정체 감지 | 자기 채점이 후해짐, 무한 루프, 비용 배수 |
| ⑥ Graph / Hierarchical | 조건부 엣지·상위 리드 | 계층마다 요약을 올리고 내림 | 조합 가능 | LangGraph `StateGraph`·`Command`·서브그래프 | 복잡도 폭발, 다층 디버깅, 홉마다 지연·비용 |

표에서 먼저 볼 줄은 '제어권 소유자'입니다. 최종 답을 쓰는 곳과 사용자와 대화하는 곳이 다르면 상태를 누가 들고 있는지부터 설계해야 하거든요. 병렬이 필요 없으면 ②·⑤는 빠지고, ④와 ①은 하위 작업을 누가 정하느냐로 갈립니다.

## 3. 패턴별 제어 흐름과 함정

### ① Manager — 중앙 매니저가 하위 에이전트를 도구처럼 부릅니다

<strong>매니저 하나가 대화와 최종 답을 소유하고, 전문 에이전트는 도구처럼 호출해 결과만 받아 종합합니다.</strong> OpenAI의 Manager, Anthropic의 Orchestrator-workers, LangChain의 Subagents가 이 구조입니다. 하위 작업을 입력을 보고 매니저가 정하는 점이 Parallel과 다릅니다.

서브에이전트는 보통 무상태라 이전 대화를 기억하지 못합니다. Anthropic도 초기 서브에이전트들이 같은 조사를 중복했다고 적었습니다. 브리프 네 요소와 위임 규칙은 [앞선 글](https://jw0201.github.io/on-tech-blog/posts/2026-12-18-multi-agent-orchestration-supervisor-handoff-isolation/) 4장에 있습니다. 병렬 리서치나 중앙에서 정책·승인을 강제하는 워크플로에 맞고, 터지는 곳은 매니저를 한 번 더 거치는 호출과 모호한 위임에서 오는 중복·누락입니다.

### ② Decentralized (Handoffs) — 제어권을 통째로 넘깁니다

<strong>대화 중인 에이전트가 "이건 네 일이다" 하고 제어권과 대화 상태를 다른 전문 에이전트에게 넘깁니다.</strong> OpenAI Agents SDK에서는 `transfer_to_refund_agent` 같은 도구로 노출되고, 호출되면 넘겨받은 쪽이 사용자를 직접 응대합니다. LangGraph에서는 `Command(goto=..., graph=Command.PARENT)`로 부모 그래프의 다음 노드를 지정합니다.

핸드오프는 자동으로 돌아오지 않습니다. 되돌리는 핸드오프를 등록하지 않으면 전문가가 최종 답을 내는 순간 끝납니다. LangChain 평가표도 핸드오프에 '사용자 직접 상호작용 5점, 병렬화 해당 없음'을 줍니다. 고객지원 트리아지처럼 자격이 단계별로 열리는 대화에 맞고, 함정은 이력 누적·병렬화 불가·핑퐁 루프입니다. 가드레일 기본값과 이력 필터는 [오케스트레이션 글](https://jw0201.github.io/on-tech-blog/posts/2026-12-18-multi-agent-orchestration-supervisor-handoff-isolation/) 2.2절에 있습니다.

### ③ Sequential / Pipeline — 순서를 코드가 고정합니다

<strong>앞 단계의 출력이 다음 입력으로 정해진 순서대로 흐릅니다.</strong> Anthropic의 Prompt chaining이고, 단계 사이에 게이트(프로그램 검사)를 두어 스키마·규칙을 통과하지 못하면 바로 멈춥니다. 엄밀히는 워크플로우에 가깝지만, 실무 멀티에이전트는 파이프라인 뼈대 위에 에이전트 노드를 얹는 경우가 많습니다. 작성 → 번역 → 게시, 추출 → 검증 → 적재가 전형적이고, 1단계 오류가 뒤로 증폭되니 게이트에 구조화 출력 검증과 중단 조건을 둡니다.

### ④ Parallel / Fan-out과 Fan-in — 동시에 뿌리고 모아 합칩니다

<strong>독립된 하위 작업을 동시에 실행하고, 마지막에 집계·충돌 해결을 거쳐 하나로 합칩니다.</strong> Anthropic은 서로 다른 하위 작업을 병렬로 돌리는 나누기(Sectioning)와, 같은 작업을 여러 번 해 다수결하는 투표(Voting)로 나눕니다. LangGraph에서는 `Send`로 팬아웃하고 `Annotated[list[str], add]` 같은 리듀서로 결과를 모읍니다.

Manager와의 차이는 하위 작업이 미리 정해져 있느냐입니다. 정해져 있으면 Parallel, 입력을 보고 오케스트레이터가 쪼개면 Manager입니다. 다출처 검색, 독립 항목 일괄 평가, 위험 분류 투표가 잘 맞고, 집계가 진짜 비용입니다. 워커 결론이 다를 때 승자 규칙이 없으면 사람이 다시 읽어야 하고, 같은 파일에 병렬로 쓰면 충돌하며, 느린 워커 하나가 전체를 막고 비용도 워커 수만큼 곱해집니다.

### ⑤ Evaluator-Optimizer — 기준을 통과할 때까지 주고받습니다

<strong>생성기가 초안을 쓰고 평가기가 기준으로 채점·피드백하면 생성기가 고쳐 쓰는 루프입니다.</strong> Anthropic은 평가 기준이 명확하고 반복 개선이 측정 가능한 가치를 낼 때 이 패턴이 맞다고 합니다. 번역의 뉘앙스, 조사를 더 해야 하는지 판단하는 검색 루프, 테스트 실패를 고쳐 다시 돌리는 코드 루프가 대표적입니다.

종료 조건은 기준 점수 통과, 최대 반복(보통 2~4회), 점수 정체 감지 셋입니다. 평가자는 LLM 하나에 맡기지 말고 스키마 검증·단위 테스트·사실 확인 같은 결정론 검사를 먼저 치르게 하세요. 자기 글을 자기가 채점하면 후해지기 쉽고, 루브릭에 맞추느라 사실과 다른 문장이 다듬어질 수도 있습니다.

### ⑥ Graph / Hierarchical — 조건 분기와 다층 팀으로 조합합니다

<strong>앞의 패턴들을 조건부 분기·상태 머신·다층 조직으로 엮은 형태입니다.</strong> LangGraph의 `StateGraph`에 함수·LLM 호출·에이전트를 노드로 넣고, 조건부 엣지·루프·서브그래프로 흐름을 그립니다. LangChain은 Custom workflow라 부르며, 표준 패턴이 안 맞거나 결정론 로직과 에이전트를 섞어야 할 때 쓰라고 안내합니다.

계층형은 총괄 리드가 팀 리드를, 팀 리드가 워커를 도구처럼 부르는 다층 Manager입니다. 팀이 도메인을 따로 맡을 때 강하지만 위임이 한 겹 늘 때마다 요약 손실과 지연이 쌓이고 장애 지점도 늘어납니다. 승인 게이트가 끼는 장기 프로세스나 권한 등급이 다른 다단계 처리에 맞고, 가장 복잡하니 평평한 패턴으로 먼저 굴려 본 뒤 층을 올리세요. 권한 봉투의 깊이·동시성 상한은 [앞선 글](https://jw0201.github.io/on-tech-blog/posts/2026-12-18-multi-agent-orchestration-supervisor-handoff-isolation/)에 있습니다.

## 4. 어떤 문제에 어떤 패턴을 고르나요?

| 내 상황 | 1순위 | 대안 | 피할 것·주의 |
| --- | --- | --- | --- |
| 하위 작업이 미리 정해져 있고 서로 독립이다 | ④ Parallel | ⑥ Graph로 감싸기 | ② Handoffs(순차 실행) |
| 하위 작업 수·내용이 입력마다 다르다 | ① Manager | ⑥ Hierarchical | ③ Pipeline에 억지로 넣기 |
| 순서가 고정돼 있고 단계마다 검증한다 | ③ Pipeline | 단계 안에 ⑤ 끼워 넣기 | ① Manager (호출만 늘어남) |
| 전문가가 바뀌고 그 전문가가 사용자를 직접 응대한다 | ② Handoffs | ① Manager | 병렬화를 기대하는 것 |
| 품질 기준이 명확하고 초안을 다듬을 여지가 있다 | ⑤ Evaluator-Optimizer | ④ Voting | 상한 없는 루프 |
| 조건 분기·사람 승인·다단계 권한이 있다 | ⑥ Graph/Hierarchical | ③ Pipeline + 게이트 | 층부터 만드는 것 |
| 일관된 결정이 필요하고 직렬 의존이 강하다 | 단일 에이전트 | ③ Pipeline | 멀티에이전트로 쪼개기 |
| 단순 분류·짧은 답, 비용이 민감하다 | 단일 에이전트 + Routing | 소형 모델 라우팅 | ① Manager와 병렬 워커 |

마지막 두 줄이 자주 잊히는 답입니다. Anthropic과 OpenAI 모두 "단일 에이전트를 최대로 끌어올리고, 조건문이 넘치거나 도구가 겹칠 때 쪼개라"고 말합니다. 기준선은 1편과 [앞선 글](https://jw0201.github.io/on-tech-blog/posts/2026-12-18-multi-agent-orchestration-supervisor-handoff-isolation/) 1.1절에 있습니다.

## 5. 코드로 보는 최소 구조

구조만 보여 주는 최소 예시입니다. 노드 함수(`web_search`, `split_question`, `run_worker`, `synthesize`)는 각자 시스템에 맞게 채웁니다.

**① Manager — OpenAI Agents SDK의 에이전트를 도구로 쓰기**

```python
from agents import Agent, Runner

researcher = Agent(name="researcher", instructions="출처 URL과 3줄 요약만. 모르면 모른다고 쓴다.", tools=[web_search])
writer = Agent(name="writer", instructions="받은 조사 메모만으로 초안을 쓴다.")

manager = Agent(
    name="manager",
    instructions="조사를 맡기고, 모은 메모로 초안을 쓰게 한 뒤 하나의 답으로 종합한다.",
    tools=[
        researcher.as_tool(tool_name="research", tool_description="출처를 모아 요약"),
        writer.as_tool(tool_name="draft", tool_description="조사 메모로 초안 작성"),
    ],
)
print(Runner.run_sync(manager, "2027년 에이전트 전환, 국내 기업은 무엇을 준비하나").final_output)
```

매니저가 최종 답을 쓰고 서브에이전트는 호출마다 새 컨텍스트로 돕니다. `researcher`에 쓰기 도구를 넣지 않은 것도 의도로, 권한은 자식 쪽에서 좁힙니다.

**⑥+④ Graph로 조합한 Parallel 팬아웃 — LangGraph의 Send**

```python
from typing import Annotated, TypedDict
from operator import add
from langgraph.graph import StateGraph, START, END
from langgraph.types import Send

class State(TypedDict):
    question: str
    subtasks: list[str]
    findings: Annotated[list[str], add]  # 워커 결과를 모으는 reducer

def plan(state: State) -> dict:
    return {"subtasks": split_question(state["question"])}

def fan_out(state: State):
    return [Send("worker", {"task": t}) for t in state["subtasks"]]  # 워커마다 새 컨텍스트

def worker(task: dict) -> dict:
    return {"findings": [run_worker(task["task"])]}

graph = (
    StateGraph(State)
    .add_node("plan", plan).add_node("worker", worker).add_node("synthesize", synthesize)
    .add_edge(START, "plan")
    .add_conditional_edges("plan", fan_out, ["worker"])
    .add_edge("worker", "synthesize").add_edge("synthesize", END)
    .compile()
)
```

단일 분기는 `Send` 대신 `Command(goto="refund_agent", update={...})`를 씁니다. `findings` 리듀서를 빼먹으면 마지막 워커 결과가 앞 결과를 덮어씁니다.

**⑤ Evaluator-Optimizer — 상한과 정체 감지가 붙은 루프**

```python
MAX_ROUNDS, MIN_SCORE = 3, 0.8

def generate(task: str) -> str: ...
def evaluate(draft: str, rubric: str) -> dict: ...   # {"score": 0~1, "issues": [...]}
def revise(draft: str, issues: list[str]) -> str: ...

def evaluator_optimizer(task: str, rubric: str) -> tuple[str, list[str]]:
    draft = generate(task)
    best_score = -1.0
    for _ in range(MAX_ROUNDS):
        verdict = evaluate(draft, rubric)
        if verdict["score"] >= MIN_SCORE:
            return draft, []
        if verdict["score"] <= best_score:      # 더 나아지지 않으면 멈춘다
            break
        best_score = verdict["score"]
        draft = revise(draft, verdict["issues"])
    return draft, verdict["issues"]             # 상한이면 미해결 목록과 함께 반환
```

마지막 줄이 핵심입니다. 상한에 닿았을 때 초안만 돌려주면 호출한 쪽은 통과한 줄 압니다. 미해결 이슈를 같이 돌려줘야 다음 단계가 판단할 수 있습니다.

## 6. 현업에서는 패턴을 섞어 씁니다

| 조합 | 전형적인 쓰임 | 연결 지점 | 주의 |
| --- | --- | --- | --- |
| Router + Pipeline | 문의·요청을 분류해 고정 절차로 보냄 | 분류 호출 1회 뒤 단계별 처리 | 분류 오류가 전체를 잘못 보냄, 구조화 출력 검증 |
| Manager + Parallel | 리서치·다출처 조사 | 매니저가 쪼개고 워커를 병렬 호출 | 중복 조사, 집계 규칙, 워커 수만큼 비용 |
| Pipeline + Evaluator | 보고서·번역 품질 단계 | 작성 단계 안에 생성-평가 루프 | 반복 상한, 루브릭 외부화 |
| Hierarchical Manager + Leaf Handoff | 상위 리드는 팀 리드를 도구로, 최하위만 사용자와 대화 | 중간 계층은 요약만 주고받음 | 깊이·동시성 상한, 요약 손실 |

### 실무 체크포인트

- <strong>제어권 소유자를 한 문장으로 적습니다.</strong> "최종 답을 누가 쓰고, 사용자와 누가 대화하는가"에 답이 안 나오면 설계가 아닙니다.
- <strong>컨텍스트는 브리프와 요약으로 넘깁니다.</strong> 서브에이전트는 목표·출력 형식·도구·경계를 받고, 이력 필터는 도구 호출과 응답을 짝지어 겁니다.
- <strong>모든 루프와 병렬에 상한을 겁니다.</strong> 턴·반복·깊이·동시 실행·예산, 종료 조건은 모델이 아니라 카운터와 코드로 확정합니다.
- <strong>결정론으로 내릴 수 있는 건 코드로 내립니다.</strong> 분류 규칙, 스키마 검증, 병합 규칙, 승인 게이트가 여기에 해당합니다.
- <strong>패턴별 실패 신호를 관측합니다.</strong> 중복 위임, 핸드오프 핑퐁, 게이트 미통과, 집계 누락, 평가 정체.

## 자주 묻는 질문(FAQ)

### Q1. Manager와 Handoffs 중 무엇을 먼저 봐야 하나요?

최종 답을 한 곳에서 쓰고 합쳐야 하면 Manager, 전문 에이전트가 사용자를 직접 상대해야 하면 Handoffs입니다. OpenAI SDK 문서도 "경계가 정해진 하위 작업만 돕고 대화를 넘겨받지 말아야 하면 `as_tool()`, 대화 제어권을 넘길 때는 핸드오프"라고 구분합니다. 여러 영역을 동시에 조사할 일이 많다면 Handoffs는 답이 아닙니다.

### Q2. Pipeline도 멀티에이전트인가요?

순서를 코드가 정하면 워크플로우로 보는 게 맞습니다. 1편의 기준으로도 그렇습니다. 다만 현업 시스템은 파이프라인 뼈대 위에 에이전트를 노드로 얹는 경우가 많아, "워크플로우 안에 에이전트가 든" 조합이 가장 흔합니다.

### Q3. Evaluator-Optimizer는 몇 번 반복하는 게 좋나요?

2~4회가 현실적입니다. 기준 점수, 최대 반복, 정체 감지, 예산 상한을 모두 걸고, 평가자는 LLM보다 스키마 검증·테스트·사실 확인 같은 결정론 검사를 먼저 통과하게 하세요.

## 정리

여섯 패턴은 경쟁 관계가 아니라 다른 높이의 부품입니다. Manager는 위임과 종합, Handoffs는 대화 인계, Pipeline은 순서 고정, Parallel은 속도, Evaluator-Optimizer는 품질 루프, Graph/Hierarchical은 조건과 계층으로 엮는 그릇입니다.

고를 때는 이름부터 찾지 말고 세 가지를 먼저 적어 보세요. 최종 답을 누가 쓰는가, 하위 작업이 미리 정해져 있는가, 기준을 통과할 때까지 반복할 여지가 있는가. 이 세 답이 패턴을 거의 결정합니다.

### 다음 편 예고 — 3/4

**멀티에이전트의 장단점과 도입 기준: 언제 쪼개고, 언제 단일 에이전트로 남겨야 할까**

### 참고한 자료

- Anthropic: Building effective agents https://www.anthropic.com/research/building-effective-agents
- OpenAI: A practical guide to building agents https://openai.com/business/guides-and-resources/a-practical-guide-to-building-ai-agents/
- OpenAI Agents SDK: Agent orchestration https://openai.github.io/openai-agents-python/multi_agent/ · Handoffs https://openai.github.io/openai-agents-python/handoffs/ · Tools (`as_tool`) https://openai.github.io/openai-agents-python/tools/
- LangChain: Multi-agent https://docs.langchain.com/oss/python/langchain/multi-agent · Router https://docs.langchain.com/oss/python/langchain/multi-agent/router · Custom workflow https://docs.langchain.com/oss/python/langchain/multi-agent/custom-workflow · Subagents https://docs.langchain.com/oss/python/langchain/multi-agent/subagents
- LangGraph: Graph API (`Command`, `Send`) https://docs.langchain.com/oss/python/langgraph/graph-api
- 같은 블로그: 1/4편 https://jw0201.github.io/on-tech-blog/posts/2026-12-24-multi-agent-complete-guide-1-definition-usecases/ · 오케스트레이션 실전 설계 https://jw0201.github.io/on-tech-blog/posts/2026-12-18-multi-agent-orchestration-supervisor-handoff-isolation/
