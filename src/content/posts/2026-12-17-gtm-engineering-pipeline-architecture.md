---
title: "GTM 엔지니어링 실전: 리드 수집·보강·스코어링·라우팅을 코드로 세우는 아키텍처"
description: "GTM 파이프라인은 외부 API와 법규가 걸린 분산 시스템입니다. 웹훅 수신과 이벤트 정규화, 워터폴 보강과 캐시·예산 제어, 규칙과 LLM을 섞은 스코어링, CRM 업서트·Slack 승인·아웃리치 트리거까지 멱등성·재시도·DLQ를 포함한 구현 패턴을 TypeScript와 Python 예제로 정리합니다."
pubDate: 2026-12-17
tags: ["GTM", "GTM 엔지니어링", "리드 스코어링", "Enrichment", "웹훅", "멱등성", "HubSpot", "Salesforce", "개인정보보호법"]
draft: false
---

앞선 입문편에서는 GTM을 타깃 정의부터 가격·패키징, 채널, 온보딩, 확장까지 이어지는 하나의 파이프라인으로 봤습니다. 이번 글은 그 파이프라인 중 <strong>개발자가 직접 코드로 세우는 부분</strong>, 즉 리드가 들어와 CRM과 영업 담당자에게 도달하기까지의 경로를 다룹니다.

이 경로를 “자동화 툴 몇 개를 이어 붙이는 일”로 생각하면 반드시 무너집니다. 실제로는 <strong>외부 API 여러 개와 법규, 그리고 순서 보장이 없는 이벤트</strong>가 얽힌 분산 시스템입니다. 폼 제출은 재전송되고, 보강 벤더는 타임아웃과 429를 돌려주며, CRM 업데이트는 다시 웹훅을 유발하고, 같은 사람이 회사 메일과 개인 메일로 두 번 들어옵니다. 여기에 “동의 없는 광고성 메일”이라는 법적 제약이 붙습니다.

그래서 이 글의 순서는 기능 소개가 아니라 <strong>실패를 전제로 한 설계</strong>입니다. 다섯 단계(수집, 정규화, 보강, 스코어링, 라우팅)를 각각 어떤 계약으로 자르고, 어디에 멱등성 키를 두고, 무엇을 사람에게 남길지를 코드와 함께 정리합니다. 글에 나오는 수치와 사양은 2026년 12월 17일에 각 벤더 문서와 법령을 직접 확인한 값입니다.

## 한눈에 정리

- <strong>리드 파이프라인은 이벤트 로그 위의 파생 상태입니다.</strong> 원본 이벤트를 append-only로 남기고, 리드·점수·라우팅 결과는 언제든 재계산 가능한 파생물로 둡니다. 이 구조가 아니면 벤더를 바꾸거나 규칙을 고칠 때 과거 데이터를 복원할 수 없습니다.
- <strong>모든 경계에 멱등성 키를 둡니다.</strong> 수신은 `event_id`, 보강은 `(domain, field, provider)`, 라우팅은 `(subject, route_version)`입니다. 재전송과 재시도는 예외가 아니라 기본 동작입니다.
- <strong>보강은 병렬이 아니라 “필드 간 병렬, 필드 안 직렬”입니다.</strong> 서로 다른 필드는 동시에 조회하되, 같은 필드는 싼 제공자부터 순서대로 시도하고 첫 신뢰 결과에서 멈춥니다. 비용은 이 순서에서 결정됩니다.
- <strong>LLM은 경계 구간에만 씁니다.</strong> 명확한 하드 게이트(지역·규모·경쟁사·기존 고객)는 규칙으로 자르고, 애매한 구간만 분류기에 넘깁니다. 판정에는 반드시 <code>fact_id</code> 근거와 신뢰도를 붙여 저장합니다.
- <strong>라우팅은 outbox로 분리합니다.</strong> CRM·Slack·메일 발송을 요청 처리 경로에서 떼어 내고, 재시도·백오프·DLQ를 한 곳에서 처리합니다. 외부 API의 부분 성공을 다루는 유일하게 현실적인 방법입니다.
- <strong>국내 아웃바운드는 법이 먼저입니다.</strong> 정보통신망법 제50조는 원칙적으로 명시적 사전 동의를 요구하고, 예외는 거래관계를 통한 직접 수집과 6개월 이내 동종 재화뿐입니다. 동의 증적과 수신거부 즉시 반영이 파이프라인의 기능이어야 합니다.
- <strong>발송 평판은 코드로 관리합니다.</strong> SPF·DKIM·DMARC 정렬, 원클릭 수신거부(RFC 8058), bounce·complaint에 따른 자동 억제가 없으면 좋은 리드도 받은편지함에 도달하지 못합니다.

## 1. 전체 구조: 다섯 단계와 각 단계의 실패 지점

먼저 지도를 그립니다. 각 단계는 서로 다른 종류의 실패를 가지므로, 같은 재시도 정책을 전체에 적용하면 안 됩니다.

| 단계 | 하는 일 | 출력 | 대표 실패 모드 | 멱등성 기준 | 지연 예산 |
| --- | --- | --- | --- | --- | --- |
| 수집 | 폼·제품 이벤트·시그널 수신 | 원본 이벤트 | 서명 검증 누락, 중복 전송, 순서 뒤바뀜 | `event_id` | 수 초 안에 응답 |
| 정규화 | 이메일·도메인·회사명 표준화 | 정규화된 주체 | 무료 메일 오판, 유니코드 도메인 | 정규화 키 | 수십 ms |
| 보강 | 회사·직함·기술·의도 조회 | 보강 스냅샷과 출처 | 부분 실패, 잘못된 매칭, 비용 폭주 | `(domain, field, provider)` | 1–5초, 비동기 허용 |
| 스코어링 | fit·intent 점수와 판정 | 점수, 근거, 신뢰도 | 규칙 드리프트, 모델 환각 | `(subject, score_version)` | 1–3초 |
| 라우팅 | CRM 업서트, 알림, 초안 생성 | 레코드와 메시지 | 429, 부분 성공, 자기 유발 루프 | `(subject, route_version)` | 분 단위 |

흐름을 그림으로 줄이면 이렇습니다.

```text
[인바운드 폼]  [제품 이벤트]  [아웃바운드 시그널]
        \            |            /
         webhook 수신 (서명 검증 → 202 즉시 응답)
                    |
             event_log (append-only, event_id unique)
                    |
             normalize (email, domain, company)
                    |
             dedupe / merge → golden record
                    |
             enrich (cache → waterfall → verify) → enrich_snapshot
                    |
             score (hard gate → hybrid classifier) → score_run
                    |
             route (band → CRM / Slack / 시퀀스) → outbox → 외부 API
                    |
             delivery_log · DLQ · metrics
```

