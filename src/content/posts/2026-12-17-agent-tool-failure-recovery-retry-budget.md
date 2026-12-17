---
title: "AI 에이전트 도구 호출 실패 복구: 재시도 예산·멱등성·서킷 브레이커를 런타임에 설계하는 법"
description: "에이전트 루프에서 재시도는 실패한 요청 한 번을 다시 보내는 일이 아니라 모델 턴을 하나 더 쓰는 일입니다. 계층마다 겹치는 재시도가 어떻게 곱해지는지, 실패를 여섯 갈래로 나눠 모델에게 어떤 문장으로 돌려줄지, 턴·도구·비용 세 겹의 재시도 예산과 루프 감지, 비멱등 도구의 멱등키·부분 실행 처리, 도구 단위 서킷 브레이커와 사람 에스컬레이션까지 Pydantic 기반 Python 실행기로 정리합니다."
pubDate: 2026-12-17
tags: ["AI Agent", "도구 호출", "재시도 예산", "Retry Budget", "멱등성", "서킷 브레이커", "Pydantic AI", "Python", "장애 대응"]
draft: false
---

에이전트에서 도구 호출이 실패했을 때 가장 먼저 나오는 처방은 "지수 백오프로 세 번 재시도"입니다. 서버 사이드 호출에서는 맞는 처방이지만, LLM 에이전트 루프에서는 조용히 틀립니다. 에이전트의 재시도는 <strong>실패한 HTTP 요청 하나를 다시 보내는 일이 아니라 모델 턴을 하나 더 쓰는 일</strong>이기 때문입니다. 재시도 한 번마다 토큰이 나가고, 실패 메시지가 대화 기록에 남아 다음 판단에 영향을 주고, 운이 나쁘면 같은 도구를 같은 인자로 다시 고르는 루프가 됩니다.

게다가 재시도는 한 곳에서만 일어나지 않습니다. 전송 계층, 공급자 SDK, 내구성 실행 엔진, 모델 요청, 도구 교정, 출력 교정이 각자의 예산으로 같은 요청을 다시 보내고, 이들은 <strong>예산을 공유하지 않습니다</strong>. 곱해질 뿐입니다. Pydantic AI 문서는 이 구조를 "재시도라는 말이 에이전트 실행 안에서 아홉 가지 서로 다른 계층을 가리키며, 예산을 공유하지 않는다"고 정리합니다.

이 글은 개념 소개가 아니라 런타임 설계입니다. 먼저 재시도가 어디서 곱해지는지 확인하고, 실패를 여섯 갈래로 나눠 모델에게 돌려줄 문장을 정한 뒤, 턴·도구·비용 세 겹의 예산과 루프 감지, 비멱등 도구의 멱등키와 부분 실행 처리, 도구 단위 서킷 브레이커와 사람 에스컬레이션을 Pydantic 기반 실행기 코드로 묶습니다. MCP의 도구 에러 계약(`isError` vs JSON-RPC 에러)과 아웃박스 DLQ는 앞선 글에서 다뤘으므로, 여기서는 <strong>모델이 도구를 고르는 루프 안에서의 복구</strong>만 봅니다.

글에 나오는 수치와 기본값은 2026년 12월 17일에 Pydantic AI 공식 문서(PyPI `pydantic-ai` 2.82.0), Temporal 공식 문서, Google SRE 북, Stripe API 레퍼런스를 직접 확인한 값입니다.

## 한눈에 정리

- <strong>재시도는 계층마다 곱해집니다.</strong> pydantic-ai 문서의 계산식은 `N`(논리 호출당 모델 요청) × `F`(요청당 시도) × `M`(SDK 재시도) × `K`(전송 재시도)입니다. 출력 교정 2회, SDK 기본 3회 시도, 전송 2회 시도만 겹쳐도 요청 하나가 네트워크에 18번 나갑니다.
- <strong>재시도 소유자를 하나 정합니다.</strong> 전송·SDK·엔진·에이전트가 모두 재시도하면 남는 것은 지연과 비용뿐입니다. 문서도 "하나를 골라 나머지는 한 번만 시도하게 하라"고 권합니다. Temporal은 Activity 재시도가 기본 <code>maximum_attempts=0</code>(무제한)이라 직접 상한을 줘야 합니다.
- <strong>실패는 여섯 갈래로 나눕니다.</strong> 일시적 오류, 레이트리밋, 인자 오류, 권한·정책 거절, 비즈니스 거절, 그리고 실행 도중 타임아웃(반영됐을 수 있음). 갈래마다 재시도 여부와 <strong>모델에게 돌려줄 문장</strong>이 달라야 합니다.
- <strong>모델에게는 스택트레이스가 아니라 복구 지침을 줍니다.</strong> "다음에 무엇을 하면 되는지" 한 줄이 없으면 모델은 같은 호출을 조금 바꿔 반복합니다. 실패 피드백은 사실, 다음 행동 1개, 재시도 금지 여부의 세 부분으로 씁니다.
- <strong>예산은 세 겹입니다.</strong> 같은 호출의 같은 오류는 2회까지, 도구 하나는 4회, 실행 전체 24회와 시간·비용 상한. Google SRE가 서버에서 쓰는 "요청당 3회 + 클라이언트 재시도 비율 10%" 사고방식을 에이전트에서는 더 보수적으로 잡습니다.
- <strong>루프 감지는 지문으로 합니다.</strong> `(도구, 정규화한 인자, 오류 코드)`가 같으면 새 시도가 아니라 같은 실패의 반복입니다. 두 번까지는 봐주고 세 번째에 끊습니다.
- <strong>비멱등 도구는 멱등키 + 상태 3종으로 다룹니다.</strong> `(run_id, step_id, 도구 호출 해시)`를 키로 `started`/`committed`/`rejected`를 저장하면, 타임아웃 뒤 재실행과 "이미 처리됨"을 구분할 수 있습니다. Stripe도 v1에서는 키를 24시간 보관하고 같은 키의 500 응답까지 재현합니다.
- <strong>서킷 브레이커는 도구 단위로 둡니다.</strong> 연속 실패가 임계값을 넘으면 열고, 냉각 뒤 한 건만 시험(half-open)합니다. 열린 도구는 다음 실행의 도구 목록에서 빼고, 이번 실행에서는 "지금 쓸 수 없음 + 대안"을 결과로 돌려줍니다.
- <strong>끝은 사람입니다.</strong> 예산 소진, 루프 감지, 비멱등 상태 불명, 권한 거절은 더 시도해서 해결되지 않습니다. 무엇을 시도했고 무엇이 확인됐고 무엇이 필요한지 세 줄로 정리해 사용자에게 넘깁니다.

