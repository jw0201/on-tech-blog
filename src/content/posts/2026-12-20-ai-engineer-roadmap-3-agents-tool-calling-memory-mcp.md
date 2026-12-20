---
title: "AI Engineer 학습 로드맵 ③: AI 에이전트·도구 호출(Tool Calling)·메모리·MCP 실전"
description: "에이전트 루프(Plan→Tool→Observe)부터 도구 설계 4원칙, 단기·장기 메모리 선택, 2부 검색기를 search_docs 도구로 감싸 MCP로 여는 법, 단일·멀티 에이전트 분기 기준과 2026년 12월 기준 프레임워크 비교를 4부작 로드맵의 3부로 정리합니다."
pubDate: 2026-12-20T19:23:00+09:00
tags: ["AI Engineer", "로드맵", "Agent", "Tool Calling", "MCP", "메모리"]
draft: false
---

2부에서 만든 검색기를 챗봇에 붙였더니 모델이 스스로 검색을 여러 번 하며 근거를 찾아 답합니다. 그게 에이전트입니다. 「AI Engineer 학습 로드맵」 4부작의 3부로, 2부의 검색 함수 `search()`를 도구 `search_docs`로 감싸 에이전트 루프에 연결하는 흐름을 중심으로 도구 설계, 메모리, MCP, 단일·멀티 분기 기준을 정리합니다. 기준일은 2026년 12월 20일, 버전과 스펙은 이날 PyPI·공식 문서에서 확인했습니다.

## 핵심 요약(TL;DR)

- <strong>에이전트는 "모델이 다음 행동을 고르고, 코드가 도구를 실행해 결과를 돌려주는" 반복문입니다.</strong> Plan→Tool→Observe를 모델이 도구 호출을 멈출 때까지 돕니다.
- <strong>2부의 검색기는 함수 하나만 감싸면 도구가 됩니다.</strong> 이름·설명·작은 입력 스키마·작은 출력·구조화된 실패 다섯 가지를 지키면 더 정확해집니다.
- <strong>메모리는 "이 대화의 작업 기억(단기) → 다음 대화에도 남길 사실(장기)" 순서로 나누고, 외부 도구는 MCP(2026-07-28 무상태 스펙)로 표준 연결합니다.</strong> 멀티 에이전트는 단일로 부족하다는 증거가 생겼을 때만 나눕니다.

## 1. AI 에이전트란 무엇이고, 2부 검색기와는 어떻게 이어지나요?

한 줄로 말하면 <strong>에이전트는 LLM에게 "생각하고 도구를 고를 권한"을 주고, 그 결정대로 코드가 일을 시키는 프로그램</strong>입니다. 1부의 LLM 호출은 "질문 → 답 한 번"이었지만, 에이전트는 "질문 → 도구 호출 → 결과 확인 → 다시 판단 → 마지막 답"의 루프를 돕니다.

쉽게 비유하면 신입 사원에게 <strong>업무 매뉴얼(시스템 프롬프트)</strong>과 <strong>사내 시스템 창구(도구)</strong>를 주는 것입니다. 신입은 창구를 언제 몇 번 부를지 스스로 정하지만 실제 창구 직원은 코드가 맡습니다. LLM은 "검색해 달라"고 요청만 하고, 실행은 여러분의 함수가 합니다.

2부에서 만든 `search(query, vector, top_k)` 검색기는 지금까지 고정 순서로 불렸습니다. 이제 이 함수를 <strong>도구(Tool)로 등록</strong>하면 모델이 질문을 보고 "이건 정의서를 찾아야겠다", "결과가 부실하니 다시 검색해야겠다"를 스스로 고릅니다. <strong>Tool Calling(도구 호출)</strong>은 이때 모델이 내보내는 "함수 이름 + JSON 인자" 요청이며, 모델이 함수를 직접 실행하는 것은 아니라는 점이 가장 흔한 오해입니다.

## 2. 에이전트 루프는 어떻게 돌아가나요?

