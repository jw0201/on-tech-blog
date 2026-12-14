---
title: "PydanticAI와 LangGraph, 실무 에이전트 구조를 고르는 기준"
description: "타입이 있는 단일 에이전트(PydanticAI)와 상태 그래프 오케스트레이션(LangGraph)을 상태 복잡도, 출력 검증, 디버깅, 팀 유지보수성 기준으로 비교하고 선택 체크리스트를 정리합니다."
pubDate: 2026-12-14
tags: ["AI", "Agent", "PydanticAI", "LangGraph"]
draft: false
---

에이전트를 처음 붙일 때는 프레임워크 선택이 거의 문제가 되지 않습니다. 모델 하나에 도구 두세 개를 붙이면 PydanticAI든 LangGraph든 반나절이면 데모가 돕니다. 차이는 그다음에 옵니다. 승인 단계가 하나 붙고, 실패한 작업을 이어서 재개해야 하고, 두 달 뒤 다른 사람이 이 코드를 고쳐야 할 때입니다.

두 도구는 경쟁 제품이라기보다 서로 다른 문제를 풉니다. **PydanticAI는 하나의 에이전트 루프를 타입과 함께 감싸는 도구**이고, **LangGraph는 상태와 분기를 그래프로 직접 선언하게 해주는 도구**입니다. 그래서 "어느 쪽이 더 좋은가"는 답이 되지 않고, "이 워크플로를 코드로 표현했을 때 상태와 분기가 몇 개인가"가 답이 됩니다.

## 두 도구가 실제로 맡는 일

PydanticAI에서 개발자가 만드는 것은 에이전트 하나입니다. 모델, 지시문, 도구 집합, 출력 타입이 그 단위이고, 모델과 도구 사이를 도는 반복은 프레임워크가 처리합니다. 출력은 Pydantic 모델로 검증되고, 검증에 실패하면 모델에게 오류를 돌려주고 다시 시도합니다.

LangGraph에서 개발자가 만드는 것은 상태 스키마다. 어떤 필드가 있고, 어떤 노드가 어떤 필드를 갱신하며, 어떤 조건에서 어디로 이동하는지를 직접 선언합니다. 재시도와 대기, 사람 승인은 노드와 엣지, 그리고 체크포인터로 표현합니다.

LangChain은 이 둘의 아래쪽에 깔린 생태계로 보는 편이 정확합니다. 로더, 리트리버, 모델 통합은 LangChain에서 가져오고, 오케스트레이션은 LangGraph로, 계약은 PydanticAI로 잡는 조합이 흔합니다.

## PydanticAI: 계약이 명확한 단일 에이전트

지원 티켓을 분류하는 에이전트를 예로 봅니다. 환불 요청은 사람이 보게 하고, 결제 문의는 우선순위를 낮추지 못하게 하는 규칙이 있습니다.

```python
from dataclasses import dataclass

from pydantic import BaseModel, Field
from pydantic_ai import Agent, ModelRetry, RunContext

MODEL = "openai:gpt-5"  # 운영에서는 설정에서 주입합니다


class TicketDecision(BaseModel):
    category: str = Field(description="billing, bug, account 중 하나")
    priority: int = Field(ge=1, le=5)
    summary: str
    needs_human: bool


@dataclass
class Deps:
    orders: "OrderRepository"


triage = Agent(
    MODEL,
    deps_type=Deps,
    output_type=TicketDecision,
    instructions=(
        "지원 티켓을 분류합니다. 주문 관련 문의는 get_order로 먼저 확인하고, "
        "환불 요청은 needs_human을 true로 둡니다."
    ),
)


@triage.tool
async def get_order(ctx: RunContext[Deps], order_id: str) -> dict:
    """주문 ID로 결제 상태와 배송 상태를 조회합니다."""
    order = await ctx.deps.orders.get(order_id)
    if order is None:
        raise ModelRetry(f"{order_id} 주문이 없습니다. ID를 다시 확인하세요.")
    return {"status": order.status, "paid_at": order.paid_at.isoformat()}


@triage.output_validator
def check_rules(value: TicketDecision) -> TicketDecision:
    if value.category == "billing" and value.priority < 3:
        raise ModelRetry("결제 문의는 priority를 3 이상으로 올려 주세요.")
    return value


result = triage.run_sync(
    "주문 8812가 두 번 결제된 것 같아요",
    deps=Deps(orders=repo),
)
print(result.output.category, result.output.priority, result.output.needs_human)
```

이 구조의 장점은 경계가 분명하다는 점입니다. 도구는 `async` 함수이고, 의존성은 `deps_type`으로 타입이 잡히고, 최종 출력은 `output_type` 하나로 고정됩니다. `output_validator`가 던진 `ModelRetry`는 모델에게 오류 메시지로 전달되어 한 번 더 시도하게 만듭니다. 즉 "형식이 틀리면 모델이 스스로 고친다"는 동작이 프레임워크 기본값입니다.

