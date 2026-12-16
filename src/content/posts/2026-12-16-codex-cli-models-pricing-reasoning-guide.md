---
title: "Codex CLI 0.177.3의 모델 지도: 15개 모델·reasoning effort·토큰 가격을 소스와 가격표로 확인하기"
description: "Codex CLI 0.177.3(2026-12-11)에 실제로 들어 있는 모델 카탈로그 models.json 15개 항목을 기준으로, 어떤 모델이 기본값이고 각 모델이 어떤 reasoning level을 광고하는지, low부터 xhigh·max·ultra·persistent까지가 실제 요청에서 어떻게 다르게 동작하는지(ultra는 xhigh로 내려가 서브에이전트가 붙고, persistent는 effort를 비우고 보내는 식), 모델별 입력·캐시·출력 토큰 가격과 롱컨텍스트·Fast·Batch 배수, 구독 크레딧 단가, 작업 유형별 모델·effort 선택 기준과 config.toml 설정법을 정리합니다."
pubDate: 2026-12-16
tags: ["Codex CLI", "OpenAI", "GPT-6.3 Astra", "AI 코딩 에이전트", "가격"]
draft: false
---

Codex CLI에서 모델을 고르는 일은 생각보다 어렵습니다. `/model`을 열면 열 개가 넘는 이름이 나오고, 같은 모델 안에서도 `low`부터 `ultra`, `persistent`까지 선택지가 붙습니다. 여기에 Fast 모드, 롱컨텍스트 요금, 구독 크레딧과 API 키 과금이 각각 다른 축으로 얹히면 "지금 이 작업에 무엇을 고르면 얼마가 나오는가"를 감으로 판단하게 됩니다.

이 글은 그 판단을 감이 아니라 확인된 사실로 바꾸려는 시도입니다. 기준 버전은 요청받은 <strong><code>0.177.3</code></strong>이고, 근거는 두 갈래입니다. 하나는 <strong><code>openai/codex</code> 저장소의 <code>rust-v0.177.3</code> 태그 소스</strong>(번들 모델 카탈로그와 reasoning 처리 코드), 다른 하나는 <strong>OpenAI 공식 가격표와 모델 문서</strong>입니다.

## 한눈에 정리

- <strong><code>0.177.3</code></strong>은 실제 릴리스입니다(2026-12-11). 다만 2026-12-16 기준 최신 안정 버전은 <strong><code>0.178.0</code></strong>(2026-12-15)이고, npm <code>@openai/codex</code>의 <code>latest</code> 태그도 0.178.0입니다. 두 버전의 모델 카탈로그(<code>models.json</code>)는 <strong>완전히 동일</strong>합니다. 즉 모델·가격·reasoning 관점에서 0.177.3 기준 정리는 0.178.0에도 그대로 유효합니다.
- 0.177.3의 번들 카탈로그에는 모델이 <strong>15개</strong> 들어 있고, 이 중 <code>/model</code> 선택기에 노출되는 것은 <strong>12개</strong>입니다. 나머지 3개는 숨김(<code>visibility: hide</code>)입니다.
- 이 버전의 기본 모델은 <strong>GPT-6.3 Astra</strong>(<code>gpt-6.3-astra</code>)입니다. 0.177.3 릴리스 노트에 "GPT-6.3 Astra is now the default model in the bundled catalog"라고 명시돼 있고, 코드에서도 선택기 첫 항목이 기본값이 됩니다.
- <strong>reasoning level은 코드에 박힌 고정 enum이 아닙니다.</strong> 설정 스키마의 <code>model_reasoning_effort</code>는 "모델이 광고하는 비어 있지 않은 문자열"로 정의돼 있고, 실제 선택지는 각 모델의 <code>supported_reasoning_levels</code>가 결정합니다. 그래서 <strong><code>max</code>·<code>ultra</code>·<code>persistent</code></strong> 같은 값이 이 버전에 존재합니다.
- <strong><code>ultra</code>는 "더 오래 생각하는 모드"가 아닙니다.</strong> 요청 단계에서 모델의 <code>multi_agent_reasoning_effort</code>(Astra는 <code>xhigh</code>)로 내려가고, 대신 멀티에이전트 모드가 "필요할 때 위임"에서 "알아서 위임(Proactive)"으로 바뀝니다. 즉 <strong>병렬 서브에이전트</strong> 쪽입니다.
- <strong><code>persistent</code>는 effort를 비워서 보냅니다.</strong> 로컬에는 <code>persistent</code>로 남지만 Responses API로 나갈 때는 <code>disabled</code>로 치환됩니다(공식 문서 표현으로는 "reasoning effort를 설정하지 않음"). API의 persistent reasoning과 짝을 이루는 값입니다.
- 기본 effort는 <strong>Codex 카탈로그와 API 기본값이 다릅니다.</strong> 예를 들어 Astra·Sol 계열은 Codex에서 <code>low</code>로 시작하지만, API 문서에서 6.1 Sol·6 Sol·6 Luna의 기본은 <code>medium</code>입니다.
- 가격은 <strong>입력 $8 / 캐시 입력 $0.40 / 출력 $40</strong>(Astra, 100만 토큰당)처럼 모델 간 격차가 크고, <strong>272,000 토큰을 넘기면 요청 전체가 롱컨텍스트 요율</strong>로 다시 계산됩니다. Fast는 2배, Batch/Flex는 절반입니다.

## 0. 먼저 버전 사실부터

"0.177.3"이라는 번호가 실제로 있는지부터 확인했습니다. 결론은 있습니다.

