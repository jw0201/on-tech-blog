---
title: "AI 에이전트 지연 예산(Latency Budget) 설계: TTFT·도구 타임아웃·병렬 실행 배분하기"
description: "TTFT와 TPOT, p95·p99 꼬리 지연을 기준으로 한 요청의 시간을 턴·도구·스트리밍에 미리 나눠 주는 지연 예산 설계법을 DeadlineBudget 클래스와 병렬 도구 호출, Hedge 요청 코드로 정리합니다."
pubDate: 2026-12-21
tags: ["AI", "Agent", "Latency", "Streaming", "Architecture"]
draft: false
---

에이전트가 정확한 답을 내도 40초를 기다리게 하면 사용자는 그 기능을 다시 쓰지 않습니다. 반대로 시간을 짧게 자르면 느린 도구 호출 하나 때문에 답이 실패로 끝납니다. 이 글은 한 요청에 주어진 시간을 <strong>지연 예산(Latency Budget)</strong>으로 정해 두고, 턴·도구·스트리밍·압축에 어떻게 나눠 줄지 설계하는 방법을 다룹니다(기준일 2026년 12월 21일. SDK 기본값과 공개 수치는 이날 공식 문서와 소스에서 확인했습니다).

## 핵심 요약(TL;DR)

- <strong>지연 예산은 사용자가 기다려 줄 전체 시간을 먼저 정하고, 마지막 답변용 몫을 떼어 둔 뒤, 턴·도구·압축에 미리 나눠 주는 것입니다.</strong> 등급은 인터랙티브 8초, 준인터랙티브 30초, 백그라운드 분 단위로 나눕니다.
- <strong>기준은 평균이 아니라 p95·p99(전체 요청 중 느린 상위 5%·1% 기준)이고, 강제 수단은 SDK 타임아웃이 아니라 요청 전체의 마감 시각(deadline)입니다.</strong> 병렬 도구 호출은 꼬리 지연을 증폭시킵니다.
- <strong>병렬 실행과 스트리밍은 체감 지연을, 프롬프트 캐시와 컨텍스트 압축은 TTFT(첫 글자가 화면에 뜨기까지 걸리는 시간)를 줄입니다.</strong> 압축 비용·캐시 무효화·Hedge 요청의 추가 비용까지 예산 안에 넣어야 합니다.

## 1. 지연 예산(Latency Budget)이란 무엇인가요?

한 요청이 끝날 때까지 사용자가 기다려 줄 전체 시간을 정하고, 그 시간을 각 단계에 미리 떼어 주는 <strong>시간 지갑</strong>입니다. 예를 들어 "8초 안에 답한다"는 목표라면 검색 2.5초, 첫 모델 응답 1.5초, 도구 2초, 마지막 답변 2초처럼 나눕니다. 어느 단계든 자기 몫을 넘기면 다음 단계를 줄이거나 끊어야 하므로, "느린 도구 하나가 전체를 망치는" 일을 막습니다.

- <strong>TTFT(Time To First Token)</strong>: 요청을 보낸 뒤 첫 글자가 화면에 뜨기까지 걸리는 시간입니다. 대기열, 프롬프트 처리, 첫 출력 생성을 모두 포함합니다.
- <strong>TPOT(Time Per Output Token)와 ITL</strong>: 첫 글자 이후 글자 하나가 이어서 나오는 평균 속도가 TPOT, 글자 사이 간격 하나하나가 ITL입니다. 평균(TPOT)이 빨라도 한 번씩 길게 멈추면(ITL 꼬리) 사용자는 버벅임을 느낍니다.
- <strong>SSE(Server-Sent Events)</strong>: 서버가 응답을 한 번에 주지 않고 `text/event-stream` 형식으로 `data: {...}` 조각을 계속 밀어 주는 스트리밍 방식입니다. OpenAI·Anthropic 스트리밍 API가 이 방식을 씁니다.