## 1. 재시도는 계층마다 곱해진다

에이전트 실행 하나에 재시도가 몇 겹으로 들어가는지부터 봅니다. 아래 표는 pydantic-ai 문서의 계층 지도를 실무 관점으로 줄인 것입니다.

| 계층 | 다시 시도하는 대상 | 무엇으로 설정하나 | 모델이 아는가 |
| --- | --- | --- | --- |
| 전송 | 같은 HTTP 요청 | tenacity 기반 재시도 트랜스포트 | 모름 |
| 공급자 SDK | 같은 HTTP 요청 | SDK의 `max_retries` | 모름 |
| 내구성 실행 | 모델 요청 전체(엔진이 재실행) | Temporal `maximum_attempts`, DBOS·Prefect 설정 | 모름 |
| 모델 요청 | 같은 모델에 같은 요청 | `RetryOnModelErrors`의 `max_attempts` | 실패 시도는 `failed_attempts`로만 |
| 모델 폴백 | 다른 모델에 같은 요청 | `ModelFallback` | 모름 |
| 도구 교정 | 도구 호출 한 건을 모델이 고쳐서 | `retries={'tools': N}`, 도구별 상한 | 앎(교정 피드백을 받음) |
| 출력 교정 | 최종 답을 모델이 고쳐서 | `retries={'output': N}` | 앎 |

문제는 마지막 두 줄이 <strong>모델 왕복을 한 번 더 쓴다</strong>는 점, 그리고 그 아래 계층들이 위 계층의 시도마다 다시 작동한다는 점입니다. 문서의 계산 예를 그대로 옮기면 이렇습니다. 출력 교정 2회(최종 답에 최대 3회 요청), OpenAI SDK 기본 `max_retries=2`(요청당 3회 시도), 전송 `stop_after_attempt(2)`(2회 시도)를 겹치면 `3 × 1 × 3 × 2 = 18`회가 네트워크에 나갑니다. 폴백 모델을 두 개 두면 그 두 배입니다. 각 요청에 10초 타임아웃을 걸었다면 재시도 대기 시간을 빼고도 180초입니다.

여기서 실무적으로 중요한 함정이 두 개 있습니다.

첫째, <strong>사용량 상한은 이 시도들을 세지 않습니다</strong>. `UsageLimits`의 `request_limit`은 기본 50이고, 각 실행의 기록에 확정된 모델 응답만 셉니다. 재시도·폴백·SDK 재시도·전송 재시도는 그 위층에서 벌어지므로 이 숫자에 잡히지 않습니다. 토큰과 비용 한도는 공급자가 보고한 만큼은 반영되지만, 실패한 요청은 대개 보고되지 않습니다. 그래서 "분당 50회 상한을 걸었으니 안전하다"는 판단은 실제 비용 기준으로는 낙관적입니다.

둘째, <strong>내구성 엔진의 기본값이 무제한인 경우가 있습니다</strong>. Temporal의 Activity Retry Policy 기본값은 백오프 계수 2.0, 초기 간격 1초, 최대 간격 100초이고, `maximumAttempts`는 0으로 무제한입니다. pydantic-ai 문서도 Temporal에 모델 요청을 올릴 때는 `maximum_attempts`를 직접 정하고 SDK 재시도는 꺼 두라고 안내합니다.

그래서 첫 결정은 "누가 재시도를 소유하는가"입니다. 전송, SDK, 엔진, 에이전트가 같은 실패를 각자 처리하면 남는 것은 지연과 비용뿐입니다. 하나를 골라 재시도를 맡기고, 나머지는 한 번만 시도하게 맞춥니다. 이 글의 실행기는 <strong>에이전트 런타임(도구 실행기)이 소유자</strong>이고, 도구 내부의 HTTP 클라이언트는 재시도하지 않는 것을 전제로 합니다.

참고로 서버 세계의 기준선은 이렇습니다. Google SRE 북은 요청당 재시도를 최대 3회로 제한하고, 클라이언트마다 <strong>재시도 비율이 10%를 넘으면 재시도를 거절</strong>하는 예산을 둡니다. 요청당 3회만 두면 최악의 경우 트래픽이 3배가 되지만, 10% 비율 예산을 겹치면 1.1배로 억제된다는 계산입니다. 또한 깊은 스택에서 여러 계층이 각각 3회 재시도하면 요청 하나가 `4 × 4 × 4 = 64`번까지 증폭된다고 경고합니다. 에이전트는 여기에 <strong>토큰 비용</strong>이라는 축이 하나 더 붙으므로, 서버 기준선보다 보수적으로 잡는 편이 맞습니다.

## 2. 실패를 여섯 갈래로 나누고, 모델에게 줄 문장을 정한다

재시도 정책보다 먼저 할 일은 분류입니다. 같은 "실패"라도 원인과 대응이 다르고, 무엇보다 <strong>모델에게 돌려줄 문장</strong>이 다릅니다. 에이전트에서 실패 결과는 로그가 아니라 다음 판단의 입력입니다.