<strong>에이전트 루프</strong>는 세 박자입니다. <strong>Plan</strong>(지금 무엇을 할지 정하고 도구를 부를지 고른다) → <strong>Tool</strong>(요청받은 도구를 코드가 실행한다) → <strong>Observe</strong>(도구 결과를 대화에 붙여 다시 모델에게 준다). 모델이 도구 호출 대신 최종 답을 내면 루프가 끝납니다.

2026년 12월 기준 OpenAI Responses API는 `tools`에 `type: "function"`, `name`, `description`, `parameters`, `strict`를 넣고, 응답의 `function_call`(`call_id`, `arguments`)을 받아 `{"type": "function_call_output", "call_id", "output"}`으로 돌려줍니다. Anthropic Messages API는 `input_schema`를 넣은 도구를 모델이 부르면 `stop_reason: "tool_use"`와 `tool_use` 블록(`id`, `name`, `input`)이 오고, `tool_result` 블록(`tool_use_id`, `content`)으로 답합니다. 두 API 모두 한 턴에 여러 도구를 부르는 <strong>병렬 도구 호출</strong>을 기본 허용하므로 결과를 `call_id`·`tool_use_id`별로 돌려줘야 합니다.

프레임워크 없이 원형 그대로 보면 루프는 아래처럼 30줄 남짓입니다. 핵심은 <strong>도구 호출이 있는 한 반복하되, 최대 턴 수를 두어 무한 루프를 막는 것</strong>입니다.

```python
import json
from openai import OpenAI

client = OpenAI()

def search_docs(query: str, top_k: int = 6) -> list[dict]:
    return search(query, embed(query), top_k=top_k)  # 2부의 검색기

TOOLS = [{
    "type": "function", "name": "search_docs", "strict": True,
    "description": "사내 문서에서 질문과 관련된 청크를 검색한다. 제품·정책·설정 질문에 쓰고, 결과가 비면 질문을 바꿔 한 번 재검색한다.",
    "parameters": {
        "type": "object",
        "properties": {"query": {"type": "string"}, "top_k": {"type": "integer"}},
        "required": ["query", "top_k"], "additionalProperties": False,
    },
}]

def run_agent(question: str, max_turns: int = 6) -> str:
    inp = [{"role": "user", "content": question}]
    for _ in range(max_turns):
        res = client.responses.create(model="gpt-6.3-astra", instructions="사내 문서 근거로만 답하고, 없으면 모른다고 하세요.", tools=TOOLS, input=inp)
        calls = [i for i in res.output if i.type == "function_call"]
        if not calls:  # 도구 호출이 없으면 최종 답
            return res.output_text
        for c in calls:  # 병렬 호출은 call_id별로 모두 돌려준다
            args = json.loads(c.arguments)
            out = search_docs(args["query"], args["top_k"])
            inp.append(c)
            inp.append({"type": "function_call_output", "call_id": c.call_id, "output": json.dumps(out, ensure_ascii=False)})
    return "도구 호출 한도에 도달해 답을 완성하지 못했습니다."
```

여기서 `inp.append(c)`처럼 모델이 보낸 `function_call`을 입력에 그대로 다시 넣는 부분이 중요합니다. 결과만 붙이면 모델이 어떤 호출의 답인지 몰라 `call_id` 짝이 맞지 않습니다. 실제 서비스에서는 이 루프에 스트리밍, 실패 재시도, 턴·비용 예산을 붙입니다.

## 3. 좋은 도구(Tool)는 어떻게 설계하나요?

<strong>도구의 이름·설명·입력 스키마가 곧 모델의 프롬프트입니다.</strong> 모델은 코드가 아니라 `name`·`description`·`parameters`만 보고 언제 부를지 판단하므로, 함수 내부보다 이 계약을 다듬는 데 시간을 써야 합니다.

| 원칙 | 나쁜 예 | 좋은 예 | 이유 |
| --- | --- | --- | --- |
| 하나의 뚜렷한 목적 | `run(명령)` 하나에 조회·수정·삭제 혼재 | `search_docs`, `get_order_status`처럼 동사+대상 | 모델이 부를지 말지 판단하기 쉽고 권한 분리도 쉬움 |
| 설명에 호출·재시도 규칙 | "문서 검색" | "제품·정책·설정 질문에 쓴다. 결과가 없으면 다른 키워드로 한 번 재검색한다" | 호출 시점과 재시도 규칙이 프롬프트가 됨 |
| 작고 엄격한 입력 | 자유 문자열 `options` | `query`·`top_k`·`doc_type` enum, 필수값과 `strict` | 인자 오류와 없는 필드 환각을 줄임 |
| 작은 출력 + 구조화된 실패 | 문서 원문 20개를 통째로 | 상위 6개 `source`·`section`·`text`, 실패는 `error`·`retryable` 필드 | 토큰과 컨텍스트를 아끼고 모델이 스스로 고침 |