테스트도 함수 단위로 잘립니다. 도구 함수는 의존성을 가짜로 넣어 직접 호출하고, 검증기는 순수 함수라 값만 넣어 확인하면 됩니다. 에이전트 전체 흐름은 테스트용 모델 구현으로 고정된 응답을 흘려보내면 결정적으로 돌릴 수 있습니다.

한계도 분명합니다. 승인 대기나 며칠에 걸친 재개처럼 **요청 사이에 상태가 살아 있어야 하는 흐름**은 직접 만들게 됩니다. 중간 상태를 어딘가에 저장하고, 저장된 지점에서 도구 호출을 다시 이어 붙이는 코드는 금방 늘어납니다.

## LangGraph: 상태와 분기를 코드로 고정한다

같은 문제를 "검색 → 초안 → 승인 → 발송" 흐름으로 바꾸면 그래프가 어울립니다. 초안이 비면 최대 세 번까지 다시 검색하고, 외부로 나가는 발송 전에는 사람이 확인해야 합니다.

```python
from typing import Literal, TypedDict

from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, interrupt


class ReviewState(TypedDict):
    question: str
    documents: list[str]
    draft: str
    attempts: int
    approved: bool


def retrieve(state: ReviewState) -> dict:
    return {
        "documents": search(state["question"]),
        "attempts": state["attempts"] + 1,
    }


def write_draft(state: ReviewState) -> dict:
    return {"draft": generate(state["question"], state["documents"])}


def route(state: ReviewState) -> Literal["retrieve", "approve", "end"]:
    if not state["draft"].strip():
        return "retrieve" if state["attempts"] < 3 else "end"
    return "approve"


def approve(state: ReviewState) -> dict:
    decision = interrupt({"draft": state["draft"], "reason": "외부 발송 전 확인"})
    return {"approved": bool(decision)}


builder = StateGraph(ReviewState)
builder.add_node("retrieve", retrieve)
builder.add_node("write_draft", write_draft)
builder.add_node("approve", approve)

builder.add_edge(START, "retrieve")
builder.add_edge("retrieve", "write_draft")
builder.add_conditional_edges(
    "write_draft",
    route,
    {"retrieve": "retrieve", "approve": "approve", "end": END},
)
builder.add_edge("approve", END)

graph = builder.compile(checkpointer=InMemorySaver())

config = {"configurable": {"thread_id": "ticket-8812"}}
graph.invoke(
    {"question": "...", "documents": [], "draft": "", "attempts": 0, "approved": False},
    config=config,
)
# 승인 지점에서 멈춘 뒤, 같은 thread_id로 다시 호출하면 이어서 실행됩니다.
graph.invoke(Command(resume=True), config=config)
```

여기서 값은 세 가지입니다. 첫째, 반복과 분기가 그림으로 읽힙니다. 상태 필드가 늘어날 때 어느 노드가 그 필드를 쓰는지 코드에서 바로 확인됩니다. 둘째, `interrupt`가 승인 대기를 프레임워크 기능으로 만들어 줍니다. 상태 저장은 체크포인터가 맡고, 재개는 `thread_id` 하나로 끝납니다. 셋째, 멈춘 지점에서 다시 실행할 수 있으므로 실패 재현이 쉽습니다.

대가는 있습니다. 노드마다 상태를 갱신하는 코드를 쓰게 되고, 노드가 많아지면 "이 상태는 누가 마지막으로 바꿨는지"가 코드를 따라가야 보입니다. 장기 실행 그래프라면 체크포인터를 영속 저장소에 두어야 하므로 운영 인프라가 하나 늘어납니다.

## 선택 기준은 네 가지로 정리된다

### 1. 상태 복잡도

가장 실용적인 기준입니다. 요청 하나가 끝날 때까지의 흐름이 3단계 이내이고 분기가 1~2개라면 에이전트 하나로 충분합니다. 반대로 상태 필드가 5개를 넘고, 재시도·보류·승인·재개 같은 **요청 사이에 남는 상태**가 하나라도 있으면 그래프가 낫습니다. 그래프를 나중에 붙이려면 도구 호출 지점을 전부 뜯어내야 하지만, 에이전트 하나에서 시작하는 것은 그 반대 비용이 작습니다.

### 2. 출력 스키마 검증