| 갈래 | 판별 신호 | 재시도 | 예산 소모 | 모델에게 주는 다음 행동 |
| --- | --- | --- | --- | --- |
| `transient` | 연결 끊김, 5xx, 게이트웨이 타임아웃 | 예 | 시도 1회 | "잠시 뒤 같은 요청을 다시 시도합니다" |
| `rate_limited` | 429, 쿼터 초과, `Retry-After` 헤더 | 예(대기 존중) | 시도 1회 | "대기 후 재시도합니다. 다른 도구를 먼저 쓸 수 있습니다" |
| `invalid_args` | 스키마 검증 실패, 필수 필드 누락, 형식 오류 | 아니오 | 시도 1회 | "무엇이 잘못됐고, 어떤 값을 먼저 조회해야 하는지" |
| `denied` | 401·403, 정책 거절, 승인 없는 쓰기 | 아니오 | 시도 1회 | "권한이 없습니다. 사용자에게 승인이나 자격증명을 요청하세요" |
| `business` | 잔액 부족, 재고 없음, 이미 처리됨 | 아니오 | 시도 1회 | "조건이 맞지 않습니다. 대안(다른 상품, 부분 처리)을 제시하세요" |
| `uncertain` | 실행 도중 타임아웃, 응답 유실 | 조건부 | 별도 표시 | "재실행 금지. 조회 도구로 반영 여부를 먼저 확인하세요" |

`uncertain`을 따로 둔 이유가 이 글의 핵심 중 하나입니다. 결제나 발송 도구에서 클라이언트 타임아웃은 실패가 아니라 <strong>결과를 모르는 상태</strong>입니다. 이때 "실패했으니 재시도"로 처리하면 이중 결제가 되고, "실패했다"고 모델에게 알려주면 모델이 사과문을 쓰는 동안 실제로는 결제가 됐을 수 있습니다.

모델에게 돌려주는 형식은 문장보다 구조가 낫습니다. 도구 결과로 아래 같은 JSON을 넣으면 모델은 그 안의 `next`를 다음 행동으로 씁니다.

```json
{
  "error": {
    "kind": "invalid_args",
    "code": "missing_field",
    "message": "order_id가 비어 있습니다.",
    "retryable": false,
    "attempt": 1,
    "next": "search_orders로 order_id를 먼저 찾은 뒤 다시 호출하세요. 추측한 값으로 재시도하지 마세요."
  }
}
```

피드백을 쓸 때 지키는 세 원칙이 있습니다.

1. <strong>사실만 씁니다.</strong> "도구가 실패했습니다"는 정보가 아닙니다. 무엇이, 어디서, 어떤 조건으로 거절됐는지를 한 문장으로 적습니다.
2. <strong>다음 행동은 하나만 제시합니다.</strong> 선택지를 여러 개 주면 모델은 그중 가장 쉬운 것(대개 같은 호출)을 고릅니다.
3. <strong>재시도 금지 여부를 명시합니다.</strong> `retryable: false`와 "다시 호출하지 마세요"를 함께 적습니다. 스택트레이스나 내부 예외 문자열은 넣지 않습니다. 모델이 고칠 수 없는 내용이고, 프롬프트 인젝션 표면만 넓힙니다.

## 3. 재시도 예산: 한 겹이 아니라 세 겹

지수 백오프와 지터는 동시 재시도를 흩뿌리는 장치입니다. 에이전트에서는 그 위에 <strong>총량 상한</strong>이 필요합니다. 이유는 세 가지입니다.

- 재시도 한 번이 모델 턴 한 번을 더 쓴다. 대기는 지터로 흩어지지만 토큰 비용은 흩어지지 않습니다.
- 실패 메시지가 대화 기록에 남아 다음 판단을 오염시킨다. 같은 도구를 또 고르게 만드는 힘이 됩니다.
- 사용자는 화면이 멈춘 것으로 본다. 재시도는 사용자에게 진행 상황이 보이지 않는 시간입니다.

그래서 예산을 세 겹으로 잡습니다. 아래 값은 시작점이고, 성공률과 비용을 보고 조정하는 대상입니다.

| 층 | 예시 값 | 왜 이 값인가 |
| --- | --- | --- |
| 같은 호출(도구 + 정규화 인자)의 같은 오류 | 2회까지, 3번째에서 중단 | 서버 기준선 3회보다 보수적. 3번째는 거의 항상 같은 실패 |
| 도구 하나(실행 전체) | 4회 시도 | 두 번의 서로 다른 호출에서 회복할 여지는 남김 |
| 실행 전체 | 24회 시도, 180초, 비용 상한 | 8턴 × 평균 3시도 수준. 턴당 0.02달러면 상한 0.6달러 근처 |
| 사용자 대기 | 8초 넘으면 진행 알림 | 조용한 대기는 실패로 인식됨 |

지연은 full jitter로 계산하고, `Retry-After`가 오면 그 값을 존중하되 상한을 둡니다. 아래 구현은 `Retry-After`를 최대 30초까지만 받습니다. 공급자가 300초를 요구해도 사용자를 그만큼 기다리게 하지 않습니다.

```python
def _delay(attempt: int, retry_after: float | None) -> float:
    base = min(2 ** (attempt - 1), 8)
    wait = random.uniform(0, base)  # full jitter
    return max(wait, min(retry_after, 30)) if retry_after else wait
```

### 루프 브레이커: 같은 실패를 새 시도로 착각하지 않기

예산만으로는 부족합니다. 모델은 인자를 조금 바꿔 같은 실패를 반복하는 데 능합니다. `order_id`를 `"123"`에서 `123`으로, 다시 `"123 "`으로 바꾸며 세 번을 쓰는 식입니다. 그래서 <strong>지문(fingerprint)</strong>을 만듭니다. 도구 이름, 정렬한 인자 JSON, 오류 코드를 합쳐 해시하고, 같은 지문의 오류가 반복되면 재시도가 아니라 <strong>루프</strong>로 판정합니다.

- 정규화는 "값이 같으면 같은 문자열"이 되도록 합니다. JSON 키를 정렬하고 구분자를 고정하고, 숫자·문자열 차이는 도구 스키마 검증 단계에서 흡수합니다.
- 임계값은 2회까지 허용, 3번째에서 중단이 실무적으로 무난합니다. 1회로 두면 일시 오류와 구분이 안 되고, 4회 이상은 예산만 태웁니다.
- 루프 판정 시 반환하는 문장은 "반복 중단 + 지금까지 확인된 사실 + 사용자 확인 요청"입니다. 모델에게 "다른 방법을 찾아보세요"라고만 하면 또 다른 루프를 시작합니다.

## 4. 비멱등 도구: 멱등키, 부분 실행, 보상

