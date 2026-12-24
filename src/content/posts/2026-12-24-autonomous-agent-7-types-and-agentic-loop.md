---
title: "코딩 에이전트 다음은 무엇인가: 현업에서 실제로 돌아가는 자율 에이전트 7가지 유형과 공통 구조"
description: "코딩 에이전트를 넘어 SRE·데이터 분석·고객 지원·SOC·리서치·영업·사무 자동화까지 현업에서 쓰이는 자율 에이전트 7가지 유형의 실제 제품 사례와 공통 실행 구조(Agentic Loop)를 정리합니다."
pubDate: 2026-12-24T23:55:00+09:00
tags: ["AI", "Agent", "LangGraph", "SRE", "SOC", "Automation"]
draft: false
---

코딩 에이전트를 써 보면 "계획하고, 파일을 읽고, 도구를 실행하고, 결과를 보고, 실패하면 다시 고친다"는 패턴이 반복됩니다. 이 루프는 코드베이스 밖에서도 그대로 작동합니다. 장애 원인을 쫓는 SRE, 매출 감소를 파고드는 데이터 분석, 주문을 처리하는 고객 지원, 침해 여부를 따지는 보안 조사도 뼈대가 같거든요.

2026-12-24 기준 공개 문서와 고객 사례로 그 뼈대를 정리합니다. 코딩 에이전트 외에 현업에서 상용 제품으로 돌아가는 자율 에이전트 7가지 유형, 탐색 대상·도구·종료 조건, 그리고 이를 구현하는 Agentic Loop와 가드레일까지 다룹니다. 멀티에이전트 구성은 [멀티에이전트란 무엇인가](https://jw0201.github.io/on-tech-blog/posts/2026-12-24-multi-agent-complete-guide-1-definition-usecases/)에 정리해 두었습니다.

## 핵심 요약(TL;DR)

- <strong>자율 에이전트는 코딩만의 것이 아닙니다. SRE, 데이터 분석, 고객 지원, SOC, 리서치, 영업, 사무 자동화까지 같은 '계획 → 도구 실행 → 관찰 → 목표 판단' 루프를 돕니다.</strong>
- <strong>유형이 달라도 공통분모는 탐색 대상(로그·DB·웹·CRM), 실행 도구(조회·계산·API), 목표 달성 조건(원인 규명·리포트·처리 완료) 세 가지입니다.</strong> 차이는 루프가 아니라 무엇을 근거로 멈추는지에 있습니다.
- <strong>무제한 자율보다 정책·예산·권한 안의 하이브리드가 답입니다.</strong> 읽기 조사와 사람 승인이 필요한 쓰기 행동을 분리하세요.

<figure>
  <img src="/on-tech-blog/images/multi-agent-2026/05-agent-types-and-agentic-loop.png" alt="현업에서 쓰이는 자율 에이전트 7가지 유형(SRE, 데이터 분석, 고객 지원, SOC, 리서치, 영업, 사무 자동화)과 비교 기준인 코딩 에이전트, 그리고 하단에 공통 실행 구조인 reason, execute_tool, observe, check_goal의 Agentic Loop와 가드레일을 정리한 다이어그램" width="1920" height="1080" loading="lazy" decoding="async" />
  <figcaption>현업에서 돌아가는 자율 에이전트 7가지 유형과 코딩 에이전트(비교 기준), 하단에 모든 유형이 공유하는 Agentic Loop와 다섯 가지 실무 가드레일. (2026-12-24 공개 자료 기준 직접 제작)</figcaption>
</figure>

## 1. 코딩 에이전트와 다른 자율 에이전트는 무엇이 같나요?

<strong>목표를 받고, 스스로 다음 행동을 정하고, 도구를 실행한 결과를 보고, 목표가 달성될 때까지 다시 시도하는 Agentic Loop를 돈다는 점이 같습니다.</strong> 코딩 에이전트가 파일 편집과 테스트 실행을 도구로 쓴다면, SRE 에이전트는 메트릭 조회와 로그 검색을, 데이터 분석 에이전트는 SQL과 Python 실행을 도구로 씁니다.

LangChain이 2026년 6월 공개한 <strong>2026 State of Agent Engineering</strong>은 1,300여 명을 설문해 에이전트의 주요 활용 분야를 정리했습니다. 고객 서비스가 26.5%, 리서치·데이터 분석이 24.4%, 사내 업무 자동화가 18%였습니다. 여기서 꼭 짚을 점은 이 수치가 <strong>응답자별 주요 활용 분야(하나만 선택) 기준이며 완전 자율 에이전트만의 통계가 아니라는 것</strong>입니다. 사람이 개입하는 어시스트형·워크플로우형 활용도 함께 포함된 숫자입니다.

고객 응대처럼 눈에 보이거나 여러 자료를 모아 정리하는 일처럼 시간이 드는 곳부터 에이전트가 들어갑니다. 같은 설문에서 57.3%가 프로덕션에서 에이전트를 돌리고, 품질(32%)이 비용보다 큰 장벽으로 꼽혔습니다. "돌아가게 만들기"보다 "제때 멈추게 하고 품질을 재는 일"이 어렵다는 뜻입니다.

용어도 잠깐 정리하면, <strong>에이전트</strong>는 목표를 받아 다음 단계를 스스로 고르는 AI 프로그램, <strong>도구</strong>는 에이전트가 호출하는 함수·API·쿼리, <strong>Agentic Loop</strong>는 도구 호출을 목표 달성 조건이나 예산 한도까지 반복하는 제어 흐름입니다.

## 2. 현업에서 실제로 쓰이는 에이전트 7가지 유형

### 2-1. IT 장애 원인 분석 에이전트(SRE Agent) — Datadog Bits Investigation

<strong>목표는 장애 알림이 떴을 때 원인과 해결 방안을 근거와 함께 찾아내는 것입니다.</strong> "Kafka Consumer Lag이 급증했다"는 경보를 받으면 Producer 유입은 정상인지, Consumer 처리량이 60% 줄었는지, CPU·메모리는 정상인지, Elasticsearch Bulk Index가 지연되는지, 특정 노드의 I/O·디스크가 포화됐는지를 차례로 조회합니다. 공개 예시는 9단계에 걸쳐 가설을 검증하고, 틀리면 다른 원인을 추가 검증해 수정하죠.

Datadog은 이 과정을 사람 SRE가 가설을 세워 telemetry로 검증·기각하는 방식과 같다고 설명합니다. 블로그에 따르면 초기 요약형 에이전트는 도구 12개 호출 중 하나가 정답을 맞혔는데도 다른 오류 신호에 밀려 오답을 냈고, 지금은 가설과 직접 관련된 인과 관계만 따라갑니다. 근거가 부족하면 억지로 결론을 쓰지 않고 "조사 불충분"으로 끝내는 것도 환각 비용을 크게 줄여 줍니다.

### 2-2. 데이터 분석 에이전트(Data Analyst Agent) — Snowflake Cortex Agents

<strong>목표는 "지난달 쇼핑몰 매출이 20% 줄었다. 왜인가" 같은 질문에 데이터로 답하는 것입니다.</strong> 최근 12개월 매출을 SQL로 뽑고, 카테고리별 비교, 방문자 수 대비 전환율, 가격 변경 이력과 경쟁사 프로모션을 차례로 확인한 뒤 교차 검증해 차트와 보고서를 만듭니다.

Snowflake Cortex Agents는 이 과정을 <strong>계획(Plan) → 도구 사용(Use tools) → 결과 반영과 응답(Reflect and respond)</strong>의 반복으로 공식화합니다. 도구는 SQL 분석(Cortex Analyst), 문서 검색(Cortex Search), Python 실행, 차트 생성(Data to Chart), 사용자 정의 함수, MCP 커넥터로 구성됩니다. 데이터 접근은 Snowflake 권한을 따르고, 문서는 답변·인용 정확도를 보장하지 않으니 사용 전 검토하라고 안내합니다.

### 2-3. 고객 지원 에이전트(Customer Service Agent) — Intercom Fin과 Gorgias AI Agent

<strong>목표는 배송 주소 변경, 주문 취소, 보증·반품 문의처럼 반복되는 고객 요청을 끝까지 처리하는 것입니다.</strong> Gorgias 고객 사례에서 Arcade Belts는 AI Agent로 보증 청구·주문 취소·배송 주소 변경을 처리했고, 이메일 자동화율 30%·티켓 수 50% 감소를 공개했습니다(공급사 사례). Intercom Fin은 외부 API로 주문·구독 취소를 처리합니다.

여기서 배울 점은 <strong>무제한 자율이 아니라 정책과 절차 안의 하이브리드</strong>라는 것입니다. Fin Procedures는 자연어 지시와 if/else 조건, 코드, 데이터 커넥터를 섞고 민감한 건은 사람에게 인계합니다. 돈과 약속이 걸린 응대에서는 재량을 넓히기보다 기업 정책을 넘지 않게 설계하는 쪽이 맞습니다.

### 2-4. 사이버보안 조사 에이전트(SOC Agent) — Microsoft Security Copilot

<strong>목표는 내부 PC의 이상 트래픽이 정말 침해사고인지, 오탐인지 근거를 모아 판정하는 것입니다.</strong> Zeek의 <code>conn.log</code> 같은 연결 기록, IP·DNS·TLS 흐름, 위협 인텔리전스, EDR·인증 로그를 오가며 이 호스트가 알려진 악성 도메인과 통신했는지, 같은 시간대에 인증 실패가 몰렸는지를 차례로 확인합니다. NDR·Elasticsearch·ClickHouse·Zeek 환경을 다뤄 보신 분이라면 가장 현실적으로 만들어 볼 만한 에이전트입니다. 데이터가 이미 있고, 성공 기준도 "증거 체인이 맞는가"로 비교적 명확하거든요.

Security Copilot 공개 사례(공급사 발표, 독립 벤치마크 아님)를 보면 Icertis는 고우선순위 경보 트리아지를 60분에서 15분으로, Krafton은 경보 인지·조사·보고서 작성을 각각 3분 이내로 줄였습니다. Insight Enterprises는 최근 30일간 1,700건 넘는 사건을 처리해 대상의 98%를 해결했고, St. Luke's는 피싱 트리아지에 월 약 200시간을 절약했습니다.

### 2-5. 리서치 에이전트(Research Agent) — OpenAI ChatGPT Deep Research

<strong>목표는 "국내 사이버보안 기업 중 매출 성장과 영업이익 개선이 뚜렷한 곳을 비교해 달라"는 질문에 출처 있는 보고서로 답하는 것입니다.</strong> 다단계 검색으로 후보를 찾고, 공시·재무제표·기사·PDF를 교차 검증하고, 불확실한 부분은 따로 표시한 뒤 인용을 붙인 보고서를 냅니다. OpenAI는 출시 글에서 수백 개의 온라인 출처를 찾아 분석·종합해 5–30분 만에 보고서를 만든다고 설명합니다. 2026년 2월 업데이트로 MCP·앱 연결, 신뢰 사이트 검색 제한, 진행 중 개입도 들어왔습니다.

주의할 점은 인용이 붙었다고 검증이 끝나는 건 아니라는 것입니다. 공시·보조 기사·요약이 섞일 수 있어 핵심 숫자는 1차 자료로 다시 확인해야 합니다. 사람이 하면 지칠 검색·대조 노동을 대신하는 조사 보조로 보면 됩니다.

### 2-6. 영업 에이전트(Sales Agent) — Salesforce Agentforce(Siemens 사례)

<strong>목표는 인바운드 리드에 먼저 연락하고, 구매 가능성을 판단해 영업 담당자에게 넘길지 정하는 것입니다.</strong> Siemens는 Agentforce 기반 두 에이전트를 씁니다. 접촉 담당 에이전트가 소프트웨어 다운로드나 행사에서 들어온 리드에게 맞춤 이메일을 보내고, 무응답이면 두 번까지 후속 연락합니다. 반응하면 자격 평가 페이지로 안내하고, 두 번째 에이전트가 예산·구매 권한·필요·시기(BANT)를 채팅으로 확인해 CRM에 기록합니다.

Siemens 공개 사례 기준 월 약 2,500건이 이 흐름을 타고, 132개국에서 50개가량의 사전 정의 규칙으로 자격을 정합니다. BANT 중 둘 이상이 긍정적이면 영업 담당자에게 요약과 함께 라우팅합니다. 이 유형은 <strong>고객 응답을 기다렸다가 다시 실행되는 이벤트 기반 장기 실행</strong>이라는 점이 특징입니다. 대화 상태 저장과 재개 조건 설계가 중요합니다.

### 2-7. 사무 업무 처리 에이전트(Back-office Agent) — Sola AI

<strong>목표는 이메일로 접수된 보험금 청구(first notice of loss)를 담당자가 바로 심사할 수 있는 상태로 등록하는 것입니다.</strong> 보험사·중개사 이메일에서 서류를 추출하고, 계약·청구 시스템에서 보험 정보를 조회하고, 첨부가 빠졌으면 보완을 요청하고, 다음 메일이 오면 하던 일을 이어 갑니다. 청구 파일을 만들고 조정자 대기열에 배정하며 기록도 남깁니다.

Sola AI는 보험 운영 전반을 다루며 이메일·포털·스프레드시트를 오가는 업무를 자동화합니다. 기존 RPA(정해진 순서를 반복하는 로봇 자동화)에 비정형 문서 이해와 상황 판단을 얹은 형태로 보면 됩니다. 문서가 매번 다르고 시스템이 여러 개이며 누락 정보를 기다렸다가 재개해야 하는 일에서 강점이 있습니다. 대신 권한·규칙·승인 단계와 감사 기록이 함께 붙어야 실무에 쓸 수 있습니다.

## 3. 8가지 유형의 공통 구조와 Agentic Loop

<strong>유형이 달라도 비교할 축은 탐색 대상, 실행 도구, 목표 달성 조건 세 가지입니다.</strong> 표로 정리하면 설계할 때 무엇을 먼저 정해야 하는지 드러납니다.

| 유형 | 탐색 대상 | 실행 도구 | 목표 달성 조건 |
| --- | --- | --- | --- |
| Coding Agent | 코드베이스·이슈·테스트 결과 | 파일 편집·셸·테스트 실행·Git | 테스트 통과·리뷰 승인 |
| SRE Agent | 메트릭·로그·트레이스·배포 이벤트 | 조회 쿼리·대시보드 API·런북 검색 | 원인 가설이 근거로 검증됨 |
| Data Analyst | 테이블·문서·차트 원천 데이터 | SQL·스키마 조회·Python·차트·리포트 | 질문에 대한 교차 검증된 보고서 |
| SOC Agent | 연결 기록·DNS/TLS·EDR·인증 로그 | 로그 검색·위협 인텔 조회·증거 수집 | 침해/오탐 판정과 증거 체인 |
| Research Agent | 웹·공시·재무제표·PDF | 검색·브라우징·Python·인용 정리 | 출처가 붙은 비교 보고서 |
| Customer Service | 주문·구독·정책 문서 | 주문/결제 API·메시지 발송·사람 인계 | 정책 안의 요청 처리 완료 |
| Sales Agent | CRM 계정·기회·이메일 응답 | 이메일·채팅·CRM 업데이트·라우팅 | 자격 판정과 담당자 인계 |
| Back-office Agent | 이메일·계약·청구·첨부 문서 | 문서 추출·시스템 입력·포털 조작 | 심사 가능한 레코드 생성·기록 |

### 3-1. LangGraph로 보는 순환 실행 구조

실제 구현은 "LLM을 재귀 호출한다"기보다 <strong>상태를 들고 도는 그래프</strong>로 만듭니다. 아래는 <code>reason</code> → <code>execute_tool</code> → <code>observe</code> → <code>check_goal</code>의 네 노드와 조건부 분기를 LangGraph로 표현한 최소 예시입니다.

```python
from typing import Literal, TypedDict
from langgraph.graph import StateGraph, START, END

class AgentState(TypedDict):
    goal: str
    evidence: list[str]
    plan: str
    tool_result: str
    steps: int
    done: bool

MAX_STEPS = 8

def reason(state: AgentState) -> AgentState:
    state["plan"] = "CPU와 Elasticsearch 지연을 함께 확인"  # 다음 도구·가설
    return state

def execute_tool(state: AgentState) -> AgentState:
    state["tool_result"] = "consumer 처리량 60% 감소, CPU 정상"  # 승인된 도구만
    state["steps"] += 1
    return state

def observe(state: AgentState) -> AgentState:
    state["evidence"].append(state["tool_result"])  # 오류도 결과로 받는다
    return state

def check_goal(state: AgentState) -> AgentState:
    has_cause = "처리량 60% 감소" in state["tool_result"]
    state["done"] = has_cause or state["steps"] >= MAX_STEPS
    return state

def route(state: AgentState) -> Literal["reason", "finish"]:
    return "finish" if state["done"] or state["steps"] >= MAX_STEPS else "reason"

builder = StateGraph(AgentState)
for name, node in [("reason", reason), ("execute_tool", execute_tool),
                   ("observe", observe), ("check_goal", check_goal)]:
    builder.add_node(name, node)
builder.add_edge(START, "reason")
builder.add_edge("reason", "execute_tool")
builder.add_edge("execute_tool", "observe")
builder.add_edge("observe", "check_goal")
builder.add_conditional_edges("check_goal", route, {"reason": "reason", "finish": END})
graph = builder.compile()
```

위 코드는 뼈대입니다. 실제로는 <code>execute_tool</code>에서 도구별 타임아웃과 재시도 예산을 걸고, 오류를 예외로 던지지 말고 <code>observe</code>에 실패 결과로 넘겨 다음 판단에 쓰게 합니다. 체크포인터로 <code>thread_id</code>별 상태를 저장하면 고객 응답을 기다리는 영업 에이전트처럼 멈췄다가 재개하는 흐름도 만들 수 있습니다.

### 3-2. 실무 가드레일 다섯 가지

<strong>에이전트의 품질은 루프의 똑똑함보다 루프를 언제 멈추고 무엇을 못 하게 할지에서 갈립니다.</strong>

- <strong>최대 실행 횟수</strong>: 스텝·턴 상한을 둡니다. LangGraph에도 기본 상한(10,007 슈퍼스텝)이 있지만 목표에 맞는 작은 값을 따로 걸어야 합니다.
- <strong>비용 상한</strong>: 토큰·시간·도구 호출 예산을 다음 호출 전에 확인합니다. 호출 뒤에 계산하면 이미 늦습니다.
- <strong>오류 처리</strong>: 도구 실패는 다음 관찰로 넘기고, 같은 오류가 반복되면 재시도를 멈추고 사람이나 상위 프로세스로 넘깁니다.
- <strong>권한 관리</strong>: 조사·분석은 읽기 전용으로 시작하고, 쓰기 도구는 대상과 범위를 좁혀 따로 부여합니다. 자격증명은 실행 환경 밖에서 주입합니다.
- <strong>승인 조건</strong>: 차단·격리, 결제·환불, 외부 발송, 대량 수정처럼 되돌리기 어려운 행동은 사람 승인을 통과해야 실행합니다.

## 4. 직접 만들어 볼 우선순위 5선

<strong>처음 만든다면 데이터가 이미 있고 성공 여부를 측정할 수 있는 것부터 고르는 게 좋습니다.</strong> 추천 순서는 이렇습니다.

1. <strong>SRE Agent</strong>: 메트릭·로그·트레이스가 이미 있고 과거 장애로 정답을 만들 수 있습니다. 읽기 전용 조사부터 시작하면 실패 비용도 낮습니다.
2. <strong>SOC Investigation Agent</strong>: NDR·Elasticsearch·ClickHouse·Zeek 환경 경험이 있다면 데이터와 도메인 지식이 이미 있습니다. "증거를 모아 판정한다"는 목표가 명확해 평가하기 좋습니다.
3. <strong>Data Analyst Agent</strong>: SQL·Python·차트 도구로 지표 해석 업무를 줄일 수 있고, 질문별 정답을 만들기도 쉽습니다. 권한 있는 데이터 범위부터 정하세요.
4. <strong>Research Agent</strong>: 진입 장벽이 가장 낮지만 인용 검증과 출처 품질 관리가 핵심입니다. 조사 보조로 먼저 쓰고, 판단은 사람이 하는 방식이 안전합니다.
5. <strong>Commerce Operations Agent</strong>: 주문 변경·취소·보증 처리는 가치가 크지만 정책·외부 API·환불 권한이 얽혀 있어, 읽기 전용에서 쓰기로 넘어갈 때 가장 신중해야 합니다.

특히 <strong>SRE Agent와 Data Analyst Agent</strong>는 성공 기준이 지표·숫자로 남습니다. "원인을 맞혔는가", "맞는 데이터를 뽑았는가"를 채점할 수 있거든요. 고객 지원이나 영업은 성과가 나기까지 시간이 걸리고 실패가 고객에게 직접 닿습니다. 첫 프로젝트로는 측정이 쉬운 쪽이 낫습니다.

## 자주 묻는 질문(FAQ)

### Q1. 자율 에이전트와 워크플로우는 어떻게 다른가요?

다음 단계를 누가 정하는지가 다릅니다. 흐름을 코드가 고정하면 워크플로우, 모델이 루프 안에서 도구와 순서를 고르면 에이전트입니다. 실무에서는 분류·승인은 코드로, 조사·분석만 에이전트에 맡기는 식으로 섞습니다.

### Q2. LangChain의 고객 서비스 26.5%를 "완전 자율 에이전트 비율"로 봐도 되나요?

안 됩니다. 1,300여 명이 주요 활용 분야를 하나만 고른 결과이고, 사람이 개입하는 어시스트형과 정해진 절차 안의 활용도 포함됩니다. "어디에 쓰이나"를 보여 주는 지표로만 읽어야 합니다.

### Q3. Microsoft Security Copilot 고객 사례 수치는 믿어도 되나요?

공급사 공개 사례이며 독립 벤치마크가 아닙니다. Icertis, Krafton, Insight, St. Luke's 수치는 환경과 측정 기준이 달라 비교하거나 보편 성능으로 일반화하기 어렵습니다. 도입 전에는 자기 환경의 과거 사례로 파일럿을 돌려 보세요.

### Q4. 처음 만들 때 가장 중요한 가드레일은 무엇인가요?

<strong>최대 실행 횟수, 도구 권한, 되돌리기 어려운 행동의 사람 승인</strong> 세 가지입니다. 모든 도구 호출과 판단 근거를 로그로 남기면 실패한 단계를 추적할 수 있습니다. 품질은 평가 세트로 재고, 모델보다 가드레일을 먼저 다니는 게 순서입니다.

## 정리

자율 에이전트의 유형은 낯설어 보여도 결국 "무엇을 뒤지고, 어떤 도구를 쓰고, 무엇이 되면 끝인가"를 바꾼 것에 불과합니다. 코딩 에이전트로 익힌 루프를 SRE·데이터 분석·SOC로 옮기면 회사 안에 쌓인 로그와 테이블이 곧 재료가 됩니다. 읽기 전용으로 시작해 종료 조건과 예산을 정하고, 사람이 승인할 선을 그어 두세요.

기준일: 2026-12-24. 제품 기능과 수치는 공개 문서·공급사 발표 시점 기준이며 바뀔 수 있습니다.

### 참고한 자료

- LangChain: 2026 State of Agent Engineering (2026-06-12) https://www.langchain.com/2026-state-of-agent-engineering
- Datadog: Bits Investigation 문서 https://docs.datadoghq.com/bits_ai/bits_investigation/ · How we built an AI SRE agent (2026-01-12) https://www.datadoghq.com/blog/building-bits-ai-sre/
- Snowflake: Cortex Agents 문서 https://docs.snowflake.com/en/user-guide/snowflake-cortex/cortex-agents
- Intercom: Fin Procedures explained https://www.intercom.com/help/en/articles/12495167-fin-procedures-explained
- Gorgias: Arcade Belts 고객 사례 https://www.gorgias.com/customers/arcade-belts
- Microsoft: Microsoft Security Copilot https://www.microsoft.com/en-us/security/business/ai-machine-learning/microsoft-security-copilot · Icertis 사례 https://www.microsoft.com/en/customers/story/25765-icertis-microsoft-defender-for-cloud · Krafton 사례 https://www.microsoft.com/en/customers/story/27058-krafton-microsoft-defender-xdr · Insight Enterprises 사례 https://www.microsoft.com/en/customers/story/27530-insight-enterprises-microsoft-security-copilot · St. Luke's 사례 https://www.microsoft.com/en/customers/story/25330-st-lukes-university-health-network-microsoft-security-copilot
- OpenAI: Introducing deep research https://openai.com/index/introducing-deep-research/
- Salesforce: Siemens 고객 사례 (2026-09-14) https://www.salesforce.com/customer-stories/siemens/agentic-sales-leads/
- Sola AI: https://www.sola.ai/ · 보험 운영 https://www.sola.ai/industries/insurance
- LangGraph: https://github.com/langchain-ai/langgraph