| 지연 등급(설계 예시) | 사용자 대기 | TTFT 목표(p95) | 도구 1회(p95) | 전체 마감 | 넘기면 |
| --- | --- | --- | --- | --- | --- |
| 인터랙티브: 채팅·질의응답 | 8초 | 1.5초 이내 | 2.5초 | 8초 | 도구 중단 → 아는 범위로 답하고 더 찾아볼지 묻기 |
| 준인터랙티브: 문서 작성·리서치 | 30초 | 2초(상태 이벤트로 보완) | 6초 | 30초 | 지금까지의 부분 결과 + "계속" 버튼 |
| 백그라운드: 리포트·배치 | 분 단위 | 제한 없음 | 30초 | 10분 | 체크포인트 저장 후 나중에 재개 |

위 숫자는 절대 기준이 아니라 출발점입니다. 실제 p95 분포를 모은 뒤 각 등급의 80%가 마감 안에 끝나는지 보고 조정합니다.

## 2. 요청 하나의 시간은 어디서 사라지나요?

시간은 모델 한 곳에서만 빠지지 않습니다. 연결·대기열·프롬프트 처리(TTFT)·출력 생성(TPOT)·도구·턴 반복·압축이 차례로 더해지고, 턴이 5번이면 턴당 작은 지연도 5배가 됩니다.

| 구간 | 무엇이 걸리나 | 줄이는 레버 | 주의점 |
| --- | --- | --- | --- |
| 연결·대기열 | DNS·TLS, 커넥션 풀 대기, 429 후 재시도 | 연결 재사용, `pool` 타임아웃 분리, 재시도 상한 | 재시도도 예산을 먹습니다(12-17 재시도 예산 글) |
| TTFT | 입력 토큰 길이, 프롬프트 캐시 미스, 추론 토큰 | 프롬프트 캐시·캐시 예열, 입력 다이어트, 낮은 effort | 캐시 접두사가 바뀌면 적중이 깨집니다 |
| 출력(TPOT) | 출력 길이, 모델 크기, 글자 사이 멈춤 | 출력 상한, 싼 모델 라우팅, 스트리밍 | 품질 평가 없이 모델을 낮추면 역효과 |
| 도구 호출 | 외부 API·DB, 느린 한 건, 재시도 | 병렬화, 도구별 타임아웃, 결과 캐시 | 비멱등 도구는 재시도 금지 |
| 턴 반복 | 턴 수 × 턴당 시간 | 최대 턴 수, 조기 종료, 한 턴 병렬 호출 | 턴 상한만으로는 지연 상한이 안 됩니다 |
| 압축·요약 | 추가 모델 호출 1회 | 임계 경로 밖에서 비동기 실행 | 압축이 캐시를 깨면 다음 TTFT가 오릅니다 |

Anthropic이 공개한 프롬프트 캐시 사례를 보면 긴 프롬프트에서 지연 감소가 TTFT에 직접 나타납니다. 100,000토큰 문서 질문은 11.5초에서 2.4초로(-79%), 10턴 대화는 약 10초에서 약 2.5초로(-75%) 줄었고, 긴 프롬프트 기준 최대 85% 감소라고 설명합니다. 첫 요청 전에 `max_tokens: 0`으로 캐시만 미리 써 두는 <strong>캐시 예열</strong>도 TTFT를 낮춥니다. 다만 `stream: true`, 확장 추론, 구조화 출력과는 함께 쓸 수 없습니다.

## 3. 왜 평균이 아니라 p95·p99로 예산을 잡나요?

평균은 느린 요청을 숨기기 때문입니다. Google의 「The Tail at Scale」(2013)은 서버 100대가 각각 1%의 확률로 1초 걸리면, 100곳의 답을 모두 기다리는 요청은 63%가 1초를 넘긴다고 계산합니다. 에이전트가 도구 10개를 병렬로 부를 때도 같은 일이 일어나므로, 예산은 <strong>느린 상위 5%·1%(p95·p99)</strong>를 기준으로 잡고 그 구간의 대비책을 먼저 세웁니다.