조회 도구는 재시도가 공짜에 가깝지만 결제·발송·예약은 아닙니다. 도구를 성격별로 나누고 기본 전략을 정해 둡니다.

| 도구 유형 | 예 | 위험 | 기본 전략 |
| --- | --- | --- | --- |
| 조회 | 재고, 주문 상태, 잔액 | 없음 | 자유 재시도, 짧은 캐시 |
| 초안 생성 | 메일 초안, 견적서, 환불 요청서 | 낮음 | 초안까지만 자동, 발송은 승인 |
| 결제 | 카드 승인, 포인트 차감 | 높음 | 멱등키 + 사전 견적 + 승인 게이트 |
| 발송 | 메일, 알림, 문자 | 중간 | 멱등키, 수신자·본문 해시 포함 |
| 예약 | 좌석, 숙소, 배송 슬롯 | 높음 | hold(임시 점유) 다음 confirm |
| 파일 쓰기 | 리포트 업로드, DB 갱신 | 중간 | 대상 경로·콘텐츠 해시를 키에 포함 |

### 멱등키는 실행 단위까지 포함합니다

흔한 구현이 `hash(도구 이름 + 인자)`입니다. 이 키는 <strong>정당한 두 번째 실행을 막습니다</strong>. 같은 사용자가 같은 금액을 두 번 결제하려는 경우, 인자가 같으니 두 번째 요청이 첫 번째 결과로 대체됩니다. 그래서 실행 식별자를 키에 넣습니다.

```python
key = f"{run_id}:{step_id}:{tool}:{sha256(canonical_json(args))[:32]}"
```

`run_id`가 같은 실행 안에서의 재시도를 하나로 묶고, `step_id`가 계획상 서로 다른 단계를 구분합니다. 재시도는 같은 `step_id`를 유지하고, 계획이 바뀌어 새 단계가 되면 새 키가 됩니다.

### 저장하는 상태는 세 가지입니다

| 저장 상태 | 의미 | 같은 키로 다시 들어왔을 때 |
| --- | --- | --- |
| `started` | 실행을 시작했고 결과를 모름 | 재실행 금지. 조회 도구로 확인하고, 비멱등이면 사람에게 넘김 |
| `committed` | 부수 효과가 확정됨 | 저장한 결과를 그대로 반환(`replayed: true`), 도구는 부르지 않음 |
| `rejected` | 부수 효과 없이 거절됨 | 재시도 가능. 단, 같은 인자면 루프 감지가 먼저 막음 |

Stripe의 동작이 좋은 참고가 됩니다. API v1은 엔드포인트 실행이 시작된 뒤 첫 요청의 상태 코드와 본문을 저장하고, 같은 키의 재시도에는 <strong>500 응답까지 그대로 재현</strong>합니다. 같은 키에 다른 파라미터를 보내면 오류로 막습니다. 키는 24시간이 지나면 제거되고, 그 뒤 같은 키는 새 요청으로 취급됩니다. 반면 실행이 시작되기 전 검증 실패나 동시 요청 충돌은 저장되지 않아 재시도해도 안전합니다. API v2는 성공한 작업은 다시 하지 않고, 실패하거나 부분 실패한 작업은 완료까지 이어서 시도한 뒤 갱신된 응답을 줍니다.

여기서 배울 점은 두 가지입니다. 첫째, <strong>성공 응답의 재현</strong>과 <strong>부분 실패의 이어가기</strong>는 다른 기능이고 저장 모델도 다릅니다. 둘째, 키의 보관 기간이 곧 "재시도가 유효한 시간 창"입니다. 24시간을 넘겨 재시도하는 시나리오가 있다면 보관 기간을 먼저 늘려야 합니다.

### 부분 실행과 보상

여러 도구를 순서대로 쓰는 계획(주문 생성 → 결제 → 알림)에서는 중간 실패 뒤 앞 단계를 되돌려야 합니다. 사가(Saga) 패턴으로 각 단계에 보상 동작을 짝지어 두되, 세 가지를 지킵니다.

1. <strong>보상도 멱등해야 합니다.</strong> 보상 자체가 타임아웃 나면 같은 문제가 반복됩니다.
2. <strong>보상 실패는 사람에게 넘깁니다.</strong> 자동 복구가 불가능한 상태(결제는 됐는데 주문 생성이 실패)는 돈이 걸린 문제입니다.
3. <strong>가능하면 보상 대신 사전 확인을 씁니다.</strong> 결제 전 견적·한도 확인, 발송 전 초안, 예약 전 hold가 보상보다 싸고 안전합니다. 되돌리는 비용이 확인 비용보다 큰 도구에는 보상 경로를 만들지 말고 확인 경로를 만드십시오.

타임아웃이 난 비멱등 단계는 사가에서도 특별합니다. "실패했으니 보상"도 "성공했으니 다음"도 확정할 수 없으므로, <strong>조회로 확정한 뒤에만</strong> 다음 분기로 갑니다. 재시도-쓰기 전에 재시도-읽기를 넣는 셈입니다.

## 5. 도구 단위 서킷 브레이커와 그레이스풀 디그레이데이션

외부 도구 하나가 죽으면 에이전트는 그 도구를 계속 고릅니다. 도구 설명에 "주문 조회"라고 적혀 있고, 사용자 요청이 주문 조회라면 선택지는 하나뿐이기 때문입니다. 그래서 런타임이 <strong>도구 단위로</strong> 회로를 엽니다.

| 상태 | 조건 | 런타임 행동 | 모델이 보는 것 |
| --- | --- | --- | --- |
| `closed` | 정상 | 그대로 실행 | 도구가 목록에 있음 |
| `open` | 연속 실패 5회 또는 최근 창 실패율 50% | 실행하지 않음 | "지금 사용 불가 + 대안" 결과 |
| `half_open` | 냉각 60초 경과 | 한 건만 시험 실행 | 시험 결과에 따라 성공이면 `closed`, 실패면 재개방 |

임계값은 도구 호출량에 맞춥니다. 하루 몇 번 불리는 도구에 "실패율 50%"는 의미가 없으므로 연속 실패 수를 쓰고, 초당 수십 번 불리는 도구는 창 기반 비율을 씁니다. 두 기준을 함께 두고 먼저 닿는 쪽에서 여는 방법이 무난합니다.

