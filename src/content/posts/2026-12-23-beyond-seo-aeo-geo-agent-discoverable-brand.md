---
title: "[A2A와 2027 에이전트 전환 4/5] SEO·AEO·GEO 다음 단계: 에이전트가 찾고 호출하는 브랜드가 되는 법"
description: "사람이 검색하고 AI가 요약하는 단계를 넘어, 이제는 에이전트가 직접 찾고 호출하는 구조(Agent Card·MCP·구조화 카탈로그·신뢰 신호)를 갖춰야 하는 이유와 실무 체크리스트를 정리합니다."
pubDate: 2026-12-23T06:23:00+09:00
tags: ["AI", "Agent", "A2A", "SEO", "AEO", "GEO", "MCP"]
draft: false
---

1부에서 A2A의 위임 구조를, 2부에서 기업이 갖춰야 할 다섯 제어면을, 3부에서 에이전트 결제 표준을 봤습니다.

그런데 그 모든 이야기에는 전제가 하나 있습니다. 에이전트가 우리 회사를 후보에 올려야 한다는 것이거든요.

이번 글은 그 전제를 다룹니다.

사람이 검색하는 SEO, AI가 요약·인용하는 AEO·GEO, 이제 '에이전트가 직접 찾고 호출하는' 단계까지입니다. 키워드 상위 노출만 떠올리면 대부분 빗나갑니다. 여기서는 스키마, API, 오류 계약, 신뢰가 판을 가르니까요.

## 핵심 요약(TL;DR)

- <strong>입구가 검색 결과 페이지에서 도구 호출로 옮겨가고 있습니다.</strong> 2026년 Cloudflare 네트워크 HTML 요청의 60%가 봇이었고, 4분기 AI 에이전트 요청의 절반은 Claude가 보냈습니다. 호출이 클릭을 대신하면 순위표만으로는 성과를 읽을 수 없습니다.
- <strong>구글은 2026년 12월 문서에서 검색의 생성형 AI 기능에 llms.txt나 특수 마크업이 필요 없다고 못 박았습니다.</strong> llms.txt는 검색 레버가 아니라 보조 색인으로 봐야 합니다. 그보다 정본 데이터와 호출 가능한 엔드포인트가 먼저입니다.
- <strong>에이전트가 고르고 호출하는 브랜드가 되려면 다섯 가지가 필요합니다.</strong> 정본 데이터, 발견 엔드포인트(Agent Card·MCP Server Card), 판정 가능한 거래 조건, 서명과 출처 검증, 호출 중심 지표입니다.

<figure>
  <img src="/on-tech-blog/images/a2a-2027/06-seo-aeo-geo-to-agent-funnel.png" alt="사람 검색에서 AI 요약·인용을 거쳐 에이전트 직접 호출로 이어지는 3단계 퍼널 전환도" width="1600" height="900" loading="lazy" decoding="async" />
  <figcaption>사람 검색(SEO) → AI 요약·인용(AEO·GEO) → 에이전트 직접 호출(A2A·MCP·UCP) 3단계 퍼널. 각 단계의 사용자 행동·브랜드 준비물·핵심 지표·전환 포인트와 다섯 가지 실무 요건을 정리했다. (2026-12-23 공개 문서 기준 직접 제작)</figcaption>
</figure>

## 1. 왜 SEO·AEO·GEO 다음이 키워드 싸움이 아닌가요?

<strong>사람이 검색하고 AI가 요약해 주는 단계까지는 '무엇을 잘 쓰느냐' 싸움이었습니다. 다음 단계는 에이전트의 도구 목록에 우리가 들어가느냐의 문제라, 입력이 문장에서 스키마와 API 계약으로 바뀝니다.</strong>

구글은 2026년 12월 2일 생성형 AI 최적화 가이드에서 AI 개요와 AI 모드가 기존 검색 순위·품질 시스템 위에서 RAG와 질문 확장(query fan-out)을 쓴다고 설명합니다. 구글 검색에선 "AEO든 GEO든 결국 SEO"지만, ChatGPT나 Claude, Perplexity 안에서는 판이 다르거든요.

Cloudflare의 2026년 결산을 보면 한 해 HTML 요청의 60%가 봇이었고, 4분기 AI 에이전트 요청의 절반가량은 Claude가 보냈습니다.