같은 논문의 <strong>Hedge Request(응답이 늦을 때 예비 요청을 하나 더 보내 먼저 오는 쪽을 채택하는 기법)</strong>는 꼬리 지연에 특히 효과가 있습니다. 1,000개 키를 100대에서 읽는 실험에서 p95 지연쯤인 10ms 뒤 예비 요청을 보냈더니 p99.9가 1,800ms에서 74ms로 줄고, 추가 요청은 2% 늘었습니다. 예비 요청을 p95 시점에 보내는 방식의 평균 추가 부하는 약 5%입니다. 서로 취소 신호를 주고받는 Tied Request는 중앙값 16%, p99.9 40%를 줄이면서 디스크 사용 증가는 1% 미만이었습니다.

| 전략 | 막는 것 | 추가 비용·주의점 | 쓰는 자리 |
| --- | --- | --- | --- |
| SDK 연결·읽기 타임아웃 | 연결 지연, 조각 사이 공백 | 전체 시간 상한은 아닙니다 | 모든 호출의 1차 방어 |
| 전체 마감(deadline)과 취소 | 턴·재시도가 겹쳐 늘어난 합계 | 취소해도 이미 쓴 토큰은 과금 | 요청 루트에 하나 |
| 도구별 동적 타임아웃 | 느린 도구 하나가 예산 독식 | 짧으면 실패·재시도 증가 | 병렬 도구 호출 |
| 남은 예산 안 재시도 | 재시도가 마감을 넘김 | 남은 시간이 없으면 재시도 대신 폴백 | 도구·모델 호출 |
| Hedge 요청 | p95를 넘는 꼬리 지연 | 느린 요청의 5% 전후 추가 부하·과금, 읽기 전용만 | 느린 모델·검색 |
| 빠른 모델 폴백 | 긴 TTFT, 모델 장애 | 품질 저하를 평가셋으로 확인 | 첫 토큰 지연 시 |
| 부분 결과 + 계속 | 끝까지 못 기다리는 요청 | 상태 저장과 이어하기 UI 필요 | 백그라운드 작업 |

## 4. SDK 타임아웃은 정확히 무엇을 재나요?

2026년 12월의 Python SDK는 <strong>연결·읽기·쓰기·풀 타임아웃을 따로 재고, 응답 전체의 마감 시각은 재지 않습니다.</strong> OpenAI Python SDK(`openai` 3.x, HTTPX2 기반)의 기본값은 `Timeout(timeout=600, connect=5.0)`이고 재시도는 2회입니다. Anthropic Python SDK 1.x도 비스트리밍 기본 10분, `connect=5.0`에 재시도 2회입니다. 읽기(`read`) 타임아웃은 응답 전체가 아니라 "<strong>조각 하나가 도착하기까지의 최대 공백</strong>"이라, 스트림이 멈추면 잡지만 90초 동안 글자가 계속 오면 총 5분이 넘어도 끊지 않습니다.

- Anthropic SDK는 스트림이 시작된 뒤 데이터가 없으면 기본 5분(`DEFAULT_STREAM_IDLE_TIMEOUT = 300`) 뒤 실패합니다. 스트림 유휴 한도를 바꾸려면 스트리밍 요청에 `timeout`을 넘깁니다.
- OpenAI 문서는 스트림 소비를 자동 재시도하지 않는다고 명시합니다. 이미 사용자에게 보낸 출력이 중복될 수 있기 때문입니다. 그래서 스트림 재시도는 <strong>첫 토큰 받기 전</strong>에만 호출자가 직접 합니다.
- `httpx2.Timeout` 객체를 직접 넘길 때는 버전을 확인합니다. 두 SDK 모두 v2/v3 호환을 위해 `openai.Timeout` 같은 별칭을 제공합니다.

결론은 간단합니다. SDK `read` 타임아웃은 20–30초처럼 짧게 잡아 <strong>멈춘 스트림</strong>을 빨리 잡고, 전체 합계는 아래의 <strong>DeadlineBudget</strong>으로 강제합니다.

## 5. 남은 예산을 계산해 도구·LLM에 나눠 주는 코드

핵심은 `time.monotonic()`으로 마감 시각을 한 번만 정하고, 호출할 때마다 "지금 남은 시간에서 마지막 답변용 몫을 뺀 값의 일부"를 그 호출의 타임아웃으로 주는 것입니다. 남은 예산이 0.05초도 안 되면 이미 늦은 호출을 띄우지 않고 건너뛰고, 마지막에는 도구를 멈춘 채(`tool_choice: "none"`) 지금까지 모은 내용으로 답하게 합니다.