### 목록에서 뺄 것인가, 결과로 알릴 것인가

두 방법의 차이는 <strong>프롬프트 캐시</strong>입니다. 도구 정의(이름·설명·스키마)는 보통 요청 앞부분에 고정되어 캐시되고, 여기를 바꾸면 그 뒤 전체가 캐시 미스가 됩니다. 그래서 이렇게 나눕니다.

- <strong>이번 실행 중에는 목록을 유지하고 결과로 알립니다.</strong> "이 도구는 차단됨, 대신 이것을 쓰거나 사용자에게 확인"을 결과로 주면 캐시가 유지됩니다.
- <strong>다음 실행부터는 목록에서 뺍니다.</strong> 실행 경계에서는 어차피 캐시가 새로 만들어지므로, 죽은 도구를 빼서 모델이 고를 확률 자체를 없앱니다.

차단된 도구를 계속 목록에 두면 모델이 "왜 안 되지"를 세 번 시도하며 예산을 태웁니다. 반대로 매 턴 목록을 바꾸면 캐시 적중이 깨져 비용이 오릅니다. 실행 경계에서만 목록을 바꾸는 것이 둘의 균형점입니다.

### 대체 경로와 사람 에스컬레이션

서킷이 열렸을 때 쓸 대체 경로를 도구별로 정해 둡니다.

- <strong>읽기 전용 대체</strong>: 같은 데이터의 다른 출처(캐시된 스냅샷, 보조 API, DB 직접 조회). 신선도가 떨어지면 결과에 `stale: true`를 붙입니다.
- <strong>쓰기 보류</strong>: 결제·발송은 대체 경로를 만들지 않습니다. 초안만 만들고 승인 대기로 돌립니다.
- <strong>사람 호출</strong>: 아래 조건에서는 즉시 멈추고 사용자에게 넘깁니다.

| 에스컬레이션 조건 | 넘길 때 담는 내용 |
| --- | --- |
| 재시도 예산 소진(횟수·시간·비용) | 소모한 예산, 성공한 단계, 실패한 단계 |
| 루프 감지 | 반복된 호출과 오류, 시도한 우회 |
| 서킷 `open`으로 대체 경로 없음 | 차단된 도구, 마지막 정상 시각, 필요한 결정 |
| 비멱등 `uncertain` | 반영 여부를 확인할 조회 방법, 확인 전 재실행 금지 안내 |
| 권한·정책 거절(`denied`) | 필요한 권한과 승인 주체 |

에스컬레이션은 실패가 아니라 정상 종료입니다. "무엇을 시도했고 무엇이 확인됐고 무엇이 필요한지" 세 줄이면 사용자는 3초 안에 판단할 수 있습니다. 이 세 줄이 없는 실패 보고는 사용자를 처음부터 다시 시작하게 만듭니다.

## 6. 구현: 다섯 부품으로 만드는 도구 실행기

지금까지의 설계를 코드로 묶습니다. 부품은 다섯 개입니다.

| 부품 | 책임 | 실패 시 신호 |
| --- | --- | --- |
| `ToolFailure` | 실패 분류와 모델 피드백 재료 | `kind`, `code`, `side_effect` |
| `RetryBudget` | 실행·도구·시간·비용 상한 | `BudgetExhausted` |
| `LoopDetector` | 같은 지문 반복 감지 | `LoopDetected` |
| `IdempotencyStore` | 멱등키와 상태 3종 | `started`/`committed`/`rejected` |
| `ToolBreaker` | 도구 단위 서킷 | `open`/`half_open` |

### 6.1 실패 분류와 예외

```python
from __future__ import annotations

import asyncio
import hashlib
import json
import random
import time
from collections import Counter
from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Awaitable, Callable

from pydantic import ValidationError


class FailureKind(str, Enum):
    TRANSIENT = "transient"        # 연결 끊김, 5xx, 게이트웨이 타임아웃
    RATE_LIMITED = "rate_limited"  # 429, 쿼터 초과
    INVALID_ARGS = "invalid_args"  # 스키마·도메인 검증 실패
    DENIED = "denied"              # 권한·정책 거절
    BUSINESS = "business"          # 잔액 부족, 재고 없음, 이미 처리됨
    UNCERTAIN = "uncertain"        # 실행 도중 타임아웃: 반영됐을 수 있음
    BUG = "bug"                    # 도구 구현 오류


class ToolFailure(Exception):
    def __init__(self, kind: FailureKind, code: str, message: str, *,
                 hint: str | None = None, retry_after: float | None = None,
                 side_effect: str = "none") -> None:  # none | unknown | committed
        super().__init__(message)
        self.kind, self.code, self.message = kind, code, message
        self.hint, self.retry_after, self.side_effect = hint, retry_after, side_effect

    @property
    def retryable(self) -> bool:
        return self.kind in (FailureKind.TRANSIENT, FailureKind.RATE_LIMITED)


class BudgetExhausted(Exception):
    pass


class LoopDetected(Exception):
    pass
```

`side_effect`가 실패 분류와 별도 필드인 이유는, 같은 `transient`라도 부수 효과가 있었는지에 따라 재시도 가능 여부가 갈리기 때문입니다. 타임아웃은 도구 구현에서 `side_effect="unknown"`으로 던집니다.

### 6.2 예산과 루프 감지

