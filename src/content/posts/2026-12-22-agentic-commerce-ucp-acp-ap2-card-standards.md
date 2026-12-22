---
title: "[A2A와 2027 에이전트 전환 3/5] AI가 대신 주문하고 결제한다: UCP·ACP·AP2·카드사 표준 총정리"
description: "2026년 12월 기준 Google UCP, OpenAI·Stripe ACP, FIDO Alliance AP2, Visa TAP, Mastercard Agent Pay, x402가 에이전트 커머스·결제에서 각각 어느 층을 맡는지, 실제 결제 흐름과 분쟁 증빙은 어떻게 설계하는지 정리합니다."
pubDate: 2026-12-22T19:26:00+09:00
tags: ["AI", "Agent", "A2A", "Commerce", "Payment", "Security"]
draft: false
---

1부에서 A2A의 작업 위임 구조를, 2부에서 기업이 갖춰야 할 다섯 제어면을 봤습니다. 이번에는 그 에이전트가 장바구니를 채우고 결제까지 넘볼 때 이야기입니다. 솔직히 이쪽 표준 이름만 봐도 머리가 아픕니다. UCP, ACP, AP2, TAP, Agent Pay, x402 — 여섯 개인데 다 같은 일을 하는 게 아니거든요.

## 핵심 요약(TL;DR)

- <strong>2026년 12월 22일 기준, AI가 상품을 찾고 장바구니까지 채우는 건 이미 되지만 “사람이 누른 최종 결제”는 아직 기본값입니다.</strong> UCP 체크아웃은 신뢰 UI에서 사람이 마무리하는 걸 전제로 하고, 국내 카드사들은 실거래 검증 단계입니다.
- <strong>표준들은 경쟁이 아니라 층이 다릅니다.</strong> UCP·ACP는 쇼핑·체크아웃, AP2(FIDO 이관)는 위임 증빙, Visa·Mastercard는 카드망 에이전트 신원·토큰, x402는 API 단건 결제입니다.
- <strong>사고가 나면 여전히 기존 카드 차지백 절차로 갑니다.</strong> 에이전트 전용 사유 코드는 아직 없고, 증명의 무게는 “사용자가 무엇을 승인했나”라는 Mandate와 해시 체인으로 옮겨가는 중입니다.

<figure>
  <img src="/on-tech-blog/images/a2a-2027/04-agentic-commerce-standards-matrix.png" alt="에이전트 커머스·결제 표준 위치 비교 매트릭스" width="1600" height="900" loading="lazy" decoding="async" />
  <figcaption>탐색–장바구니–승인·서명–결제·정산–분쟁·증빙 5단계로 나눠 본 6개 표준의 위치. 경쟁 관계가 아니라 서로 다른 층을 맡는다. (2026-12-22 공개 문서 기준 직접 제작)</figcaption>
</figure>

## 1. 지금 AI가 대신 결제하는 건 어디까지 되나요?

<strong>탐색·장바구니·결제 직전까지는 에이전트가 하고, 최종 승인은 아직 사람이 누르는 경우가 대부분입니다.</strong> 해외에서는 ChatGPT 안에서 상품을 고르고 바로 결제하는 흐름이 돌고, 국내는 카드사·결제대행사들이 기술 검증을 막 마친 단계입니다.

UCP 체크아웃은 에이전트가 세션을 채우되 마지막 완료는 사람이 보는 신뢰 UI에서 하라고 명시하고, AP2 위임 확장을 붙였을 때만 자율 완료가 열립니다. ACP는 2025년 9월 ChatGPT 즉석 결제로 먼저 상륙했습니다. 국내는 보도 기준으로 신한카드가 3월 마스터카드와 AI 이동수단 예약·결제를 실거래로 검증했고(사용자 한 차례 승인), NHN KCP는 11월 18일 AP2와 x402 연계 결제·스테이블코인 정산을 검증했습니다. 12월 1일에는 금융결제원과 카드사 6곳·은행 8곳·네이버파이낸셜·카카오페이 등 17개 기관이 K-에이전트 프로토콜 공동 개발 협약을 맺었습니다.

## 2. UCP·ACP·AP2·카드사 표준은 각각 어느 층을 맡나요?