| 태그 | 날짜 | 사용자에게 보이는 변경 |
| --- | --- | --- |
| <code>rust-v0.177.1</code> | 2026-12-11 | – |
| <code>rust-v0.177.3</code> | 2026-12-11 | GPT-6.3 Astra가 번들 카탈로그 기본값이 되고 Bedrock·Vertex AI에서도 사용 가능, 미지원 조합(Persistent·Fast) 숨김 |
| <code>rust-v0.177.4</code> | 2026-12-12 | 릴리스 노트 본문 없음(패치) |
| <code>rust-v0.178.0</code> | 2026-12-15 | 저장된 기본 모델이 없으면 GPT-6.3 Astra로 시작, `/goal`·`/persistent`·`Tab` 조향, <code>/status</code> 월 지출 표시(한도의 70%·85% 경고), <code>codex exec --json</code> 확장 |

여기서 실무적으로 중요한 두 가지가 나옵니다.

첫째, <strong>모델 목록과 가격은 0.177.3과 0.178.0이 같습니다.</strong> 두 태그의 <code>codex-rs/models-manager/models.json</code>을 내려받아 비교했고, 모델 추가·삭제도, 필드 변경도 없었습니다. 둘째, <strong>모델을 쓰는 방식(명령)은 0.178.0에서 조금 달라집니다.</strong> 대표적으로 <code>/persistent</code> 슬래시 명령은 0.177.3 소스에 없고 0.178.0 릴리스 노트에서 처음 등장합니다. 0.177.3에서는 persistent가 <strong>선택기에서 고르는 effort 값</strong>이고, 장기 작업은 <code>/goal</code>로 시작합니다(<code>/goal clear|edit|pause|resume</code> 인자 지원).

## 1. 모델은 어디서 오는가

Codex CLI의 모델 목록은 서버에서 실시간으로 받아오는 값이 아니라 <strong>바이너리에 번들된 카탈로그</strong>가 기준입니다. 경로는 <code>codex-rs/models-manager/models.json</code>이고, 항목 하나에 모델의 거의 모든 성격이 들어 있습니다. 이번 글에서 인용한 필드는 다음과 같습니다.

| 필드 | 의미 |
| --- | --- |
| <code>slug</code> / <code>display_name</code> | <code>-m</code>에 넘기는 값과 화면에 보이는 이름 |
| <code>priority</code> | 선택기 정렬 순서(작을수록 위) |
| <code>visibility</code> | <code>list</code>면 선택기 노출, <code>hide</code>면 숨김 |
| <code>description</code> | 선택기에 함께 나오는 한 줄 설명 |
| <code>context_window</code> / <code>max_context_window</code> | Codex가 기본으로 쓰는 창 / <code>model_context_window</code>로 올릴 수 있는 상한 |
| <code>default_reasoning_level</code> | 이 모델을 골랐을 때 처음 잡히는 effort |
| <code>supported_reasoning_levels</code> | 선택기에 나오는 effort 목록과 각 설명 |
| <code>multi_agent_reasoning_effort</code> | <code>ultra</code>를 골랐을 때 실제 요청에 실리는 effort |
| <code>service_tiers</code> | Fast(내부 id는 <code>priority</code>) 지원 여부와 배속 |
| <code>upgrade</code> | 레거시 모델에 붙는 "이 모델로 옮기세요" 안내 |

기본 모델 선택 로직도 단순합니다. 카탈로그를 <code>priority</code>로 정렬하고, 인증 방식에 따라 거른 뒤, 선택기에 보이는 첫 항목을 기본값으로 표시합니다. 0.177.3에서 그 첫 항목이 <code>gpt-6.3-astra</code>입니다. 인증에 따라 보이는 범위도 달라집니다. ChatGPT로 로그인하면 카탈로그 전체를, API 키를 쓰면 <code>supported_in_api</code>가 참인 모델만 보입니다.

## 2. 0.177.3의 모델 15개

카탈로그 원문에서 뽑은 표입니다. 가격은 뒤에서 따로 정리하므로 여기서는 성격 위주로 봅니다. "Codex 기본 창"은 카탈로그의 <code>context_window</code> 값입니다.

| 모델 (slug) | 선택기 | 한 줄 설명(원문 요약) | Codex 기본 창 | 기본 effort | 지원 effort |
| --- | --- | --- | --- | --- | --- |
| GPT-6.3-Astra <code>gpt-6.3-astra</code> | 노출 | 가장 뛰어나고 직관적인 모델 | 272,000 | low | low–max, ultra, persistent |
| GPT-6.2-Sol <code>gpt-6.2-sol</code> | 노출 | 코딩·일상 업무의 주력 | 500,000 | low | low–max, ultra |
| GPT-6.2-Astra <code>gpt-6.2-astra</code> | 노출 | 복잡한 코딩·전문 업무의 이전 세대 | 272,000 | low | low–max, ultra |
| GPT-6-Astra <code>gpt-6-astra</code> | 노출 | 위와 동일(구세대) | 272,000 | low | low–max, ultra |
| GPT-6.1-Sol <code>gpt-6.1-sol</code> | 노출 | 코딩·일상 업무의 이전 세대 | 500,000 | low | low–max, ultra |
| GPT-6.1 Terra <code>gpt-6.1-terra</code> | 노출 | 시각 이해·컴퓨터 사용에 강한 효율형 | 500,000 | low | low–max, ultra |
| GPT-6-Sol <code>gpt-6-sol</code> | 노출 | 코딩·일상 업무의 레거시 | 272,000 | medium | low–max, ultra |
| GPT-6-Luna <code>gpt-6-luna</code> | 노출 | 쉬운 작업용 빠르고 저렴한 모델 | 272,000 | medium | low–max |
| GPT-5.6-Sol <code>gpt-5.6-sol</code> | 노출 | 레거시, <code>gpt-6-sol</code>로 이동 권장 | 272,000 | low | low–max, ultra |
| GPT-5.6-Terra <code>gpt-5.6-terra</code> | 노출 | 레거시, <code>gpt-6-sol</code>로 이동 권장 | 272,000 | medium | low–max, ultra |
| GPT-5.6-Luna <code>gpt-5.6-luna</code> | 노출 | 레거시, <code>gpt-6-luna</code>로 이동 권장 | 272,000 | medium | low–max |
| GPT-5.5 <code>gpt-5.5</code> | 노출 | 레거시, <code>gpt-6-sol</code>로 이동 권장 | 272,000 | medium | low–xhigh |
| Daybreak Blue <code>gpt-daybreak-blue-latest</code> | 숨김 | 방어적 사이버 보안용 특화 | 272,000 | low | low–max, ultra |
| Daybreak Red <code>gpt-daybreak-red-latest</code> | 숨김 | 승인된 보안 연구용 특화 | 372,000 | medium | low–max, ultra |
| Codex Auto Review <code>codex-auto-review</code> | 숨김 | 승인 요청 자동 검토 전용 | 272,000 | medium | low–max |