도구가 10개를 넘으면 설명만으로 컨텍스트가 차고 비슷한 도구 사이에서 모델이 헷갈립니다. 2026년 12월 기준 OpenAI Responses API의 `tool_search`(지연 도구 로딩, gpt-5.4 이상)와 Anthropic의 `tool_search` 서버 도구가 있지만, 입문 단계에서는 <strong>도구를 적게 유지하는 것</strong>이 먼저입니다. 실패를 예외 대신 "다음 행동 한 줄"이 담긴 결과로 돌려주는 법과 재시도 예산은 「AI 에이전트 도구 호출 실패 복구」 글에 있습니다.

## 4. 단기 메모리와 장기 메모리는 어떻게 나누나요?

<strong>단기 메모리는 "이번 작업의 작업 기억", 장기 메모리는 "다음 대화에도 남길 사실"</strong>입니다. 둘을 한 저장소에 섞으면 컨텍스트가 금방 차고, 지난 대화의 낡은 정보가 현재 답을 오염시킵니다.

- <strong>단기(작업) 메모리</strong>: 대화 메시지, 도구 호출·결과, 중간 판단. 스레드(`thread_id`) 단위로 저장하고 길어지면 <strong>컨텍스트 컴팩션</strong>으로 줄입니다. 컴팩션은 긴 회의록을 "결정·할 일·미해결 질문" 요약본으로 바꿔 넣는 일이며(통째로 지우지 않고 요약본으로 교체), Anthropic과 OpenAI 모두 서버 측 압축 옵션을 제공합니다. LangGraph에서는 체크포인터가 이 역할을 합니다.
- <strong>장기(의미) 메모리</strong>: 사용자 선호("표는 짧게"), 조직 사실, 확정한 내용. 새 대화에서 검색해 꺼내 쓰며, 쓰기에는 ADD·UPDATE·DELETE·NOOP 판정과 시점(`valid_from`/`valid_to`)·TTL·테넌트 격리가 필요합니다. LangMem·Mem0·Letta와 Neo4j 그래프 메모리가 이 층입니다.

| 구분 | 무엇을 담나 | 저장·도구 | 수명 | 아껴야 할 것 |
| --- | --- | --- | --- | --- |
| 작업 메모리 | 이번 대화의 메시지·도구 결과 | 모델 컨텍스트 창, 체크포인터(스레드 단위) | 대화·작업 종료까지 | 매 턴 토큰, 프롬프트 캐시 적중 |
| 장기 메모리 | 선호·조직 사실·확정 내용 | 스토어(Postgres·벡터DB·Neo4j), LangMem·Mem0 | 정책으로 정한 기간 | 잘못된 기억의 오염·중복·PII |
| 기록 원본 | 대화 원본·문서·로그 | 객체 스토리지·데이터베이스 | 규정·감사 기준 | 삭제·정정 요구와의 충돌 |

실무 순서는 <strong>"체크포인터로 대화를 잇고 → 1–2주 써 보며 반복되는 질문을 찾고 → 그 반복만 장기 메모리로 승격"</strong>입니다. 압축 타이밍, 캐시와의 충돌, 충돌 해결, TTL·격리는 「AI 에이전트 메모리 계층 설계」 글에 표와 구현이 있습니다.

## 5. MCP로 외부 도구를 표준 연결하는 법은?