PydanticAI는 출력 타입이 첫 시민입니다. 에이전트당 계약이 하나라 검증 실패가 한 곳에서 관찰되고, 재시도 정책도 한 곳에서 정합니다. LangGraph에서는 노드마다 검증기를 붙이게 되므로, 노드가 다섯 개면 계약도 다섯 개입니다. 이건 유연함의 대가이고, 동시에 **각 단계의 출력이 정말 다른 모양이어야 할 때만 이득**이 됩니다.

### 3. 디버깅과 테스트

디버깅에서 두 도구는 결이 다릅니다. PydanticAI는 실행 한 번이 곧 로그 한 묶음이라 "이 요청에서 모델이 도구를 몇 번 불렀고 왜 실패했는지"를 따라가기 좋습니다. LangGraph는 그래프 시각화와 체크포인트 덕분에 "어느 노드에서 멈췄는지"를 확인하고 그 지점부터 다시 돌리기 좋습니다. 앞은 단일 요청의 깊이, 뒤는 흐름의 길이에 강합니다.

### 4. 팀 유지보수성

마지막 기준은 사람입니다. 합류한 동료가 상태 머신 그림을 읽고 변경 지점을 찾을 수 있는가, 아니면 에이전트 파일 하나를 읽고 규칙을 고칠 수 있는가. 그래프는 설명이 빠르지만 노드와 엣지가 늘면 전체를 머리에 담기 어려워집니다. 반대로 에이전트 하나는 읽기 쉽지만, 분기가 코드 안의 `if`와 프롬프트 안의 문장으로 흩어지면 그때부터 아무도 규칙을 확신하지 못합니다.

| 판단 항목 | PydanticAI | LangGraph |
| --- | --- | --- |
| 기본 단위 | 에이전트 1개(도구 + 출력 타입) | 상태 스키마 + 노드 + 엣지 |
| 상태 | 실행 한 번 안에서 모델이 관리 | 개발자가 선언하고 체크포인터가 저장 |
| 출력 검증 | `output_type` 하나가 계약 | 노드마다 검증기, 계약이 분산 |
| 분기·재시도 | 프롬프트와 도구 안에서 처리 | 조건부 엣지로 명시 |
| 사람 승인 | 도구 안에서 직접 구현, 상태 저장은 별도 | `interrupt` + 체크포인터로 기본 제공 |
| 테스트 | 도구·검증 함수 단위로 잘림 | 노드 단위 테스트 + 지점 재실행 |
| 운영 비용 | 프로세스 안에서 끝남 | 장기 실행이면 체크포인터 저장소 필요 |

## 현실에서는 섞어 쓴다

실무에서 자주 쓰는 조합은 **바깥은 LangGraph, 안쪽은 PydanticAI**입니다. 승인과 재개, 단계 전환이 필요한 바깥 흐름은 그래프가 맡고, 각 노드의 실제 판단은 출력 타입이 잡힌 에이전트 하나가 맡습니다. 그러면 계약 검증은 노드 안쪽에서 한 번, 흐름 제어는 바깥에서 한 번 정리됩니다.

이 조합이 성립하려면 조건이 하나 필요합니다. **도구 함수를 프레임워크에 묶지 않아야 합니다.** 외부 API 호출, DB 조회, 파일 읽기는 순수 함수나 얇은 클라이언트로 두고, 도구 등록은 그 위에 얹습니다. 그래야 에이전트 하나로 시작한 코드를 그래프로 옮기거나, 반대로 그래프의 노드를 떼어내 단독 에이전트로 돌릴 때 로직을 다시 쓰지 않습니다.

마이그레이션은 보통 한 방향으로 일어납니다. 단일 에이전트로 시작해 상태가 늘면 그래프로 옮기는 방향입니다. 반대 방향은 드물고, 대개 그래프를 잘못 골랐다는 뜻이므로 그때는 노드 수를 줄이는 것이 먼저입니다.

## 고르기 전에 스스로에게 묻는 세 가지

- 이 흐름이 **요청 하나 안에서** 끝나는가. 아니라면 상태를 어디에 저장할지 먼저 정해야 하고, 그 순간 LangGraph 쪽 비용이 줄어듭니다.
- 실패했을 때 **같은 지점에서 다시 돌려야** 하는가. 그렇다면 체크포인트가 필요하고, 이는 그래프의 핵심 기능입니다.
- 이 코드를 **다음 사람이 프롬프트만 고쳐서** 유지할 수 있는가. 그렇다면 에이전트 하나가 낫습니다. 규칙이 여러 단계에 걸쳐 있다면 그림이 낫습니다.

프레임워크 선택은 오늘 데모가 도는지의 문제가 아니라 6개월 뒤 수정 난이도의 문제입니다. 다음 사람이 상태를 이해하고 실패를 재현할 수 있는 구조를 고르면, 두 도구 중 무엇을 골랐는지는 생각보다 큰 차이를 만들지 않습니다.