설계에서 가장 중요한 결정은 <strong>무엇을 원본으로 남길 것인가</strong>입니다. 이 그림에서 재계산 가능한 것은 `event_log`에서 파생된 모든 것입니다. 반대로 보강 결과를 그 자리에서 덮어쓰고 원본을 버리면, 벤더를 바꾼 뒤 “그때 왜 이 리드를 SQL로 올렸는지”를 영원히 설명할 수 없습니다.

## 2. 수집과 이벤트 정규화

### 세 가지 입력은 성격이 다릅니다

리드는 한 종류가 아닙니다. 유입 경로에 따라 지연, 신뢰도, 동의 상태가 전부 다르므로 수집 단계에서부터 분리해 다룹니다.

| 입력 | 예시 | 지연 | 신뢰도 | 동의 상태 | 처리 방식 |
| --- | --- | --- | --- | --- | --- |
| 인바운드 폼 | 데모 신청, 자료 다운로드, 뉴스레터 | 즉시 | 높음(본인 입력) | 폼에서 명시적 동의 수집 가능 | 동기 검증 후 큐 적재 |
| 제품 이벤트 | 가입, 첫 프로젝트 생성, 사용량 임계치 돌파 | 즉시 | 높음(행동 사실) | 계정 생성 시점의 약관·동의 기록 | 서버 사이드 이벤트로 전송 |
| 아웃바운드 시그널 | 채용 공고, 기술 스택 변경, 웹페이지 변경, 펀딩 | 수 시간–수 일 | 중간(추정) | 보통 동의 없음 | 배치 수집, 점수 가중치만 반영 |
| CRM 이벤트 | 담당자 배정, 단계 변경, 실격 | 즉시 | 높음 | 기존 동의 승계 | 역방향 동기화, 루프 차단 필수 |

세 번째 줄이 GTM 엔지니어링의 특징입니다. 아직 아무 행동도 하지 않은 회사가 “지금 우리 제품이 필요한 시점인가”를 추정하는 신호이고, 이 신호는 <strong>개인정보가 아니라 회사 단위 정보</strong>에 가깝습니다. 그래서 수집은 배치로, 활용은 점수 가중치로 제한하는 편이 안전합니다.

### 봉투(envelope) 스키마를 먼저 고정합니다

소스마다 다른 JSON을 각 단계에서 해석하면 코드가 금방 갈라집니다. 입구에서 하나의 봉투로 감싸고, 이후 단계는 봉투만 압니다.

```ts
import { z } from "zod";

export const envelopeSchema = z.object({
  event_id: z.string().min(8),            // 소스가 준 고유 ID, 없으면 수신 측에서 생성
  schema_version: z.number().int(),
  source: z.enum(["form", "product", "signal", "crm"]),
  type: z.string(),                        // "signup.completed", "usage.threshold"
  occurred_at: z.string().datetime(),      // 소스에서 실제로 일어난 시각
  subject: z.object({
    email_raw: z.string().email().optional(),
    email: z.string().email().optional(),  // 정규화 결과
    domain: z.string().optional(),
  }),
  consent: z.object({
    marketing_email: z.boolean(),
    basis: z.enum(["opt_in", "transaction", "legitimate_interest", "none"]),
    captured_at: z.string().datetime(),
    policy_version: z.string(),
  }).optional(),
  payload: z.record(z.unknown()),
});
```

`occurred_at`과 `received_at`을 분리하는 것이 핵심입니다. 재전송된 이벤트는 `received_at`이 늦지만 실제 행동은 몇 시간 전일 수 있고, 점수 계산과 시퀀스 판단은 항상 `occurred_at`을 기준으로 해야 합니다.

### 정규화에서 실제로 틀리는 것들

이메일 정규화는 “소문자로 바꾼다”로 끝나지 않습니다. 실무에서 판정이 갈리는 지점은 다음과 같습니다.

- <strong>로컬 파트 규칙은 도메인마다 다릅니다.</strong> Gmail은 점(`.`)과 플러스 태그를 무시하지만, 대부분의 회사 메일은 무시하지 않습니다. 전부 점을 제거하면 서로 다른 사람을 합치게 됩니다.
- <strong>무료 메일 도메인은 회사 판별에서 제외합니다.</strong> `gmail.com`, `naver.com`, `daum.net`, `kakao.com`, `outlook.com` 등 목록을 코드에 두고, 해당되면 도메인 보강을 건너뜁니다. 이 필터가 없으면 개인 메일로 가입한 사람에게 엉뚱한 회사 정보가 붙습니다.
- <strong>역할 계정을 구분합니다.</strong> `info@`, `sales@`, `support@`, `hr@`은 사람이 아니라 채널입니다. 이 주소로 아웃리치를 보내면 읽는 사람이 없고, 넣지 않으면 문의 응대가 끊깁니다. 라우팅 대상에서만 분리합니다.
- <strong>유니코드 도메인은 punycode로 통일합니다.</strong> 같은 회사가 두 키로 쪼개지는 대표적인 원인입니다.
- <strong>회사명은 키로 쓰지 않습니다.</strong> `(주)`, `Inc.`, `Co., Ltd` 표기가 매번 다릅니다. 회사 식별은 도메인을 기본으로 하고, 회사명은 표시용으로만 둡니다.

### 수신 엔드포인트: 원문 바디, 서명, 그리고 즉시 응답

웹훅 핸들러에서 가장 흔한 버그는 <strong>파싱된 객체로 서명을 검증하는 것</strong>입니다. 프레임워크가 JSON을 재직렬화하면 키 순서와 유니코드 이스케이프가 달라져 서명이 맞지 않습니다. 원문 바디를 파서 이전에 잡아야 합니다.

```ts
import { createHmac, timingSafeEqual } from "node:crypto";

export async function POST(req: Request) {
  const raw = await req.text();                       // 파서 이전의 원문
  const received = req.headers.get("x-signature") ?? "";
  const expected = createHmac("sha256", process.env.WEBHOOK_SECRET!)
    .update(raw)
    .digest("hex");

  const ok =
    received.length === expected.length &&
    timingSafeEqual(Buffer.from(received), Buffer.from(expected));
  if (!ok) return new Response("invalid signature", { status: 401 });

  const event = envelopeSchema.parse(JSON.parse(raw));

  await db.query(
    `insert into event_log (event_id, source, type, occurred_at, payload)
     values ($1, $2, $3, $4, $5)
     on conflict (event_id) do nothing`,
    [event.event_id, event.source, event.type, event.occurred_at, event]
  );

  // 보강·스코어링은 큐에서. 수신은 저장까지만 하고 바로 응답합니다.
  await queue.publish("lead.raw", { event_id: event.event_id });
  return new Response(null, { status: 202 });
}
```