```python
import asyncio
import time

class DeadlineBudget:
    """요청 하나에 주어진 전체 시간을 남은 초 단위로 관리한다."""
    def __init__(self, total_s: float, reserve_s: float = 1.5):
        self._deadline = time.monotonic() + total_s
        self._reserve = reserve_s          # 마지막 답변용으로 남겨 둘 시간

    def remaining(self) -> float:
        return max(0.0, self._deadline - time.monotonic())

    def slice(self, wanted_s: float, fraction: float = 0.5) -> float:
        usable = max(0.0, self.remaining() - self._reserve)
        return min(wanted_s, usable * fraction)

    async def run(self, coro, wanted_s: float, fraction: float = 0.5):
        timeout = self.slice(wanted_s, fraction)
        if timeout < 0.05:
            coro.close()
            raise TimeoutError("남은 지연 예산이 없어 호출을 건너뜁니다")
        async with asyncio.timeout(timeout):
            return await coro
```

병렬 도구 호출은 합(`sum`)을 최댓값(`max`)으로 바꿔 주지만, 한 건이 늦으면 그 꼬리를 그대로 안게 됩니다. 아래 코드는 도구마다 `DeadlineBudget` 안에서 동적 타임아웃을 걸고, <strong>먼저 끝난 순서대로 진행 이벤트를 내보내</strong> 사용자가 첫 1초 안에 "검색 중" 같은 상태를 보도록 합니다. 타임아웃은 전체를 실패시키는 예외가 아니라 이벤트로 남겨 나머지 결과와 함께 답변 재료로 씁니다.

```python
import json

async def run_tools_parallel(calls, budget: DeadlineBudget, per_tool_s: float = 6.0):
    """calls: [(name, fn, kwargs)] — 먼저 끝난 순서대로 이벤트를 내보낸다."""
    queue: asyncio.Queue = asyncio.Queue()

    async def worker(name, fn, kwargs):
        await queue.put({"event": "tool_started", "tool": name})
        try:
            out = await budget.run(fn(**kwargs), wanted_s=per_tool_s, fraction=0.6)
            await queue.put({"event": "tool_finished", "tool": name, "ok": True, "result": out})
        except TimeoutError:
            await queue.put({"event": "tool_timeout", "tool": name})

    tasks = [asyncio.create_task(worker(*c)) for c in calls]
    pending = len(tasks)
    while pending:
        event = await queue.get()
        if event["event"] != "tool_started":
            pending -= 1
        yield event
    await asyncio.gather(*tasks, return_exceptions=True)

def to_sse(event: dict) -> str:
    """SSE 한 프레임: data: {...} 뒤에 빈 줄."""
    return f"data: {json.dumps(event, ensure_ascii=False)}\n\n"
```

로컬에서 전체 예산 4초·예약 1.5초로 실행하면, 0.1초짜리 검색은 `tool_finished`로 먼저 도착하고 5초짜리 보고서 도구는 1.5초에서 `tool_timeout`이 됩니다. 두 호출이 끝난 뒤에도 답변용으로 2.5초가 남아 있습니다.

## 6. 첫 토큰이 늦으면 예비 요청(Hedge)을 보내도 될까요?

<strong>읽기 전용 호출에 한해, p95 TTFT를 넘긴 요청에만</strong> 예비 요청을 보내는 것이 안전합니다. 같은 질문을 두 곳에 보내면 비용이 두 배가 될 수 있지만, 실제로는 느린 상위 5% 요청에서만 발동하므로 전체 부하는 몇 퍼센트 늘어납니다. 먼저 온 첫 조각을 채택하고 나머지 요청은 취소하며, 어느 쪽이 이겼는지 로그로 남겨 p95를 다시 계산합니다. 결제·발송·쓰기 도구에는 절대 쓰지 않습니다.