<strong>“무엇을 사고 어떻게 주문하나”(UCP·ACP), “사람이 정말 이걸 승인했나”(AP2·Verifiable Intent), “카드망이 이 에이전트를 믿고 돈을 태우나”(Visa·Mastercard)가 서로 다른 층입니다.</strong> x402는 카드망을 거치지 않는 API 단건 결제 쪽에 따로 서 있습니다.

**UCP**는 구글·쇼피파이 영구 멤버에 스트라이프가 2026년 4월 합류한 거버넌스 위원회를 둡니다. `/.well-known/ucp` 프로필로 `dev.ucp.shopping.checkout` 같은 역도메인 capability를 협상하고, 2026년에만 네 차례 릴리스하며 3D Secure·분할 결제·음식·숙박·B2B로 넓혔습니다.

**ACP**는 OpenAI·스트라이프가 유지하는 Apache 2.0 명세로 아직 베타, 최신 버전은 2026년 4월 17일입니다. 체크아웃 세션 상태가 11개로 늘었고, 위임 결제 엔드포인트가 카드 대신 범위가 제한된 토큰을 발급합니다.

**AP2**는 커머스 프로토콜이 아니라 그 안에 끼워 넣는 보안 기능입니다. 공개본은 v0.2, 2026년 4월 구글이 FIDO 얼라이언스에 기증했고 마스터카드의 Verifiable Intent도 함께 넘어왔습니다. FIDO 결제 기술작업반은 통합 초안을 2026년 말 리뷰용으로, 정식본은 2027년 중반을 목표로 합니다. 아직 FIDO 명세로 발행된 건 아닙니다.

**Visa·Mastercard**는 카드망 쪽입니다. Visa는 2025년 4월 Intelligent Commerce와 그해 10월 TAP, Mastercard는 2025년 4월 Agent Pay(미국 전체 오픈, 2026년 초 글로벌 예고)와 2026년 3월 Verifiable Intent 오픈소스를 냈습니다.

| 표준 (운영 주체) | 맡는 층과 핵심 구성 | 2026-12-22 현재 상태 |
| --- | --- | --- |
| UCP (Google·Shopify·Stripe) | 쇼핑·체크아웃 — 역도메인 capability, `/.well-known/ucp`, payment handlers, 3DS2 | v2026-08-25, 음식·숙박·B2B 확장 |
| ACP (OpenAI·Stripe) | 대화형 체크아웃 — `/checkout_sessions`(상태 11개), delegate_payment Allowance | Beta, 최신 2026-04-17 |
| AP2 (FIDO Alliance) | 승인·위임 증빙 — Checkout·Payment Mandate(open/closed), Receipt | v0.2, VI와 통합 초안 2026 말 목표 |
| Visa TAP·Intelligent Commerce | 에이전트 신원·카드망 결제 — HTTP 메시지 서명(RFC 9421), Agentic Token | TAP 2025-10, 규칙 §4.1.23 |
| Mastercard Agent Pay·VI | 에이전트 토큰·의도 증빙 — Agentic Token, Web Bot Auth, SD-JWT 기반 VI | 미국 전체 오픈(2025), 글로벌 2026 초 |
| x402 (x402 Foundation) | API·콘텐츠 단건 결제 — 402 + PAYMENT-REQUIRED·SIGNATURE·RESPONSE, Facilitator | v2, 2026-04 리눅스 재단 이관 |



## 3. 사람이 안 눌렀는데 어떻게 “이 결제는 내 의도”라고 증명하나요?

<strong>AP2는 “주문(Checkout JWT)의 해시”와 “결제(금액·수취인·수단)”를 사용자 키로 서명한 Mandate로 묶고, 받은 영수증(Receipt)까지 해시 사슬로 남깁니다.</strong> 사람이 누르지 않은 결제도 이 사슬이 open 제약을 충족하면 “위임된 승인”으로 성립합니다.

역할은 다섯입니다. 쇼핑 에이전트, 자격증명 제공자, 판매자, 결제 처리사, 사용자 동의를 받는 신뢰 표면입니다. 신뢰 표면은 LLM이 아니라 결정적 코드여야 한다고 명시합니다 — 마지막 화면과 서명은 사람이 신뢰하는 쪽에서 하라는 뜻이죠.