읽을 때 주의할 점이 몇 가지 있습니다.

- <strong>컨텍스트 창은 API 문서 숫자와 다릅니다.</strong> API 모델 문서는 Astra·Sol 모두 "1,050,000 context window, 922,000 max input, 128,000 max output"이라고 적습니다. 그런데 Codex 카탈로그는 Astra 272,000, Sol 500,000을 기본으로 잡습니다. 우연이 아니라 의도입니다. 272,000은 가격표의 <strong>롱컨텍스트 경계</strong>이고, 6.1 Sol 문서에는 "Codex와 ChatGPT 작업에서 기본 500K 컨텍스트를 쓴다"고 적혀 있습니다. Codex 공식 모델 페이지도 Astra 272,000 / Sol 500,000을 "Default context in Codex"로 표기합니다.
- 키울 수는 있습니다. Codex 문서 기준으로 <code>model_context_window</code>를 설정하면 Astra·Sol 모두 <strong>최대 872,000</strong>까지 올라갑니다. 카탈로그의 <code>max_context_window</code>가 872,000인 것과 일치합니다.
- <strong>GPT-6.1 Terra는 CLI 0.159.0 이상</strong>이 필요하다고 공식 문서가 못박고 있습니다. 0.177.3은 이 조건을 만족합니다.
- 레거시 4종(5.6 Sol·Terra·Luna, 5.5)에는 <code>upgrade</code> 필드가 붙어 있고, Astra·Sol 계열에는 없습니다. 선택기에서 "이 모델로 옮기세요" 안내가 뜨는 대상이 이들입니다.
- Daybreak 두 종은 <code>visibility: hide</code>라서 일반 선택기에는 나오지 않습니다. Cyber Trusted Access 승인과 별도 프로비저닝이 필요한 모델입니다.

## 3. reasoning effort: 선택지는 모델이 정한다

여기가 이 버전에서 가장 헷갈리는 부분이라 소스를 직접 봤습니다.

### 값 집합은 고정되어 있지 않다

Codex 설정 스키마(<code>config-schema.json</code>)의 <code>model_reasoning_effort</code> 정의는 <code>enum</code>이 아닙니다. 설명 그대로 <strong>"모델이 광고하는 비어 있지 않은 reasoning effort 값"</strong>이고, 타입은 문자열입니다. 내부 enum에는 <code>none</code>, <code>minimal</code>, <code>low</code>, <code>medium</code>, <code>high</code>, <code>xhigh</code>, <code>max</code>, <code>ultra</code>, <code>persistent</code>와 함께 <strong><code>Custom(String)</code></strong>이 있습니다. 클라이언트가 모르는 새 값을 모델이 광고해도 그대로 받아 넘길 수 있게 만든 구조입니다.

그래서 "0.177.3에서 쓸 수 있는 effort"는 문서 목록이 아니라 <strong>각 모델의 <code>supported_reasoning_levels</code></strong>입니다. 표에서 본 것처럼 Luna 계열은 <code>ultra</code>가 없고, 5.5는 <code>xhigh</code>까지만 있습니다.

### 지원하지 않는 값을 고르면 조용히 내려간다

모델을 바꿀 때 effort가 그 모델에 없으면 Codex는 실패시키지 않고 <strong>가장 가까운 하위 단계로 내립니다</strong>. 소스의 <code>effort_rank</code>가 <code>none(0) &lt; minimal(1) &lt; low(2) &lt; medium(3) &lt; high(4) &lt; xhigh(5) &lt; max(6)</code> 순서를 매기고, 현재 값보다 작거나 같은 것 중 가장 큰 값을 고릅니다. <code>ultra</code>·<code>persistent</code>처럼 순위가 없는 값은 <strong>모델의 기본 effort</strong>로 대체됩니다.

이 동작은 편하지만 위험합니다. 예를 들어 Astra에서 <code>high</code>로 돌리다가 Luna로 바꾸면 <code>high</code>는 남고, Luna에서 <code>max</code>를 골랐다가 Terra로 바꾸면 <code>max</code>가 그대로 있는 식으로 <strong>설정 파일에는 흔적이 남는데 실제 요청은 다르게 나갈 수 있습니다</strong>. 프로파일로 모델과 effort를 함께 묶어 두는 편이 안전합니다.

### ultra: 생각을 더 하는 게 아니라 일을 나눈다

카탈로그의 설명은 "Maximum reasoning with automatic task delegation"입니다. 실제 동작은 코드에서 더 분명합니다.

