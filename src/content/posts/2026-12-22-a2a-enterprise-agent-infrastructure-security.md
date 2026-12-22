---
title: "[A2A와 2027 에이전트 전환 2/5] A2A만으로는 부족하다: 기업이 반드시 갖춰야 할 5가지 인프라·보안"
description: "A2A v1.0.1과 2026년 말 표준 초안을 기준으로 기업 에이전트에 필요한 신원·위임, 보안 게이트웨이, 내구성 실행·예산, 관측·감사, 거버넌스·킬 스위치 5계층을 정리합니다."
pubDate: 2026-12-22T15:59:00+09:00
tags: ["AI", "Agent", "A2A", "Security", "Architecture"]
draft: false
---

1부에서 A2A의 Task 위임 구조를 봤습니다. 그런데 스펙이 정해 준 건 발견·위임·상태 전이까지이고, 인증·인가·격리·감사·비용 통제는 구현에 맡겨 뒀습니다. 프로토콜만 붙여 놓고 기업 환경에 내보내면 현업에서 제일 먼저 터지는 곳이 이 빈칸들입니다. 2026년 12월 22일 기준 A2A v1.0.1과 공개 표준 문서를 보며, 다섯 계층을 정리해 보겠습니다.

## 핵심 요약(TL;DR)

- <strong>A2A는 발견·위임·상태 전이 계약만 정하고 신원·권한·격리·감사·예산은 구현에 맡깁니다.</strong> 기준일 2026-12-22, A2A v1.0.1과 OAuth 2.1·OTel GenAI 시맨틱 컨벤션 문서를 확인했습니다.
- <strong>필수 5계층은 ① 신원·위임 ② 보안 게이트웨이 ③ 내구성 실행·멱등성·예산 ④ 관측·감사 ⑤ 거버넌스·킬 스위치입니다.</strong> 모두 에이전트가 우회할 수 없는 제어면에 둡니다.
- <strong>가장 먼저 막을 것은 기본값이 열려 있는 Task 접근과 SSRF입니다.</strong> 2026년 a2a-java 인가 누락(CVE-2026-111764, 7.5)과 a2a-go 교차 테넌트 IDOR가 있었고, 최신 a2a-sdk의 푸시 URL 검사기는 기본으로 꺼져 있습니다.

<figure>
  <img src="/on-tech-blog/images/a2a-2027/03-enterprise-agent-stack-layers.png" alt="엔터프라이즈 에이전트 전체 스택 계층도" width="1600" height="900" loading="lazy" decoding="async" />
  <figcaption>엔터프라이즈 에이전트 전체 스택 — 채널·프로토콜 아래 5대 인프라·보안 계층. (A2A v1.0.1·OTel GenAI semconv v0.1.0 기준 직접 제작)</figcaption>
</figure>

## 1. A2A만 있으면 왜 부족한가요?

<strong>A2A는 "누구나 부를 수 있는 HTTP API"를 에이전트끼리 쓰도록 형식만 맞춘 것입니다.</strong> 그런데 "정말 그 사람의 권한인가", "내부 주소로 요청이 나가지 않는가", "작업이 재시작에 살아남는가", "누가 무엇을 했는지 증명할 수 있는가" 같은 기업의 질문은 그대로 남습니다.

A2A Enterprise 가이드도 "신원은 전송 계층에서 처리하고, 페이로드에는 신원을 싣지 않는다"고 하고, 서버가 스킬·스코프·데이터·행동 단위로 인가하라고 요구합니다. 스펙은 모든 오퍼레이션 인가와 범위 밖 리소스 존재 노출 금지를 MUST로 두고 있고, OWASP Agentic Top 10(ASI01–ASI10)도 위협을 계층별로 나눠 줍니다.

| 계층 | 막는 위협(OWASP ASI) | 기준 문서·표준 |
| --- | --- | --- |
| ① 신원·위임 | ASI03 권한 상승, ASI07 위조 메시지 | OAuth 2.1, RFC 8693·8707, WIMSE AIMS |
| ② 보안 게이트웨이 | ASI01 목표 탈취, ASI02 도구 오용 | A2A §13.1·13.2, OWASP LLM Top 10 2025 |
| ③ 내구성 실행·예산 | ASI08 연쇄 장애, 과금 폭주 | A2A §3.3.1·TaskStore 계약 |
| ④ 관측·감사 | ASI10 이탈 에이전트, 추적 불가 | A2A Enterprise 가이드, OTel GenAI semconv |
| ⑤ 거버넌스·킬 스위치 | ASI09 사람 신뢰 악용, 사고 확산 | 인공지능기본법 제34조, A2A CancelTask |