<strong>MCP(Model Context Protocol)는 "AI 애플리케이션과 외부 도구·데이터를 꽂는 표준 단자"</strong>입니다. USB-C처럼 MCP 서버를 한 번 만들면 Claude Code·Codex·PydanticAI·LangChain 등 여러 호스트에서 같은 방식으로 씁니다. 구조는 <strong>호스트(LLM 앱) → 클라이언트(연결 담당) → 서버(도구·자료 제공)</strong>이고, 서버는 <strong>Tools</strong>(함수 실행), <strong>Resources</strong>(읽기용 자료), <strong>Prompts</strong>(재사용 프롬프트)를 노출하며, 클라이언트는 서버가 사용자에게 추가 정보를 묻는 <strong>Elicitation</strong>도 제공합니다.

기준일 2026-12-20 최신 스펙은 <strong>2026-07-28 개정</strong>으로, 요청마다 독립적인 <strong>무상태(stateless)</strong> 방식이라 세션과 `initialize` 핸드셰이크가 사라졌습니다. 원격 서버는 <strong>Streamable HTTP</strong>(권장), 로컬 프로세스는 <strong>stdio</strong>로 연결합니다. Python SDK는 `mcp` 2.4.0, 서버 작성용 `fastmcp` 4.2.10이 최신입니다. 인증(OAuth 2.1), 헤더 검증, 에러 계약, 보안 함정은 12-17 「MCP 서버·클라이언트 실전 구축」 글이 다뤘습니다.

2부 검색기를 MCP 서버로 노출하는 데 함수 하나면 충분합니다.

```python
from fastmcp import FastMCP

mcp = FastMCP("docs-search")

@mcp.tool
def search_docs(query: str, top_k: int = 6) -> list[dict]:
    """사내 문서에서 질문과 관련된 청크를 검색합니다. 제품·정책·설정 질문에 사용하세요."""
    hits = search(query, embed(query), top_k=top_k)  # 2부의 하이브리드 검색 + 리랭크
    return [{"source": h["source"], "section": h["section"], "text": h["text"]} for h in hits]

if __name__ == "__main__":
    mcp.run(transport="http", port=8000)  # 클라이언트 접속 주소: http://localhost:8000/mcp
```

이 서버는 PydanticAI 에이전트에 `toolsets`로 붙입니다. PydanticAI 2.83.0은 v2부터 `MCPToolset`으로 MCP 클라이언트를 감쌉니다.

```python
from pydantic_ai import Agent
from pydantic_ai.mcp import MCPToolset

docs = MCPToolset("http://localhost:8000/mcp")  # 2026-07-28 무상태 스펙, Streamable HTTP
agent = Agent(
    "openai:gpt-6.3-astra",
    instructions="사내 문서를 검색해 근거와 함께 답하세요. 근거가 없으면 모른다고 답하세요.",
    tools=[search_docs],       # 같은 프로세스의 일반 함수 도구도 함께 붙일 수 있다
    toolsets=[docs],           # 원격 MCP 서버의 도구는 자동으로 도구 목록에 들어온다
)

async def ask(question: str) -> str:
    async with agent:              # MCPToolset 연결의 열고 닫기를 대신 관리
        result = await agent.run(question)
    return result.output
```

## 6. 단일 에이전트와 멀티 에이전트는 언제 나누나요?

<strong>단일 에이전트로 시작하고, "하나로는 안 되는 이유"가 측정으로 보일 때만 나눕니다.</strong> 쪼개면 책임은 나뉘지만 토큰·지연·조율 실패가 늘기 때문입니다.

- <strong>도구·컨텍스트 과부하</strong>: 도구가 수십 개라 오선택이 잦거나, 여러 영역의 지침이 섞여 앞의 지침을 잊는다.
- <strong>권한 경계</strong>: 읽기 전용 조사 에이전트와 쓰기·발송 권한이 있는 실행 에이전트를 분리해야 한다.
- <strong>병렬화할 독립 작업</strong>: 여러 문서를 동시에 조사하거나 여러 파일을 독립적으로 고쳐 시간이 크게 줄어든다.
- <strong>명확한 검수 단계</strong>: 초안 작성자와 다른 기준으로 검토하는 역할을 분리하면 품질이 오른다.