<code>resolve_reasoning_effort()</code>는 <code>Ultra</code>를 받으면 그대로 보내지 않습니다. 모델의 <code>multi_agent_reasoning_effort</code>가 지원 목록에 있으면 그 값으로 치환합니다. Astra·Sol 계열 모두 <code>xhigh</code>입니다. 그리고 멀티에이전트 모드 결정 함수는 유효 effort가 <code>Ultra</code>일 때만 "Proactive"(모델이 스스로 위임), 그 외에는 "ExplicitRequestOnly"(명시적으로 요청할 때만)를 고릅니다.

정리하면 이렇습니다.

| 선택 | 실제 요청 effort | 멀티에이전트 동작 |
| --- | --- | --- |
| <code>xhigh</code> | xhigh | 명시 요청 시에만 서브에이전트 |
| <code>max</code> | max | 명시 요청 시에만 |
| <code>ultra</code> | <strong>xhigh</strong> | <strong>Proactive</strong>(알아서 분해·위임) |

공식 문서의 표현과도 맞습니다. Codex 모델 페이지는 "Ultra mode uses subagents to work on different parts of a task in parallel"이라고 설명합니다. 그러니 <strong>"ultra가 max보다 더 똑똑하다"</strong>는 기대는 이 버전에서 틀렸습니다. 컨텍스트를 여러 서브에이전트로 쪼갤 수 있는 <strong>구조가 단순한 작업</strong>에서 값을 하고, 한 파일을 깊게 파는 작업에서는 <code>max</code>가 낫습니다. 토큰은 병렬로 더 나갑니다.

### persistent: effort를 비우고 보낸다

<code>persistent</code>는 카탈로그에 "Keep working on long-running tasks"로 적혀 있고, Astra만 지원합니다. 코드에서 이 값은 <strong>로컬 설정에는 그대로 남고, 요청으로 나갈 때 <code>Custom("disabled")</code>로 치환</strong>됩니다. 주석에 이유가 적혀 있습니다. "Keep \"persistent\" in local settings; the Responses API calls it \"disabled\"." 즉 API 입장에서는 <strong>effort를 지정하지 않은 요청</strong>이고, 대신 persistent reasoning 경로가 켜집니다.

API 문서 기준으로 persistent reasoning은 <code>reasoning.experimental.persistent.deadline</code>에 <code>"24h"</code>를 넣고(유일한 지원 값), <code>clock</code> 도구를 함께 주고, <strong>effort는 비우는</strong> 방식입니다. 최대 24시간까지 한 작업에 붙잡을 수 있고, beta입니다. Codex에서는 0.177.3 기준 <code>/goal</code>로 장기 작업을 시작하고, 0.178.0에서 <code>/persistent</code> 토글이 추가됐습니다.

주의할 점은 비용입니다. 공식 문서가 "Persistent mode can use substantially more tokens on some tasks. You may reach your usage limits sooner."라고 두 번 강조합니다. 대화형으로 한 번 물어보는 작업에 켜면 안 되고, <strong>스스로 채점할 수 있는 목표</strong>(테스트 통과, 렌더 결과 비교, 마이그레이션 완료 조건)가 있을 때만 켜야 합니다.

## 4. effort별 트레이드오프

카탈로그가 선택기에 띄우는 설명과, API 문서의 effort 가이드를 겹쳐 정리했습니다.

| effort | 카탈로그 설명 | API 문서의 "적합한 용도" 요약 |
| --- | --- | --- |
| <code>none</code> | (6.x 카탈로그에는 없음) | 지연이 중요한 단순 작업. 음성·단순 검색·분류. 6.2 Astra/Sol은 <code>none</code>을 거부 |
| <code>low</code> | 가벼운 추론으로 빠른 응답 | 도구 사용·계획·검색이 필요한 작업을 속도·비용 우선으로. 실행형 코딩, 데이터 분석 |
| <code>medium</code> | 일상 작업에서 속도와 깊이의 균형 | 품질과 신뢰성이 중요하고 계획·판단이 필요한 작업. 에이전트 코딩, 리서치 |
| <code>high</code> | 복잡한 문제를 위한 더 깊은 추론 | 어려운 디버깅, 깊은 계획, 품질이 지연보다 중요한 작업 |
| <code>xhigh</code> | 아주 깊은 추론 | 깊은 리서치, 비동기·장기 실행 에이전트. 근거가 뚜렷한 이득이 있을 때만 |
| <code>max</code> | 가장 어려운 문제를 위한 최대 추론 | 가장 복잡한 작업. <code>xhigh</code>를 쓰고 있다면 <code>max</code>가 더 나은지 평가 |
| <code>ultra</code> | 최대 추론 + 자동 작업 위임 | (Codex 전용 별칭) 서브에이전트 병렬화 |
| <code>persistent</code> | 장기 실행 작업 계속 수행 | (Codex 전용 별칭) 목표 기반 반복 수행, 최대 24시간 |

비용 관점에서 결정적인 사실이 하나 있습니다. <strong>reasoning 토큰은 보이지 않지만 출력 토큰으로 과금됩니다.</strong> "생각을 더 한다"는 것은 곧 "출력 요율로 더 낸다"는 뜻입니다. 뒤의 계산 예시에서 보겠지만, 같은 입력이라도 출력이 6배가 되면 Astra 기준 턴 비용은 3배 이상 벌어집니다.

## 5. 성능: 공식 숫자는 어디까지 믿을 수 있나

모델별 "성능"을 같은 조건에서 비교한 공식 표는 <strong>Astra에 대해서만</strong> 있습니다. OpenAI가 2026-12-11 공개한 발표문의 벤치마크 표입니다(각 칸은 점수와 작업당 비용).