그런데 크롤링이 클릭으로 잘 이어지지 않습니다. 2026년 7월 Cloudflare Radar 집계에서 크롤 대비 유입 비율은 Anthropic이 1,917대 1, OpenAI가 251대 1이었습니다(앱 링크는 Referer가 없어 실제보다 나쁘게 보입니다).

인용은 클릭을 만들고, 호출은 클릭 없이 거래를 만듭니다. 링크로 사람을 부르는 일과 에이전트가 API를 도구로 부르게 하는 일은 재료가 다릅니다. 업계에서 이 층을 AXO(Agent Experience Optimization)라 부르는데, 공식 용어는 아닙니다.

## 2. 발견·호출의 네 계층은 어떻게 다른가요?

<strong>SEO는 검색 결과 페이지에, AEO·GEO는 AI 답변 안에, 에이전트 읽기는 에이전트의 컨텍스트에, 에이전트 실행은 도구 목록에 올리는 일입니다.</strong> 아래로 내려갈수록 사람이 아니라 코드가 읽고, 실패가 '누락'이 아니라 '오류'로 드러납니다.

| 층 | 입력(신호)과 대표 수단 | 측정 지표 | 실패 증상 |
| --- | --- | --- | --- |
| 사람 검색(SEO) | 크롤 가능한 HTML, 제목·본문·링크, sitemap·robots.txt, 구조화 데이터 | 색인 수, 노출·클릭·CTR, 순위 | 색인에서 빠짐, 스니펫·가격 누락 |
| AI 요약·인용(AEO·GEO) | 질문형 제목과 직답 요약, 인용하기 좋은 정본 문장, 일관된 브랜드 사실, 제3자 인용 | AI 답변 인용률, 노출 점유율, 레퍼럴 유입 | 이름은 나오는데 링크·가격·조건이 틀림, 경쟁사만 추천 |
| 에이전트 읽기 | Schema.org JSON-LD, 마크다운 콘텐츠 협상(`Accept: text/markdown`), llms.txt(보조), 구조화 카탈로그 피드 | 파싱 성공률, 필드 누락·불일치율, 토큰 잘림 비율 | 봇은 읽었는데 값이 오래됐거나 페이지와 다름 |
| 에이전트 실행 | `/.well-known/agent-card.json`, MCP Server Card·AI Catalog, API Catalog·OpenAPI, UCP 프로필, WebMCP 도구 | 호출 성공률, 도구 호출 후 전환, 오류 코드 분포 | 엔드포인트를 못 찾음, 인증·권한 실패, 재시도로 중복 주문 |

실제 운영에서는 층이 겹칩니다. 에이전트가 검색으로 페이지를 찾고, 내용을 읽은 뒤, 결국 API를 호출하는 식이죠.

그래서 아래층부터 쌓는 게 순서입니다. 정본 데이터 없이 Agent Card부터 만드는 건 문간판만 세우고 방을 안 만든 격입니다.

## 3. 에이전트가 읽는 데이터는 어디서 틀어지나요? — 정본 데이터

<strong>에이전트가 잘못 판단하는 첫째 이유는 정보 부족이 아니라, 페이지·구조화 데이터·피드가 서로 다른 값을 말하는 것입니다.</strong> 사람은 맥락으로 눈감아 주지만 기계는 어느 쪽이 최신인지 모릅니다.

스키마 쪽은 꾸준히 정비 중입니다. Schema.org 30.1(2026년 9월 16일)엔 상품 피드 항목이 정식 어휘로 들어와 Product의 `specification`·`consumerNotice`, Offer의 `itemPopularity`, PropertyValue의 `valueGroup` 등이 생겼고 EU 디지털 제품 여권도 다룹니다.

30.0의 `Error`·`errorCode`도 실패를 읽을 재료이고요. 다만 `SoftwareAgent` 같은 에이전트 전용 타입은 아직 제안 단계입니다.

과대평가도 짚어야 합니다. 2026년 10월 인용 분석(답변 158,099개, 인용 468,037개)에서 같은 사이트 안에서는 제목·문단이 질문과 맞는지가 인용을 갈랐고, FAQ·구조화 데이터·요약 상자는 사이트 간 비교에서만 차이를 만들었습니다.

페이지 속성이 설명한 변동은 2.8%, 검색으로 무엇을 가져왔는지가 32%였습니다. 구조화 데이터는 오해를 줄이는 안전장치이지 인용 티켓이 아닙니다.

