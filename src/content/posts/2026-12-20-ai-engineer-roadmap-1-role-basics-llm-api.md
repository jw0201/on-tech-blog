---
title: "AI Engineer 학습 로드맵 ①: 역할 정의부터 기초 체력, LLM API와 프롬프트·구조화 출력까지"
description: "AI Engineer의 역할 정의부터 기초 체력, 2026년 12월 기준 LLM API의 토큰·컨텍스트 창·가격·타임아웃·Rate Limit, 프롬프트 설계, Pydantic·Zod 구조화 출력을 4주 학습 시간표와 함께 정리합니다. 4부작 로드맵의 1부입니다."
pubDate: 2026-12-20T11:23:00+09:00
tags: ["AI Engineer", "로드맵", "LLM", "프롬프트", "구조화출력"]
draft: false
---

"AI 에이전트는 만들어 봤는데, AI Engineer의 기본기를 물으면 어디서부터 답해야 할지 막막하다"는 질문이 많습니다. 2026년 12월, LLM API 몇 줄로 데모를 만드는 일은 쉽지만 <strong>비용·모델 선택·출력 보장을 숫자로 설명하는 개발자</strong>는 드뭅니다.

이 글은 「AI Engineer 학습 로드맵」 4부작의 1부로, 역할 정의·기초 체력·LLM API·프롬프트·구조화 출력만 다루고 2부 RAG·3부 에이전트·4부 평가는 지도에서 자리만 확인합니다. 기준일은 2026년 12월 20일이고, 버전·가격·API 제약은 이날 PyPI·npm과 OpenAI·Anthropic 공식 문서에서 확인했습니다.

## 핵심 요약(TL;DR)

- <strong>AI Engineer는 모델을 학습시키는 사람이 아니라, 이미 학습된 모델 위에 제품 기능을 만드는 사람입니다.</strong> 프롬프트·검색·도구 호출·평가·비용과 지연을 다룹니다.
- <strong>기초 체력은 Python(또는 TypeScript), 비동기 I/O, HTTP와 Git, 데이터 모델링(Pydantic·Zod) 네 가지입니다.</strong> 2026년 12월 기준 공식 SDK는 Python 3.10 이상을 요구합니다.
- <strong>LLM API는 컨텍스트 창·토큰 가격·타임아웃·재시도 기본값을 먼저 읽고 씁니다.</strong> 추론 모델은 `temperature` 대신 `reasoning.effort`·`output_config.effort`로 생각의 양을 조절하고, 구조화 출력은 문법·스키마까지만 보장하므로 의미 검증은 코드가 맡습니다.

## 1. AI Engineer는 무엇을 하는 사람인가요?