| 벤치마크 | GPT-6.3 Astra | Claude Opus 5.5 | Claude Fable 5.2 | Gemini 4 Neon |
| --- | --- | --- | --- | --- |
| Vals Index v2.3 (전문 업무) | 71.7% / $15.94 | 68.6% / $24.93 | 70.4% / $17.93 | 69.8% / $7.36 |
| AA Intelligence Index v5.0.2 (일반) | 64.0 / $6.13 | 59.1 / $10.04 | 64.8 / $26.54 | 61.5 / $6.44 |
| Terminal-Bench 4.1 (에이전트 코딩) | 67.3% / $4.40 | 65.8% / $14.30 | 65.8% / $49.98 | 61.2% / $5.82 |
| FrontierCode-AA 2.0 (에이전트 코딩) | 48.4% / $7.78 | 46.9% / $13.46 | 48.8% / $43.37 | 44.4% / $8.65 |
| Vals Code Migration v1.1 (에이전트 코딩) | 89.6% / $46.77 | 80.5% / $72.30 | 85.8% / $68.68 | 75.8% / $18.09 |
| Terminal-Bench-Science 0.1 (과학) | 78.9% / $10.28 | 63.3% / $23.21 | 74.6% | 70.5% |
| Harvey Legal Agent-AA v1.1 (법무) | 17.5% / $13.22 | 4.2% / $17.93 | 7.2% / $39.84 | 5.8% / $7.57 |
| Julius DeepFinance (딜 분석) | 64.7% / $5.99 | 54.8% / $8.63 | 62.0% / $37.77 | – |
| Data Science(내부, 업무 데이터 분석) | 51.0% / $13.83 | 38.9% / $15.74 | 43.5% / $42.31 | 45.7% / $5.24 |

발표문에서 실무적으로 가장 쓸모 있는 문장은 표 아래에 있습니다. <strong>"At medium effort ... GPT-6.3 Astra achieves the highest scores and the lowest cost per task across key benchmarks."</strong> 즉 일상 작업에서 흔히 쓰는 <code>medium</code>에서 점수와 작업당 비용이 모두 앞선다는 주장입니다. effort를 무조건 올리는 것이 답이 아니라는 근거로 읽을 수 있습니다.

속도·용량에 대해서도 숫자가 있습니다. 6.2 Astra 대비 <strong>ChatGPT Plus·Pro·Business 사용량을 3배</strong>로 늘렸고, API의 <strong>표준·Fast 모드를 25% 빠르게</strong> 서빙한다고 밝혔습니다. Datadog 엔지니어 인용문은 "같은 결과에 거의 절반의 토큰과 더 적은 시간"이라고 말합니다. 다만 이건 벤더가 인용한 고객 발언이지, 재현 가능한 측정값은 아닙니다.

반대로 <strong>Sol·Terra·Luna의 모델별 비교 벤치마크 표는 공개되어 있지 않습니다.</strong> 그래서 아래 선택 가이드는 "공식 포지셔닝 + 가격 + Codex의 사용량 추정치"를 근거로 삼았고, 벤치마크 수치로 포장하지 않았습니다. 서드파티 리더보드(Vals AI 등)에는 Astra 점수가 따로 올라와 있는데, 같은 벤치마크라도 하네스·effort·태스크 부분집합이 달라 발표문 수치와 2점 안팎 차이가 납니다. 인용할 때 어느 쪽 숫자인지 밝히는 편이 좋습니다.

## 6. 가격: 세 개의 축을 분리해서 봐야 한다

Codex CLI의 비용은 <strong>① API 키 과금 ② 구독 사용량(크레딧) ③ 속도 모드 배수</strong>가 각각 다릅니다. 섞으면 절대 맞지 않습니다.

### 6-1. API 단가 (표준, 100만 토큰당 USD)

| 모델 | 입력 | 캐시 입력 | 캐시 쓰기(30분) | 캐시 쓰기(12시간) | 출력 |
| --- | --- | --- | --- | --- | --- |
| GPT-6.3 Astra | $8.00 | $0.40 | $10.00 | $20.00 | $40.00 |
| GPT-6.2 Astra | $8.00 | $0.40 | $10.00 | $20.00 | $40.00 |
| GPT-6 Astra | $10.00 | $1.00 | $12.50 | $25.00 | $50.00 |
| GPT-6.2 Sol | $2.00 | $0.10 | $2.50 | $5.00 | $10.00 |
| GPT-6.1 Sol | $2.00 | $0.10 | $2.50 | $5.00 | $10.00 |
| GPT-6 Sol | $2.00 | $0.20 | $2.50 | $5.00 | $10.00 |
| GPT-6.1 Terra | $1.00 | $0.05 | $1.25 | $2.50 | $5.00 |
| GPT-6 Luna | $0.10 | $0.01 | $0.125 | $0.25 | $0.50 |
| GPT-5.6 Sol | $5.00 | $0.50 | $6.25 | $12.50 | $30.00 |
| GPT-5.6 Terra | $2.00 | $0.20 | $2.50 | $5.00 | $12.00 |
| GPT-5.6 Luna | $0.20 | $0.02 | $0.25 | $0.50 | $1.20 |

캐시 비율을 눈여겨볼 만합니다. Astra는 입력 $8에 캐시 입력 $0.40로 <strong>20분의 1</strong>입니다. 반대로 6 Sol은 $2 대 $0.20으로 10분의 1, Luna는 10분의 1입니다. <strong>모델마다 캐시 할인 폭이 다릅니다.</strong> 같은 대화를 길게 이어가는 워크로드라면 단가표의 입력 열만 보고 고르면 안 됩니다.

캐시 쓰기 요금도 있습니다. 30분 보존이 입력가의 1.25배, 12시간 보존이 2.5배 수준이고, <strong>읽기는 그보다 훨씬 싸다</strong>는 구조입니다. 한 번 쓰고 여러 번 읽을 때만 이득입니다.