나눌 때는 <strong>슈퍼바이저 + 작업 브리프</strong>가 기본형입니다. 슈퍼바이저가 "목표·허용 도구·완료 조건·결과 형식" 네 가지를 넘기고, 서브에이전트는 필요한 요약만 돌려줍니다. 패턴 비교·권한 봉투·실패 모드 연구는 「멀티 에이전트 오케스트레이션 실전 설계」 글이 다뤘습니다. 입문 단계에서는 <strong>단일 + 도구 하나</strong>로 성공률부터 재세요.

## 7. 2026년 12월 기준 에이전트 프레임워크는 무엇으로 시작하나요?

<strong>단일 에이전트·타입 안전이 우선이면 PydanticAI, 그래프·상태·Human-in-the-loop가 필요하면 LangChain `create_agent`와 LangGraph, OpenAI 중심 제품이면 OpenAI Agents SDK</strong>가 출발점입니다. 프레임워크는 루프·도구 스키마·메모리를 대신 만들 뿐, 좋은 도구와 평가셋은 만들어 주지 않습니다.

| 도구(2026-12-20) | 성격 | 시작하기 좋은 경우 | 주의점 |
| --- | --- | --- | --- |
| PydanticAI 2.83.0 | 타입 검증 중심 에이전트 런타임, `MCPToolset` 내장 | Pydantic 모델로 입출력을 고정하는 단일 에이전트 | 그래프 오케스트레이션은 직접 구성 |
| LangChain 1.7.0 + LangGraph 1.3.5 | `create_agent` 미들웨어 기반 에이전트, 상태 그래프·체크포인터 | 승인·재시작·분기·Human-in-the-loop가 있는 업무 흐름 | 학습할 개념이 많음 |
| OpenAI Agents SDK 0.28.0 | Agents·Handoffs·Guardrails·Sessions 내장 | OpenAI 모델·도구를 빠르게 조립 | 다른 사업자 호환은 별도 확인 |
| MCP SDK `mcp` 2.4.0 / FastMCP 4.2.10 | 도구 서버·클라이언트를 만드는 표준 SDK | 내 도구를 여러 호스트에서 재사용 | 스펙 2026-07-28 기준으로 작성 |

선택 기준은 「PydanticAI와 LangGraph, 실무 에이전트 구조를 고르는 기준」 글, 단기 상태 저장은 「LangGraph 체크포인터 실전 설계」 글이 다룹니다.

## 8. 3부 실전 학습 체크리스트

2–3일 미니 프로젝트로 "2부 검색기 위의 문서 상담 에이전트"를 만들어 아래를 남깁니다.

- [ ] 2부의 `search()`를 `search_docs(query, top_k)` 도구로 감싸고, 도구 설명에 "언제 부르고 언제 재검색할지"를 적는다.
- [ ] 원시 루프(최대 6턴)로 돌려 Plan→Tool→Observe마다 토큰과 턴 수를 남긴다.
- [ ] 도구 실패(검색 결과 0건·타임아웃)를 예외 대신 구조화된 결과로 돌려 모델이 다시 시도하는지 확인한다.
- [ ] 대화 3턴 뒤 컨텍스트 크기를 재고, 컴팩션 전후 답변 품질을 같은 질문 20개로 비교한다.
- [ ] `search_docs`를 FastMCP 서버(`/mcp`)로 열고, PydanticAI `MCPToolset`으로 붙여 같은 동작을 확인한다.
- [ ] 도구 5개 이하·단일 에이전트로 시작하고, 멀티 에이전트로 나눌 조건이 실제로 생겼는지 적는다.

## 자주 묻는 질문(FAQ)

### Q1. Tool Calling과 MCP는 같은 것인가요?

다릅니다. Tool Calling은 모델이 "이 함수를 이 인자로 불러 달라"고 요청하는 API 기능이고, MCP는 그런 도구를 여러 앱에서 꽂아 쓰는 연결 표준입니다. MCP 서버의 도구도 호스트가 Tool Calling으로 바꿔 보여 줍니다.

### Q2. RAG와 에이전트는 무엇을 고르나요?

질문이 정해져 있으면 RAG 파이프라인이 더 싸고 예측 가능합니다. 질문에 따라 검색을 여러 번 하거나 계산·조회·수정이 필요하면 에이전트로 갑니다. 실무에서는 에이전트의 도구 하나로 RAG 검색기를 붙이는 형태가 흔합니다.