AI Engineer는 OpenAI·Anthropic·Google 등이 이미 학습해 둔 파운데이션 모델을 API로 불러, 사용자가 쓰는 기능과 제품을 만드는 소프트웨어 엔지니어입니다. 칩 후옌의 《AI Engineering》(O'Reilly, 2025)도 "이미 준비된 기반 모델로 애플리케이션을 만드는 일"로 정의합니다.

세 직군은 <strong>모델에 무엇을 하는가</strong>로 갈립니다.

| 구분 | AI Engineer | ML Engineer | 데이터 사이언티스트 |
| --- | --- | --- | --- |
| 핵심 질문 | AI로 이 기능을 안정적으로 만드나? | 모델을 학습·배포해 계속 운영하나? | 데이터가 말하는 것은 무엇인가? |
| 모델과의 관계 | API로 기성 모델 사용 | 직접 학습·튜닝·서빙 | 통계·실험으로 분석 |
| 하는 일 | 프롬프트, 검색(RAG), 도구 호출, 구조화 출력, 평가, 비용·지연 조절 | 학습 파이프라인, 피처 스토어, 서빙, MLOps, 드리프트 감시 | SQL 분석, A/B 테스트 설계, 예측, 대시보드 |
| 측정 기준 | 작업 성공률, 평가 통과율, 요청당 비용과 지연 | 홀드아웃 품질, 서빙 지연, 가동률 | 의사결정에 기여한 정도, 실험의 재현성 |

스타트업에서는 한 사람이 셋을 겸하기도 하고, 대기업에서는 직함이 달라도 일이 겹칩니다. 직함보다 <strong>공고의 책임과 면접 과정</strong>을 읽어야 합니다. AI Engineer 면접은 "10,000개 문서 위에 상담 도우미를 설계하라" 같은 LLM 시스템 설계, RAG·에이전트·평가 질문, 백엔드 코딩 라운드로 구성됩니다.

### 이 시리즈의 지도

- <strong>1부(이 글)</strong>: 역할 정의, 기초 체력, LLM API, 프롬프트 설계와 구조화 출력
- <strong>2부(12월 20일 16:32)</strong>: RAG – 임베딩, 청크, 벡터DB, 검색 품질(Reranking·GraphRAG). 지금은 "검색한 문서를 근거로 답하는 방식"만 기억하면 됩니다.
- <strong>3부(19:23)</strong>: AI 에이전트 – 도구 호출(Tool Calling), 메모리, MCP 실전
- <strong>4부(23:11)</strong>: 평가(Evals), 트레이싱, 가드레일, 비용 최적화와 포트폴리오

## 2. 기초 체력은 무엇인가요?

AI Engineer의 기초 체력은 머신러닝 수학이 아니라 <strong>제품을 굴리는 소프트웨어 기본기</strong>입니다. Python(또는 TypeScript), 비동기 I/O, HTTP와 Git, 데이터 모델링 네 가지입니다.

- <strong>Python 또는 TypeScript</strong>: SDK·평가·데이터 라이브러리는 Python이 우선이고, 웹 제품에는 TypeScript가 필요합니다. 2026-12-20 기준 `openai` 3.74.1·`anthropic` 2.23.0은 Python 3.10 이상, `pydantic-ai` 2.83.0은 3.11 이상입니다. Python 3.12+, Node 22 이상 LTS를 권합니다(Node 20은 지원 종료).
- <strong>비동기 I/O</strong>: 요청이 응답을 기다리는 동안 다른 요청을 함께 보내는 방식입니다. LLM 호출은 몇 초에서 몇십 초가 걸리므로, 동기 루프로 10개를 순서대로 보내면 10배 느립니다. `asyncio.gather`·`AsyncOpenAI`, `Promise.all`이 출발점입니다.
- <strong>HTTP와 Git</strong>: 상태 코드(429는 한도 초과, 400은 잘못된 요청, 500번대는 서버 오류), 헤더, JSON 직렬화를 읽을 줄 알아야 오류를 복구합니다. 프롬프트와 평가 문제도 코드처럼 Git으로 버전을 남깁니다.
- <strong>데이터 모델링</strong>: 입출력 데이터의 모양을 코드로 정의하는 일입니다. Python은 Pydantic, TypeScript는 Zod를 씁니다. 둘 다 <strong>타입 정의와 검증을 한 곳에서</strong> 해 주고, 구조화 출력 스키마의 원본이 됩니다.

## 3. LLM API의 기본기는 무엇인가요?

LLM API를 쓸 때 먼저 읽어야 할 것은 함수 이름이 아니라 <strong>토큰, 컨텍스트 창, 가격, 스트리밍, 타임아웃·재시도, Rate Limit</strong> 여섯 가지입니다.

<strong>토큰</strong>은 모델이 글을 읽고 쓰는 최소 단위로, 글자나 단어보다 작은 조각입니다. "안녕하세요"도 토크나이저에 따라 여러 토큰으로 쪼개집니다. <strong>컨텍스트 창</strong>은 한 요청에서 모델이 한꺼번에 볼 수 있는 토큰의 상한으로, 작업 기억의 크기입니다. 입력 토큰과 출력 토큰(추론 과정의 <strong>추론 토큰</strong> 포함)이 모두 이 안에 들어가며, 넘치면 앞부분이 잘리거나 요청이 실패합니다.

### 토큰과 컨텍스트 창이란?

2026년 12월 현재 대표 모델의 스펙과 가격은 다음과 같습니다(1백만 토큰당 미국 달러, 표준 요금).

| 모델 | 컨텍스트 창 | 최대 출력 | 입력 | 캐시 입력 | 출력 |
| --- | --- | --- | --- | --- | --- |
| OpenAI `gpt-6.3-astra` | 1,050,000 | 128,000 | $8 (272K 초과 시 $16) | $0.40 | $40 (초과 시 $60) |
| Claude Opus 5.5 | 1,000,000 | 128,000 | $4 | $0.20 | $20 |
| Claude Sonnet 5.5 | 1,000,000 | 128,000 | $2 | $0.10 | $10 |

- <strong>가격은 입력과 출력이 다릅니다.</strong> 출력 단가가 입력보다 비쌉니다. Claude Opus 5.5로 입력 2,000토큰·출력 500토큰이면 2,000 ÷ 1,000,000 × $4 + 500 ÷ 1,000,000 × $20 = $0.018, 1,000번이면 $18입니다.
- <strong>추론 토큰도 과금됩니다.</strong> 화면에 보이지 않는 추론 토큰도 컨텍스트 창을 차지하고 출력 토큰으로 과금됩니다. 응답의 `usage.output_tokens_details.reasoning_tokens`에서 실제 양을 봅니다.
- <strong>롱컨텍스트 요금 함정</strong>: `gpt-6.3-astra`는 입력이 272,000토큰을 넘으면 <strong>요청 전체</strong>가 입력 $16·출력 $60으로 바뀝니다. 넘친 부분만 비싸지는 것이 아닙니다.
- <strong>캐시 입력</strong>은 같은 긴 지시문·문서를 반복해 보낼 때 싸게 읽는 가격입니다. 반복되는 앞부분을 유지하는 것이 비용 절감의 기본입니다.

### 스트리밍·타임아웃·재시도 기본값은 어떻게 되나요?

<strong>스트리밍</strong>은 답 전체가 완성될 때까지 기다리지 않고 토큰이 만들어지는 대로 조금씩 받는 방식으로, 첫 글자가 보이기까지의 시간을 줄여 줍니다. 2026년 12월 기준 OpenAI·Anthropic 파이썬 SDK의 기본값은 둘 다 <strong>타임아웃 10분(연결 5초), 재시도 2회</strong>입니다. 재시도 2회는 원래 요청을 포함해 최대 3번 시도한다는 뜻이고 타임아웃 실패도 다시 시도하므로, 최악의 경우 30분을 기다립니다. <strong>용도별 타임아웃과 <code>max_retries</code>를 직접 정하는 것</strong>이 안전합니다.

```python
import os, time
from openai import OpenAI

client = OpenAI(
    api_key=os.environ["OPENAI_API_KEY"],
    timeout=30.0,   # 기본 600초 대신 요청별 상한
    max_retries=1,  # 기본 2회. 재시도까지 포함한 총 시간을 계산한다
)

started = time.perf_counter()
stream = client.responses.create(
    model="gpt-6.3-astra",
    reasoning={"effort": "low"},
    input="LLM API의 컨텍스트 창을 3문장으로 설명해 주세요.",
    stream=True,
)
first_token_at = None
for event in stream:
    if event.type == "response.output_text.delta":
        first_token_at = first_token_at or time.perf_counter() - started
        print(event.delta, end="", flush=True)
    elif event.type == "response.completed":
        u = event.response.usage
        print(f"\n첫 토큰 {first_token_at:.2f}s · 입력 {u.input_tokens} · 출력 {u.output_tokens}")
```

<strong>Rate Limit</strong>은 일정 시간 동안 쓸 수 있는 요청 수(RPM)와 토큰 수(TPM)의 상한입니다. 예를 들어 `gpt-6.3-astra`의 Build 티어는 분당 요청 5,000·토큰 1,000,000입니다. 넘으면 HTTP 429가 오고, 헤더의 `retry-after`와 `x-ratelimit-remaining-tokens`로 얼마나 남았고 언제 다시 보낼지 알 수 있습니다. SDK 위에 재시도 루프를 또 얹으면 요청이 곱해지므로 한 겹만 둡니다. OpenAI는 급격한 트래픽 증가 시 429 `slow_down`, 모델 과부하 시 503 `server_is_overloaded`를 구분해 돌려줍니다.

### Temperature는 어떻게 써야 하나요?

2026년 12월 기준 대표 추론 모델에서는 <strong>Temperature를 아예 보내지 않습니다.</strong> GPT-6.3 Astra는 `temperature`를 보내면 400 "Unsupported parameter"로 거절하고, Anthropic은 API 버전 2026-10-21부터 모든 모델에서 `temperature`·`top_p`·`top_k`를 보내면 400 오류를 돌려줍니다. 대신 <strong>생각의 양</strong>을 조절합니다.

- OpenAI `reasoning.effort`와 Anthropic `output_config.effort` 모두 `low`·`medium`·`high`·`xhigh`·`max` 5단계입니다(기본값: Astra·Opus 5.5 `medium`, Sonnet 5.5·Fable 5.2 `high`).

Temperature를 0으로 두던 습관은 버리세요. Anthropic 문서도 "0으로 둬도 같은 출력이 보장된 적은 없다"고 적고, 지금은 프롬프트로 행동을 잡으라고 안내합니다. 낮은 지연·비용이 필요하면 effort를 먼저 낮추고, 평가로 품질이 버티는지 확인합니다.

## 4. 프롬프트는 어떻게 설계해야 하나요?

좋은 프롬프트는 멋진 문장이 아니라 <strong>다섯 가지를 빠짐없이 정한 작업 명세</strong>입니다. 역할과 목표, 입력 범위, 출력 형식, 실패 시 행동, 예시입니다. 출력 형식과 거부 규칙은 프롬프트 밖 코드(스키마·검증)와 함께 잡아야 합니다.

- <strong>시스템 프롬프트</strong>: 사용자 질문 앞에 붙는 "이 AI가 지킬 규칙"입니다. OpenAI Responses API는 최상위 `instructions`(또는 developer 메시지), Anthropic Messages API는 `system` 파라미터로 따로 받습니다. 다만 GPT-6.2 이상 Responses API는 최상위 `instructions`를 `input` 뒤에 붙여 캐시 적중에도 비캐시 단가를 매기므로, 반복되는 규칙은 `input` 맨 앞 developer 메시지로 넣어야 캐시에 유리합니다.
- <strong>Few-shot(예시 제공)</strong>: 원하는 입출력 예시 몇 개를 먼저 보여 주는 방식입니다. 형식과 난이도 기준을 가르칠 때 효과가 크지만, 예시 내용을 모델이 베끼지 않도록 실제 데이터와 무관한 짧은 예시를 씁니다.
- <strong>경계와 거부 규칙</strong>: "제공된 문서에 답이 없으면 추측하지 말고 unknown으로 답하라"처럼 <strong>실패했을 때의 행동</strong>을 명시합니다. 환각(hallucination, 그럴듯하지만 틀린 내용을 지어내는 것)은 완전히 막을 수 없으므로, 범위를 좁히고 근거를 요구하는 편이 낫습니다.
- <strong>생각의 양은 프롬프트가 아니라 effort로</strong>: 추론 모델은 "단계적으로 생각해 봐" 문구 없이도 스스로 생각합니다. 어려우면 `effort`를 올리고, 쉬운 분류·추출이면 낮춥니다.
- <strong>버전 관리</strong>: 프롬프트를 코드 안 문자열로 두지 말고 `prompts/v3.md`처럼 파일로 두고, 평가 세트(4부) 점수와 함께 커밋합니다.

## 5. 구조화 출력은 무엇을 보장하나요?

<strong>구조화 출력(Structured Output)</strong>은 모델이 자유 텍스트 대신 정해진 JSON Schema에 맞는 JSON을 내게 하는 기능입니다. <strong>JSON Schema</strong>는 "어떤 키가 있고, 어떤 타입이며, 무엇이 필수인지" 적은 설계도입니다. 2026년 12월 기준 OpenAI·Anthropic 모두 <strong>문법(유효한 JSON)과 스키마(타입·필수 필드)까지만 보장</strong>하고, 값의 정합성이나 업무 규칙은 애플리케이션이 검증해야 한다고 명시합니다.

OpenAI strict 모드의 규칙은 세 가지입니다. 모든 객체에 `additionalProperties: false`를 적고, 모든 프로퍼티를 `required`에 넣고(선택 필드는 키를 빼는 대신 nullable), 루트는 객체여야 합니다. Pydantic과 Zod가 이 규칙을 대신 맞춰 줍니다.

```python
from pydantic import BaseModel, Field
from openai import OpenAI

class JobPosting(BaseModel):
    title: str = Field(description="채용 공고 제목")
    seniority: str = Field(description="시니어/미드/주니어")
    skills: list[str] = Field(description="요구 기술")
    salary_note: str | None = Field(description="없으면 null")

client = OpenAI(timeout=30.0, max_retries=1)
response = client.responses.parse(
    model="gpt-6.3-astra",
    reasoning={"effort": "low"},
    input="제목: 백엔드 시니어 엔지니어 · 요구: Python, Kafka, Kubernetes · 급여: 협의",
    text_format=JobPosting,  # strict 스키마 전송과 파싱
)
posting = response.output_parsed
```

Python은 `client.responses.parse(..., text_format=모델)`로 스키마 전송과 응답 파싱을 한 번에 하고, Anthropic은 `client.messages.parse(..., output_format=모델)`을 씁니다. TypeScript는 Zod로 같은 일을 합니다.

```typescript
import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod/v4";

const JobPosting = z.object({
  title: z.string(),
  skills: z.array(z.string()),
  salary_note: z.string().nullable(),  // 선택 필드는 nullable
});

const client = new OpenAI({ timeout: 30000, maxRetries: 1 });
const response = await client.responses.parse({
  model: "gpt-6.3-astra",
  input: "공고에서 제목과 기술 스택을 뽑아 주세요.",
  text: { format: zodTextFormat(JobPosting, "job_posting") },
});
console.log(response.output_parsed);
```

- <strong>Zod 4</strong>는 `z.toJSONSchema(schema)`로 스키마를 JSON Schema로 바꾸며, `zodTextFormat`은 strict 변환과 응답 검증을 함께 합니다. Anthropic TS SDK에는 `zodOutputFormat`이 있습니다.
- <strong>구조화 출력도 실패합니다.</strong> 모델이 거부(refusal)하거나 `max_output_tokens`에 걸려 JSON이 잘릴 수 있고, 합계가 맞지 않는 같은 의미 오류는 스키마가 잡지 못합니다. 스트리밍 부분 JSON과 검증 실패 복구는 앞선 글 「AI 에이전트 구조화 출력과 스트리밍 설계」에서 다뤘습니다.

## 6. 1부 4주 학습 시간표(제안)

주당 8–10시간, 총 32–40시간 기준의 제안입니다. 각 주차 산출물은 저장소에 남겨 포트폴리오의 첫 장으로 씁니다.

| 주차 | 주제 | 핵심 내용 | 산출물 |
| --- | --- | --- | --- |
| 1주차 (8–10시간) | 기초 체력 | Python 3.12+ 또는 TypeScript, `asyncio`·`Promise.all`, HTTP 상태 코드, Git, Pydantic·Zod 모델 | API 키를 환경변수로 읽어 JSON을 주고받는 CLI |
| 2주차 (8–10시간) | LLM API | 토큰·컨텍스트·가격 계산, `responses.create`·`messages.create`, 스트리밍, 타임아웃·재시도, `usage` 기록 | 같은 프롬프트를 두 모델로 돌려 비용·첫 토큰·토큰 수를 비교한 표 |
| 3주차 (8–10시간) | 프롬프트 설계 | 시스템 프롬프트, Few-shot, 거부 규칙, effort 조절, 버전 관리 | 프롬프트 3개 버전과 버전별 출력·비용 비교 |
| 4주차 (8–10시간) | 구조화 출력 | JSON Schema strict 규칙, Pydantic·Zod, `parse` 헬퍼, 거부·잘림 처리 | 공고 텍스트를 정해진 스키마로 뽑는 CLI와 파싱 성공률·토큰 기록 |

학습을 마쳤는지는 "코드를 따라 쳤는가"가 아니라 <strong>비용과 실패를 숫자로 말할 수 있는가</strong>로 확인합니다. "요청당 입력 1,800·출력 400토큰이라 1,000건에 약 $X, 첫 토큰 1.2초, 타임아웃 30초·재시도 1회"처럼 말할 수 있으면 됩니다.

## 자주 묻는 질문(FAQ)

### Q1. AI Engineer가 되려면 딥러닝 수학이나 파인튜닝을 깊게 알아야 하나요?

아니요. 첫 채용 기준은 API로 모델을 불러 제품 기능을 안정적으로 만드는 능력입니다. 선형대수·확률·평가 지표의 기초는 검색과 평가를 이해하는 데 도움이 되고, 파인튜닝은 프롬프트·검색·구조화 출력으로 안 될 때의 다음 수단입니다.

### Q2. Python과 TypeScript 중 무엇을 먼저 배워야 하나요?

Python을 먼저 권합니다. 평가·데이터·에이전트 프레임워크가 Python을 우선 지원합니다. 웹 서버·프론트엔드와 붙는 일이 많다면 TypeScript도 익히세요. 두 생태계 모두 공식 SDK와 Pydantic·Zod 헬퍼가 있습니다.

### Q3. Temperature를 0으로 두면 같은 결과가 항상 나오나요?

2026년 12월 기준 주요 추론 모델은 `temperature`를 받지 않습니다. GPT-6.3 Astra는 400 오류를 내고, Anthropic은 API 버전 2026-10-21부터 모든 모델에서 거절합니다. 이전 모델에서도 0이 같은 출력을 보장하지 않았습니다. effort로 생각의 양을 조절하고, 출력 형식은 구조화 출력으로 고정하세요.

### Q4. 구조화 출력을 쓰면 검증 코드가 필요 없나요?

필요합니다. 구조화 출력은 유효한 JSON과 스키마 적합성까지만 보장합니다. 거부 응답, 토큰 한도로 잘린 응답, 스키마로 표현할 수 없는 업무 규칙(합계 일치, ID 중복, 권한)은 직접 검증하고 실패 시 재질문·사람 대기열로 보내야 합니다.

### 다음 편 예고

2부(12월 20일 16:32)는 <strong>RAG·임베딩·벡터DB·검색 품질 개선</strong>입니다. 임베딩(문장을 숫자 벡터로 바꿔 의미의 가까움을 재는 것)의 원리, 청크 나누기, 벡터DB 선택, 하이브리드 검색과 리랭킹(Reranking), GraphRAG까지 다룹니다.

## 정리

AI Engineer의 1부 범위는 화려하지 않습니다. <strong>이미 학습된 모델을 API로 부르고, 토큰·컨텍스트·가격·타임아웃을 읽고, 프롬프트로 경계를 좁히고, Pydantic·Zod로 출력 계약을 코드에 박는 일</strong>입니다. 이 네 가지가 손에 붙으면 2부 RAG, 3부 에이전트, 4부 평가가 자연스럽게 이어집니다.

### 참고한 자료

- OpenAI: GPT-6.3 Astra https://developers.openai.com/api/docs/models/gpt-6.3-astra · Pricing https://developers.openai.com/api/docs/pricing · Reasoning https://developers.openai.com/api/docs/guides/reasoning · Rate limits https://developers.openai.com/api/docs/guides/rate-limits · Structured outputs https://developers.openai.com/api/docs/guides/structured-outputs
- Anthropic: Models https://platform.claude.com/docs/en/models/overview · Pricing https://platform.claude.com/docs/en/about-claude/pricing · Opus 5.5 migration https://platform.claude.com/docs/en/models/opus-5-5/migration-guide · Effort https://platform.claude.com/docs/en/build-with-claude/effort
- SDK·Zod: openai-node 구조화 출력 https://github.com/openai/openai-node/blob/main/docs/structured-outputs.md · Anthropic TS helpers https://github.com/anthropics/anthropic-sdk-typescript/blob/main/helpers.md · Zod JSON Schema https://zod.dev/json-schema
- 버전(2026-12-20, PyPI·npm): openai 3.74.1 · anthropic 2.23.0 · pydantic 2.14.4 · pydantic-ai 2.83.0 · zod 4.6.7 · openai-node 7.80.0 · @anthropic-ai/sdk 1.23.0