### 6-2. 롱컨텍스트: 272,000을 넘기면 요청 전체가 다시 계산된다

모든 6.x·5.6 모델 문서에 같은 규칙이 적혀 있습니다. <strong>"272K 입력 토큰을 넘는 요청은 입력·캐시 요율이 2배, 출력이 1.5배이고, 이 요율이 요청 전체에 적용된다."</strong> Astra 발표문은 여기에 한 가지를 더합니다. Astra는 <strong>롱컨텍스트 요율이 요청 전체에 적용</strong>된다는 점이 명시적입니다(부분 적용이 아님).

즉 271,999 토큰에서 272,001 토큰으로 넘어가는 순간, <strong>앞의 27만 토큰까지 두 배로 과금</strong>됩니다. 경계 근처에서 컨텍스트를 밀어 넣는 것이 가장 비싼 실수입니다.

Astra의 롱컨텍스트 표준 요율은 모델 문서 기준 입력 $16.00, 캐시 입력 $0.80, 출력 $60.00입니다. 앞 표의 표준가($8/$0.40/$40)와 비교하면 출력이 1.5배인 것이 보입니다.

### 6-3. 속도 모드와 처리 등급

| 등급 | 배수 | 비고 |
| --- | --- | --- |
| Batch | 표준의 50% | Batch API 한정. Astra·6.2 Astra·Sol은 Flex 미지원 |
| 표준 | 1배 | 기본 |
| Fast | 2배 | 2026-07-30에 "Priority processing"에서 개명. Codex에서는 내부 id가 <code>priority</code> |
| Ultrafast | 6.2 Astra·Sol 3배(2027-02-28까지 프로모션), 이후 6배 | Codex 카탈로그에는 없음. Astra는 Ultrafast 미지원 |

Codex에서 Fast를 켜면 카탈로그의 <code>service_tiers</code> 설명이 함께 보입니다. Astra·6.2 계열·6.1 Sol은 <strong>"2x speed, increased usage"</strong>, Terra·6 Sol·Luna·5.6 계열·5.5는 <strong>"1.5x speed"</strong>입니다. 6 Sol과 Luna는 <code>default_service_tier</code>가 <code>priority</code>라서 <strong>처음부터 Fast로 시작</strong>합니다. 설정 키는 <code>service_tier</code>이고, 값으로 <code>default</code>·<code>priority</code>·<code>flex</code>를 받습니다(구 표기 <code>fast</code>도 동작). 모델이 해당 등급을 지원하지 않으면 Codex가 조용히 기본 등급으로 되돌립니다.

### 6-4. 구독(크레딧) 단가

ChatGPT 플랜으로 Codex를 쓰면 토큰 과금이 아니라 <strong>크레딧</strong>으로 계산됩니다. Codex 가격 문서의 표준 속도 단가입니다(100만 토큰당 크레딧).

| 모델 | 입력 | 캐시 입력 | 출력 |
| --- | --- | --- | --- |
| GPT-6.3 Astra | 200 | 10 | 1,000 |
| GPT-6.2 Astra | 200 | 10 | 1,000 |
| GPT-6 Astra | 250 | 25 | 1,250 |
| GPT-6.2 Sol | 50 | 2.5 | 250 |
| GPT-6.1 Sol | 50 | 2.5 | 250 |
| GPT-6 Sol | 50 | 5 | 250 |
| GPT-6.1 Terra | 25 | 1.25 | 125 |
| GPT-6 Luna | 2.5 | 0.25 | 12.5 |
| GPT-5.6 Sol | 125 | 12.5 | 750 |
| GPT-5.6 Terra | 50 | 5 | 300 |
| GPT-5.6 Luna | 5 | 0.5 | 30 |

문서에는 "GPT-6.2 Sol 기준 전형적인 Codex 작업 하나가 2–15 크레딧"이라는 기준점도 있습니다. 그리고 구독으로 쓰는 사용량에는 <strong>롱컨텍스트 할증이 없다</strong>는 문장이 6.1 Sol 문서에 명시돼 있습니다. API 키로 돌리면 붙고, 구독으로 돌리면 안 붙는 항목이 있다는 뜻입니다.

Plus·Standard Business의 5시간당 로컬 메시지 추정치는 모델에 따라 이렇게 갈립니다. 절대 한도가 아니라 추정치라는 점을 감안하고 보면, <strong>모델 선택이 곧 사용 가능한 작업량</strong>임이 드러납니다.

| 모델 | Plus | Standard Business |
| --- | --- | --- |
| GPT-6.3 Astra | 18–150 | 18–150 |
| GPT-6.2 Sol | 17–180 | 17–180 |
| GPT-6.1 Terra | 35–285 | 35–285 |
| GPT-6 Luna | 350–3,000 | 350–3,000 |

같은 Astra로도 18에서 150까지 벌어지는 이유는 문서가 직접 설명합니다. 프롬프트 길이만으로는 예측할 수 없고, 모델·컨텍스트·reasoning·도구 호출·검색·캐싱이 전부 영향을 줍니다. 하한과 상한의 차이가 <strong>8배</strong>라는 것은, 같은 모델에서도 <strong>작업을 어떻게 쪼개고 무엇을 읽히는지</strong>가 비용을 지배한다는 뜻입니다.

## 7. 그래서 한 번 돌리면 얼마인가

가정을 하나 두고 계산해 보겠습니다. Codex에서 중간 크기 작업을 한 턴 처리할 때 <strong>새 입력 50,000 + 캐시 입력 200,000 + 출력 40,000</strong>(reasoning 포함)이 발생한다고 합시다. 총 25만 입력이라 롱컨텍스트 경계(272,000) 아래입니다.