Direct 모드에서는 사람이 최종 주문을 보고 서명한 닫힌 Mandate를 씁니다. Autonomous 모드에서는 허용 판매자·상품·예산·만료를 담은 open Mandate에 사용자가 서명하면, 에이전트가 그 안에서 closed Mandate를 만들고 검증자가 제약 충족을 대조합니다. Verifiable Intent는 이를 SD-JWT 선택적 공개(Immediate 2층, Autonomous 3층)로 구체화했는데, 판매자가 지시문 일부만 받으니 분쟁 때 쥘 원문이 줄어든다는 뜻이기도 합니다.

<figure>
  <img src="/on-tech-blog/images/a2a-2027/05-agentic-payment-mandate-flow.png" alt="의도에서 장바구니, 서명 승인, 결제 실행, 분쟁 증빙까지 이어지는 흐름도" width="1600" height="900" loading="lazy" decoding="async" />
  <figcaption>의도(Intent) → 장바구니(Cart) → 서명 승인(Mandate) → 결제 실행·정산 → 분쟁 증빙 흐름과 해시 체인. (AP2 v0.2·Verifiable Intent·ACP Allowance 기준 직접 제작)</figcaption>
</figure>

보안 쪽에서 제일 먼저 묻는 건 “이 서명이 정말 이 주문에 대한 것인가?”입니다. 승인만 떼어 다른 장바구니에 붙이지 못하도록, AP2는 주문 JWT를 비결정적 서명(예: ECDSA)으로 받아 해시를 Mandate에 박으라고 요구합니다.

```python
import hashlib, hmac, json, time

def digest(obj) -> str:
    return hashlib.sha256(json.dumps(obj, sort_keys=True, separators=(",", ":")).encode()).hexdigest()

def mac(key: bytes, obj) -> str:  # 예제용 — 실제는 SD-JWT+KB·JWS 서명
    return hmac.new(key, digest(obj).encode(), hashlib.sha256).hexdigest()

class MandateVerifier:
    def __init__(self, user_key: bytes):
        self.key, self.used = user_key, set()

    def verify(self, open_m, closed, checkout, now=None) -> str:
        now = time.time() if now is None else now
        body = {k: v for k, v in open_m.items() if k != "sig"}
        if not hmac.compare_digest(open_m["sig"], mac(self.key, body)):
            raise ValueError("사용자 서명 불일치")
        if now >= open_m["expires_at"] or open_m["nonce"] in self.used:
            raise ValueError("만료되었거나 재전송된 위임")
        if closed["checkout_hash"] != digest(checkout):
            raise ValueError("승인한 주문과 제출된 주문이 다르다")
        if closed["merchant_id"] not in open_m["allowed_merchants"]:
            raise ValueError("허용되지 않은 판매자")
        if closed["amount"] > open_m["max_amount"]:
            raise ValueError("예산 초과")
        if {i["sku"] for i in closed["items"]} - set(open_m["allowed_skus"]):
            raise ValueError("허용되지 않은 상품")
        self.used.add(open_m["nonce"])
        return "OK"
```

## 4. 판매자는 결제를 어떻게 받나요? — Allowance와 네트워크 토큰

<strong>에이전트는 카드 번호를 들고 오지 않습니다. 결제사가 “이 판매자·이 체크아웃·이 금액·이 시각까지”로 범위를 박은 토큰을 발급하고, 판매자는 그 토큰을 기존 결제 흐름에서 청구합니다.</strong>

ACP의 위임 결제는 Allowance(허용량)를 6개 값으로 고정합니다. 한 번만(`one_time`), 최소 단위 금액 `max_amount`, 통화, 체크아웃 세션 ID, 판매자 ID, 만료 시각이고 만료되면 반드시 무효가 돼야 합니다. 스트라이프의 Shared Payment Token이 대표 구현이며 현재 미국·캐나다와 일부 유럽에서만 제공됩니다. 함정은 토큰 한도가 에이전트가 본 화면의 총액과 같다는 점입니다. 완료 처리에서 세금·배송비를 다시 계산해 1원이라도 올라가면 거절되니, `ready_for_payment` 시점에 총액을 고정하고 값이 바뀌면 새 승인을 받아야 합니다.