```python
@dataclass
class RetryBudget:
    run_attempts: int = 24      # 실행 전체 시도 횟수
    tool_attempts: int = 4      # 도구 하나에 쓸 수 있는 시도 횟수
    cost_usd: float = 0.60      # 실행 전체 비용 상한
    deadline_s: float = 180.0   # 실행 전체 시간 상한
    started: float = field(default_factory=time.monotonic)
    attempts: Counter = field(default_factory=Counter)
    spent_usd: float = 0.0

    def spend(self, tool: str) -> None:
        if self.attempts.total() >= self.run_attempts:
            raise BudgetExhausted("run_attempts")
        if self.attempts[tool] >= self.tool_attempts:
            raise BudgetExhausted(f"tool_attempts:{tool}")
        if time.monotonic() - self.started > self.deadline_s:
            raise BudgetExhausted("deadline")
        self.attempts[tool] += 1

    def spend_usd(self, usd: float) -> None:
        self.spent_usd += usd
        if self.spent_usd > self.cost_usd:
            raise BudgetExhausted("cost")


class LoopDetector:
    """같은 인자로 같은 오류를 반복하는 호출을 끊는다."""

    def __init__(self, max_identical: int = 2) -> None:
        self.max_identical = max_identical
        self._seen: Counter[str] = Counter()

    def record(self, tool: str, args: dict[str, Any], error: str) -> None:
        key = f"{self._fingerprint(tool, args)}|{error}"
        self._seen[key] += 1
        if self._seen[key] > self.max_identical:
            raise LoopDetected(f"{tool}: 같은 인자로 같은 오류({error})를 {self._seen[key]}번 냈습니다.")

    @staticmethod
    def _fingerprint(tool: str, args: dict[str, Any]) -> str:
        canon = json.dumps(args, sort_keys=True, separators=(",", ":"), default=str)
        return hashlib.sha256(f"{tool}:{canon}".encode()).hexdigest()[:16]
```

비용은 모델 턴이 끝날 때 `spend_usd`로 넣습니다. 실패한 요청의 토큰이 집계되지 않는 경우가 있으므로, 실측 평균에 1.5배 버퍼를 두고 상한을 잡는 편이 안전합니다.

### 6.3 멱등 저장소와 도구 서킷

```python
class StepState(str, Enum):
    STARTED = "started"
    COMMITTED = "committed"
    REJECTED = "rejected"


@dataclass
class StepRecord:
    state: StepState
    result: Any = None
    code: str | None = None
    at: float = field(default_factory=time.time)


class IdempotencyStore:
    """프로세스 내 구현. 운영에서는 같은 인터페이스를 Redis나 Postgres로 옮긴다."""

    def __init__(self, ttl_s: int = 24 * 3600) -> None:
        self.ttl_s = ttl_s
        self._rows: dict[str, StepRecord] = {}
        self._lock = asyncio.Lock()

    @staticmethod
    def key(run_id: str, step_id: str, tool: str, args: dict[str, Any]) -> str:
        canon = json.dumps(args, sort_keys=True, separators=(",", ":"), default=str)
        digest = hashlib.sha256(canon.encode()).hexdigest()[:32]
        return f"{run_id}:{step_id}:{tool}:{digest}"

    async def begin(self, key: str) -> StepRecord | None:
        async with self._lock:
            rec = self._rows.get(key)
            if rec and time.time() - rec.at > self.ttl_s:
                self._rows.pop(key, None)
                rec = None
            if rec is None:
                self._rows[key] = StepRecord(StepState.STARTED)
            return rec

    async def finish(self, key: str, state: StepState, *,
                     result: Any = None, code: str | None = None) -> None:
        async with self._lock:
            self._rows[key] = StepRecord(state, result, code)


class ToolBreaker:
    def __init__(self, threshold: int = 5, cooldown_s: float = 60.0) -> None:
        self.threshold, self.cooldown_s = threshold, cooldown_s
        self.failures: Counter[str] = Counter()
        self.opened_at: dict[str, float] = {}
        self.trial: set[str] = set()

    def state(self, tool: str) -> str:
        opened = self.opened_at.get(tool)
        if opened is None:
            return "closed"
        return "open" if time.monotonic() - opened < self.cooldown_s else "half_open"

    def allow(self, tool: str) -> bool:
        st = self.state(tool)
        if st == "closed":
            return True
        if st == "open" or tool in self.trial:
            return False
        self.trial.add(tool)  # half_open: 한 번에 한 건만 시험
        return True

    def success(self, tool: str) -> None:
        self.failures.pop(tool, None)
        self.opened_at.pop(tool, None)
        self.trial.discard(tool)

    def failure(self, tool: str) -> None:
        self.trial.discard(tool)
        self.failures[tool] += 1
        if self.failures[tool] >= self.threshold:
            self.opened_at[tool] = time.monotonic()
```

운영 구현에서는 `begin`을 <strong>조건부 쓰기</strong>로 바꿉니다. Redis라면 `SET key started NX EX 86400`, Postgres라면 `INSERT ... ON CONFLICT DO NOTHING RETURNING`으로 "내가 이 단계의 첫 시도인가"를 원자적으로 판정해야 합니다. 위 코드처럼 잠금으로 감싸면 프로세스 하나에서는 맞지만, 워커가 여러 개면 두 워커가 동시에 `started`를 쓰고 둘 다 실행할 수 있습니다.

### 6.4 실행기