HubSpot을 소스로 쓸 때는 서명 범위가 더 넓다는 점을 기억해야 합니다. `X-HubSpot-Signature-v3`는 <strong>메서드 + URI + 바디 + 타임스탬프</strong>를 모두 HMAC-SHA256으로 덮고, 5분이 지난 요청은 거부해야 합니다. 로드밸런서나 프록시 뒤에서 URI를 요청 헤더로 재구성하면 서명이 어긋나므로, 서명 대상 URI는 설정값에서 만들어야 합니다. 또 HubSpot은 여러 이벤트를 한 요청에 묶어 보낼 수 있으므로, 핸들러는 단건이 아니라 배열도 전제로 써야 합니다.

## 3. 보강(Enrichment): 순서가 곧 비용입니다

### 무엇을 보강하고, 무엇을 믿을 것인가

모든 필드를 같은 신뢰도로 다루면 안 됩니다. 필드마다 변동 주기와 오류율이 다르고, 잘못된 값은 없는 값보다 나쁩니다.

| 필드 | 출처 유형 | 변동 주기 | 캐시 TTL | 실패 시 처리 |
| --- | --- | --- | --- | --- |
| 도메인 → 회사명 | 회사 DB | 낮음 | 180일 | 비워 둠 |
| 직원 수 구간 | 회사 DB | 중간 | 90일 | 비워 둠 |
| 산업 분류 | 회사 DB 또는 LLM 분류 | 낮음 | 180일 | 보류 |
| 개인 직함·부서 | 사람 DB | 높음 | 60일 | 비워 둠 |
| 업무용 이메일 | 이메일 특화 벤더 | 높음 | 검증 결과만 30일 | 실패로 간주 |
| 기술 스택 | 스캔 기반 | 중간 | 30일 | 비워 둠 |
| 의도 시그널 | 방문·검색·채용 | 매우 높음 | 7일 | 만료 처리 |

“비워 둠”이 기본값이라는 점이 중요합니다. 보강 실패를 추측으로 채우면 그 추측이 점수에 반영되고, 영업 담당자는 틀린 회사 규모를 믿고 접근합니다. 실패는 실패로 남기고, 나중에 다시 조회하는 편이 낫습니다.

### 단일 벤더, 병렬 전체 조회, 워터폴

| 방식 | 비용 | 커버리지 | 지연 | 값 일관성 | 맞는 상황 |
| --- | --- | --- | --- | --- | --- |
| 단일 벤더 | 낮음 | 벤더 한계에 고정 | 낮음 | 높음 | 한 벤더가 시장을 충분히 덮을 때 |
| 병렬 전체 조회 | 높음(모든 호출 과금) | 최대 | 중간 | 낮음(값 충돌) | 서로 다른 필드를 동시에 채울 때 |
| 워터폴 | 성공한 조회만 과금 | 제공자 집합만큼 확장 | 높음(직렬) | 중간(첫 성공 채택) | 이메일·전화처럼 커버리지가 벤더별로 갈릴 때 |

실무 결론은 혼합입니다. <strong>필드 사이는 병렬</strong>(회사 정보와 직함은 서로를 기다릴 이유가 없습니다), <strong>필드 안은 워터폴</strong>(업무용 이메일은 싼 제공자부터 순서대로)입니다.

워터폴의 비용 모델은 “제공자 가격의 합”이 아니라 “각 레코드가 지나간 경로의 가격”입니다. Clay의 문서와 FAQ를 보면, 워터폴은 정해진 순서로 제공자를 호출하고 유효한 결과가 나온 단계에서 멈추며, <strong>데이터를 반환하지 않은 조회와 오류는 과금하지 않습니다</strong>. 그래서 순서가 곧 예산입니다. 싸고 커버리지가 넓은 제공자를 위에, 비싼 전문 제공자를 아래에 둡니다. 맨 아래 제공자는 앞 단계가 모두 실패한 소수의 레코드에만 적용됩니다.

다만 이 수치는 벤더 자사 설명입니다. Clay는 업무용 이메일 워터폴이 100개 이상의 제공자를 순차로 넘는다고 소개하고, 미국 외 지역은 커버리지가 15–25% 낮을 수 있다고 안내합니다. 국내 시장이라면 이 숫자를 그대로 믿지 말고, 자사 리드 100건으로 직접 측정해야 합니다.

### 신뢰도 임계값이 비용과 품질을 동시에 움직입니다

워터폴에는 “무엇을 찾았다고 볼 것인가”를 정하는 임계값이 필요합니다. 임계값을 엄격하게 잡으면 경계선 결과가 다음 단계로 넘어가 품질은 올라가고 커버리지와 비용이 함께 늘어납니다. 느슨하게 잡으면 체인이 일찍 멈추고 틀린 값이 섞입니다. 콜드 아웃리치에서 <strong>틀린 주소는 없는 주소보다 나쁩니다</strong>(바운스와 스팸 신고로 발송 도메인 평판이 깎입니다). 그래서 이 단계는 엄격하게 시작합니다.

### 캐시와 예산 서킷브레이커

보강은 같은 회사에 대해 반복 호출되는 일이 많습니다. 폼 3건, 제품 이벤트 5건, 시그널 1건이 모두 같은 도메인을 조회합니다. 세 층의 캐시가 필요합니다.

1. <strong>제공자 응답 캐시</strong>: `(provider, domain, field)` 키, 필드별 TTL. 실패도 negative cache로 7일 정도 저장해 재시도 폭주를 막습니다.
2. <strong>파생 필드 캐시</strong>: 여러 제공자 결과를 합쳐 만든 회사 프로필. 벤더를 바꿔도 이 층은 유지됩니다.
3. <strong>단일 비행(singleflight)</strong>: 같은 키를 동시에 요청하면 하나만 실제 호출하고 나머지는 그 결과를 기다립니다. 캐시가 빈 순간에 트래픽이 몰릴 때 비용이 몇 배로 뛰는 것을 막습니다.

여기에 <strong>일일 예산 상한</strong>을 둡니다. 크레딧이 상한에 닿으면 보강을 건너뛰고 규칙 기반 점수만으로 라우팅합니다. “점수가 낮아서 버린 리드”와 “예산이 없어 보강하지 못한 리드”는 완전히 다른 상태이므로, 이 둘은 DB에서도 구분해 기록합니다.