| 모델 | 표준 1턴 | Fast(2배) |
| --- | --- | --- |
| GPT-6.3 Astra | $2.08 | $4.16 |
| GPT-6.2 Astra | $2.08 | $4.16 |
| GPT-6 Astra | $2.70 | $5.40 |
| GPT-6.2 Sol | $0.52 | $1.04 |
| GPT-6.1 Sol | $0.52 | $1.04 |
| GPT-6 Sol | $0.54 | $1.08 |
| GPT-6.1 Terra | $0.26 | $0.52 |
| GPT-6 Luna | $0.03 | $0.05 |
| GPT-5.6 Sol | $1.55 | $3.10 |

같은 작업이 <strong>Astra로는 $2.08, Sol로는 $0.52, Luna로는 $0.03</strong>입니다. Astra와 Sol의 차이는 4배, Sol과 Luna의 차이는 17배입니다. 여기에 effort가 출력을 밀어 올립니다. 입력을 고정하고 출력만 바꿔 보면 이렇습니다.

| 출력 토큰(reasoning 포함) | Astra | Sol |
| --- | --- | --- |
| 10,000 | $0.88 | $0.22 |
| 25,000 | $1.48 | $0.37 |
| 60,000 | $2.88 | $0.72 |

<code>low</code>에서 <code>max</code>로 올리면 출력이 몇 배로 늘어나기 쉽고, 그만큼 턴 비용이 올라갑니다. 공식 발표문이 "medium이 점수와 작업당 비용 모두 최선"이라고 말하는 이유가 여기 있습니다. <strong>effort 상향은 품질을 사는 대신 턴당 비용을 선형 이상으로 키우는 거래</strong>입니다.

## 8. 작업 유형별 선택 가이드

공식 포지셔닝과 위 숫자를 합쳐 정리한 기준입니다. 정답이 아니라 <strong>출발점</strong>으로 쓰고, 각자 저장소에서 한두 번 비교해 보는 것이 전제입니다.

| 작업 | 모델 | effort | 이유 |
| --- | --- | --- | --- |
| 코드베이스 구조 파악·파일 찾기 | Sol | low | 읽기 위주, 도구 호출이 많고 판단은 얕음. 캐시 입력이 싸서 반복 탐색에 유리 |
| 기계적 리팩터링·포맷·테스트 이름 변경 | Sol | low–medium | 실패가 즉시 드러나고 검증이 결정적 |
| 일반 기능 구현·버그 수정 | Sol | medium | 문서가 말하는 "일상 업무" 지점. 속도·비용 균형 |
| 여러 서비스에 걸친 버그 추적, 원인 모를 테스트 실패 | Astra | high | 계획·가설 검증이 필요. 여기서 Sol의 절약은 재작업으로 돌아옴 |
| 대규모 마이그레이션(언어·프레임워크 전환) | Astra | xhigh 또는 persistent | 스스로 채점할 조건(테스트·빌드)이 있으면 persistent가 맞음 |
| 한 파일을 깊게 파는 최난도 디버깅 | Astra | max | 병렬화 이득이 적고 깊이가 중요. ultra보다 max |
| 여러 모듈을 동시에 손보는 큰 작업 | Astra | ultra | 서브에이전트 병렬화가 실제로 값을 하는 구간 |
| 로그·문서 대량 판독, 추출, 분류 | Luna | low | 정답 형태가 정해진 고볼륨 작업 |
| CI에서 커밋마다 도는 리뷰 | Sol 또는 Auto Review | medium | 판단 기준이 반복적. Auto Review는 승인 검토 전용 |
| 데모·발표용 즉답 | Sol | low + Fast | 지연이 곧 품질 |

한 줄 규칙으로 줄이면 이렇게 됩니다. <strong>틀렸을 때 바로 알 수 있으면 싼 모델·낮은 effort, 틀렸을 때 조용히 지나가면 비싼 모델·높은 effort.</strong> 테스트가 잡아 주는 작업에 Astra와 max를 쓰는 것은 대체로 낭비이고, 테스트가 없는 리팩터링에 Luna를 쓰는 것은 대체로 사고입니다.

## 9. 설정 레시피

### 기본값을 바꾸기

<code>~/.codex/config.toml</code>에 이렇게 둡니다.

```toml
model = "gpt-6.2-sol"
model_reasoning_effort = "medium"
model_verbosity = "low"          # Responses API 전용
model_reasoning_summary = "none" # reasoning 요약 표시 끄기
```

<code>model_verbosity</code>는 Responses API를 쓰는 제공자에서만 적용되고 Chat Completions 제공자는 무시합니다. <code>model_reasoning_summary</code>는 <code>auto</code>·<code>concise</code>·<code>detailed</code>·<code>none</code> 중 하나이고, Astra 카탈로그의 기본은 <code>none</code>입니다. 즉 기본 상태에서는 reasoning 요약이 화면에 나오지 않습니다. 과정을 보고 싶으면 여기를 켜야 합니다.

### 작업별로 묶어 두기

프로파일 파일을 따로 만들면 모델과 effort를 함께 고정할 수 있습니다. 상속 구조라서 바뀌는 값만 적으면 됩니다.

```toml
# ~/.codex/deep-review.config.toml
model = "gpt-6.3-astra"
model_reasoning_effort = "high"
approval_policy = "on-request"
```

```bash
codex --profile deep-review
codex exec --profile deep-review "review this change"
```

0.134.0부터 <code>config.toml</code> 안의 <code>[profiles.이름]</code> 테이블은 읽지 않습니다. 반드시 <code>~/.codex/이름.config.toml</code> 파일로 분리해야 합니다.

### 한 번만 다르게

```bash
# 모델만 바꾸기
codex -m gpt-6.1-terra
codex exec -m gpt-6.2-sol "Review the current changes"

# 임의 키 덮어쓰기(값은 TOML로 파싱됨)
codex --config model_reasoning_effort='"high"'
```