llms.txt는 솔직하게 봐야 합니다. 2024년 제안된 Markdown 문서로 여름 개정에서 link relation이 추가됐지만, 구글 검색 문서는 2026년 12월 2일 판에서 "llms.txt는 쓰지 않으며 만들어도 노출에 도움이 되지도 해가 되지도 않는다"고 적었습니다. Ahrefs가 2026년 5월 13만 7천 개 도메인을 보니 유효한 파일이 있는 곳은 약 28%였는데, 요청이 한 번도 없었던 도메인이 97%, 요청이 온 곳에서도 SEO 점검 봇이 77%였습니다.

그래도 몇 줄이니 개발자용 사이트 지도로는 나쁘지 않습니다. 더 실질적인 건 마크다운 협상(`Accept: text/markdown`)으로, Cloudflare는 2026년 2월 이 기능이 경우에 따라 토큰을 80%까지 줄인다고 밝혔습니다. robots.txt의 `Content-Signal`도 늘고 있지만, 2026년 4월 상위 20만 도메인 스캔에서 robots.txt 78%, Content-Signal 4%, 마크다운 협상 3.9%였습니다.

```json
{
  "@context": "https://schema.org",
  "@type": "Product",
  "name": "트래픽 진단 패키지",
  "sku": "audit-30d",
  "description": "30일치 트래픽·보안 로그를 분석해 이상 호출과 스키마 오류를 정리합니다.",
  "offers": {
    "@type": "Offer",
    "price": 1500000,
    "priceCurrency": "KRW",
    "priceValidUntil": "2027-03-31",
    "availability": "https://schema.org/InStock",
    "url": "https://shop.example.com/audit-30d"
  },
  "specification": [
    { "@type": "PropertyValue", "name": "분석 기간", "value": "30일", "valueGroup": "기본" }
  ]
}
```

본문과 JSON-LD, 카탈로그 피드의 `price`와 `priceValidUntil`이 같은 값이어야 합니다. 하나라도 다르면 에이전트는 어느 쪽을 믿어야 할지 모릅니다.

## 4. 에이전트가 찾아오는 입구를 열어 두었나요? — 발견 엔드포인트

<strong>에이전트는 사람처럼 링크를 따라다니지 않습니다. 도메인 루트의 well-known 경로에서 설명서를 찾고, 그 안에 적힌 주소로 연결합니다.</strong> 우리 도메인에 그 문이 없으면 아예 후보에 오르지 못합니다.