### Q3. 단기 메모리는 그냥 대화를 다 넣으면 안 되나요?

짧은 대화는 괜찮지만 길어지면 비용·지연이 늘고 앞부분 지침을 잊습니다. 체크포인터로 스레드를 잇고, 길어지면 컴팩션으로 요약본을 남기는 방식을 먼저 넣으세요. 프롬프트 캐시를 깨지 않는 순서로 붙입니다.

### Q4. 멀티 에이전트가 항상 더 좋은가요?

아니요. 역할이 나뉘면 토큰·지연과 조율 실패가 늘어납니다. 단일 에이전트의 실패 로그를 모아, 도구 과부하·권한 분리·병렬화·검수처럼 나눌 이유가 수치로 보일 때 나누세요.

### 다음 편 예고

4부(12월 20일 23:11)는 <strong>평가(Evals)·관측성(Tracing)·가드레일·비용 최적화·포트폴리오</strong>입니다. 만든 에이전트가 정말 나아졌는지 숫자로 재는 법, 도구 호출 트레이스, 프롬프트 인젝션·권한 가드레일, 토큰 비용을 줄이는 순서, 4부작을 채용 포트폴리오로 묶는 방법을 다룹니다.

## 정리

3부의 핵심은 <strong>"모델이 고르고 코드가 실행하며, 루프를 멈추는 조건과 예산을 사람이 걸어 둔다"</strong>입니다. 2부의 검색기를 `search_docs` 도구로 감싸 원시 루프로 한 번 돌려 보고, 도구 설계 4원칙, 단기·장기 메모리, MCP, 멀티 분기 순서로 붙이면 됩니다. 도구가 잘 설계돼 있으면 프레임워크 선택은 교체 가능한 문제가 됩니다.

### 참고한 자료

- OpenAI Function calling https://developers.openai.com/api/docs/guides/function-calling · OpenAI Tools https://developers.openai.com/api/docs/guides/tools · OpenAI Agents SDK https://openai.github.io/openai-agents-python/
- Anthropic Tool use https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview · PydanticAI MCP Client https://ai.pydantic.dev/mcp/client/ · PydanticAI Function Tools https://ai.pydantic.dev/tools/
- MCP Specification 2026-07-28 https://modelcontextprotocol.io/specification/2026-07-28 · FastMCP Quickstart https://gofastmcp.com/getting-started/quickstart · LangChain Agents https://docs.langchain.com/oss/python/langchain/agents
- 시리즈: 1부 https://jw0201.github.io/on-tech-blog/posts/2026-12-20-ai-engineer-roadmap-1-role-basics-llm-api/ · 2부 https://jw0201.github.io/on-tech-blog/posts/2026-12-20-ai-engineer-roadmap-2-rag-embeddings-vector-db-reranking-graphrag/
- 심화: MCP 서버·클라이언트 실전 구축 https://jw0201.github.io/on-tech-blog/posts/2026-12-17-mcp-server-client-production-guide/ · 도구 호출 실패 복구 https://jw0201.github.io/on-tech-blog/posts/2026-12-17-agent-tool-failure-recovery-retry-budget/ · 에이전트 메모리 계층 https://jw0201.github.io/on-tech-blog/posts/2026-12-17-agent-memory-hierarchy-compaction-isolation/ · 멀티 에이전트 오케스트레이션 https://jw0201.github.io/on-tech-blog/posts/2026-12-18-multi-agent-orchestration-supervisor-handoff-isolation/ · LangGraph 체크포인터 https://jw0201.github.io/on-tech-blog/posts/2026-12-18-langgraph-checkpointer-persistence-interrupt-migration/ · PydanticAI vs LangGraph https://jw0201.github.io/on-tech-blog/posts/2026-12-14-pydantic-ai-vs-langgraph-agent-architecture/
- 버전(2026-12-20, PyPI): pydantic-ai 2.83.0 · langgraph 1.3.5 · langchain 1.7.0 · openai-agents 0.28.0 · mcp 2.4.0 · fastmcp 4.2.10 · openai 3.74.1 · anthropic 2.23.0 · MCP 스펙 2026-07-28