```python
@dataclass
class ToolSpec:
    name: str
    fn: Callable[[dict[str, Any]], Awaitable[Any]]
    side_effecting: bool = False  # 결제·발송·예약처럼 되돌리기 어려운 도구
    max_attempts: int = 3
    timeout_s: float = 15.0


@dataclass
class ToolOutcome:
    ok: bool
    content: dict[str, Any]     # 모델에게 그대로 돌려줄 결과 또는 복구 지침
    escalate: bool = False      # True면 같은 턴에서 더 시도하지 않는다


class ToolExecutor:
    def __init__(self, specs: list[ToolSpec], *, run_id: str,
                 budget: RetryBudget | None = None, breaker: ToolBreaker | None = None,
                 loops: LoopDetector | None = None,
                 store: IdempotencyStore | None = None) -> None:
        self.specs = {spec.name: spec for spec in specs}
        self.run_id = run_id
        self.budget = budget or RetryBudget()
        self.breaker = breaker or ToolBreaker()
        self.loops = loops or LoopDetector()
        self.store = store or IdempotencyStore()

    def tool_names_for_prompt(self) -> list[str]:
        """서킷이 열린 도구는 모델의 도구 목록에서 뺀다."""
        return [name for name in self.specs if self.breaker.state(name) != "open"]

    async def call(self, step_id: str, tool: str, args: dict[str, Any]) -> ToolOutcome:
        spec = self.specs[tool]
        if not self.breaker.allow(tool):
            return ToolOutcome(False, self._error(
                "tool_unavailable", f"{tool}은 지금 연속 실패로 차단되어 있습니다.",
                "이 도구를 다시 부르지 말고 다른 도구로 우회하거나 사용자에게 확인을 요청하세요."))

        key = self.store.key(self.run_id, step_id, tool, args)
        prev = await self.store.begin(key)
        if prev and prev.state is StepState.COMMITTED:
            return ToolOutcome(True, {"result": prev.result, "replayed": True})
        if prev and prev.state is StepState.STARTED and spec.side_effecting:
            return ToolOutcome(False, self._error(
                "prior_attempt_unresolved", f"{tool}의 이전 시도가 반영됐는지 확인되지 않았습니다.",
                "같은 요청을 다시 실행하지 말고, 이 도구의 조회 도구로 반영 여부를 먼저 확인하세요."), escalate=True)

        for attempt in range(1, spec.max_attempts + 1):
            try:
                self.budget.spend(tool)
            except BudgetExhausted as exc:
                return ToolOutcome(False, self._error(
                    "retry_budget_exhausted", f"재시도 예산을 모두 썼습니다({exc}).",
                    "지금까지의 결과로 상황을 설명하고 다음 행동을 사용자에게 확인하세요."), escalate=True)
            try:
                result = await asyncio.wait_for(spec.fn(args), spec.timeout_s)
            except ToolFailure as fail:
                self.breaker.failure(tool)
                if self._looped(tool, args, f"{fail.kind.value}:{fail.code}"):
                    return self._loop_outcome(tool)
                if fail.side_effect == "unknown" or not fail.retryable or attempt == spec.max_attempts:
                    await self.store.finish(key, StepState.REJECTED, code=fail.code)
                    return ToolOutcome(False, self._error(
                        fail.kind.value, fail.message, fail.hint, code=fail.code, attempt=attempt),
                        escalate=fail.side_effect == "unknown")
                await asyncio.sleep(self._delay(attempt, fail.retry_after))
            except asyncio.TimeoutError:
                self.breaker.failure(tool)
                if self._looped(tool, args, "timeout"):
                    return self._loop_outcome(tool)
                if spec.side_effecting:
                    # 상태를 STARTED로 남긴다: 다음 턴에는 재실행이 아니라 확인이 강제된다.
                    return ToolOutcome(False, self._error(
                        "uncertain", f"{tool}이 {spec.timeout_s}초 안에 끝나지 않았습니다. 반영됐을 수 있습니다.",
                        "재실행하지 말고 반영 여부를 조회한 뒤 결과를 사용자에게 보고하세요."), escalate=True)
                if attempt == spec.max_attempts:
                    await self.store.finish(key, StepState.REJECTED, code="timeout")
                    return ToolOutcome(False, self._error(
                        "timeout", f"{tool}이 {spec.timeout_s}초 안에 끝나지 않았습니다.",
                        code="timeout", retryable=True, attempt=attempt))
                await asyncio.sleep(self._delay(attempt, None))
            except ValidationError as exc:
                await self.store.finish(key, StepState.REJECTED, code="invalid_args")
                return ToolOutcome(False, self._error(
                    "invalid_args",
                    f"인자 검증에 실패했습니다({exc.error_count()}건). 첫 오류 위치는 {exc.errors()[0]['loc']}입니다.",
                    "스키마를 다시 읽고 필요한 값을 먼저 조회한 뒤 호출하세요. 같은 인자로 재시도하지 마세요.",
                    attempt=attempt))
            else:
                self.breaker.success(tool)
                await self.store.finish(key, StepState.COMMITTED, result=result)
                return ToolOutcome(True, {"result": result, "attempts": attempt})
        raise AssertionError("unreachable")

    def _looped(self, tool: str, args: dict[str, Any], code: str) -> bool:
        try:
            self.loops.record(tool, args, code)
        except LoopDetected:
            return True
        return False

    def _loop_outcome(self, tool: str) -> ToolOutcome:
        return ToolOutcome(False, self._error(
            "loop_detected", f"{tool}: 같은 인자로 같은 오류를 반복하고 있습니다.",
            "반복을 멈추고 지금까지 확인된 사실과 막힌 지점을 사용자에게 보고하세요."), escalate=True)

    @staticmethod
    def _delay(attempt: int, retry_after: float | None) -> float:
        base = min(2 ** (attempt - 1), 8)
        wait = random.uniform(0, base)  # full jitter
        return max(wait, min(retry_after, 30)) if retry_after else wait

    @staticmethod
    def _error(kind: str, message: str, hint: str | None = None, *,
               code: str | None = None, retryable: bool = False,
               attempt: int | None = None) -> dict[str, Any]:
        err: dict[str, Any] = {"kind": kind, "code": code or kind, "message": message,
                               "retryable": retryable,
                               "next": hint or "이 도구를 반복 호출하지 말고 다른 방법으로 우회하세요."}
        if attempt is not None:
            err["attempt"] = attempt
        return {"error": err}
```

세 가지 동작을 눈여겨볼 만합니다.

- <strong>비멱등 타임아웃은 `escalate=True`로 반환하고 저장 상태를 `started`로 남깁니다.</strong> 모델은 "확인하라"는 지침을 받고, 같은 단계가 다시 들어와도 실행기가 먼저 막습니다.
- <strong>이미 커밋된 단계는 도구를 부르지 않고 저장된 결과를 돌려줍니다.</strong> `replayed: true`가 붙으므로 로그에서 "재실행 없이 회복"과 "실제 성공"을 구분할 수 있습니다.
- <strong>도구 안의 검증 실패는 재시도하지 않습니다.</strong> 같은 인자로 다시 부르면 같은 실패가 나므로, 예산을 태우지 않고 모델에게 고칠 거리를 줍니다.

이 실행기를 실제로 돌리면 다음과 같은 결과가 나옵니다.

