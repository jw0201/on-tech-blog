---
title: "[A2A와 2027 에이전트 전환 1/5] A2A(Agent2Agent)란? v1.0 핵심 구조와 MCP와의 결정적 차이"
description: "2026년 12월 기준 Linux Foundation A2A v1.0의 핵심 구성 요소(Agent Card·Task·Message·Artifact)와 위임·콜백 흐름을 정리하고, MCP와의 역할 차이를 실무 기준으로 비교합니다."
pubDate: 2026-12-22T15:09:00+09:00
tags: ["AI", "Agent", "A2A", "MCP", "Architecture"]
draft: false
---

에이전트가 자기 앱 안에서 도구만 부리면 MCP(Model Context Protocol)로 충분합니다. 문제는 다른 회사·프레임워크의 에이전트에게 일을 맡겨야 할 때거든요. 상대 내부는 모르는 채로 요청하고 결과를 받아야 하니까요. A2A(Agent2Agent)는 그 대화를 위한 표준입니다. 2026년 12월 22일 기준 v1.0 스펙을 보며, `[A2A와 2027 에이전트 전환]` 5부작 1편에서 A2A가 무엇을 정하고 무엇을 구현에 맡겼는지 짚어 보겠습니다.

## 핵심 요약(TL;DR)

- <strong>A2A는 다른 조직·프레임워크의 에이전트가 능력을 발견하고 Task를 위임하는 '에이전트 간' 프로토콜입니다.</strong> Google이 2025년 4월 공개, 6월 23일 Linux Foundation, 2026년 8월 17일 AAIF 프로젝트가 됐고 150개 이상 조직이 지지합니다.
- <strong>v1.0(2026-03-12)의 핵심은 Agent Card(`/.well-known/agent-card.json`), 8개 상태의 Task, Message·Part·Artifact, 세 가지 전송 바인딩입니다.</strong> 결과는 동기·SSE·Webhook으로 받고, 최신 태그는 v1.0.1(2026-05-28)입니다.
- <strong>MCP와 A2A는 대체 관계가 아닙니다.</strong> MCP는 에이전트 안쪽의 도구·데이터(수직), A2A는 다른 에이전트(수평) 연결이고, 실무 시스템은 보통 두 층을 겹쳐 씁니다.

## 1. A2A(Agent2Agent)란 무엇이고, 왜 필요한가요?

<strong>A2A는 다른 프레임워크·조직의 에이전트가 능력을 발견하고 작업을 위임하며 상태·결과물을 주고받는 애플리케이션 계층 프로토콜입니다.</strong> 전제는 <strong>불투명 에이전트(Opaque Agent)</strong>입니다. 내부 프롬프트·메모리·도구 없이 Agent Card에 선언한 능력과 메시지만으로 협업한다는 뜻이죠.

2025년 4월 Google이 공개, 6월 23일 Linux Foundation 프로젝트(창립 AWS·Cisco·Google·Microsoft·Salesforce·SAP·ServiceNow), 2025년 8월 IBM ACP 합류, 2026년 3월 12일 v1.0.0, 5월 28일 v1.0.1 순입니다. 2026년 8월 17일에는 MCP·goose·AGENTS.md와 같은 AAIF(Linux Foundation 산하) 호스팅 프로젝트가 됐고, TSC는 위 7개사와 IBM Research가 맡습니다.

2026년 12월 22일 기준 GitHub `a2aproject/A2A`는 별 약 2.7만·Apache-2.0 라이선스입니다. 공식 SDK는 Python·JS/TS·Java·Go·.NET·Rust 6종이 있고, Google Cloud ADK·Azure AI Foundry·AWS Bedrock AgentCore가 지원하며 LangGraph·CrewAI·PydanticAI도 붙습니다.