### 컨텍스트를 늘릴 때

```toml
model = "gpt-6.3-astra"
model_context_window = 600000
```

Astra·Sol 모두 상한은 872,000입니다. 다만 272,000을 넘는 순간 <strong>요청 전체가 롱컨텍스트 요율</strong>이므로, API 키로 돌린다면 올리기 전에 비용을 다시 계산해야 합니다. 구독 사용량에는 롱컨텍스트 할증이 없다는 점도 함께 기억해 둘 만합니다.

## 10. 자주 밟는 함정

- <strong>카탈로그 기본 effort와 API 기본값이 다릅니다.</strong> Codex에서 Astra·Sol 계열은 <code>low</code>로 시작하지만, API 문서에서 6.1 Sol·6 Sol·6 Luna의 기본은 <code>medium</code>입니다. 같은 모델인데 Codex가 "덜 똑똑한" 느낌을 준다면 이 차이부터 확인하세요.
- <strong>모델을 바꾸면 effort가 조용히 내려갑니다.</strong> 지원하지 않는 값은 가장 가까운 하위 값으로 대체되고, 경고도 설정 파일 흔적도 남지 않습니다.
- <strong>ultra를 "더 깊은 추론"으로 오해하는 것.</strong> 실제 요청은 <code>xhigh</code>이고, 차이는 서브에이전트 위임 정책입니다. 토큰은 병렬로 늘어납니다.
- <strong>persistent를 습관적으로 켜는 것.</strong> 공식 문서가 사용량 한도에 더 빨리 닿는다고 경고합니다. <code>Resting</code> 상태에서는 모델 토큰을 쓰지 않지만, 깨어날 때마다 검사·수정에 토큰을 씁니다.
- <strong>272,000 경계 무시.</strong> 한 토큰 차이로 요청 전체 요율이 두 배가 됩니다. 큰 파일을 통째로 넣는 습관이 가장 비쌉니다.
- <strong>AGENTS.md와 MCP를 방치하는 것.</strong> 공식 문서의 사용량 절약 팁 첫 항목이 프롬프트 크기, 그다음이 AGENTS.md 축소와 MCP 서버 수 제한입니다. MCP 서버 하나하나가 매 메시지에 컨텍스트를 얹습니다.
- <strong>Fast를 기본으로 켜 두는 것.</strong> 6 Sol·Luna는 <code>default_service_tier</code>가 <code>priority</code>라서 처음부터 Fast입니다. "왜 이렇게 빨리 한도가 차지" 싶으면 여기부터 봅니다.
- <strong>레거시 모델에 남아 있는 것.</strong> 5.6 계열과 5.5에는 <code>upgrade</code> 안내가 붙어 있습니다. 카탈로그에서 사라지기 전에 프로파일을 정리하는 편이 좋습니다.
- <strong>모델이 지원하지 않는 등급을 설정하는 것.</strong> <code>service_tier</code>가 <code>priority</code>나 <code>ultrafast</code>인데 모델이 지원하지 않으면 Codex가 기본 등급으로 되돌립니다. 조용히 바뀌는 종류의 설정입니다.

## 11. 이 글에서 확인하지 못한 것

정직하게 남겨 둡니다.

- <strong>Sol·Terra·Luna의 모델 간 비교 벤치마크 표는 공개본을 찾지 못했습니다.</strong> Astra만 발표문에 표가 있습니다. 그래서 선택 가이드의 근거는 벤치마크가 아니라 포지셔닝·가격·사용량 추정치입니다.
- <strong>effort별 실제 지연시간·토큰 배율의 공식 수치</strong>는 모델별로 공표되어 있지 않습니다. "출력이 몇 배가 된다"는 서술은 계산 예시를 위한 가정입니다.
- <strong>0.178.0 이후의 동작 변화</strong>는 릴리스 노트 수준만 확인했습니다(모델 카탈로그는 동일). <code>/status</code>의 월 지출 표시, <code>/persistent</code> 토글, <code>Tab</code> 조향은 0.178.0부터입니다.
- 울트라파스트는 Codex 카탈로그에 없어서 CLI에서 선택 가능한지 확인하지 못했습니다. API 기준으로 Astra는 미지원, 6.2 Astra·Sol은 프로모션 가격이 적용 중입니다.

## 정리

0.177.3의 모델 선택은 세 층으로 나눠 보면 단순해집니다.

1. <strong>어떤 모델인가</strong> — 12개가 선택기에 있고, 기본은 GPT-6.3 Astra. 컨텍스트 기본값은 Astra 272,000 / Sol 500,000이고 최대 872,000까지 열 수 있습니다.
2. <strong>얼마나 생각하는가</strong> — 선택지는 모델이 광고하는 값입니다. Astra는 <code>low</code>에서 <code>persistent</code>까지, Luna는 <code>max</code>까지. <code>ultra</code>는 effort가 아니라 위임 정책이고, <code>persistent</code>는 effort를 비우는 값입니다.
3. <strong>얼마를 내는가</strong> — 입력·캐시·출력 단가가 모델마다 다르고, 롱컨텍스트·Fast·Batch가 배수로 얹힙니다. reasoning 토큰은 출력으로 과금됩니다.

이 글의 결론은 하나입니다. <strong>모델을 올리는 것보다 작업을 쪼개는 것이 먼저이고, effort를 올리는 것보다 검증 수단을 붙이는 것이 먼저입니다.</strong> 테스트가 잡아 주는 일에는 싼 모델과 낮은 effort로 충분하고, 아낀 비용은 조용히 틀릴 수 있는 곳에 몰아 쓰는 편이 전체적으로 낫습니다.