A2A의 Agent Card는 `/.well-known/agent-card.json`에 두고, 구조는 [1부](https://jw0201.github.io/on-tech-blog/posts/2026-12-22-a2a-v1-architecture-vs-mcp/)에서 다뤘습니다. MCP에는 2026년 1월 최종안이 된 MCP Server Card가 있습니다. 

`/.well-known/ai-catalog.json`의 AI Catalog에서 타입이 `application/mcp-server-card+json`인 항목의 카드를 받아가고, 카드 권장 위치는 streamable HTTP 주소 뒤의 `/server-card`입니다. 서버 카드는 연결 지점만 알려 주고 도구 목록은 연결 뒤 런타임에 받습니다.

그 밖에도 Cloudflare가 제안한 `/.well-known/agent-skills/index.json`(스킬별 SHA-256 다이제스트), RFC 9727의 `/.well-known/api-catalog`, 아직 초안인 DNS 기반 발견(`_agents` SVCB 레코드)이 있습니다.

브라우저 안의 WebMCP는 2026년 12월 22일 기준 W3C 커뮤니티 그룹 초안이고 Chrome 149·Edge 150 오리진 트라이얼에서만 돕니다. Safari는 반대했고, 12월 14일 판에서 도구 등록이 `window.toolManager.registerTool()`로 바뀌는 등 API도 움직입니다.

지금은 의존 코드보다 시맨틱 HTML 정리가 안전합니다. Cloudflare의 준비도 점수(isitagentready.com)는 24개 검사를 레벨 0–5로 매깁니다.

발견 문서는 배포 전에 스크립트로 검사하는 게 좋습니다. 아래 함수는 AI Catalog(`catalog`)와 서버 카드 응답(`cards`)을 받아 식별자·https 여부, 카드의 역도메인 이름·버전을 확인합니다.

```python
import re
from urllib.parse import urlparse

REVERSE_DNS = re.compile(r"^[a-z0-9-]+(\.[a-z0-9-]+)+/[a-z0-9-]+$")

def check_catalog(catalog: dict, cards: dict) -> list:
    problems, seen = [], set()
    for e in catalog.get("entries", []):
        ident, url = e.get("identifier", ""), e.get("url", "")
        if ident in seen or not ident.startswith("urn:air:"):
            problems.append(f"identifier 오류: {ident}")
        seen.add(ident)
        if e.get("type") != "application/mcp-server-card+json" or urlparse(url).scheme != "https":
            problems.append(f"항목 형식 오류: {ident}")
            continue
        card = cards.get(url) or {}
        if not REVERSE_DNS.match(card.get("name", "")) or not re.match(r"^\d+\.\d+\.\d+$", card.get("version", "")):
            problems.append(f"카드 이름·버전 오류: {url}")
    return problems
```

## 5. 에이전트가 스스로 판정할 수 있는 거래 조건을 적어 두었나요?

<strong>에이전트는 '문의하세요'라는 문장을 해석해 결제 여부를 정하지 않습니다. 환불·배송·수수료·권한을 JSON 필드와 상태 코드로 판정할 수 있어야 하고, 같은 요청을 두 번 보내도 한 번만 처리돼야 합니다.</strong>

카탈로그도 같은 원리입니다. UCP의 `dev.ucp.common.feed`·`dev.ucp.shopping.catalog.feed`는 판매자가 JSON Lines(gzip)나 Parquet으로 상품 스냅샷을 내려주면 플랫폼이 라이브 조회로 최신 가격·재고를 확인하는 구조입니다.

스냅샷은 발행 후 바꾸지 않고 매니페스트에 `generated_at`·`expires_at`·`digest`를 적습니다. [3부](https://jw0201.github.io/on-tech-blog/posts/2026-12-22-agentic-commerce-ucp-acp-ap2-card-standards/)의 결제 표준과 이어지는 부분입니다.

HTTP 계약은 개선할 여지가 큽니다. 오류는 RFC 9457 `application/problem+json`으로 `type`·`status`·`detail`을 내려주면 에이전트가 분기하기 쉽습니다. 속도 제한은 `429`와 `Retry-After`로 알려주고, RateLimit 헤더 초안(2026년 11월)은 `RateLimit-Policy`·`RateLimit`으로 정책과 남은 한도를 광고합니다. `Idempotency-Key` 헤더도 아직 초안입니다.

초안이라도 이름과 의미를 API 문서에 고정해 두면 됩니다. 재시도 예산·멱등 키는 [도구 호출 실패 복구 글](https://jw0201.github.io/on-tech-blog/posts/2026-12-17-agent-tool-failure-recovery-retry-budget/)에서 다뤘습니다.

| 계약 항목 | 기계가 읽는 형태 | 빠졌을 때 생기는 일 |
| --- | --- | --- |
| 환불·반품·수수료 | 정책 필드(기간·조건·금액)와 `type`별 문제 문서 | 약관을 추정하다 결제 중단·오안내 |
| 속도 제한 | `429` + `Retry-After`, `RateLimit`·`RateLimit-Policy` | 재시도 폭주, 차단 |
| 일시 장애 | `503` + 재시도 가능 여부, 문제 문서 | 무한 재시도·즉시 포기 |
| 중복 요청 | `Idempotency-Key` + 요청 지문 | 같은 주문이 두 번 생성 |
| 권한 부족 | `401`·`403` + `WWW-Authenticate` 스코프 | 재로그인 루프, 엉뚱한 호출 |

도구 힌트도 계약입니다. MCP의 `readOnlyHint`·`destructiveHint`는 [MCP 서버·클라이언트 실전 구축](https://jw0201.github.io/on-tech-blog/posts/2026-12-17-mcp-server-client-production-guide/)에서 다뤘고, WebMCP 초안도 `readOnlyHint`·`untrustedContentHint`·`consequentialHint`를 추가했습니다. 다만 등록한 쪽이 적는 선언이라 서버가 정책으로 다시 확인해야 합니다.

## 6. 신뢰와 출처 — 누가 보냈는지, 그 설명이 진짜인지

<strong>에이전트에게 '우리는 공식 도메인이다'라는 문장은 증거가 아닙니다.</strong> 요청을 보낸 주체의 키, 연결 전에 읽은 설명서와 연결 후의 실제 동작이 같다는 확인, 제3자 출처의 일관성이 증거가 됩니다.

요청 쪽 신원은 Web Bot Auth가 맡습니다. 2026년 10월 29일판 인터넷 드래프트(아직 표준 아님)에서 에이전트는 `Signature-Agent` 헤더로 공개키 주소를 붙이고, 수신자는 그 주소의 JWK Set으로 `tag`가 `web-bot-auth`인 서명을 검증합니다.

도메인 사업자의 키 공개 경로는 `/.well-known/http-message-signatures-directory`입니다. 다만 서명은 '이 키를 가진 주체가 메시지를 보냈다'까지만 증명하고, 요청에 권한이 있는지는 수신 측 정책이 정합니다. 구글도 2026년 10월 실험 문서에서 아직 모든 구글 에이전트가 서명을 붙이는 건 아니라고 적었습니다.

설명서 쪽은 더 조심해야 합니다. MCP Server Card 문서는 카드를 연결 전에 읽는 것이라 검증할 수 없다고 적으면서, 연결 후 `server/discover` 응답과 `serverInfo`·지원 버전이 카드와 어긋나면 안 된다고 요구합니다.

Agent Card 서명은 [2부](https://jw0201.github.io/on-tech-blog/posts/2026-12-22-a2a-enterprise-agent-infrastructure-security/)에서 다뤘고, Agent Skills 인덱스는 아티팩트마다 SHA-256 다이제스트를 요구합니다.

마지막은 외부 일관성입니다. 인용 연구에서 모델은 자기가 아는 브랜드 이름을 검색어에 끼워 넣고, 같은 사실이라도 브랜드에 따라 순위를 바꿨습니다. 회사명·제품명·가격·정책이 홈페이지, 구조화 데이터, 카탈로그 피드, 외부 리뷰에서 같은 말을 해야 합니다.

다른 사이트나 도구 출력의 문장은 지시가 아니라 데이터로 다뤄야 하고요. 간접 프롬프트 인젝션은 도구 출력에서 흔히 터지며, WebMCP의 `untrustedContentHint`도 그 이유로 생긴 표시입니다.

## 7. 지표는 어디서 재나요? — 클릭 다음의 숫자

<strong>클릭과 CTR만 보면, 에이전트가 우리를 많이 호출할수록 대시보드는 나빠 보입니다. 인용 노출, 도구 호출 성공률, 스키마 오류율처럼 '호출에서 성공까지'를 따로 재야 합니다.</strong>

구글도 방향은 같습니다. 2026년 12월 1일 Search Console 생성형 AI 성과 보고서에 클릭과 평균 CTR이 추가됐고, 인사이트 보고서에는 AI 질의 그룹과 노출 점유율이 생겼습니다. 노출 점유율은 질의 그룹별 20%포인트 구간 다섯 개로, 노출 100회 초과 그룹만 보입니다. AI 개요와 AI 모드는 한 보고서에 합쳐져 있고, 노출은 링크가 실제로 보였는지와 무관하게 집계되며, AI 모드의 후속 질문은 매번 새 질의로 셉니다.

'보였다'보다 '인용됐다'에 가까운 숫자이고, Gemini 앱 유입은 빠져 있습니다.

노이즈도 감안해야 합니다. 같은 질문을 다시 던져도 인용되는 출처가 달라진다는 연구가 2026년에 여럿 나왔고, 단일 실행 점수는 정밀해 보이는 착시를 줍니다.

질문당 여러 번 반복해 분포로 보고, 호출 성공률처럼 로그에서 결정적으로 나오는 숫자와 나눠 보는 게 낫습니다.

## 자주 묻는 질문(FAQ)

### Q1. llms.txt를 만들면 AI 답변에 인용되나요?

보장되지 않습니다. 구글 검색은 쓰지 않는다고 밝혔고, 2026년 실측에서도 대부분의 llms.txt는 요청을 받지 못했습니다. 개발자용 사이트 지도로는 둘 수 있지만, 인용 레버로 기대하기는 어렵습니다. 인용은 검색에서 페이지가 먼저 검색되고 질문과 본문이 잘 맞을 때 늘어납니다.

### Q2. 구조화 데이터(JSON-LD)만 잘 넣으면 에이전트가 사 주나요?

아니요. 구조화 데이터는 오해를 줄이는 장치이자 리치 결과 자격을 돕는 SEO 도구입니다. 에이전트가 실제로 일하려면 살아 있는 가격·재고를 돌려주는 API, 발견 엔드포인트, 거래 조건과 오류 계약이 따로 필요합니다. Schema.org에도 에이전트 전용 타입은 아직 제안 상태로만 있습니다.

### Q3. WebMCP를 지금 붙여야 하나요?

아직은 아닙니다. W3C 커뮤니티 그룹 초안이고 Chrome·Edge 오리진 트라이얼에서만 돌며, 12월 중에도 API가 바뀌었습니다. Safari는 반대 입장이고요. 대신 접근성 좋은 폼과 라벨, 명확한 버튼 이름 같은 시맨틱 HTML을 정리해 두세요. 브라우저 에이전트와 WebMCP 모두의 밑바탕이 됩니다.

### Q4. AI가 우리 회사를 잘못 소개하면 어떻게 하나요?

정본 값이 하나여야 고칠 수 있습니다. 홈페이지, JSON-LD, 카탈로그 피드, 외부 리뷰의 회사명·가격·정책을 같은 값으로 맞추고, 주요 AI 답변에서 우리 이름이 어떻게 나오는지 질문 패널을 정해 주기적으로 확인해 보세요. 틀린 값이 보이면 그 출처부터 고치고, 자주 바뀌는 정책 값은 신선도를 함께 적어 두세요.

## 정리

구글 검색을 위한 SEO는 그대로 기본기이고, AEO·GEO는 그 위에서 질문과 답의 모양을 다듬는 일입니다. 그다음 층인 에이전트 호출은 문장이 아니라 스키마, 엔드포인트, 오류 계약, 서명으로 결정됩니다.

에이전트가 우리를 호출하지 않는다면 페이지가 나쁘다기보다 그 문이 없거나 값이 엇갈리고 있을 가능성이 큽니다.

오늘 확인할 것부터 적어 보면 세 가지입니다. 첫째, 제품·정책의 정본 값을 페이지·JSON-LD·피드에서 맞춥니다. 둘째, 노출할 능력이 있다면 `/.well-known/agent-card.json`이나 `/.well-known/ai-catalog.json`으로 문을 만들고 스크립트로 형식을 검사합니다. 셋째, 로그에서 AI 에이전트 요청을 분리해 호출 성공률과 스키마 오류율부터 수집합니다.

앞선 편은 [A2A v1.0 핵심 구조와 MCP와의 차이](https://jw0201.github.io/on-tech-blog/posts/2026-12-22-a2a-v1-architecture-vs-mcp/), [A2A만으로는 부족하다: 기업이 갖춰야 할 5가지 인프라·보안](https://jw0201.github.io/on-tech-blog/posts/2026-12-22-a2a-enterprise-agent-infrastructure-security/), [AI가 대신 주문하고 결제한다: UCP·ACP·AP2·카드사 표준 총정리](https://jw0201.github.io/on-tech-blog/posts/2026-12-22-agentic-commerce-ucp-acp-ap2-card-standards/)에 있고, MCP 서버·클라이언트 구현은 [MCP 서버·클라이언트 실전 구축](https://jw0201.github.io/on-tech-blog/posts/2026-12-17-mcp-server-client-production-guide/)에서 다뤘습니다.

### 다음 편 예고 — 5/5

**2027년 에이전트 전환, 우리 회사는 당장 무엇부터 해야 할까?**

### 참고한 자료

- Google AI 최적화 가이드 https://developers.google.com/search/docs/fundamentals/ai-optimization-guide · 성과 인사이트 https://developers.google.com/search/blog/2026/12/search-generative-ai-insights
- llms.txt https://llmstxt.org/ · Ahrefs https://ahrefs.com/blog/llmstxt-study/
- Cloudflare: Markdown for Agents https://blog.cloudflare.com/markdown-for-agents/ · Agent Readiness https://blog.cloudflare.com/agent-readiness/ · Radar 2026 https://blog.cloudflare.com/radar-2026-year-in-review/
- A2A Discovery https://a2a-protocol.org/latest/topics/agent-discovery/ · MCP Server Cards https://modelcontextprotocol.io/seps/2127-mcp-server-cards · AI Catalog https://github.com/modelcontextprotocol/ext-server-card/blob/main/docs/discovery.md
- Agent Skills https://github.com/cloudflare/agent-skills-discovery-rfc · RFC 9727 https://www.rfc-editor.org/rfc/rfc9727 · WebMCP https://webmachinelearning.github.io/webmcp/ · Web Bot Auth https://datatracker.ietf.org/doc/draft-ietf-webbotauth-httpsig-protocol/
- Schema.org https://schema.org/version/latest/ · arXiv 2610.15033 https://arxiv.org/html/2610.15033 · RFC 9457 https://www.rfc-editor.org/rfc/rfc9457