```python
import asyncio
from dataclasses import dataclass

@dataclass(frozen=True)
class Provider:
    name: str
    field: str
    cost: float
    min_confidence: float

async def lookup(client, provider, domain, budget):
    if budget.spent + provider.cost > budget.limit:
        raise BudgetExceeded(provider.field)
    try:
        res = await client.get(provider.url, params={"domain": domain}, timeout=3.0)
        if res.status_code == 429:
            # Retry-After를 존중합니다. 여기서 재시도하지 않고 다음 실행으로 넘깁니다.
            await asyncio.sleep(float(res.headers.get("retry-after", "2")))
            return None
        res.raise_for_status()
        data = res.json()
    except (TimeoutError, httpx.HTTPError):
        return None
    if data.get("confidence", 0.0) < provider.min_confidence:
        return None          # 경계선 결과는 버리고 다음 제공자로
    budget.charge(provider.cost)   # 값이 나온 조회만 과금되는 계약을 전제
    return data

async def enrich_domain(client, domain, budget, cache):
    if cached := cache.get(domain):
        return cached

    # 필드 안에서는 직렬(워터폴), 필드 사이는 병렬.
    async def one_field(field: str):
        if hit := cache.get_field(domain, field):
            return field, hit
        for provider in PROVIDERS_BY_FIELD[field]:
            got = await lookup(client, provider, domain, budget)
            if got:
                cache.set_field(domain, field, got, ttl=TTL_BY_FIELD[field])
                return field, got
        cache.set_negative(domain, field, ttl=7 * 86400)
        return field, None

    results = await asyncio.gather(*(one_field(f) for f in FIELDS))
    profile = {"domain": domain, **{f: v for f, v in results}}
    profile["enriched_at"] = now_iso()
    profile["providers"] = {f: (v["_provider"] if v else None) for f, v in results}
    cache.set(domain, profile, ttl=90 * 86400)
    return profile
```

`providers`를 저장해 두면 나중에 “어느 벤더가 실제로 값을 줬는가”를 비용 대비로 볼 수 있습니다. 3개월 뒤 워터폴 순서를 바꿀 근거가 바로 이 필드입니다.

## 4. 스코어링과 퀄리피케이션

### 두 축과 세 라벨

점수는 하나의 숫자로 만들지 않습니다. <strong>적합도(fit)</strong>는 회사와 직무가 ICP에 맞는가, <strong>의도(intent)</strong>는 지금 움직일 이유가 있는가입니다. 둘은 서로를 대체하지 않습니다. 적합한 회사의 무관심한 담당자보다, 덜 맞는 회사의 지금 막 겪고 있는 담당자가 계약으로 이어지는 경우가 많습니다.

| 라벨 | 판정 기준 | 자동 판정 신호 | 다음 행동 |
| --- | --- | --- | --- |
| MQL | ICP 적합 + 관심 행동 | 폼 제출, 가격 페이지 반복 방문, 자료 다운로드 | 영업 검토 대기열, 자동 응답 |
| SQL | 예산·권한·시급성 확인 가능 | 문의 내용에 규모와 시점이 드러남, 데모 신청, 담당자 직함 | 미팅 제안 |
| PQL | 제품 사용량이 임계치를 넘음 | 활성 사용자 수, 처리량, 시트 수, 첫 결제 시도 | 제품 주도 아웃리치, 플랜 제안 |
| 실격 | 지금은 맞지 않음 | 경쟁사, 지역 제외, 규모 미달, 학생·개인 | 사유 기록, 육성 큐 |

PQL은 B2B SaaS에서 특히 유용합니다. 셀프서브로 들어온 사용자가 이미 제품을 쓰고 있으므로, 영업은 “관심 있으신가요”가 아니라 “지금 3개 팀이 쓰고 있는데 권한 관리가 필요하지 않나요”로 시작할 수 있습니다. 이 임계치는 제품 이벤트에서 나오므로, GTM 파이프라인과 제품 분석 파이프라인이 같은 이벤트 정의를 공유해야 합니다.

### 규칙과 LLM을 어떻게 섞을 것인가

| 방식 | 결정성 | 설명 가능성 | 비용 | 유지보수 | 맞는 자리 |
| --- | --- | --- | --- | --- | --- |
| 규칙 기반 | 완전 결정적 | 높음(규칙 ID) | 거의 없음 | 규칙이 늘면 복잡 | 하드 게이트, 명확한 컷 |
| LLM 분류기 | 입력에 민감 | 근거를 강제해야 함 | 호출당 비용 | 프롬프트 버전 관리 | 자유 서술 문의, 경계 사례 |
| 하이브리드 | 구간별 결정적 | 높음 | 낮음 | 두 계층 관리 | 실무 기본값 |

하이브리드의 구조는 이렇습니다.

1. <strong>하드 게이트(규칙)</strong>: 지역 제외, 규모 미달, 경쟁사, 기존 고객, 학생·개인 메일. 여기서 걸리면 LLM을 호출하지 않고 실격 사유를 남깁니다. 비용과 오탐을 동시에 줄이는 가장 효과적인 부분입니다.
2. <strong>명확 구간(규칙)</strong>: fit과 intent가 모두 높거나 모두 낮으면 규칙 점수로 바로 라우팅합니다.
3. <strong>경계 구간(LLM)</strong>: 예를 들어 정규화 점수가 0.4–0.7 사이인 리드만 분류기에 넘깁니다. 이 구간은 “문의 내용이 우리 ICP를 정확히 말하는가”처럼 문장 이해가 필요한 경우가 많습니다.

### LLM 판정에는 사실 ID를 붙입니다

LLM 스코어링이 실패하는 방식은 대개 점수가 틀리는 것이 아니라 <strong>근거를 지어내는 것</strong>입니다. “직원 500명 이상으로 보임”이라고 썼지만 실제 입력에는 직원 수가 없던 경우입니다. 이를 막는 가장 실용적인 방법은 모델이 자유 문장 대신 <strong>입력 사실의 ID를 고르게 하는 것</strong>입니다.

```ts
// 입력으로 넘길 사실 목록. ID는 서버가 만들고, 모델은 이 목록 밖을 참조할 수 없습니다.
const facts = [
  { id: "f_company_size", text: "직원 수 구간: 51-200" },
  { id: "f_industry", text: "산업: 물류 자동화" },
  { id: "f_role", text: "직함: 백엔드 리드" },
  { id: "f_usage", text: "지난 14일 활성 사용자 7명, 처리량 12만 건" },
  { id: "f_inquiry", text: "문의: 정산 배치가 매일 실패해서 수작업으로 보정 중" },
];

const Verdict = z.object({
  fit: z.number().min(0).max(1),
  intent: z.number().min(0).max(1),
  band: z.enum(["sql", "mql", "nurture", "disqualify"]),
  reasons: z.array(z.object({
    fact_id: z.string(),
    direction: z.enum(["positive", "negative"]),
    note: z.string().max(160),
  })).min(1).max(3),
  confidence: z.number().min(0).max(1),
});

const verdict = await llm.structured({
  schema: Verdict,
  system: "당신은 B2B 리드 퀄리피케이션 분류기입니다. 제공된 사실만 사용하고, 사실 ID를 인용하십시오.",
  input: { icp, facts },
});

// 서버 검증: 존재하지 않는 사실 ID는 버린다. 남는 근거가 없으면 사람 대기열로.
const known = new Set(facts.map(f => f.id));
const reasons = verdict.reasons.filter(r => known.has(r.fact_id));
if (reasons.length === 0 || verdict.confidence < 0.6) {
  return { status: "needs_human", verdict, reasons };
}
```