## 2. ① 신원·위임: 사람과 에이전트를 어떻게 구분하나요?

<strong>사람(sub)과 에이전트(workload)는 별도 신원이고, 대신 실행할 때마다 "누구의 허락으로"를 토큰에 남겨야 합니다.</strong> 사람은 OAuth 2.1 인증 코드+PKCE로, 에이전트는 SPIFFE ID 같은 워크로드 신원과 짧은 수명 자격증명(SVID)을 런타임에 받습니다. WIMSE AIMS 문서는 에이전트마다 WIMSE 식별자를 부여하고 정적 API 키를 금지합니다. OAuth 2.1 최신 초안은 PKCE 필수, 암시적·비밀번호 그랜트 제거, 공개 클라이언트 리프레시 토큰의 회전 또는 DPoP·mTLS 보호를 요구합니다.

홉이 깊어질 때가 어렵습니다. 사용자 → 비서 → 정산 에이전트로 이어질 때 사용자 토큰을 그대로 넘기면 마지막 에이전트가 모든 권한을 갖습니다. 흔히 말하는 혼동된 대리인(Confused Deputy)이죠. 그래서 홉마다 audience 하나, 더 좁은 스코프로 새 토큰을 받는 Token Exchange와 리소스 지표(resource indicator)를 씁니다. OAuth Actor Profile 초안은 중첩 `act` 객체로 사슬을 표현하는데, 바깥 `act`가 현재 행위자, 안쪽이 최초 위임 에이전트이고 `(act.iss, act.sub)`가 정식 식별자입니다. Transaction Token 초안은 수명이 분 이하인 JWT에 의도와 `txn`을 실어 홉을 따라 전파합니다.

Agent Card 서명은 카드에서 `signatures`를 뺀 뒤 JCS로 정규화하고 JWS로 서명합니다. 헤더에는 `alg`·`kid`가 필수, `jku`는 선택인데 최소 하나는 검증해야 하며 만료·폐기 키는 쓰지 않습니다. 여기서 짚고 갈 게 있습니다. 이 서명은 "내용이 안 바뀌었고 그 키를 가진 쪽이 만들었다"만 증명할 뿐, 키가 그 도메인을 대표하는지나 스킬이 사실인지까지 증명하지는 않습니다. A2A 저장소에 올라온 이슈에서도 신뢰 루트를 검증자 정책이 정해야지 `jku`·`x5u`에 맡기면 안 된다는 점, SDK마다 정규화 바이트가 다를 수 있는 문제를 짚고 있습니다.

```python
import time

MAX_HOPS = 4  # 조직 정책

def verify_delegation(claims: dict, *, issuer: str, audience: str,
                      expected_actor: str, now: float | None = None) -> tuple:
    if claims["iss"] != issuer or claims["aud"] != audience or claims["exp"] <= (now or time.time()):
        raise PermissionError("발급자·대상·만료 확인 실패")
    chain, node = [], claims.get("act")    # 바깥=현재 행위자, 안쪽=최초 위임자
    while node:
        if len(chain) >= MAX_HOPS or not node.get("iss") or not node.get("sub"):
            raise PermissionError("act 사슬 깊이 초과 또는 iss/sub 누락")
        chain.append((node["iss"], node["sub"]))
        node = node.get("act")
    if not chain or chain[0][1] != expected_actor:
        raise PermissionError("현재 호출자가 행위자가 아니다")
    return claims["sub"], tuple(chain), frozenset(claims.get("scope", "").split())
```

## 3. ② 보안 게이트웨이: 프롬프트 인젝션과 SSRF를 어디서 막나요?

<strong>에이전트 코드 밖의 게이트웨이에서 인증·인가·이그레스·가드레일·PII 마스킹을 한 번에 강제합니다.</strong> A2A Enterprise 가이드도 외부·부서 경계 서버에는 API 관리 계층으로 인증·인가·속도 제한을 중앙화하라고 합니다. 에이전트가 우회할 수 있으면 그건 통제가 아니거든요.