카드망 쪽 구현은 더 조용합니다. 마스터카드 Agent Pay의 Agentic Token은 표준 카드 필드에 들어가 가맹점 결제 코드가 거의 바뀌지 않고, 대신 기존에 저장된 카드는 쓸 수 없습니다. Visa는 TAP로 요청 헤더에서 에이전트 신원을 먼저 확인합니다. 서명 대상은 호스트와 경로, 시간 창은 최대 8분, 논스로 재전송을 막고 브라우징인지 결제인지에 따라 태그를 구분합니다.

인증도 손봐야 합니다. 에이전트는 3D Secure 챌린지를 통과하기 어려워서, 마스터카드 가맹점 가이드는 에이전트 거래가 확인되면 3DS를 건너뛰거나 미인증 응답을 예상하라고 안내합니다. ACP에는 `authentication_required`와 `requires_3ds`가 따로 있습니다. 편하지만 부인 거래 때 그 방어선은 없는 셈이죠.

```json
{
  "checkout_session": {
    "id": "cs_01HV3P3ABC123",
    "status": "ready_for_payment",
    "currency": "usd",
    "totals": { "subtotal": 10900, "shipping": 900, "tax": 990, "total": 12790 }
  },
  "delegate_payment": {
    "allowance": {
      "reason": "one_time",
      "max_amount": 12790,
      "currency": "usd",
      "checkout_session_id": "cs_01HV3P3ABC123",
      "merchant_id": "shop-a",
      "expires_at": "2026-12-22T10:45:00Z"
    }
  },
  "complete_payment_data": {
    "instrument": { "credential": { "type": "spt", "token": "spt_01J..." } }
  }
}
```

x402는 다릅니다. 서버가 402와 `PAYMENT-REQUIRED`로 가격·자산·수취 주소를 알려주면 클라이언트가 `PAYMENT-SIGNATURE`로 재요청하고, 서버가 검증·정산해 `PAYMENT-RESPONSE`를 돌려줍니다. 정액(`exact`)·사용한 만큼(`upto`)·모아서 정산(`batch-settlement`)이 있고 차지백 개념은 없습니다. 유료 API·데이터를 조금씩 사는 용도에는 맞고 일반 상품 주문에는 맞지 않습니다.

## 5. 결제 사고가 났을 때 누가 책임지고, 무엇을 남겨야 하나요?

<strong>지금은 카드망이 에이전트 전용 분쟁 코드를 만들지 않았습니다. 분쟁은 기존 카드 부재 거래 사유 코드로 처리되고, 기본 부담은 여전히 판매자 쪽에 있습니다.</strong>

Visa 규칙(2026년 10월판)은 “에이전틱 결제 제공자”가 한 행동에 대해 카드 소유자가 자기가 거래한 것처럼 책임진다고 명시합니다. “내 에이전트가 실수로 샀다”는 불만은 차지백 사유가 아니라 제공자와 풀 문제로 두겠다는 그림이죠. 다만 분쟁 조건 표에 자동 연결되지는 않아 판매자가 답변서에서 직접 주장해야 합니다. 대신 2026년 10월 24일부터 처리되는 분쟁은 Compelling Evidence 3.0의 로그인 ID 항목에 에이전트 제공자 로그인 ID를 쓸 수 있습니다. 마스터카드 가맹점 가이드도 “일반 부정 탐지·차지백 권리·분쟁 절차가 에이전트 거래에도 그대로 적용된다”고 적습니다. 그런데 위임 기록은 대부분 에이전트와 발급사·네트워크에 있고, Visa 규칙도 동의 기록을 요청 시 카드 소유자나 발급사에 내주라고 하지 판매자에게 주라고 하지 않습니다.

판매자가 지금 할 수 있는 최선은 두 가지입니다. ① 에이전트가 전달한 이름·청구지·배송지·이메일, 세션 상태 전이, 승인 결과, 3DS 실행 여부를 빠짐없이 남긴다. Visa는 주문 확인을 처리일부터 최소 120일 제공하라고 요구합니다. ② 서명 요청 헤더와 논스를 버리지 않고 주문에 붙여 둔다 — CDN에서 검증하고 통과시키기만 하면 기록은 남지 않습니다.