이렇게 하면 최소한 “모델이 없는 사실을 근거로 삼는” 경로가 닫힙니다. 여기에 더해 판정 결과를 저장할 때 다음을 함께 남깁니다.

- `score_version`: 규칙 가중치와 임계값의 버전
- `model`과 `prompt_hash`: 같은 점수를 재현할 수 있는 조건
- `enrich_snapshot_id`: 어떤 보강 결과를 보고 판정했는지
- `confidence`와 `reasons`: 영업이 “왜 이 리드가 위에 있는지” 읽을 수 있는 설명

이 다섯 개가 없으면 6개월 뒤 점수 분포가 바뀌었을 때 원인을 찾을 수 없습니다.

### 캘리브레이션: 점수는 한 번 만들고 끝나지 않습니다

점수의 목적은 순위입니다. 그래서 지표도 분류 정확도보다 <strong>상위 k개의 정밀도</strong>가 자연스럽습니다. 상위 20건 중 몇 건이 실제로 미팅으로 갔는가, 상위 20건이 전체 계약의 몇 %를 만들었는가를 봅니다.

라벨은 CRM에서 옵니다. 계약 성사, 기회 생성, 실격, 90일 무응답. 이 라벨로 월 1회 다음을 확인합니다.

- <strong>분포 이동</strong>: 점수 중앙값과 상위 구간 비율이 지난달과 크게 달라졌는가. 갑자기 SQL이 3배가 되면 규칙이 아니라 입력이 바뀐 것입니다.
- <strong>구간별 전환율</strong>: 0.8 이상 구간의 전환율이 0.5 구간보다 실제로 높은가. 아니라면 가중치가 아니라 라벨 정의가 틀렸습니다.
- <strong>규칙 기여도</strong>: 어떤 규칙이 실격의 대부분을 만들고 있는가. 한 규칙이 60%를 자르고 있다면 오탐을 의심합니다.

## 5. 라우팅과 실행

### 결정표를 코드 밖으로 꺼냅니다

라우팅 규칙을 `if` 문으로 코드에 박으면, 영업 리더가 “이번 달은 60점 이상도 Slack으로 보내 달라”고 할 때마다 배포가 필요합니다. 규칙은 데이터로 두고, 코드는 그 데이터를 해석합니다.

| 구간 | 조건 | 채널 | SLA | 승인 |
| --- | --- | --- | --- | --- |
| A | SQL 판정 + confidence 0.6 이상 | CRM 담당자 배정 + Slack 알림 + 미팅 링크 | 1시간 | 불필요 |
| B | MQL + fit 0.7 이상 | Slack 다이제스트 + 아웃리치 초안 | 24시간 | 필요 |
| C | PQL 임계치 돌파 | 제품 내 안내 + 담당자 Slack | 24시간 | 불필요 |
| D | 육성 | 뉴스레터 시퀀스 | 없음 | 불필요 |
| E | 실격 | 사유 기록만, 발송 금지 | 없음 | 불필요 |

여기서 SLA를 표에 넣는 이유는, 라우팅의 성과가 “정확한 분류”보다 <strong>첫 응답 시간</strong>으로 나타나기 때문입니다. Slack 알림이 쌓여 있는데 아무도 보지 않으면 파이프라인은 성공했고 영업은 실패한 상태입니다.

### CRM 업서트: 자연키, 순서, 그리고 한도

CRM 업서트에서 먼저 정할 것은 <strong>무엇을 키로 삼는가</strong>입니다. 이메일 하나로는 부족합니다. 같은 사람이 두 주소를 쓰고, 같은 회사가 표기를 바꿉니다. 실무에서는 다음 순서를 씁니다.

1. 외부 ID 매핑 테이블(`source`, `source_id`, `crm_object`, `crm_id`)에서 먼저 찾습니다.
2. 없으면 정규화 이메일로 연락처를 찾습니다.
3. 없으면 도메인으로 회사를 찾고, 회사가 없으면 만듭니다.
4. 연락처를 회사에 연결하고, 마지막에 활동 기록을 남깁니다.

순서를 지키지 않으면 고아 연락처가 쌓입니다. 그리고 <strong>회사 → 연락처 → 활동</strong> 순으로 써야 실패 지점을 좁힐 수 있습니다.

한도는 사전에 계산해야 합니다. HubSpot의 2026년 9월 문서 기준으로, 비공개 배포 앱은 Free·Starter에서 앱당 10초에 100건, 계정당 하루 250,000건이고, Professional은 10초에 190건·하루 625,000건, Enterprise는 10초에 190건·하루 1,000,000건입니다. 일일 한도는 계정 안의 모든 앱이 공유합니다. 그리고 CRM Search API는 계정당 <strong>초당 5건</strong>, 쿼리당 최대 10,000건이라는 훨씬 빡빡한 한도가 따로 있습니다.

Salesforce는 조직 단위로 24시간에 100,000건에 라이선스별 쿼터를 더한 만큼을 쓰고, 20초 이상 걸리는 동시 요청은 프로덕션 기준 25건으로 제한됩니다. 레코드가 2,000건을 넘으면 Bulk API 2.0이 권장되고, 배치 할당량은 24시간에 15,000건입니다.

이 숫자에서 나오는 설계 원칙은 세 가지입니다.

- <strong>조회를 루프로 돌리지 않습니다.</strong> 리드마다 “이미 있는지” 검색하면 Search API 한도에 먼저 걸립니다. 대신 배치 조회나 외부 매핑 테이블을 씁니다.
- <strong>쓰기는 배치로 묶습니다.</strong> 단건 업서트는 디버깅에는 좋지만 한도에는 최악입니다.
- <strong>429는 실패가 아니라 신호입니다.</strong> `Retry-After`를 읽고, 큐에 다시 넣고, 남은 한도를 지표로 노출합니다.

### Slack은 알림이 아니라 승인 인터페이스입니다

리드 알림을 리드마다 보내면 채널이 금방 죽습니다. Slack은 <strong>요약 + 버튼</strong>으로 씁니다.

- 10–30분 단위 다이제스트: 이번 구간의 A·B 구간 리드, 점수, 한 줄 근거
- 각 항목에 `승인`, `보류`, `실격` 버튼
- 버튼 클릭은 서명 검증된 콜백으로 받아 승인 이벤트로 기록
- 승인 이후에만 시퀀스 등록 또는 초안 발송