<figure>
  <img src="/on-tech-blog/images/a2a-2027/01-mcp-vs-a2a-architecture.png" alt="MCP와 A2A 역할 비교 구조도: MCP는 도구·데이터에 수직, A2A는 타사 에이전트에 수평 연결" width="1600" height="900" loading="lazy" decoding="async" />
  <figcaption>A2A vs MCP — MCP는 에이전트 ↔ 도구·데이터, A2A는 에이전트 ↔ 외부 에이전트. (A2A v1.0.1 문서 기준 직접 제작)</figcaption>
</figure>

## 2. MCP와 A2A의 결정적 차이는 무엇인가요?

<strong>가장 큰 차이는 연결 대상이 아니라 '협업의 단위'입니다.</strong> MCP는 도구·리소스를 호출하는 <strong>수직</strong> 연결이라 작업 단위가 <strong>도구 호출</strong>이고, A2A는 에이전트끼리 일을 맡기는 <strong>수평</strong> 연결이라 작업 단위가 여러 턴과 중간 상태를 가진 <strong>Task</strong>입니다.

| 관점 | MCP | A2A |
| --- | --- | --- |
| 연결 방향 | 수직 — 에이전트 안쪽에 도구·데이터 | 수평 — 에이전트 밖의 다른 에이전트 |
| 상대 | DB·API·파일·검색 인덱스 | 다른 팀·회사·프레임워크 에이전트 |
| 작업 단위 | 도구 호출, 리소스 읽기 | Task(제출 → 상태 전이 → Artifact) |
| 상태 | 대체로 무상태 | 8개 TaskState(interrupted·terminal) |
| 발견 | 초기화와 도구 목록 조회 | `/.well-known/agent-card.json` |
| 결과물 | 도구 응답(텍스트·JSON) | Artifact·Message, 진행 이벤트 |
| 인증 | MCP 자체 스펙(OAuth 2.1 등) | OpenAPI 스타일 securitySchemes |
| 대표 질문 | "데이터를 어떻게 가져오지?" | "이 일을 누구에게 맡기지?" |