| 결제 유형 | 적용 규칙·근거 | 지금 기본 책임 | 판매자가 남길 증빙 |
| --- | --- | --- | --- |
| UCP 기본 체크아웃(사람 승인) | 기존 카드 부재 거래 사유 코드 | 기존과 동일 | 세션 상태, `continue_url` 인계, 주문 확인 |
| ACP + SPT/Allowance | ACP 세션·Allowance, 카드망 기존 코드 | 판매자 기본, 3DS 생략 시 약함 | 토큰 한도·만료·판매자 ID 일치, 인증 오류 |
| AP2 Direct (사람 서명) | AP2 Mandate + 기존 코드 | 카드망 규칙 그대로 | Checkout JWT, Mandate 해시, Receipt |
| AP2 Autonomous·VI | open 제약 + closed 해시 체인 | 카드 소유자 책임 주장 근거, 전용 코드 없음 | 의도 증빙(선택적 공개), 에이전트 로그인 ID |
| Visa TAP + 에이전틱 결제 제공자 | Visa 규칙 §4.1.23, CE 3.0 | 판매자 기본, CE 3.0으로 반박 가능 | 서명 헤더 원문·논스·keyid, 주문 확인 120일 |
| Mastercard Agent Pay·Agentic Token | 기존 분쟁 절차 | 판매자 기본 | Web Bot Auth 서명, 받은 의도 기록, 거래 데이터 |
| x402 (스테이블코인) | 카드망 밖 | 차지백 없음, 환불은 서비스 정책 | `PAYMENT-RESPONSE` 정산 영수증, 자원·금액, 거래 해시 |

TAP 서명 헤더 검사는 판매자 서버 쪽에서 이렇게 걸러냅니다. 서명값은 공개키로 따로 확인해야 하고, 통과한 요청만 주문에 묶어야 의미가 있습니다.

```python
import re

def check_tap(headers: dict, seen: dict, now: float) -> dict:
    covered_part, *parts = headers.get("Signature-Input", "").split(";")
    covered = set(re.findall(r'"(@?[a-z]+)"', covered_part))
    p = {k.strip(): v.strip().strip('"') for k, _, v in (x.partition("=") for x in parts)}
    if {"@authority", "@path", "created", "expires", "keyid", "alg", "nonce", "tag"} - (covered | set(p)):
        raise PermissionError("서명 필수 항목 누락")
    if p["tag"] not in ("agent-browser-auth", "agent-payer-auth"):
        raise PermissionError("허용되지 않은 태그")
    created, expires = int(p["created"]), int(p["expires"])
    if not (created <= now < expires) or expires - created > 480:
        raise PermissionError("유효 시간 창 밖(최대 8분)")
    if seen.get(p["nonce"], 0) >= now - 480:
        raise PermissionError("재전송된 논스")
    seen[p["nonce"]] = now          # 8분 지난 논스는 주기적으로 청소
    return {"tag": p["tag"], "keyid": p["keyid"]}
```

## 6. 한국 가맹점과 PG는 지금 무엇을 할 수 있나요?

<strong>국내에는 아직 AI 에이전트 결제 전용 인증·책임 기준이 없습니다. 가맹점이 새 표준을 직접 붙이기보다, 쓰는 PG와 카드사가 어느 프로그램에 들어가 있는지 확인하는 게 먼저입니다.</strong> 해외 표준은 대부분 카드망 프로그램 가입과 PSP 지원을 전제로 합니다.

여신금융협회는 카드사·전문가 태스크포스를 2027년 초 출범 목표로 위임 확인·결제 인증·거래 기록·분쟁 대응 가이드를 준비 중이고, 금융보안원은 2026년 10월 AI 에이전트 보안 평가 기준 17개 항목을 냈습니다. 신한카드는 마스터카드와, KB국민카드는 에스와이폴라리스와, BC카드는 피클과 검증·협약을 진행했고, 현대카드는 JP모건 키넥시스와 기업 간 AI 송금을 모의 검증했습니다. 비자 에이전틱 레디에는 KB국민·삼성·신한·카카오뱅크·하나·현대카드가 참여했고 롯데카드도 합류를 예고했습니다.

판매자 체크리스트는 다섯 줄입니다. ① 서명 요청 헤더를 검증하고 로그로 남긴다. ② 3DS를 건너뛸지, 인증 실패를 어떻게 표시할지 정한다. ③ 완료 전 총액을 고정하고 전달받은 이름·주소·이메일을 주문에 붙인다. ④ 주문 확인과 세션 기록을 120일 이상 보관한다. ⑤ 전용 사유 코드는 아직 없다는 전제로 기존 부인 거래 대응 절차를 유지한다.