이 구조의 장점은 감사 추적입니다. “누가 언제 이 리드를 승인했는가”가 DB에 남으므로, 잘못된 아웃리치가 나갔을 때 책임 소재가 아니라 <strong>어느 규칙을 고쳐야 하는지</strong>를 알 수 있습니다.

### 아웃리치: 초안 생성과 발송을 분리합니다

LLM으로 개인화 초안을 만드는 것은 이제 어렵지 않습니다. 어려운 것은 <strong>발송하지 않는 것</strong>입니다. 초안은 파이프라인이 만들고, 발송은 ESP(또는 CRM 시퀀스)가 맡습니다. 그 사이에 승인 게이트와 억제 목록이 있어야 합니다.

억제 목록(suppression)은 반드시 단일 소스여야 합니다. 수신거부, 하드 바운스, 스팸 신고, 고객사 요청, 법적 차단이 각각 다른 테이블에 흩어져 있으면 반드시 하나를 놓칩니다. 발송 직전 조회가 아니라 <strong>발송 큐에 넣는 시점</strong>에 검사하고, 검사 결과를 발송 로그에 남깁니다.

### 멱등성, 재시도, DLQ: 외부 호출은 전부 outbox로

CRM·Slack·ESP 호출을 요청 처리 경로에서 직접 하면, 외부 API가 느려질 때 수신 웹훅까지 타임아웃됩니다. 트랜잭션 안에서 외부 호출을 하지 않는다는 원칙은 GTM 파이프라인에도 그대로 적용됩니다.

```sql
create table outbox (
  id           bigserial primary key,
  dedupe_key   text not null unique,        -- 예: 'hubspot:upsert:contact:<subject_id>'
  target       text not null,               -- 'hubspot' | 'salesforce' | 'slack' | 'esp'
  payload      jsonb not null,
  status       text not null default 'pending',
  attempts     int  not null default 0,
  next_at      timestamptz not null default now(),
  last_error   text
);

create index on outbox (status, next_at);
```

소비자는 `FOR UPDATE SKIP LOCKED`로 잡고, 성공하면 `done`, 실패하면 지수 백오프와 지터로 `next_at`을 밀어 줍니다. 8회를 넘기면 `dead`로 두고 DLQ로 봅니다. 재처리는 별도 CLI로 합니다.

```ts
async function drain(batchSize = 50) {
  const rows = await db.query(
    `select * from outbox
      where status = 'pending' and next_at <= now()
      order by next_at
      limit $1
      for update skip locked`,
    [batchSize]
  );

  for (const row of rows) {
    try {
      await deliver(row.target, row.payload);
      await db.query(`update outbox set status = 'done' where id = $1`, [row.id]);
    } catch (err) {
      const attempts = row.attempts + 1;
      const dead = attempts >= 8;
      const backoffMs = Math.min(2 ** attempts * 1000, 15 * 60 * 1000);
      const jitter = Math.random() * 0.3 * backoffMs;
      await db.query(
        `update outbox
            set attempts = $2,
                status = $3,
                next_at = now() + ($4 || ' milliseconds')::interval,
                last_error = $5
          where id = $1`,
        [row.id, attempts, dead ? "dead" : "pending", backoffMs + jitter, String(err)]
      );
    }
  }
}
```

`dedupe_key`가 `unique`라는 점이 핵심입니다. 같은 이벤트가 두 번 들어와도 같은 키의 작업이 두 번 생성되지 않고, `on conflict do nothing`으로 조용히 무시됩니다. 재시도는 몇 번을 해도 결과가 같아야 하므로, 업서트 API를 쓰거나 `Idempotency-Key` 헤더를 지원하는 API를 골라야 합니다.

### 자기 유발 루프

CRM 업데이트가 웹훅을 발생시키고, 그 웹훅이 다시 CRM 업데이트를 만드는 루프는 실제로 자주 발생합니다. 방지책은 <strong>변경의 출처를 기록하는 필드</strong>입니다. 파이프라인이 쓴 변경에는 `sync_source = 'gtm-pipeline'`을 남기고, 웹훅 핸들러는 이 값이 자기 자신이면 무시합니다. 여기에 더해 5분 안에 같은 레코드에 대한 이벤트가 3회 이상 오면 회로를 열고 알립니다.

## 6. 운영에서 실제로 터지는 것들

### 중복 리드와 병합

중복은 세 종류로 나옵니다.

| 유형 | 예 | 탐지 | 처리 |
| --- | --- | --- | --- |
| 동일인 다중 주소 | 회사 메일, 개인 메일 | 이름 + 회사 도메인 + 유사도 | 사람 확인 후 병합 |
| 표기 변형 | 도메인 대소문자, punycode, 서브도메인 | 정규화 규칙 | 자동 병합 가능 |
| 시스템 간 중복 | CRM과 마케팅 도구 양쪽에 존재 | 양쪽 조회 후 매핑 | 한쪽을 골든 레코드로 |

병합은 되돌리기 어려운 작업입니다. 자동 병합은 표기 변형에만 적용하고, 사람이 관련된 병합은 <strong>항상 확인을 거칩니다</strong>. 병합 전에 두 레코드의 스냅샷을 남기고, 병합 후에는 활동 기록이 어느 쪽으로 합쳐졌는지 기록합니다.

골든 레코드 규칙도 문서로 정해야 합니다. 예를 들어 “회사명은 최근 90일 내 갱신된 값, 직원 수는 보강 결과, 연락처 이메일은 본인이 입력한 값”처럼 필드별 우선순위를 정합니다. 규칙이 없으면 같은 리드가 조회할 때마다 다른 회사명으로 보입니다.

### 레이트 리밋과 백프레셔

외부 API 한도는 세 층으로 관리합니다.

1. <strong>토큰 버킷</strong>: 제공자별 초당·분당 처리량을 코드로 제한합니다.
2. <strong>우선순위 큐</strong>: A 구간 리드는 즉시, 육성 큐 보강은 야간 배치로 밀어냅니다. 한도가 모자랄 때 무엇을 먼저 처리할지가 정해져 있어야 합니다.
3. <strong>적체 지표</strong>: 큐 길이와 가장 오래된 작업의 나이를 알람으로 봅니다. 평균 처리 시간은 적체를 숨깁니다.

429를 만났을 때 재시도를 즉시 반복하면 한도가 회복되지 않습니다. `Retry-After`를 따르고, 그 사이 다른 제공자로 우회할 수 있는 작업은 우회합니다.

### 개인정보와 발송 규제

여기가 개발자가 가장 자주 놓치는 부분이고, 가장 비싼 부분입니다. 국가별로 요구가 다르므로 <strong>발송 국가를 데이터로 가지고 있어야</strong> 합니다.