MCP 최신 개정과 실전 구축은 [MCP 실전 구축](https://jw0201.github.io/on-tech-blog/posts/2026-12-17-mcp-server-client-production-guide/), 같은 앱 안의 멀티 에이전트 조율은 [멀티 에이전트 오케스트레이션](https://jw0201.github.io/on-tech-blog/posts/2026-12-18-multi-agent-orchestration-supervisor-handoff-isolation/)에서 다뤘습니다.

### "에이전트를 MCP 도구로 감싸면 되지 않나요?"

<strong>입력·출력이 정해진 짧은 스킬이라면 유효합니다.</strong> 공식 문서도 정적인 스킬은 MCP 리소스로 노출할 수 있다고 봅니다. 그런데 멀티턴 대화, 장시간 작업, `TASK_STATE_INPUT_REQUIRED`·`TASK_STATE_AUTH_REQUIRED` 같은 중간 상태, 청크 스트리밍까지 들어가면 이야기가 달라집니다. 상태 추적·타임아웃·재시도·중복 방지를 직접 구현해야 하거든요. A2A는 그 상태 기계와 위임 계약을 표준화한 것입니다.

## 3. v1.0의 핵심 객체: Agent Card·Task·Message·Part·Artifact

### Agent Card — 에이전트의 공개 명세서

<strong>Agent Card는 에이전트의 명함이자 호출 계약서입니다.</strong> 표준 위치는 `https://{server_domain}/.well-known/agent-card.json`입니다. 도메인만 알면 카드부터 찾아갈 수 있죠.

- <strong>주소와 프로토콜</strong>: `supportedInterfaces[]`가 우선순위 순이고, 각 항목은 `url`, `protocolBinding`(`JSONRPC`·`GRPC`·`HTTP+JSON`), `protocolVersion`, 선택적 `tenant`를 가집니다.
- <strong>능력과 스킬</strong>: `capabilities`의 `streaming`·`pushNotifications`·`extendedAgentCard`, `skills[]`의 `id`·`name`·`description`·`tags`를 담습니다.
- <strong>인증과 서명</strong>: `securitySchemes`·`securityRequirements`는 OpenAPI 스타일 보안 스킴(API Key·OAuth2·OIDC·mTLS 등)입니다. `signatures[]`에는 JWS 서명을 붙이는데, 서명 전에 JCS로 정규화해 같은 내용이면 같은 바이트가 나오게 합니다.
- <strong>확장 카드</strong>: 민감한 스킬·한도는 `capabilities.extendedAgentCard`가 `true`일 때 인증 후 `GetExtendedAgentCard`로 가져옵니다.

```json
{
  "name": "invoice-agent",
  "supportedInterfaces": [
    { "url": "https://partner.example/a2a", "protocolBinding": "JSONRPC", "protocolVersion": "1.0" }
  ],
  "capabilities": { "streaming": true, "pushNotifications": true, "extendedAgentCard": true },
  "skills": [{ "id": "issue_invoice", "name": "세금계산서 발행", "description": "주문 번호와 공급가액으로 세금계산서 발행", "tags": ["invoice", "billing"] }],
  "securitySchemes": { "oauth2": { "oauth2SecurityScheme": { "flows": { "authorizationCode": {
    "authorizationUrl": "https://auth.example/authorize", "tokenUrl": "https://auth.example/token",
    "pkceRequired": true, "scopes": { "invoice:write": "세금계산서 발행" } } } } } },
  "securityRequirements": [{ "schemes": { "oauth2": { "list": ["invoice:write"] } } }]
}
```

### Task — 상태 기계를 가진 작업 단위

<strong>Task는 상태 기계를 가진 협업의 기본 단위입니다.</strong> `id`, `contextId`, `status`(state·message·timestamp), `artifacts[]`, `history[]`, `metadata`를 가집니다. `contextId`는 세션 ID이고, 후속 요청은 같은 `contextId`의 새 Task에서 `referenceTaskIds`로 이전 Task를 가리킵니다. terminal 상태가 되면 재개할 수 없고, 간단한 요청은 `Message`로 즉시 응답할 수도 있습니다.

| 상태(v1.0) | 분류 | 의미 |
| --- | --- | --- |
| `TASK_STATE_SUBMITTED` | 진행 | 접수·확인 |
| `TASK_STATE_WORKING` | 진행 | 처리 중 |
| `TASK_STATE_INPUT_REQUIRED` | interrupted | 사용자 입력 필요 |
| `TASK_STATE_AUTH_REQUIRED` | interrupted | 인증·자격 증명 필요 |
| `TASK_STATE_COMPLETED` | terminal | 성공 종료 |
| `TASK_STATE_FAILED` | terminal | 오류 종료 |
| `TASK_STATE_CANCELED` | terminal | 취소됨 |
| `TASK_STATE_REJECTED` | terminal | 수행 거부 |

`TASK_STATE_UNSPECIFIED`는 알 수 없는 상태를 뜻하고, v0.3에서 쓰던 `submitted`·`input-required`는 v1.0에서 대문자 스네이크 표기가 됐습니다.

### Message·Part·Artifact — 대화와 결과물의 분리

<strong>Message는 대화, Artifact는 산출물입니다.</strong> Message는 `messageId`, `role`(`ROLE_USER`·`ROLE_AGENT`), `parts[]`를 가지고, Part는 `text`·`raw`(base64)·`url`·`data`(JSON) 중 하나에 `filename`, `mediaType`을 더합니다. Artifact는 `artifactId`, `name`, `parts[]`로 이뤄집니다. v1.0에서는 `kind` 구분자가 사라져서 텍스트 파트는 `{"text":"..."}`, 스트림 이벤트는 `{"statusUpdate":{...}}`·`{"artifactUpdate":{...}}`처럼 멤버 이름이 타입을 대신합니다.

## 4. 어떻게 통신하나요? 3개 바인딩·11개 오퍼레이션·SSE·웹훅

<strong>스펙은 세 겹입니다.</strong> Layer 1은 `specification/a2a.proto`를 규범 원본으로 하는 데이터 모델, Layer 2는 추상 오퍼레이션, Layer 3은 전송 바인딩(JSON-RPC 2.0+SSE, gRPC, HTTP+JSON)입니다. 표로만 보면 깔끔한데 실제로 붙여 보면 Layer 1과 Layer 3의 연결이 헷갈립니다.

오퍼레이션은 11개입니다. `SendMessage`, `SendStreamingMessage`, `GetTask`, `ListTasks`(v1.0 신규), `CancelTask`, `SubscribeToTask`, `GetExtendedAgentCard`와 푸시 알림 설정 4종(`Create`·`Get`·`List`·`Delete`)이죠. JSON-RPC 메서드는 PascalCase이고 헤더는 `A2A-Version`(`1.0`)·`A2A-Extensions`입니다. HTTP+JSON은 `application/a2a+json`과 `POST /message:send`·`GET /tasks/{id}`를 쓰며, 인증은 HTTP 헤더이고 실패 시 `401`·`403`·`WWW-Authenticate`를 돌려줍니다.

```json
// 1) JSON-RPC 요청
{"jsonrpc":"2.0","id":1,"method":"SendMessage","params":{"message":{"messageId":"m-1","role":"ROLE_USER","parts":[{"text":"세금계산서 발행해 줘"}]}}}
// 2) 응답 — Task 생성
{"jsonrpc":"2.0","id":1,"result":{"task":{"id":"task-1","contextId":"ctx-1","status":{"state":"TASK_STATE_SUBMITTED"}}}}
// 3) SSE 스트림
data: {"jsonrpc":"2.0","id":1,"result":{"statusUpdate":{"taskId":"task-1","contextId":"ctx-1","status":{"state":"TASK_STATE_WORKING"}}}}
data: {"jsonrpc":"2.0","id":1,"result":{"artifactUpdate":{"taskId":"task-1","contextId":"ctx-1","artifact":{"artifactId":"art-1","parts":[{"data":{"invoiceNo":"2026-1042"}}]},"lastChunk":true}}}
data: {"jsonrpc":"2.0","id":1,"result":{"statusUpdate":{"taskId":"task-1","contextId":"ctx-1","status":{"state":"TASK_STATE_COMPLETED"}}}}
```

<strong>JSON-RPC</strong>는 메서드·파라미터를 JSON으로 주고받는 표준, <strong>SSE</strong>(Server-Sent Events)는 서버가 HTTP 연결 하나로 `text/event-stream`을 한 방향 전송하는 방식, <strong>Webhook</strong>은 클라이언트가 준 URL로 서버가 POST하는 콜백입니다.

| 방식 | 오퍼레이션 | 언제 쓰나 | 주의점 |
| --- | --- | --- | --- |
| 동기 | `SendMessage` | 짧은 단일 턴 | 기본값(`returnImmediately=false`)은 terminal·interrupted까지 대기, `true`면 즉시 반환해 `GetTask`로 폴링 |
| SSE | `SendStreamingMessage`·`SubscribeToTask` | 진행·중간 결과 실시간 | terminal·interrupted에서 스트림을 닫음. 끊기면 `SubscribeToTask`로 재구독(terminal Task는 오류) |
| Webhook | `CreateTaskPushNotificationConfig` | 분–일 장기 작업, 모바일·서버리스 | `url`로 `StreamResponse`를 POST. at-least-once라 멱등 처리 후 `GetTask`로 조회 |

Webhook은 서버가 클라이언트가 준 주소로 요청을 보내는 구조라, 스펙은 사설 IP 대역과 로컬호스트를 거부해 SSRF를 막습니다. `authentication`으로 인증하고 2xx 응답을 요구하죠. 타임아웃은 10–30초, 재시도는 지수 백오프를 권장합니다. 지연 예산은 [AI 에이전트 지연 예산](https://jw0201.github.io/on-tech-blog/posts/2026-12-21-ai-agent-latency-budget-ttft-timeout-streaming/) 글을 참고하세요.

<figure>
  <img src="/on-tech-blog/images/a2a-2027/02-a2a-task-delegation-sequence.png" alt="A2A Task 위임·콜백 시퀀스도: Agent Card 조회 → Task 제출 → 상태 전이 → SSE·Webhook·GetTask" width="1600" height="900" loading="lazy" decoding="async" />
  <figcaption>A2A Task 위임·콜백 시퀀스 — Agent Card 발견부터 상태 전이, SSE·Webhook 경로까지. (A2A v1.0.1 문서 기준 직접 제작)</figcaption>
</figure>

## 5. v0.3에서 v1.0으로 올릴 때 무엇이 바뀌나요?

<strong>v1.0은 기능 추가보다 정리가 큰 릴리스이고, 상호작용 프로토콜에는 깨지는 변경이 있습니다.</strong> 다만 Agent Card만은 `supportedInterfaces[]`에 v0.3과 v1.0을 함께 광고할 수 있습니다.

- <strong>열거형</strong>: TaskState `TASK_STATE_*`, Role `ROLE_USER`·`ROLE_AGENT`, 타임스탬프는 밀리초 ISO 8601.
- <strong>`kind` 구분자 제거</strong>: Part와 스트림 이벤트가 멤버 이름 기반 다형성으로 바뀌었고, 스트림의 `final` 필드는 사라졌습니다.
- <strong>Agent Card 구조</strong>: `url`·`preferredTransport`·`additionalInterfaces`·`protocolVersion`이 `supportedInterfaces[]`로, `supportsAuthenticatedExtendedCard`가 `capabilities.extendedAgentCard`로 합쳐졌습니다.
- <strong>오퍼레이션 이름·경로</strong>: `message/send` → `SendMessage`, `tasks/get` → `GetTask`, `tasks/resubscribe` → `SubscribeToTask`, `ListTasks` 신규, HTTP+JSON `/v1` 제거.
- <strong>보안·멀티테넌시</strong>: `tenant` 필드가 추가됐고, OAuth 2.0 implicit·password 대신 device code와 PKCE를 씁니다. mTLS와 Agent Card JWS·JCS 서명도 명문화됐습니다.

최신 SDK는 v0.3 호환 모드를 제공해서, 한 번에 다 올리지 않고 병행 이전할 수 있습니다.

## 6. 도입 전에 먼저 정해야 할 다섯 가지

1. <strong>위임 경계·스킬 설계</strong>: `skills`를 소개가 아닌 호출 계약으로 씁니다. 입력·출력 모드와 예제를 구체적으로 적고, 내부 에이전트를 노출해도 도구·프롬프트는 비공개로 둡니다.
2. <strong>Task 저장소·멱등성</strong>: SDK 기본 `InMemoryTaskStore` 대신 운영에는 PostgreSQL·MySQL·SQLite 같은 백엔드를 둡니다. `messageId`·`taskId` 중복 처리, terminal 불변, 웹훅 at-least-once를 전제로 설계하세요.
3. <strong>결과 수신</strong>: 대화형은 SSE, 모바일·서버리스는 웹훅, 배치는 `GetTask` 폴링. 호출당 타임아웃과 전체 작업 예산도 같이 정합니다.
4. <strong>인증·인가</strong>: 공개 카드에는 공개 정보만, 민감한 스킬·한도는 확장 카드(인증 필수)로 뺍니다. `AUTH_REQUIRED`는 상태 전이일 뿐 승인이 아니므로 자격 증명 뒤 권한을 한 번 더 검사합니다.
5. <strong>관측성·감사</strong>: OTel·W3C Trace Context를 쓰고 `taskId`·`contextId`를 로그·트레이스에 남깁니다. 상태 전이와 고위험 행동은 감사 로그로 남기고, `GetTask`·`ListTasks`는 호출자 권한으로 제한합니다.

```python
import asyncio, httpx
from a2a.client import A2ACardResolver, ClientConfig, create_client
from a2a.helpers import new_text_message
from a2a.types import Role, SendMessageRequest

async def delegate(prompt: str) -> None:
    async with httpx.AsyncClient() as http:
        resolver = A2ACardResolver(httpx_client=http, base_url="https://partner.example")
        card = await resolver.get_agent_card()   # /.well-known/agent-card.json
        client = await create_client(agent=card, client_config=ClientConfig(streaming=True))
        msg = new_text_message(prompt, role=Role.ROLE_USER)
        async for event in client.send_message(SendMessageRequest(message=msg)):
            print(event)                         # statusUpdate · artifactUpdate
        await client.close()

asyncio.run(delegate("주문 1042 세금계산서 발행해 줘"))
```

## 자주 묻는 질문(FAQ)

### Q1. A2A를 도입하면 MCP는 필요 없어지나요?

아니요. 자기 도구·데이터는 MCP, 다른 에이전트 위임은 A2A가 맡습니다. A2A 서버가 내부적으로 MCP로 자기 도구를 부르는 구성이 흔하거든요.

### Q2. v1.0으로 올리면 기존 v0.3 서버는 바로 깨지나요?

상태 값·스트림 형태·오퍼레이션 이름이 바뀌어서 함께 올려야 합니다. 다만 Agent Card가 두 버전 인터페이스를 함께 광고할 수 있고 최신 SDK가 v0.3 호환 모드를 제공하니, 병행 이전이 가능합니다.

### Q3. Agent Card에 내부 정보를 그대로 적어도 되나요?

아니요. 공개 카드에는 공개 스킬·보안 스킴만 싣고, 민감한 스킬·한도는 `extendedAgentCard`를 켜서 인증 후 `GetExtendedAgentCard`로 분리합니다. 확장 카드에도 내부 URL·비밀은 넣으면 안 됩니다.

### Q4. 한 앱 안의 에이전트들도 A2A로 연결해야 하나요?

같은 프로세스 안이면 직접 호출이나 슈퍼바이저·핸드오프 패턴이 더 단순합니다. A2A는 상대를 모르는 원격 에이전트, 장시간 작업, 비동기 콜백이 필요할 때 씁니다.

## 정리

정리하면, 에이전트는 `/.well-known/agent-card.json`으로 자기를 알리고, 클라이언트는 카드에 적힌 인터페이스·인증으로 `SendMessage`·`SendStreamingMessage`를 보내 Task를 만듭니다. Task는 `SUBMITTED → WORKING`을 거쳐 interrupted에서 멈췄다 재개되거나 terminal로 끝나고, 결과는 Artifact로, 진행은 SSE·Webhook으로 받습니다. MCP가 깊이를, A2A가 범위를 맡는 셈이죠.

### 다음 편 예고 — 2/5

**A2A만으로는 부족하다: 기업이 반드시 갖춰야 할 5가지 인프라·보안** — 에이전트 ID·권한, 감사, 데이터 경계, 관측성, 비용 통제를 정리합니다.

### 참고한 자료

- https://a2a-protocol.org/latest/specification/ · https://github.com/a2aproject/A2A/blob/v1.0.1/specification/a2a.proto · https://a2a-protocol.org/latest/topics/a2a-and-mcp/ · https://github.com/a2aproject/A2A/releases
- Linux Foundation https://www.linuxfoundation.org/press/linux-foundation-launches-the-agent2agent-protocol-project-to-enable-secure-intelligent-communication-between-ai-agents · AAIF https://aaif.io/blog/a2a-joins-aaif (2026-08-17)
- SDK — a2a-sdk 1.4.1 https://github.com/a2aproject/a2a-python/releases · @a2a-js/sdk 1.3.0 https://github.com/a2aproject/a2a-js
- RFC 8615 https://datatracker.ietf.org/doc/html/rfc8615 · 7515 https://datatracker.ietf.org/doc/html/rfc7515 · 8785 https://datatracker.ietf.org/doc/html/rfc8785 · 8628 https://datatracker.ietf.org/doc/html/rfc8628 · OpenAPI https://spec.openapis.org/oas/latest.html
- 스펙 절 — §13.2 웹훅 SSRF 차단(사설 대역·localhost), §7.6.4 AUTH_REQUIRED, §13.3 확장 카드