SSRF(서버가 대신 다른 주소로 요청하는 공격)는 두 방향으로 들어옵니다. 첫째는 클라이언트가 준 푸시 URL로 POST하는 웹훅입니다. 스펙은 사설 IP 대역·localhost·링크로컬을 거부하고 HTTPS·10–30초 타임아웃·지수 백오프를 권고합니다. 최신 a2a-sdk의 `validate_push_notification_url`은 루프백·사설·공유 주소를 막아 주지만 기본값이 꺼져 있어(`None`) 직접 넘겨야 동작합니다. `http`도 그대로 통과시키니 HTTPS는 따로 걸어야 하고요. DNS 리바인딩을 막도록 리다이렉트를 끄고 해석 IP를 고정하거나, 사설 대역에 못 닿는 이그레스 프록시를 거치세요.

둘째는 외부 도구의 URL 열람입니다. 여기에도 같은 정책으로 169.254.169.254 메타데이터 주소를 막습니다.

프롬프트 인젝션은 메시지·Agent Card 설명·상태 메시지·Artifact에 실릴 수 있는 일반 텍스트입니다. 원격 문장을 시스템 지시로 넣지 말고 출처를 표시한 인용 데이터로 분리하며, 행동을 유발하는 값은 JSON Schema가 있는 Data Part로 받아 검증하세요. 원격 텍스트를 읽는 모델에는 밖으로 나가는 도구를 주지 않고, 돈·삭제·외부 발송은 코드 규칙이나 사람 승인 뒤에 실행합니다. 가드레일·PII 마스킹은 [로드맵 ④](https://jw0201.github.io/on-tech-blog/posts/2026-12-20-ai-engineer-roadmap-4-evals-tracing-guardrails-cost-portfolio/)를 봅니다.

테넌트 격리는 MUST지만 SDK 기본값이 안전하다는 뜻은 아닙니다. 스펙은 `GetTask`·`ListTasks`·`CancelTask`·푸시 설정을 호출자 권한 범위로 제한하고, DB 조회 전에 인가해 존재 여부도 숨기라고 합니다. 2026년에는 a2a-java 기본 저장소가 taskId만으로 Task를 읽게 둔 문제(CVE-2026-111764, CVSS 7.5)와 a2a-go 교차 테넌트 IDOR, a2a-python 인가 누락이 실제로 나왔습니다. `contextId`는 처음 만든 주체에 묶고, 두 번째 테넌트 토큰으로 `GetTask`·`Cancel`을 호출하는 회귀 테스트를 CI에 넣어 두세요.

```yaml
# A2A 게이트웨이 정책 — 인가·이그레스·가드레일·예산을 한 지점에서 강제
agents:
  invoice-agent:
    identity: spiffe://corp.example/agents/invoice    # 짧은 수명 SVID
    require_actor_chain: true                         # act 없는 호출 거부
    skills:
      issue_invoice: { scopes: ["invoice:write"], max_delegation_depth: 4 }
    egress:
      allow: ["https://billing.internal.example"]     # 화이트리스트 외 차단
      deny_cidrs: ["127.0.0.0/8", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16",
                   "169.254.0.0/16", "100.64.0.0/10", "::1/128", "fc00::/7"]
      follow_redirects: false
    webhook: { require_https: true, validate_resolved_ip: true }
    guardrails: { input: { prompt_injection: block }, output: { pii: mask, secrets: block } }
    budgets: { per_task: { wall_seconds: 900, tokens: 200000, tool_calls: 40, usd: 5.00 } }
    kill_switch: { mode: fail_closed }                # 정책 엔진 장애 시 차단
```

## 4. ③ 내구성 실행·멱등성·비용 통제: 오래 걸리는 Task를 어떻게 지키나요?

<strong>Task 상태를 매 전이마다 내구 저장소에 쓰고, 재전송은 멱등키로 흡수하며, 토큰·시간·재시도·금액 예산을 Task 단위로 상한합니다.</strong> Task는 분–일 단위로 `INPUT_REQUIRED`·`AUTH_REQUIRED`에서 멈췄다 재개되고 terminal이 되면 다시 열 수 없습니다. Python SDK 기본 `InMemoryTaskStore`는 재시작하면 사라지고, Java SDK는 상태 변경·Artifact 추가·푸시 발송 전 동기 저장과 PostgreSQL·MySQL 저장소를 안내합니다.

저장소·outbox 패턴은 [도구 호출 실패 복구 글](https://jw0201.github.io/on-tech-blog/posts/2026-12-17-agent-tool-failure-recovery-retry-budget/)에서 다뤘습니다.

스펙의 멱등성 계약은 소박합니다. 조회는 자연히 멱등, `SendMessage`는 MAY라 중복은 `messageId`로 거르는 게 구현 몫입니다. `CancelTask`는 멱등이고 푸시 알림은 at-least-once이니 수신 측이 중복을 처리해야 합니다. `(테넌트, taskId, messageId)` 또는 `txn`을 멱등키로 저장해 같은 키의 전이는 결과만 재생하고 비용은 다시 과금하지 않습니다. terminal에서 다른 상태로 가는 전이는 거부하세요.

예산은 Task가 만들어질 때 예약하고 단계마다 차감합니다. 벽시계 타임아웃, 누적 토큰, 도구 호출 수, 재시도 횟수, 금액 상한을 두고 초과하면 `FAILED`로 마감합니다. 지연 배분은 [지연 예산 글](https://jw0201.github.io/on-tech-blog/posts/2026-12-21-ai-agent-latency-budget-ttft-timeout-streaming/), 재시도 중첩 계산은 위 재시도 글을 보면 됩니다. `INPUT_REQUIRED` 대기 시간은 벽시계 예산과 분리해 만료를 정하고, 테넌트별 동시 실행 수도 제한하세요.

```python
from dataclasses import dataclass, field

TERMINAL = {"COMPLETED", "FAILED", "CANCELED", "REJECTED"}
ALLOWED = {"SUBMITTED": {"WORKING", "REJECTED", "CANCELED"},
           "WORKING": {"INPUT_REQUIRED", "AUTH_REQUIRED", "COMPLETED", "FAILED", "CANCELED"},
           "INPUT_REQUIRED": {"WORKING", "CANCELED"}, "AUTH_REQUIRED": {"WORKING", "CANCELED"}}

@dataclass
class TaskLedger:
    task_id: str
    usd_budget: float = 5.0
    state: str = "SUBMITTED"
    spent_usd: float = 0.0
    seen: set = field(default_factory=set)
    killed: bool = False

    def apply(self, *, message_id: str, new_state: str, cost_usd: float) -> str:
        if self.killed: return "DENIED_KILL_SWITCH"        # 킬 스위치
        if message_id in self.seen: return "DUPLICATE_IGNORED"  # at-least-once 중복
        if self.state in TERMINAL:
            if new_state != self.state: raise ValueError("terminal 상태는 바꿀 수 없다")
            return self.state                             # 같은 terminal 재전송만 허용
        if new_state not in ALLOWED.get(self.state, set()):
            raise ValueError(f"허용되지 않은 전이 {self.state} -> {new_state}")
        if self.spent_usd + cost_usd > self.usd_budget:
            new_state = "FAILED"                          # 예산 초과 시 마감
        self.seen.add(message_id); self.spent_usd += cost_usd; self.state = new_state
        return self.state
```

## 5. ④ 관측·감사: "누가 누구를 대신해 무엇을 했나"를 어떻게 남기나요?

<strong>모든 홉에 W3C Trace Context를 전파하고, OTel GenAI 속성과 A2A 식별자를 상관시키며, 감사 로그는 append-only·해시 체인으로 남깁니다.</strong> A2A Enterprise 가이드도 클라이언트·서버 양쪽에서 `taskId`·세션 ID·상관 ID·트레이스 컨텍스트를 남기고, Task 생성·중요 상태 전이·영향이 큰 행동을 감사하라고 합니다. 게이트웨이 통과 헤더 목록에 `traceparent`·`tracestate`를 명시해 두세요.

OpenTelemetry GenAI 시맨틱 컨벤션은 2026년 11월 21일 첫 독립 릴리스를 냈는데, 아직 모든 속성이 Development 상태라 버전을 고정해 쓰는 게 안전합니다. A2A와 연결되는 속성은 `gen_ai.agent.name`(Agent Card의 `name`에 매핑), 호스팅 에이전트 ID `gen_ai.agent.id`, `gen_ai.tool.name`, `gen_ai.conversation.id` 등입니다. 최신 a2a-sdk는 `a2a-sdk[telemetry]`의 `OpenTelemetryPlugin`으로 스팬을 찍을 수 있습니다(실험적).

감사 로그는 "누가(sub)·누구를 대신해(act 사슬)·어느 거래(txn)·어느 Task(taskId·contextId)"를 한 줄로 잇습니다. 이전 레코드 해시를 넣으면 한 줄을 고쳐도 뒤가 깨져서 탐지됩니다. 해시 체인은 기록자가 지울 수 없는 WORM·별도 계정 스토어에 두고 최신 해시를 밖에 고정하세요. 푸시 설정의 토큰·자격증명은 가리고, 메시지 원문은 꼭 필요할 때만 남깁니다.

| 감사 질문 | 남길 필드 | 출처·표준 속성 |
| --- | --- | --- |
| 누가 요청했나 | 테넌트, 사용자 `sub`, 클라이언트 ID | OAuth 2.1 토큰, `gen_ai.conversation.id` |
| 누가 대신 실행했나 | `act` 사슬, `spiffe://` ID | Actor Profile, WIMSE AIMS |
| 무엇을 했나 | 스킬·도구명·호출 ID, 승인 ID | `gen_ai.tool.name`·`call.id` |
| 어느 작업인가 | `taskId`, `contextId`, `txn`, `trace_id` | A2A Task, Transaction Token, W3C Trace Context |
| 무엇이 바뀌었나 | 상태 전이, Artifact·이전 레코드 해시 | 해시 체인 감사 로그 |

## 6. ⑤ 운영·평가·거버넌스: 평가 게이트와 킬 스위치는 어떻게 붙이나요?

<strong>배포 전에는 CI 평가 게이트로, 사고 시에는 네 지점의 킬 스위치로 막습니다.</strong> 평가 게이트에는 Agent Card 계약 검사(스키마·보안 스킴·서명), 골든 Task 회귀, 교차 테넌트 접근 회귀, 프롬프트 인젝션 레드팀 세트를 넣고 미달이면 배포를 멈춥니다.

킬 스위치는 네 지점입니다. ① 아이디 공급자에서 에이전트·테넌트 자격증명과 리프레시 토큰을 회수하고 새 발급을 중단합니다. ② 게이트웨이에서 해당 에이전트·제공자·스킬 거부 규칙을 fail-closed로 켭니다. 즉시 무효화에는 짧은 수명의 Transaction Token과 Token Status List 같은 상태 목록을 함께 봅니다. ③ Task는 `CancelTask`로 `TASK_STATE_CANCELED`(terminal)로 마감합니다. ④ 레지스트리에서는 승인 목록과 디스커버리에서 카드를 제거합니다. 분기마다 드릴로 차단 시간을 재세요.

사람 승인은 `INPUT_REQUIRED`·`AUTH_REQUIRED`와 섞지 않습니다. 스펙도 이 상태를 상태 전이로만 규정할 뿐 승인 자체는 아니라고 봅니다. 결제·삭제·외부 발송·권한 변경에는 `taskId`·행동·파라미터 해시·승인자·만료를 묶은 별도 승인 레코드를 남기고 실행기가 확인하게 하세요. 2026년 1월 22일 시행된 인공지능기본법 제34조는 고영향 AI 사업자에게 위험관리·설명·이용자 보호 방안과 사람의 관리·감독을 요구하고, 시행령 제27조는 근거 문서를 5년간 보관하도록 합니다.

## 자주 묻는 질문(FAQ)

### Q1. A2A를 쓰면 인증·인가는 스펙이 알아서 하나요?

아니요. A2A는 페이로드에 신원을 싣지 않고 전송 계층 인증에 맡기며, 서버 인가는 MUST 요구일 뿐 구현은 SDK와 서버 몫입니다. 기본 Task 저장소가 인가를 하지 않는 사례가 2026년 취약점으로 나왔습니다.

### Q2. Agent Card에 JWS 서명만 되어 있으면 신뢰할 수 있나요?

아니요. 서명은 카드 무결성과 키 보유만 증명합니다. 키가 신뢰하는 제공자의 것인지, 스킬 설명이 사실인지는 신뢰 키 저장소·온보딩 심사·변경 감지로 따로 검증하고, 카드가 알려 준 `jku`를 신뢰 루트로 쓰지 않습니다.

### Q3. 작은 팀이 가장 먼저 붙일 한 가지는 무엇인가요?

인증 뒤 모든 Task 오퍼레이션에 소유자 검사를 거는 것입니다(최신 a2a-sdk의 `push_url_validator`와 HTTPS 강제 포함). 다음으로 taskId·sub·act 감사 로그와 게이트웨이 차단 규칙을 붙이고, Token Exchange·Transaction Token은 외부 위임이 늘 때 확장합니다.

### Q4. 킬 스위치는 게이트웨이 한 곳이면 충분한가요?

충분하지 않습니다. 이미 발급된 토큰, 실행 중인 Task, 디스커버리에 남은 카드가 각각 남기 때문입니다. 아이디 공급자·게이트웨이·Task(`CancelTask`)·레지스트리 네 지점을 함께 닫고, 정책 엔진 장애 시 부작용 호출을 거부하는 fail-closed 기본값을 확인하세요.

## 정리

정리하면 기업 에이전트에는 A2A 위에 다섯 제어면이 필요합니다. 사람과 에이전트를 분리하고 홉마다 토큰을 좁히며, 게이트웨이에서 SSRF·인젝션·PII·테넌트 경계를 막고, Task 상태·멱등키·예산을 내구 저장소에 둡니다. 모든 홉을 같은 trace와 해시 체인 감사 로그로 남기고, 평가 게이트와 네 지점 킬 스위치를 준비하는 겁니다.

1부는 [A2A v1.0 핵심 구조와 MCP와의 차이](https://jw0201.github.io/on-tech-blog/posts/2026-12-22-a2a-v1-architecture-vs-mcp/), MCP 인증·SSRF는 [MCP 실전 구축](https://jw0201.github.io/on-tech-blog/posts/2026-12-17-mcp-server-client-production-guide/)에 있습니다.

### 다음 편 예고 — 3/5

**AI가 대신 주문하고 결제한다: UCP·ACP·AP2·카드사 표준 총정리** — 에이전트가 장바구니를 채우고 결제까지 할 때, 의도 확인·승인 서명·분쟁 증빙을 어떤 표준이 나눠 맡는지 정리합니다.

### 참고한 자료

- https://a2a-protocol.org/latest/topics/enterprise-ready/ · https://a2a-protocol.org/latest/specification/ (§3.3.1 멱등성, §7.6.4 INPUT_REQUIRED·AUTH_REQUIRED, §13.1 인가, §13.2 SSRF)
- a2a-sdk 1.4.1 https://github.com/a2aproject/a2a-python/releases/tag/v1.4.1 · 1.4.0 telemetry(2026-11-30) https://github.com/a2aproject/a2a-python/releases/tag/v1.4.0 · a2a-python #786 https://github.com/a2aproject/a2a-python/issues/786
- a2a-java https://github.com/a2aproject/a2a-java/security/advisories/GHSA-qw47-mcm5-934w (CVE-2026-111764, CVSS 7.5, 1.3.0.Final 수정) · a2a-go #351 https://github.com/a2aproject/a2a-go/issues/351 · A2A #2602 https://github.com/a2aproject/A2A/issues/2602
- OAuth 2.1 초안 -18 https://datatracker.ietf.org/doc/draft-ietf-oauth-v2-1/ · Actor Profile -00 https://datatracker.ietf.org/doc/draft-ietf-oauth-actor-profile/ · Transaction Tokens -11 https://datatracker.ietf.org/doc/draft-ietf-oauth-transaction-tokens/ · Token Status List -22 https://datatracker.ietf.org/doc/draft-ietf-oauth-status-list/
- WIMSE AIMS -01 https://datatracker.ietf.org/doc/draft-ietf-wimse-aims/ · OTel GenAI semconv v0.1.0(OTel v1.45.0) https://github.com/open-telemetry/semantic-conventions-genai/releases/tag/v0.1.0 · 인공지능기본법 https://www.law.go.kr/
- RFC 8693 https://datatracker.ietf.org/doc/html/rfc8693 · 8707 https://datatracker.ietf.org/doc/html/rfc8707 · 8785 https://datatracker.ietf.org/doc/html/rfc8785 · 7515 https://datatracker.ietf.org/doc/html/rfc7515