| 항목 | 한국(정보통신망법) | EU·영국 | 미국(CAN-SPAM) |
| --- | --- | --- | --- |
| 사전 동의 | 원칙적으로 명시적 사전 동의 필요. 예외는 거래관계를 통해 직접 수집한 연락처로, 거래 종료 후 6개월 이내에 같은 종류의 재화·서비스 광고를 보내는 경우 | 국가별로 다름. 영국 PECR은 법인 가입자 이메일에 동의를 요구하지 않고, 개인·개인사업자는 동의 또는 소프트 옵트인이 필요. 독일은 §7 UWG상 사전 명시적 동의 필요 | 동의 불필요(opt-out 방식) |
| 표시 의무 | 전송자 명칭·연락처, 수신거부 또는 동의 철회 방법 | 발신자 신원 은폐 금지, 거부 경로 제공 | 광고 표시, 유효한 우편 주소, 거부 방법 |
| 거부 처리 | 의사 표시 시 즉시 효력 | 지체 없이 처리 | 10영업일 이내 |
| 야간 제한 | 21시부터 08시까지 별도 동의, 다만 전자우편은 시행령상 예외 | 해당 없음(국가별 상이) | 해당 없음 |
| 제재 | 3천만원 이하 과태료 | 국가별 과징금 | 위반 메시지당 과징금 |

국내 조항을 조금 더 풀어 보겠습니다. 정보통신망법 제50조는 ① 명시적 사전 동의, ② 수신거부·동의 철회 시 전송 금지, ③ 야간 별도 동의, ④ 표시 의무, ⑤ 수신거부 회피·방해나 연락처 자동 생성 같은 금지 행위, ⑥ 수신거부 비용 부담 금지, ⑦ 동의·거부 의사 표시에 대한 처리 결과 통지, ⑧ 정기적 동의 여부 확인을 규정합니다. KISA의 2025년 12월 안내서는 이 조항을 위반한 경우 3천만원 이하 과태료가 부과된다고 설명합니다.

실무적으로 중요한 해석이 두 가지 있습니다.

- <strong>수신자가 개인인지 법인인지로 갈라 적용하지 않습니다.</strong> 기업 도메인 주소라도 광고성 정보의 수신자에 해당할 수 있습니다. “B2B니까 괜찮다”는 통념은 국내법에서는 성립하지 않습니다.
- <strong>예외는 좁습니다.</strong> 거래관계 예외는 금전적 대가가 오간 실제 거래가 있어야 하고, 연락처를 직접 수집해야 하며, 거래 종료 후 6개월 이내·같은 종류의 재화라는 세 조건을 모두 만족해야 합니다. 무료 가입이나 단순 문의는 거래관계로 보기 어렵습니다.

그래서 국내 아웃바운드는 <strong>동의를 수집하는 인바운드 경로를 먼저 만드는 것</strong>이 정공법입니다. 뉴스레터, 자료 다운로드, 웨비나, 커뮤니티가 단순한 마케팅 채널이 아니라 <strong>법적 근거를 만드는 장치</strong>가 됩니다. 폼에는 “광고성 정보 수신 동의”를 별도 체크박스(기본값 해제)로 두고, 동의 문구 버전과 시각, 경로를 함께 저장합니다.

```json
{
  "subject_id": "sub_7f3a",
  "channel": "email",
  "purpose": "marketing",
  "basis": "opt_in",
  "policy_version": "kr-2026-11-01",
  "captured_at": "2026-12-17T09:12:44+09:00",
  "capture_source": "form:/demo-request",
  "evidence": { "checkbox_label_hash": "b41c…", "form_submission_id": "fs_8812" }
}
```

이 기록이 없으면 나중에 동의를 입증할 수 없고, 있으면 수신거부 처리도 간단해집니다. 수신거부는 <strong>즉시</strong> 억제 목록에 반영하고, 처리 결과를 알려야 합니다(제50조⑦). 이 “즉시”는 미국의 10영업일, Gmail이 요구하는 48시간보다 엄격합니다. 가장 엄격한 기준에 맞춰 두면 나머지 국가도 자동으로 만족합니다.

삭제 요청도 파이프라인 기능이어야 합니다. 삭제 대상이 되면 원본 이벤트에서 개인 식별자를 지우고, 파생 레코드·CRM·ESP·백업까지 전파해야 합니다. 이때 “어디에 복제되어 있는가”를 모르면 삭제를 완료할 수 없으므로, <strong>개인정보가 복제되는 지점을 목록으로 관리</strong>하는 것이 먼저입니다.

### 발송 평판

규정을 지켜도 받은편지함에 도달하지 못하면 끝입니다. Gmail의 발송자 지침은 2024년 2월부터 모든 발송자에게 SPF 또는 DKIM을, 하루 5,000건 이상 발송자에게 SPF·DKIM·DMARC를 요구합니다. 마케팅·구독 메시지에는 원클릭 수신거부(RFC 8058)를 요구하고, 거부 요청은 48시간 안에 처리하도록 권고합니다. 스팸 신고율은 0.1% 아래를 유지하고 0.3%에 닿지 않게 하라고 안내하며, 2025년 11월부터는 미준수 트래픽에 대한 단속을 강화한다고 밝히고 있습니다.

코드로 관리할 것은 다음 네 가지입니다.

- <strong>도메인 분리</strong>: 마케팅 메일과 트랜잭션 메일을 다른 서브도메인으로 보냅니다. 마케팅 도메인의 평판이 나빠져도 비밀번호 재설정 메일은 도달해야 합니다.
- <strong>정렬 확인</strong>: DMARC 정렬은 From 도메인과 SPF 또는 DKIM 도메인이 일치해야 통과합니다. ESP를 바꿀 때 가장 먼저 깨지는 부분입니다.
- <strong>억제 자동화</strong>: 하드 바운스는 즉시, 연속 소프트 바운스는 3회 후, 스팸 신고는 영구 차단합니다. 사람이 손으로 지우는 목록은 반드시 늙습니다.
- <strong>발송량 곡선</strong>: 새 도메인은 하루 수십 건에서 시작해 2–3주에 걸쳐 올립니다. 이 곡선을 코드로 강제하면 담당자가 바뀌어도 사고가 나지 않습니다.

### 관측성: 파이프라인 자체의 지표

리드 수와 전환율만 보면 파이프라인이 아픈 것을 알 수 없습니다. 다음 지표를 대시보드에 둡니다.