```text
ToolOutcome(ok=True,  content={'result': {'sku': 'A-1', 'qty': 3}, 'attempts': 2})
ToolOutcome(ok=False, content={'error': {'kind': 'uncertain', ...}}, escalate=True)
ToolOutcome(ok=False, content={'error': {'kind': 'prior_attempt_unresolved', ...}}, escalate=True)
ToolOutcome(ok=False, content={'error': {'kind': 'invalid_args', 'code': 'missing_field', ...}})
```

첫 줄은 429를 한 번 맞고 재시도로 성공한 경우, 둘째는 결제 타임아웃, 셋째는 같은 단계를 다시 시도한 경우(재실행 거부), 넷째는 인자 오류입니다.

## 7. 관측: 재시도는 지표로 남겨야 한다

재시도 정책은 튜닝 대상이므로 측정 없이는 개선되지 않습니다. 스팬 속성과 지표를 다음처럼 남깁니다.

| 지표 | 정의 | 경보 기준 예 |
| --- | --- | --- |
| `attempts_per_run` | 실행당 도구 시도 수 분포 | p95가 예산의 70% 초과 |
| `retry_rate_by_tool` | 도구별 (재시도)/(전체 호출) | 특정 도구 20% 초과 |
| `loop_break_count` | 루프 감지로 중단된 실행 수 | 하루 5건 초과 |
| `idempotency_replay_rate` | `replayed: true` 비율 | 갑자기 0에 가까워지면 키 생성 오류 의심 |
| `budget_exhausted_rate` | 예산 소진으로 끝난 실행 비율 | 3% 초과 |
| `cost_per_success` | 성공 실행당 평균 비용 | 전주 대비 30% 상승 |
| `escalation_rate` | 사람에게 넘긴 비율 | 도구 배포 직후 상승하면 회귀 |

스팬에는 `run_id`, `step_id`, `tool`, `attempt`, `failure.kind`, `failure.code`, `idempotency.state`, `budget.remaining`을 붙입니다. 이 조합이 있으면 "이 실행이 왜 12번 시도했는지"를 로그 없이 트레이스만으로 설명할 수 있습니다. 멱등키를 저장하고 있으므로 사후 감사도 됩니다. 같은 키의 기록이 `committed`인데 외부 시스템에 반영이 없으면, 그건 재시도 문제가 아니라 도구 구현 문제입니다.

예산 값은 실험으로 정합니다. 예를 들면 실행 예산을 24회에서 12회로 낮춰 성공률이 2%포인트 떨어지고 비용이 30% 줄면, 그 교환은 대개 남는 장사입니다. 반대로 성공률이 10%포인트 떨어지면 예산이 아니라 실패 분류와 피드백 문장을 먼저 고쳐야 합니다.

## 8. 도입 순서와 함정

기존 에이전트에 이 구조를 넣는 순서는 다음과 같습니다.

1. <strong>실패를 분류합니다.</strong> 지금 도구들이 던지는 예외를 모아 `kind`와 `side_effect`를 붙입니다. 여기서 절반이 끝납니다.
2. <strong>피드백 문장을 고칩니다.</strong> 스택트레이스를 그대로 반환하는 곳을 찾아 "사실 + 다음 행동 1개"로 바꿉니다.
3. <strong>예산을 겁니다.</strong> 처음에는 넉넉하게(예: 실행 40회) 걸고 실제 분포를 본 뒤 조입니다.
4. <strong>멱등키를 붙입니다.</strong> 쓰기 도구부터. 조회 도구는 나중에 붙여도 됩니다.
5. <strong>루프 감지와 서킷을 켭니다.</strong> 알림만 켜고(차단하지 않고 기록) 일주일 관찰한 뒤 차단으로 전환합니다.
6. <strong>에스컬레이션 문구를 다듬습니다.</strong> 사용자가 3초 안에 판단할 수 있는 세 줄인지 실제로 물어봅니다.

마지막으로 자주 밟는 함정을 정리합니다.

- <strong>SDK 재시도를 끄지 않고 예산만 추가</strong>하는 경우. 예산은 에이전트 층 시도만 세므로 그 아래에서 곱해지는 요청은 그대로입니다. 소유자를 정하고 나머지를 한 번으로 맞춥니다.
- <strong>실패 요청 토큰이 집계되지 않는 것을 잊는</strong> 경우. 비용 상한이 실제보다 낙관적이 됩니다.
- <strong>모든 실패를 재시도 가능으로 분류</strong>하는 경우. 401과 422가 재시도되어 예산만 태웁니다.
- <strong>타임아웃을 실패로 취급</strong>하는 경우. 결제에서 이중 결제가 납니다.
- <strong>멱등키에 실행 식별자를 빼는</strong> 경우. 정당한 두 번째 요청이 첫 결과로 대체됩니다.
- <strong>멱등키 보관 기간을 재시도 창보다 짧게</strong> 잡는 경우. 창을 넘긴 재시도가 새 작업이 됩니다.
- <strong>매 턴 도구 목록을 바꾸는</strong> 경우. 프롬프트 캐시가 깨져 비용이 오릅니다.
- <strong>루프 감지 임계값을 1로 두는</strong> 경우. 일시 오류까지 루프로 판정해 정상 회복을 막습니다.
- <strong>에스컬레이션을 실패로 보고</strong>하는 경우. 사용자는 재시도 버튼만 누르고 같은 실패를 반복합니다.

## 마무리

에이전트의 도구 실패 복구는 재시도 횟수를 정하는 문제가 아닙니다. <strong>실패를 분류해 모델이 고칠 수 있는 것과 런타임이 처리할 것과 사람이 결정할 것을 나누는 문제</strong>입니다. 그 경계가 서면 예산·멱등키·서킷은 그 경계를 강제하는 장치가 됩니다.

오늘 바로 할 수 있는 가장 값어치 있는 한 가지는, 도구가 실패할 때 모델에게 지금 무엇을 돌려주는지 로그에서 한 번 읽어보는 것입니다. "500 Internal Server Error"가 그대로 들어가 있다면, 그 문장을 "재고 API가 일시적으로 응답하지 않습니다. 30초 뒤 다시 시도하거나, 재고가 급하지 않다면 주문을 보류하고 사용자에게 알리세요"로 바꾸는 것만으로 같은 예산에서 성공률이 달라집니다.