```python
async def first_token_with_hedge(primary, backup, hedge_after_s: float = 1.2):
    """첫 토큰이 늦으면 예비 요청을 하나 더 보내 먼저 오는 쪽을 채택한다."""
    async def probe(model):
        return model["name"], await model["first_chunk"]()

    primary_task = asyncio.create_task(probe(primary))
    done, _ = await asyncio.wait({primary_task}, timeout=hedge_after_s)
    if done:
        return primary_task.result()          # 주 모델이 제때 첫 토큰을 줬다

    backup_task = asyncio.create_task(probe(backup))
    pending = {primary_task, backup_task}
    while pending:
        done, pending = await asyncio.wait(pending, return_when=asyncio.FIRST_COMPLETED)
        for task in done:
            if task.exception() is None:
                for other in (primary_task, backup_task):
                    if other is not task and not other.done():
                        other.cancel()
                        await asyncio.gather(other, return_exceptions=True)
                return task.result()
    raise TimeoutError("어느 모델도 첫 토큰을 보내지 못했습니다")
```

Hedge와 비슷하지만 다른 <strong>투기적 실행</strong>도 있습니다. 모델이 생각하는 동안 다음 턴에 쓸 가능성이 높은 <strong>읽기 전용 조회</strong>(사용자 프로필, 계정 잔액 등)를 미리 시작해 두거나, 첫 대화 전에 프롬프트 캐시를 예열하는 것입니다. 반대로 되돌릴 수 없는 행동을 미리 실행하는 것은 금지입니다. 결과를 안 쓰게 되면 비용만 버리는 데다, 승인 경계를 무너뜨립니다.

## 7. 병렬 실행·컨텍스트 압축·스트리밍 UX는 지연을 얼마나 바꾸나요?

- <strong>병렬 도구 호출</strong>: 2초짜리 도구 3개를 순차로 부르면 6초지만 병렬이면 2초에 끝나고, 모델 턴도 3번에서 1번으로 줄어듭니다. 다만 10개를 한꺼번에 부르면 앞서 본 꼬리 증폭과 도구 서버 부하가 커지므로 동시 4–5개 상한과 읽기 전용 묶음이 현실적입니다.
- <strong>컨텍스트 압축</strong>: 입력 토큰을 줄여 TTFT와 비용을 낮춥니다. 문제는 압축 자체가 모델 호출이라 1–3초가 더 든다는 점입니다. 사용자가 기다리는 임계 경로에서 돌리면 손해이므로 턴 사이 유휴 시간이나 백그라운드에서 비동기로 돌리고, 앞쪽 메시지를 고쳐 프롬프트 캐시를 깨뜨리지 않도록 뒤쪽만 줄입니다(12-17 메모리 계층 글).
- <strong>스트리밍 UX</strong>: 사용자는 첫 이벤트가 1초 안에 보이면 체감 대기가 크게 줄어듭니다. "검색 중 → 문서 2건 찾음 → 답변 작성 중"처럼 상태 이벤트를 먼저 보내고, 마감이 다가오면 도구를 멈추고 "지금까지 찾은 내용"을 먼저 보여 준 뒤 계속할지 묻습니다. 스트림이 중간에 끊기면 받은 부분을 저장하고 오류를 표시합니다(12-18 구조화 출력 글).
- <strong>도구 인자 스트리밍</strong>: Anthropic의 <strong>Fine-grained tool streaming</strong>은 도구 파라미터를 서버가 버퍼링·JSON 검증한 뒤 보내는 대신 조각부터 보냅니다. 큰 인자(문서·코드)의 첫 조각이 늦어지는 문제를 줄이며, 공개 예시에서는 15초가 3초로 빨라졌습니다. 도구 정의에 `eager_input_streaming: true`를 켜고, 조각을 누적해 블록이 닫힐 때 파싱합니다. 검증 없이 오므로 깨진 JSON·`max_tokens` 중간 절단이 가능해 `is_error` 도구 결과로 돌려주는 처리가 필요합니다. 작고 검증이 중요한 인자는 기본 버퍼 경로를 유지합니다.

## 자주 묻는 질문(FAQ)

### Q1. TTFT와 전체 응답 시간 중 무엇을 먼저 줄여야 하나요?