| 지표 | 왜 보는가 | 나빠졌을 때 먼저 볼 곳 |
| --- | --- | --- |
| 수신→라우팅 p95 지연 | 첫 응답 시간 SLA의 상한 | 큐 적체, 보강 타임아웃 |
| 보강 성공률(필드별) | 커버리지 하락 감지 | 벤더 장애, 임계값 변경 |
| 리드당 보강 비용 | 워터폴 순서의 효과 | 상위 제공자 실패율 |
| 429 비율(제공자별) | 한도 근접 | 동시성, 배치 크기 |
| 사람 검토 비율 | 규칙이 얼마나 판단을 못 하는가 | 경계 구간 비율, 프롬프트 |
| 라우팅 오류율 | 실격 사유 오분류 | 하드 게이트 규칙 |
| 바운스·신고·수신거부율 | 발송 평판 | 리스트 품질, 동의 증적 |
| DLQ 건수와 나이 | 조용한 실패 | 외부 API 변경, 스키마 불일치 |

특히 마지막 줄이 중요합니다. DLQ는 대개 아무도 보지 않아서 쌓입니다. 나이가 24시간을 넘으면 알람이 울리게 하고, 주 1회 DLQ를 읽는 시간을 정해 두는 편이 좋습니다.

## 7. 1인 개발자를 위한 2주 구현 순서

입문편의 4단계(가설, 수동 판매, 측정, 반복 자동화)를 이미 지났다는 전제에서, 자동화는 다음 순서로 만듭니다. 도구를 고르는 일보다 <strong>테이블 세 개를 먼저 만드는 일</strong>이 빠릅니다.

<strong>1주차: 뼈대</strong>

1. `event_log`(append-only, `event_id` unique), `subject`(정규화된 사람·회사), `outbox` 세 테이블을 만듭니다.
2. 수신 엔드포인트 하나를 만들고 서명 검증과 `202` 응답을 붙입니다. 폼 하나, 제품 이벤트 하나를 연결합니다.
3. 정규화 함수와 무료 메일 도메인 목록을 작성하고, 과거 리드를 전부 통과시켜 중복률을 측정합니다.
4. 억제 목록 테이블을 만듭니다. 이 시점에는 발송 기능이 없어도 됩니다.

<strong>2주차: 판단과 실행</strong>

1. 보강은 한 필드(회사 규모)만, 제공자 두 개로 시작합니다. 캐시와 실패 기록을 먼저 붙입니다.
2. 규칙 기반 점수와 하드 게이트를 만들고, 최근 90일 리드에 소급 적용해 분포를 봅니다.
3. Slack 다이제스트와 승인 버튼을 붙입니다. CRM 업서트는 승인 이후에만 실행합니다.
4. 아웃리치 초안은 만들되 발송은 수동으로 유지합니다. 10건을 보내 보고 문장을 고친 뒤 자동화합니다.
5. 지표 8개 중 3개(지연, 보강 성공률, 사람 검토 비율)만 먼저 대시보드에 올립니다.

이 순서에서 LLM은 2주차 후반, 경계 구간에만 등장합니다. 처음부터 분류기를 붙이면 판단 근거가 없어서 “모델이 그렇다더라”가 되고, 그 상태에서는 규칙도 데이터도 개선되지 않습니다.

## 마무리: 자동화의 목적은 더 많이 보내는 것이 아닙니다

GTM 엔지니어링을 하다 보면 지표가 “얼마나 많이 처리했는가”로 흐르기 쉽습니다. 보강한 리드 수, 보낸 메일 수, 만든 시퀀스 수. 그러나 이 파이프라인의 실제 목적은 반대입니다. <strong>영업이 볼 리드를 줄이면서 계약 전환을 유지하는 것</strong>, 그리고 <strong>보내지 말아야 할 사람에게 보내지 않는 것</strong>입니다.

그래서 이 글의 설계는 대부분 “덜 하는” 장치입니다. 하드 게이트로 LLM 호출을 줄이고, 워터폴로 비용을 줄이고, 승인 게이트로 잘못된 발송을 줄이고, 억제 목록으로 신고를 줄입니다. 남는 것은 사람이 판단해야 할 경계 사례와, 이미 준비된 소수의 리드입니다.

기술적으로 남는 교훈은 하나입니다. <strong>원본 이벤트를 남기고, 모든 외부 호출을 outbox로 분리하고, 모든 판단에 근거와 버전을 붙이면</strong> 나머지(벤더 교체, 규칙 조정, 모델 변경)는 다시 계산할 수 있는 문제가 됩니다. 반대로 이 세 가지가 없으면, 어떤 도구를 쓰더라도 6개월 뒤에는 손댈 수 없는 블랙박스가 됩니다.

## 참고 자료

- Clay, <em>Waterfalls</em> 및 <em>A practical guide to Waterfall Enrichment</em> (2026-12-07), <em>Do unsuccessful searches consume Data Credits?</em> FAQ — 순차 호출, 첫 유효 결과에서 중단, 값이 나온 조회만 과금, 지역별 커버리지 차이(벤더 설명)
- HubSpot, <em>API usage guidelines and limits</em> (2026-09-04 개정) — 비공개 앱 10초·일일 한도, 플랜별 수치, 429 처리
- HubSpot, <em>CRM Search API</em> (2026-11-16 개정) — 계정당 초당 5건, 페이지 200건, 쿼리당 10,000건 상한
- HubSpot, <em>Validating requests</em> — `X-HubSpot-Signature-v3` 서명 범위와 5분 타임스탬프 규칙
- Salesforce, <em>API Request Limits and Allocations</em>, <em>Bulk API and Bulk API 2.0 Limits</em> — 24시간 호출 할당량, 동시 장기 요청 25건, 2,000건 이상 Bulk 권장
- Google, <em>Email sender guidelines</em> 및 <em>Email sender guidelines FAQ</em> — 5,000건 기준, SPF·DKIM·DMARC, 원클릭 수신거부(RFC 8058), 48시간 처리, 스팸률 0.1%·0.3%, 2025년 11월 단속 강화
- 정보통신망 이용촉진 및 정보보호 등에 관한 법률 제50조(시행 2025-06-04) 및 시행령 제61조 — 사전 동의, 거래관계 예외와 6개월, 야간 전자우편 예외, 표시·수신거부·통지 의무
- KISA, <em>불법스팸 방지를 위한 정보통신망법 안내서</em> 제6차 개정판(2025-12, KISA-GD-2025-0037) — 조항별 해석과 과태료
- ICO, <em>Business-to-business marketing</em>·<em>PECR electronic mail marketing</em> — 영국 법인 가입자 예외와 개인사업자 구분
- 독일 UWG §7, 프랑스 CNIL <em>La prospection commerciale par courrier électronique</em> — 사전 동의 원칙과 직업 관련 제안의 정당한 이익 근거
- FTC, <em>CAN-SPAM Act: Requirements for Commercial Emailers</em> — 10영업일 처리, 광고 표시, 유효한 우편 주소