## 자주 묻는 질문(FAQ)

### Q1. UCP와 ACP, 하나만 고르면 되나요?

아니요. 둘 다 쇼핑·체크아웃 계층이지만 접점이 다릅니다. UCP는 구글·쇼피파이 계열 상점과 에이전트 플랫폼을 잇고, ACP는 오픈AI의 대화형 결제에서 출발했습니다. 비자도 2026년 4월 TAP·ACP·UCP를 함께 받는 통합 솔루션을 냈습니다. 채널이 어느 표준을 요구하는지 보고 결제는 PG에 맡기는 쪽이 현실적입니다.

### Q2. AP2 Mandate가 있으면 분쟁에서 자동으로 이기나요?

아니요. Mandate와 Receipt는 증빙이지 판결문이 아닙니다. 카드망 분쟁 조건 표는 아직 에이전트 거래를 따로 다루지 않아 판매자는 기존 사유 코드로 답변해야 합니다. 다만 체크아웃 해시와 결제 Mandate가 맞물려 있으면 “사용자가 이 주문을 승인했다”는 주장에 강한 자료가 됩니다. 판매자가 Mandate 원문을 못 받는 구조라면 쓸 수 있는 조각부터 확인하세요.

### Q3. 에이전트가 3D Secure를 못 하면 판매자만 손해인가요?

기본 부담은 판매자 쪽에 남습니다. 3DS를 건너뛰면 부인 거래에서 쓸 면책 근거가 사라지기 때문입니다. 3DS 생략 여부를 로그에 남기고, 네트워크 토큰이 어떤 인증 정보를 싣고 오는지 결제 처리사에 확인해 두세요.

### Q4. x402는 카드 결제를 대체하나요?

아니요. x402는 계정과 카드 없이 API나 콘텐츠 한 건을 몇 센트 단위로 결제하는 데 맞춰져 있고 차지백·분쟁 프레임이 없습니다. 데이터 조회·도구 호출 비용은 x402, 일반 상품 주문은 카드망 표준으로 나뉠 가능성이 큽니다.

## 정리

표준 지도는 다섯 층입니다. 쇼핑·체크아웃은 UCP·ACP, 위임 증빙은 AP2·Verifiable Intent, 에이전트 신원과 토큰은 Visa TAP·Mastercard Agent Pay, 단건 API 결제는 x402가 맡고, 분쟁은 아직 기존 카드망 규칙이 받치고 있습니다. “이 결제가 누구의 승인인가”를 해시로 묶고, “토큰 범위와 만료를 누가 강제하는가”를 확인하는 게 가장 중요합니다.

앞선 편은 [A2A v1.0 핵심 구조와 MCP와의 차이](https://jw0201.github.io/on-tech-blog/posts/2026-12-22-a2a-v1-architecture-vs-mcp/)와 [A2A만으로는 부족하다: 기업이 갖춰야 할 5가지 인프라·보안](https://jw0201.github.io/on-tech-blog/posts/2026-12-22-a2a-enterprise-agent-infrastructure-security/)에 있습니다.

### 다음 편 예고 — 4/5

**SEO·AEO·GEO 다음 단계: 에이전트가 찾고 호출하는 브랜드가 되는 법**

### 참고한 자료

- UCP https://ucp.dev/latest/specification/overview/
- ACP https://www.agenticcommerce.dev/ · https://github.com/agentic-commerce-protocol/agentic-commerce-protocol
- AP2 https://ap2-protocol.org/ap2/specification/ · https://fidoalliance.org/fido-alliance-to-develop-standards-for-trusted-ai-agent-interactions/
- Verifiable Intent https://verifiableintent.dev/spec/constraints/
- Visa https://developer.visa.com/docs/trusted-agent-protocol/trusted-agent-protocol-specifications · https://sa.visamiddleeast.com/content/dam/VCOM/download/about-visa/visa-rules-public.pdf
- Mastercard https://www.mastercard.com/us/en/business/artificial-intelligence/mastercard-agent-pay.html
- x402 https://github.com/coinbase/x402/blob/main/specs/x402-specification-v2.md · https://x402.org/x402-v2-launch/
- 국내 보도 https://www.yna.co.kr/view/AKR20261219056900002 · https://www.etnews.com/20261023000282