사용자가 아무것도 못 보는 시간인 <strong>TTFT</strong>를 먼저 줄입니다. 2초를 넘으면 "멈췄다"고 느끼므로 캐시·프롬프트 다이어트·상태 이벤트·Hedge를 앞에 놓습니다. 그다음 TPOT와 턴 수를 줄여 전체 마감 안에 들어오게 합니다.

### Q2. 도구 타임아웃을 짧게 잡으면 실패가 늘지 않나요?

늘 수 있습니다. 그래서 한 번의 긴 타임아웃 대신 `DeadlineBudget`처럼 남은 예산에 비례해 줄이고, 실패한 도구는 이벤트로 남겨 다른 도구 결과와 함께 부분 답변을 만듭니다. 타임아웃률과 답변 품질을 같은 평가셋으로 함께 봅니다.

### Q3. Hedge 요청은 비용이 두 배가 되나요?

매 요청이 아니라 p95를 넘긴 <strong>느린 요청에서만</strong> 보내면 평균 부하는 5% 안팎입니다. 그래도 두 요청이 모두 실행될 수 있으니 읽기 전용 호출에만 쓰고, 취소·채택 결과를 기록합니다.

### Q4. 스트리밍만 켜면 사용자는 덜 기다리나요?

첫 글자가 빨리 오면 체감은 좋아지지만, TTFT가 그대로면 스트리밍만으로는 해결되지 않습니다. 첫 1초 안에 상태 이벤트라도 보여 주고, 전체 마감과 도구 타임아웃을 함께 걸어야 합니다.

## 정리

지연 예산 설계의 순서는 이렇습니다. 등급별 전체 마감과 TTFT 목표를 정하고 → 요청 루트에 마감 시각을 하나 두고 → 남은 시간에서 마지막 답변 몫을 뺀 범위로 도구·모델 타임아웃을 주고 → p95를 넘는 꼬리에는 Hedge·폴백·부분 결과를 준비하고 → 스트리밍으로 진행 상황을 먼저 보여 줍니다. 결국 좋은 에이전트는 "빠르게 끝났는가"보다 "<strong>정해 둔 시간 안에 유용한 것을 돌려주었는가</strong>"로 측정해야 합니다.

### 참고한 자료

- 지표: Anyscale "LLM latency and throughput metrics" https://docs.anyscale.com/llm/serving/benchmarking/metrics · NVIDIA AIPerf Metrics Reference (TTFT·ITL·TPOT) https://docs.nvidia.com/aiperf/reference/ai-perf-metrics-reference
- 꼬리 지연: Dean·Barroso, "The Tail at Scale", Communications of the ACM 56(2), 2013 https://cacm.acm.org/research/the-tail-at-scale/
- 캐시: Anthropic Prompt caching https://platform.claude.com/docs/en/build-with-claude/prompt-caching · "Prompt caching with Claude" https://claude.com/resources/articles/prompt-caching
- 도구 스트리밍: Anthropic Fine-grained tool streaming https://platform.claude.com/docs/en/agents-and-tools/tool-use/fine-grained-tool-streaming
- SDK 타임아웃: OpenAI Python API reference https://developers.openai.com/api/reference/python · Anthropic Python SDK https://platform.claude.com/docs/en/cli-sdks-libraries/sdks/python
- 관련 글: 재시도 예산 https://jw0201.github.io/on-tech-blog/posts/2026-12-17-agent-tool-failure-recovery-retry-budget/ · 메모리 계층 https://jw0201.github.io/on-tech-blog/posts/2026-12-17-agent-memory-hierarchy-compaction-isolation/ · 구조화 출력 스트리밍 https://jw0201.github.io/on-tech-blog/posts/2026-12-18-agent-structured-output-streaming-recovery/ · AI Engineer 로드맵 ④ https://jw0201.github.io/on-tech-blog/posts/2026-12-20-ai-engineer-roadmap-4-evals-tracing-guardrails-cost-portfolio/
- 코드 검증: 이 글의 코드 3블록을 Python 3.12에서 실행 검증(DeadlineBudget 동작, 병렬 도구 완료·타임아웃 이벤트, Hedge 예비 모델 채택 확인)
