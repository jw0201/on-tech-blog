---
title: "AI 에이전트 구조화 출력과 스트리밍 설계: Strict JSON Schema, 부분 파싱, 검증 실패 복구"
description: "Structured Outputs는 완성된 JSON의 스키마를 보장할 뿐, 거부·잘림·업무 규칙 위반을 막아 주지는 않습니다. OpenAI와 Anthropic의 2026년 12월 1차 스펙, PydanticAI·LangChain·jiter의 스트리밍 부분 파싱을 비교하고, 미리보기와 커밋을 가르는 UI 상태 기계·롤백 패치·교정 루프를 로컬에서 실행한 Python 데모로 정리합니다."
pubDate: 2026-12-18T20:50:00+09:00
tags: ["AI Agent", "Structured Output", "Streaming", "JSON Schema", "OpenAI", "Anthropic", "PydanticAI", "LangChain", "jiter", "Python"]
draft: false
---

"회의록에서 릴리스 작업 계획을 뽑아서 화면에 바로 띄워 줘." 에이전트에게 흔한 요청입니다. 스트리밍으로 JSON이 한 글자씩 도착하면 화면에는 제목과 작업 목록이 차례로 그려집니다. 그런데 스트림이 끝나고 나서 합계를 검증해 보니 <code>total_hours</code>가 작업 시간의 합과 다릅니다. 이미 사용자는 "14시간"이라고 확정된 것처럼 본 뒤입니다. 또는 토큰 한도에 걸려 JSON이 중간에서 잘렸는데, 화면에는 앞의 두 작업만 그럴듯하게 남아 있습니다.

OpenAI 문서는 Structured Outputs의 범위를 한 문장으로 못 박습니다. "완성되고 거부되지 않은 모델 출력을 공급한 JSON Schema에 맞춘다.애플리케이션은 여전히 거부(refusal), 불완전한 응답(incomplete), API 오류, 그리고 스키마가 표현하지 못하는 업무 규칙을 검증해야 한다." Anthropic 문서도 "스키마 준수를 보장한다"고 적으면서, 같은 페이지 아래에 <code>stop_reason</code>이 <code>refusal</code>이거나 <code>max_tokens</code>인 예외를 따로 적어 둡니다.

이 글은 <strong>구조화 출력을 스트리밍하면서, 어디까지를 미리 그려도 안전한지</strong>, 그리고 스트림이 끝난 뒤 검증이 실패했을 때 무엇을 되돌리고 어떻게 교정할지를 다룹니다. 앞선 글들에서 PydanticAI와 LangGraph 비교, 도구 호출 실패 복구와 재시도 예산, 메모리 계층, MCP 무상태 스펙, 멀티 에이전트 오케스트레이션은 이미 다뤘으므로 여기서 반복하지 않습니다. 이 글은 <strong>출력 계약, 스트리밍 조각, 커밋/롤백 경계</strong>에 집중합니다.

글에 인용한 스펙과 기본값은 2026년 12월 18일에 OpenAI Structured outputs 가이드와 openai-python 헬퍼 문서, Anthropic Structured outputs·stop reasons·streaming 문서, PydanticAI output·retries·result 문서, Pydantic 부분 검증 문서와 jiter 부분 파싱 문서, LangChain structured output·streaming 문서와 JsonOutputParser 레퍼런스, Anthropic SDK의 스트리밍 예제를 직접 열어 확인한 값입니다. 마지막 장의 Python 데모는 이 글을 쓰면서 로컬(Python 3.12.16, pydantic 2.14.4, jiter 0.21.0)에서 실제로 실행해 출력까지 확인했습니다.

## 한눈에 정리

- <strong>보장은 세 겹이고, 벤더가 책임지는 건 두 겹까지입니다.</strong> 문법(유효한 JSON)과 스키마(타입·필수 필드·enum)는 제약 디코딩이 막아 주지만, 의미(합계 일치·ID 유일성·참조 무결성)는 애플리케이션 검증 몫입니다. OpenAI도 Anthropic도 "업무 규칙은 직접 검증하라"고 명시합니다.
- <strong>OpenAI strict는 모든 필드가 <code>required</code>입니다.</strong> 선택 필드는 키를 <code>required</code>에 두고 값 타입을 nullable(<code>["string", "null"]</code>)로 바꾸는 방식입니다. 모든 객체에 <code>additionalProperties: false</code>가 필요하고, 루트는 객체여야 하며 <code>anyOf</code>일 수 없습니다. <code>$defs</code>/<code>$ref</code>와 재귀 스키마는 지원됩니다.
- <strong>OpenAI의 크기 한도도 기억할 만합니다.</strong> 객체 프로퍼티 총 5,000개, 중첩 10단계, 이름·enum·const 문자열 총 120,000자, enum 값 총 1,000개(문자열 enum 하나에 250개를 넘으면 그 enum 문자열 합계 15,000자)입니다. 한도를 넘기면 아니라 지원하지 않는 키워드를 쓰면 <code>strict: true</code> 요청 자체가 오류입니다.
- <strong>Anthropic은 <code>output_config.format</code>입니다.</strong> 예전 <code>output_format</code>은 deprecated이고, 베타 헤더(<code>structured-outputs-2025-11-13</code>)는 그 옛 경로에만 필요합니다. Python SDK v1.0 이상에서 <code>output_format={...}</code>에 딕셔너리를 넘기면 <code>TypeError</code>가 나고, <code>parse()</code>·<code>stream()</code>에 Pydantic 모델을 넘기는 방식은 그대로 <code>output_config</code>로 변환됩니다.
- <strong>Anthropic의 제약은 OpenAI보다 좁습니다.</strong> 재귀 스키마, <code>oneOf</code>, <code>not</code>, 숫자·문자열 제약(<code>minimum</code>, <code>minLength</code> 등), <code>minItems</code>의 2 이상 값은 지원하지 않습니다. SDK 헬퍼는 지원하지 않는 제약을 지우고 필드 <code>description</code>에 적어 보내며, 응답은 원래 스키마로 로컬 검증합니다. <code>additionalProperties</code>는 <code>false</code>만 되므로 임의 키 맵은 <code>{key, value}</code> 객체의 배열로 바꿔야 합니다.
- <strong>문법 컴파일과 캐시를 알아야 지연을 설명할 수 있습니다.</strong> Anthropic은 처음 보는 스키마에 문법 컴파일 지연이 붙고, 컴파일 결과를 마지막 사용부터 24시간 캐시합니다. 스키마 구조나 도구 집합이 바뀌면 캐시가 무효화되고 <code>name</code>·<code>description</code>만 바꾸면 유지됩니다. <code>output_config.format</code>을 바꾸면 해당 대화의 프롬프트 캐시는 무효화되고, 스키마 설명용 시스템 프롬프트가 추가되어 입력 토큰이 조금 늘어납니다.
- <strong>강제 방식은 세 가지입니다.</strong> Tool Output(출력 전용 도구의 인자 스키마로 강제), Native Output(제공자 네이티브 Structured Outputs), Prompted Output(프롬프트에 스키마를 넣고 파싱). PydanticAI의 기본은 Tool Output이고, Anthropic에서 thinking 요청은 문법 한도를 넘지 않는 한 Native Output을 씁니다. OpenAI는 strict 크기 한도를 넘는 스키마를 strict 없이 보냅니다.
- <strong>스트리밍 조각은 단독 JSON이 아닙니다.</strong> OpenAI Responses 스트림은 <code>response.output_text.delta</code>·<code>response.refusal.delta</code>·<code>response.completed</code>·<code>response.failed</code>·<code>response.incomplete</code> 이벤트로 옵니다. Anthropic은 <code>text_delta</code>가 JSON 조각이고, 도구 호출이면 <code>input_json_delta</code>입니다. LangChain의 <code>tool_call_chunks</code>는 "단독 JSON이 아닌 조각"이라 메시지 스트림만으로 최종 응답을 식별하면 안 되고, 검증된 결과는 <code>values</code> 모드의 <code>structured_response</code>에서 읽습니다.
- <strong>부분 파싱은 jiter가 사실상 표준입니다.</strong> <code>partial_mode</code>는 <code>off</code>·<code>on</code>·<code>trailing-strings</code> 세 가지이고, 잘린 문자열까지 마지막 필드에 넣으려면 <code>trailing-strings</code>를 씁니다. 호출 간 상태가 없어 매 청크마다 누적 바이트를 다시 파싱하므로 문서 길이의 제곱에 비례하는 비용이 들고, UTF-8 문자 중간에서 잘린 청크는 바이트로 모아야 합니다. 스트림이 끝나면 <code>partial_mode</code> 없이 한 번 더 파싱해 완전한 JSON인지 확인합니다.
- <strong>Pydantic 부분 검증은 "유효한 인스턴스 아니면 예외"입니다.</strong> <code>TypeAdapter</code>의 <code>experimental_allow_partial</code>은 입력의 마지막 요소에서 난 오류를 모두 무시하지만, 아직 오지 않은 필수 필드를 지어내지는 못합니다. 이 글의 로컬 테스트에서는 <code>trailing-strings</code>로는 부분 모델이 나왔고, <code>on</code>으로는 필수 <code>title</code>이 잘려 있어 <code>ValidationError</code>가 났습니다. 미리보기용으로는 <code>NotRequired</code> 기반의 느슨한 타입을, 최종 검증에는 엄격한 모델을 쓰는 2단 구성이 안전합니다.
- <strong>UI는 미리보기와 커밋을 가릅니다.</strong> 스트리밍 중에는 미리보기만 갱신하고, 교차 필드 규칙(합계·유일성)에 얽힌 필드는 "검증 중"으로 둡니다. 부작용(DB 쓰기, 메일, 결제, 도구 호출)은 최종 검증을 통과한 커밋 이후에만 실행합니다. PydanticAI의 출력 함수·검증기는 스트리밍 중 여러 번 호출되므로 <code>RunContext.partial_output</code>으로 최종 호출인지 확인해야 합니다.
- <strong>실패 복구는 신호에 따라 갈립니다.</strong> OpenAI의 거부는 <code>refusal</code> 콘텐츠 파트(상태는 <code>completed</code>일 수 있음)이고, 잘림은 <code>status: "incomplete"</code>와 <code>incomplete_details.reason</code>(<code>max_output_tokens</code>, <code>content_filter</code> 등)입니다. Anthropic은 <code>stop_reason: "refusal"</code>(HTTP 200, 과금됨, 거부 메시지가 스키마보다 우선)과 <code>stop_reason: "max_tokens"</code>·<code>model_context_window_exceeded</code>입니다. 거부는 같은 입력으로 재시도하지 말고 폴백 모델이나 사람 대기열로 보내고, 잘림은 <code>max_tokens</code>를 올려 상한을 두고 재시도합니다.
- <strong>교정 피드백은 검증 오류를 그대로 돌려줍니다.</strong> PydanticAI의 출력 재시도 예산 기본값은 1회이고 도구 재시도 예산과 별개입니다(<code>retries={'output': N}</code>). LangChain <code>ToolStrategy</code>의 <code>handle_errors</code>는 기본 <code>True</code>지만, 원시 JSON Schema 딕셔너리를 넘기면 검증하지 않아 <code>handle_errors</code>가 사실상 무력합니다. 예산이 끝나면 사람 대기열로 넘깁니다.
- <strong>데모로 확인한 것.</strong> 시나리오 4개(정상 커밋, 스키마는 맞지만 합계 불일치 → 롤백 → 교정 후 커밋, 길이 잘림 → 실패 처리, 거부 → 파싱 없이 실패 처리)를 실제로 실행해 출력과 롤백 패치(<code>remove /total_hours</code> 등)까지 확인했습니다. 소스는 <code>work/structured-output-demo/stream_validator.py</code>(266줄)에 있습니다.

## 1. 세 겹의 보장: 문법, 스키마, 그리고 의미

구조화 출력을 이야기할 때 "JSON이 잘 나온다"는 말은 서로 다른 세 가지를 섞습니다.

| 층 | 무엇을 보장하나 | 누가 강제하나 | 깨지는 경우 |
| --- | --- | --- | --- |
| 문법 | 응답이 유효한 JSON이다 | JSON mode, 제약 디코딩 | 거부 응답, 토큰 한도 잘림, API 오류, 잘못된 JSON(JSON mode가 아닐 때) |
| 스키마 | 타입·필수 필드·enum·중첩 구조가 맞다 | OpenAI Strict Structured Outputs, Anthropic JSON outputs, 도구 인자 스키마 | 거부, 잘림, Anthropic enum 대소문자, SDK가 변환하며 지운 제약, strict가 아닌 경로 |
| 의미 | 합계가 맞고, ID가 겹치지 않고, 권한이 있고, 날짜 순서가 맞다 | 애플리케이션 코드(Pydantic validator 등) | 모델이 그럴듯하게 틀린 값 생성, 참조 대상이 실제로 없음 |

OpenAI 가이드의 첫 문단이 정확히 이 경계를 말합니다. Structured Outputs는 "완성되고 거부되지 않은 모델 출력"만 제약하며, 거부·불완전 응답·API 오류는 애플리케이션이 처리하고, 스키마가 표현하지 못하는 업무 규칙도 직접 검증해야 합니다. Anthropic 문서의 "Why use structured outputs"는 "Always valid: JSON 파싱 오류 없음, Type safe: 필드 타입과 필수 필드 보장, Reliable: 스키마 위반 재시도 불필요"라고 장점을 적고, 바로 아래 "Invalid outputs" 절에서 거부·<code>max_tokens</code>·enum 대소문자 예외를 나열합니다.

실무에서 자주 겹치는 실수는 <strong>세 번째 층을 두 번째 층에 착각하는 것</strong>입니다. 스키마에 <code>total_hours</code>와 <code>tasks[].estimate_hours</code>가 있어도 "합계가 같아야 한다"는 스키마만으로는 표현되지 않습니다. 모델은 "이럴 것이다"싶은 합계를 써 넣을 수 있고, 제약 디코딩은 문법적으로 틀린 숫자를 막지 않습니다.

### 1.1 네 가지 출력 방식의 트레이드오프

| 방식 | 스키마 보장 | 지연·첫 토큰 | 스트리밍 | 유연성 | 실패 양상 | 쓰는 곳 |
| --- | --- | --- | --- | --- | --- | --- |
| 프롬프트 + 자유 텍스트 | 없음 | 가장 짧음(문법 컴파일 없음) | 자연스러운 텍스트 델타 | 거의 무한 | 깨진 JSON, 필드 누락, 앞뒤 설명 섞임 | 프로토타입, 사람이 읽는 요약 |
| JSON object mode | 유효한 JSON만 | 비슷함 | 델타 | 스키마는 없음 | 스키마 불일치, 키 누락 | JSON 형식만 강제하면 될 때 |
| Tool Calling (strict 도구 사용 포함) | 도구 인자 스키마 | 도구 정의만큼 입력 토큰 | 도구 인자 조각(<code>input_json_delta</code> 등) | 도구별 스키마, 모델 대부분 지원 | 도구 오선택, 인자 검증 실패 | 도구를 쓰는 에이전트 |
| Native Structured Output (strict JSON Schema) | 제공자 제약 디코딩 | 첫 스키마 문법 컴파일 지연, 캐시 시 감소 | JSON 텍스트 델타 조각 | 제약 서브셋(재귀·제약 키워드 제한) | 거부, 잘림, 변환된 제약, enum 대소문자 | 사용자에게 돌려주는 최종 응답 |

OpenAI 문서는 도구·함수·데이터에 연결하는 에이전트라면 function calling을, 사용자에게 하는 응답의 구조를 잡는 것이면 structured <code>text.format</code>을 쓰라고 안내합니다. Anthropic도 JSON outputs(<code>output_config.format</code>)과 strict tool use(<code>strict: true</code>)를 "독립적으로, 또는 같은 요청에서 함께" 쓸 수 있다고 적습니다. 즉 <strong>도구 호출과 최종 출력은 별개 층</strong>이고, 둘 다 스키마 강제를 켤 수 있습니다.

## 2. OpenAI Structured Outputs: strict가 받는 스키마와 한도

Responses API에서는 <code>text.format</code>에, Chat Completions API에서는 <code>response_format</code>에 <code>json_schema</code> 포맷을 넣습니다. Python SDK의 <code>responses.parse()</code>는 Pydantic 모델을 <code>text_format</code>으로 받아 스키마 변환요청과 응답 파싱을 함께 합니다.

```python
from openai import OpenAI
from pydantic import BaseModel

class Step(BaseModel):
    explanation: str
    output: str

class MathResponse(BaseModel):
    steps: list[Step]
    final_answer: str

client = OpenAI()
response = client.responses.parse(
    model="gpt-6.3-astra",
    input=[
        {"role": "system", "content": "단계적으로 풀이하세요."},
        {"role": "user", "content": "8x + 31 = 2를 풀어 주세요."},
    ],
    text_format=MathResponse,  # text.format = {type: "json_schema", strict: true, ...}
)
math_response = response.output_parsed
```

### 2.1 strict가 요구하는 세 가지 규칙

OpenAI는 JSON Schema의 부분집합만 지원하며, 지원하지 않는 키워드를 <code>strict: true</code>와 함께 보내면 요청이 오류로 떨어집니다. 객체에 대해 모든 깊이에서 반드시 지켜야 하는 규칙은 세 가지입니다.

1. <strong>모든 객체에 <code>additionalProperties: false</code>가 명시</strong>되어야 합니다. 부모에 한 번 쓴다고 상속되지 않습니다.
2. <strong>모든 프로퍼티가 <code>required</code>에 있어야 합니다.</strong> 선택 필드를 만드는 방법은 키를 <code>required</code>에서 빼는 것이 아니라, 키를 유지하고 값 타입을 nullable로 바꾸는 것입니다.
3. <strong>루트는 객체여야 하고 <code>anyOf</code>일 수 없습니다.</strong> 최상위 판별 유니온 스키마는 <code>{"type": "object", ...}</code>로 감싸야 합니다.

선택 필드를 nullable로 바꾸면 소비하는 코드의 의미도 바뀝니다. "값이 없다"는 표현이 <code>undefined</code>(키 없음)가 아니라 <code>null</code>이 되고, 스키마에 선언한 모든 필드는 매 응답에 실려 옵니다. OpenAI 문서는 <code>["string", "null"]</code>만 두면 빈 문자열 <code>""</code>도 허용된다며, 어떤 조건에서 <code>null</code>을 돌려야 하는지 모델에 알려 주라고 적습니다. <code>pattern</code>을 지원하는 모델에서는 <code>anyOf</code>와 <code>type: "string", pattern: "\\S"</code> 조합으로 null 또는 공백이 아닌 문자열만 허용하게 만들 수 있습니다.

```json
{
  "type": "object",
  "properties": {
    "title": {"type": "string"},
    "owner": {"type": ["string", "null"]},
    "tasks": {
      "type": "array",
      "items": {"$ref": "#/$defs/task"}
    }
  },
  "$defs": {
    "task": {
      "type": "object",
      "properties": {
        "id": {"type": "string", "pattern": "^T-[0-9]+$"},
        "title": {"type": "string", "minLength": 3}
      },
      "required": ["id", "title"],
      "additionalProperties": false
    }
  },
  "required": ["title", "owner", "tasks"],
  "additionalProperties": false
}
```

### 2.2 지원 키워드와 한도

| 범주 | strict가 받는 것 | 비고 |
| --- | --- | --- |
| 타입 | <code>string</code>, <code>number</code>, <code>boolean</code>, <code>integer</code>, <code>object</code>, <code>array</code>, <code>enum</code>, <code>anyOf</code> | 루트 <code>anyOf</code> 불가 |
| 문자열 | <code>minLength</code>, <code>maxLength</code>, <code>pattern</code>, <code>format</code> | format은 <code>date-time</code>, <code>time</code>, <code>date</code>, <code>duration</code>, <code>email</code>, <code>hostname</code>, <code>ipv4</code>, <code>ipv6</code>, <code>uuid</code> |
| 숫자 | <code>multipleOf</code>, <code>maximum</code>, <code>exclusiveMaximum</code>, <code>minimum</code>, <code>exclusiveMinimum</code> | 파인튜닝 모델은 문자열·숫자 제약을 지원하지 않음 |
| 배열 | <code>minItems</code>, <code>maxItems</code> | 파인튜닝 모델은 지원하지 않음 |
| 재사용 | <code>$defs</code>, <code>$ref</code>, 재귀 스키마 | 내부 참조만 가능, 다른 파일 참조 불가 |
| 미지원 | <code>allOf</code>, <code>not</code>, <code>dependentRequired</code>, <code>dependentSchemas</code>, <code>if</code>/<code>then</code>/<code>else</code> | <code>strict: true</code>에서 오류 |

| 한도 | 값 |
| --- | --- |
| 스키마 객체 프로퍼티 총합 | 5,000개 |
| 중첩 깊이 | 10단계 |
| 프로퍼티 이름·정의 이름·enum 값·<code>const</code> 값의 총 문자열 길이 | 120,000자 |
| enum 값 총합 | 1,000개 |
| 문자열 enum 하나에 250개를 넘는 값이 있을 때 그 enum의 문자열 합계 | 15,000자 |
| 포맷 이름(<code>name</code>) | <code>a-z</code>, <code>A-Z</code>, <code>0-9</code>, <code>_</code>, <code>-</code>, 최대 64자 |

이 밖에 <strong>키 순서</strong>도 문서에 적혀 있습니다. Structured Outputs는 모델이 받은 스키마에 나온 순서대로 키를 내보냅니다. 단, Agents API에서는 그 순서가 요청 순서와 다를 수 있으니 <strong>필드는 이름으로 읽으라</strong>고 문서가 못 박습니다. 순서에 기대어 배열처럼 인덱싱하지 않습니다.

### 2.3 거부와 잘림은 "성공" 응답 안에 들어 있습니다

OpenAI의 거부는 오류 HTTP 상태가 아니라 정상 응답 안의 콘텐츠로 옵니다. Responses API에서는 메시지 콘텐츠 파트의 <code>type</code>이 <code>"refusal"</code>이고 <code>refusal</code> 필드에 설명이 들어갑니다. 이때 <code>status</code>는 <code>"completed"</code>일 수 있으므로 <strong>상태만 보고 성공으로 판단하면 안 됩니다.</strong> Chat Completions에서는 <code>choices[0].message.refusal</code>이 채워집니다. 잘림은 Responses API에서 <code>status: "incomplete"</code>이고 <code>incomplete_details.reason</code>이 <code>max_output_tokens</code>, <code>content_filter</code>, <code>max_messages</code>, <code>steered</code>, <code>reasoning_deadline_exceeded</code> 중 하나로 옵니다. Chat Completions에서는 <code>finish_reason</code>이 <code>length</code> 등으로 옵니다.

Python SDK의 파싱 헬퍼는 이 예외를 어느 정도 반영합니다. <code>responses.parse()</code>는 <code>phase="final_answer"</code>이거나 phase가 없는 메시지만 파싱하고, <code>commentary</code> 같은 명시적 phase 메시지는 스키마에 맞아 보여도 <code>parsed=None</code>으로 둡니다. <code>output_parsed</code>는 첫 번째 파싱 결과 또는 없으면 <code>None</code>이고, 거부가 났을 때 <code>commentary</code>를 대신 답으로 쓰지 않습니다. <code>output_text</code>는 commentary를 포함한 모든 출력 텍스트를 이어 붙인 값이라는 차이도 있습니다.

## 3. Anthropic Structured Outputs: output_config.format와 제약

Anthropic Messages API는 스키마를 <code>output_config.format</code>에 <code>type: "json_schema"</code>로 넣습니다. Python SDK는 <code>client.messages.parse(..., output_format=Model)</code> 또는 <code>client.messages.stream(..., output_format=Model)</code>로 받은 Pydantic 모델을 내부에서 <code>output_config.format</code>으로 보내고, 최종 응답을 <code>response.parsed_output</code>으로 돌려줍니다.

```python
from anthropic import Anthropic
from pydantic import BaseModel

class ContactInfo(BaseModel):
    name: str
    email: str
    plan_interest: str
    demo_requested: bool

client = Anthropic()
message = client.messages.parse(
    model="claude-opus-5-5",
    max_tokens=1024,
    messages=[
        {
            "role": "user",
            "content": "이 이메일에서 연락처 정보를 추출하세요: John Smith (john@example.com) ...",
        }
    ],
    output_format=ContactInfo,  # SDK가 output_config.format으로 변환
)
print(message.parsed_output)
```

원시 HTTP 요청의 모양은 다음과 같습니다.

```json
{
  "model": "claude-opus-5-5",
  "max_tokens": 1024,
  "messages": [{"role": "user", "content": "..."}],
  "output_config": {
    "format": {
      "type": "json_schema",
      "schema": {
        "type": "object",
        "properties": {
          "name": {"type": "string"},
          "email": {"type": "string"}
        },
        "required": ["name", "email"],
        "additionalProperties": false
      }
    }
  }
}
```

### 3.1 마이그레이션과 SDK 변환 규칙

문서가 명시한 변경점부터 정리합니다.

- <code>output_format</code> 파라미터는 deprecated이고 <code>output_config.format</code>으로 옮겼습니다. 옛 파라미터를 쓰려면 <code>structured-outputs-2025-11-13</code> 베타 헤더가 필요하고, 없으면 400 오류입니다.
- Python SDK v1.0 이상에서 <code>output_format={...}</code>에 딕셔너리를 넘기면 <code>TypeError</code>가 납니다. <code>parse()</code>·<code>stream()</code>에 Pydantic 모델을 넘기는 방식은 변경 없이 동작합니다.
- strict tool use는 <code>strict: true</code>를 도구 정의에 붙이는 별도 기능이며, JSON outputs와 함께 쓸 수 있습니다.

Anthropic의 JSON Schema 지원은 OpenAI보다 넓은 부분과 좁은 부분이 섞여 있습니다. <code>$ref</code>/<code>$defs</code>/<code>definitions</code>, <code>anyOf</code>·<code>allOf</code>(제한 있음), <code>const</code>, <code>default</code>, <code>enum</code>을 지원하지만 <strong>재귀 스키마는 지원하지 않습니다.</strong> 숫자 제약(<code>minimum</code>, <code>maximum</code>, <code>multipleOf</code>), 문자열 제약(<code>minLength</code>, <code>maxLength</code>), <code>minItems</code>의 0·1 외 값, <code>additionalProperties</code>의 <code>false</code> 외 값, <code>oneOf</code>, <code>not</code>, 외부 <code>$ref</code>도 지원하지 않습니다. <code>anyOf</code>는 <code>type</code>이나 <code>properties</code>와 같은 스키마 객체에 같이 둘 수 없고(<code>title</code>·<code>description</code> 주석은 괜찮음), <code>allOf</code>는 타입이 충돌하거나 <code>$ref</code>·<code>anyOf</code>·<code>allOf</code>를 바로 품은 경우 지원하지 않습니다.

SDK 헬퍼는 API가 받지 못하는 제약을 다음과 같이 변환합니다.

1. 지원하지 않는 제약을 지웁니다(예: <code>minimum</code>, <code>maximum</code>, <code>minLength</code>, <code>maxLength</code>).
2. 그 제약을 필드 <code>description</code>에 덧붙입니다(예: <code>{minimum: 100}</code>).
3. 모든 객체에 <code>additionalProperties: false</code>를 추가합니다.
4. 지원되는 문자열 <code>format</code> 목록만 남깁니다.
5. 헬퍼가 응답을 검증하는 경우, 원래 스키마와 모든 제약으로 응답을 검증합니다.

즉 Claude가 실제로 받는 스키마는 단순화된 것이고, <code>minimum: 100</code> 같은 제약은 코드에서 다시 검증해야 합니다. TypeScript의 <code>jsonSchemaOutputFormat(schema, {transform: false})</code>처럼 변환 없이 원시 스키마를 보내는 경로는 이런 제약 위반을 검증하지 않으므로, 응답 검증을 별도로 붙여야 합니다.

임의 키를 가진 맵은 조심해야 합니다. <code>additionalProperties</code>가 <code>false</code>만 되므로, <code>dict</code>나 <code>record</code> 필드는 키가 비어 있는 객체로 전송되고 Claude는 <code>{}</code>밖에 돌려줄 수 없습니다. 키를 모른다면 <code>{key, value}</code> 객체의 배열로 바꾸는 것이 문서가 안내하는 우회입니다. Java·Ruby SDK는 이런 맵을 아예 오류로 거부합니다.

### 3.2 문법 컴파일·캐시·순서가 성능과 비용에 미치는 영향

Anthropic의 Structured Outputs는 문법(grammar) 아티팩트를 컴파일합니다. 문서에 적힌 성능 특성은 다음과 같습니다.

| 항목 | 문서 기준 |
| --- | --- |
| 첫 요청 지연 | 특정 스키마를 처음 쓸 때 문법 컴파일 지연이 추가 |
| 캐시 | 컴파일된 문법을 마지막 사용부터 24시간 캐시 |
| 캐시 무효화 | JSON 스키마 구조가 바뀌거나, structured outputs와 도구를 함께 쓸 때 도구 집합이 바뀌면 무효화. <code>name</code>·<code>description</code>만 바꾸면 유지 |
| 토큰 비용 | 출력 형식을 설명하는 시스템 프롬프트가 자동으로 추가되어 입력 토큰이 조금 늘어남 |
| 프롬프트 캐시 | <code>output_config.format</code>을 바꾸면 그 대화 스레드의 프롬프트 캐시가 무효화 |

또 하나 실무에서 자주 걸리는 것은 <strong>프로퍼티 순서</strong>입니다. 문서에 따르면 필수 프로퍼티가 먼저, 선택 프로퍼티가 뒤에 나옵니다. 예를 들어 스키마에 <code>name</code>(필수), <code>email</code>(필수), <code>notes</code>(선택), <code>age</code>(선택) 순으로 정의했더라도 출력은 필수 두 개 뒤에 선택 두 개가 옵니다. UI가 먼저 그릴 필드를 정하는 데 순서를 쓰거나, "필수만 먼저 오고 선택은 나중"을 전제해야 합니다. 순서가 중요하면 모든 프로퍼티를 <code>required</code>로 만드는 것이 문서의 권고입니다.

### 3.3 그래도 깨지는 경우: 거부, 잘림, enum 대소문자

Anthropic 문서의 "Invalid outputs" 절은 스키마 보장의 예외를 세 가지로 적습니다.

- <strong>거부(<code>stop_reason: "refusal"</code>)</strong>: 안전상의 이유로 거부하면 HTTP 200에 <code>stop_reason</code>이 <code>"refusal"</code>이고, 생성 토큰은 과금됩니다. "거부 메시지가 스키마 제약보다 우선"하기 때문에 출력이 스키마와 맞지 않을 수 있습니다. <code>stop_details</code>에 정책 범주가 들어가고, 문서는 다른 모델로 폴백 재시도를 안내합니다. 모델의 사고 과정을 필드로 요구하면 <code>reasoning_extraction</code> 거부가 날 수 있어, 짧은 설명을 요청하라고 권합니다.
- <strong>토큰 한도(<code>stop_reason: "max_tokens"</code>)</strong>: <code>max_tokens</code>에 걸려 잘리면 출력이 불완전하고 스키마와 맞지 않을 수 있습니다. 문서는 <code>max_tokens</code>를 올려 재시도하라고 안내합니다. 컨텍스트 창을 채운 경우는 <code>model_context_window_exceeded</code>로 옵니다.
- <strong>enum 값 대소문자</strong>: Structured Outputs는 문자열 <code>enum</code>과 <code>const</code>의 대소문자를 보장하지 않습니다. 예를 들어 <code>"Conversation topic 3"</code>를 스키마에 넣었는데 <code>"Conversation Topic 3"</code>처럼 공백 뒤 첫 글자가 대문자로 바뀔 수 있습니다. 응답은 정상 완료되고 특별한 <code>stop_reason</code>도 없습니다. 그래서 enum 검증은 애플리케이션에서 다시 해야 합니다.

## 4. 강제 방식을 고르는 기준: Tool Output, Native Output, Prompted Output

PydanticAI 문서는 구조화 출력을 받는 방법을 세 가지로 정리합니다. 각각 강제 위치가 다르고, 스트리밍과 실패 양상도 다릅니다.

| 모드 | 강제 위치 | 지원 범위 | 스트리밍 | 실패 양상 |
| --- | --- | --- | --- | --- |
| Tool Output (PydanticAI 기본) | 출력 전용 도구의 인자 스키마 | 도구 호출을 지원하는 거의 모든 모델 | 도구 인자 JSON 조각 스트리밍 | 도구를 안 부르고 텍스트로 답함, 인자 검증 실패 |
| Native Output | 제공자 네이티브 Structured Outputs | 제공자별 차이. Gemini 3는 도구와 함께 지원, 이전 Gemini·Groq는 도구와 병행 불가 | 텍스트 델타 JSON 조각 | 거부, 잘림, 문법 한도, strict 해제 |
| Prompted Output | 프롬프트에 스키마를 넣고 파싱 | 모든 모델 | 텍스트 델타 | 가장 불안정. 모델이 지시를 어기면 그대로 실패 |

PydanticAI는 <code>output_type</code>에 Pydantic 모델뿐 아니라 스칼라, 리스트, 딕셔너리, TypedDict, dataclass, 유니온을 받습니다. 출력 타입이 여러 개(유니온이나 리스트)이면 각 멤버를 <strong>별도의 출력 도구</strong>로 등록해 스키마 복잡도를 낮춥니다. 객체가 아닌 스키마는 단일 요소 객체로 감쌉니다. Native Output은 제공자 기능에 의존하므로, 문서는 Anthropic에서 사고(thinking)를 쓰는 요청이면 마커 클래스가 없어도 Native Output을 쓰되, 스키마가 문법 복잡도 한도를 넘거나 Anthropic이 너무 복잡하다고 거부하면 Tool Output으로 떨어진다고 적습니다. OpenAI에서도 스키마가 strict 크기 한도를 넘으면 strict 없이 보냅니다. 즉 <strong>"Native Output을 골랐다"는 것이 모든 요청에서 제약 디코딩이 켜진다는 뜻은 아닙니다.</strong>

LangChain의 <code>create_agent</code>는 <code>response_format</code>으로 전략을 받습니다. <code>ProviderStrategy</code>는 제공자 네이티브 구조화 출력을, <code>ToolStrategy</code>는 도구 호출을 씁니다. 스키마 타입을 그대로 넘기면 모델 프로필에 따라 네이티브 지원 시 <code>ProviderStrategy</code>, 아니면 <code>ToolStrategy</code>를 자동 선택하지만, JSON Schema 딕셔너리는 반드시 <code>ProviderStrategy</code>나 <code>ToolStrategy</code>로 감싸야 합니다. <code>ProviderStrategy</code>의 <code>strict</code>는 <code>langchain&gt;=1.2</code>에서 지원되고 기본값은 <code>None</code>입니다. <code>ToolStrategy</code>는 <code>handle_errors</code>로 검증 실패 시 재시도를 자동 처리하며 기본값은 <code>True</code>입니다. 다만 <strong>원시 JSON Schema 딕셔너리를 <code>schema</code>로 넘기면 모델의 도구 인자를 검증 없이 그대로 돌려주므로 <code>handle_errors</code>가 사실상 무력</strong>해집니다. Pydantic 모델, dataclass, TypedDict로 스키마를 표현해야 검증과 재시도가 붙습니다. 결과는 에이전트 최종 상태의 <code>structured_response</code> 키에 들어갑니다.

PydanticAI는 검증 실패 시 모델에게 다시 물을 재시도 예산을 따로 둡니다. <code>retries</code> 기본값은 도구·출력 모두 1이고, <code>Agent(retries={'tools': 5, 'output': 1})</code>처럼 나눠 정합니다. 텍스트 경로(<code>str</code>, <code>NativeOutput</code>, <code>PromptedOutput</code>)는 실행 전체에 공유되는 출력 예산 하나를 쓰고, Tool Output 경로는 출력 도구마다 별도 카운터를 씁니다(<code>ToolOutput(Model, max_retries=N)</code>로 개별 지정). 예산을 다 쓰면 <code>OutputRetriesExceeded</code>(<code>UnexpectedModelBehavior</code> 하위)가 됩니다. 출력 검증기(<code>@agent.output_validator</code>)는 비동기 IO가 필요한 검증에 쓰고, 다시 물어야 할 때 <code>ModelRetry</code>를 던져 예산 1단위를 씁니다. 이 검증기에서는 <code>ToolFailed</code>를 지원하지 않습니다.

| 상황 | 고르는 방식 | 이유 |
| --- | --- | --- |
| 이미 도구를 쓰는 에이전트의 최종 답 | Tool Output 또는 strict tool use | 도구 호출 경로에 얹기 쉽고 유니온을 도구별로 나눌 수 있음 |
| 사용자에게 보여 주는 구조화 응답 | Native Structured Output(<code>text.format</code>·<code>output_config.format</code>) | 문법 수준에서 스키마를 강제 |
| 모델이 네이티브 구조화 출력을 지원하지 않음 | Tool Output, 그다음 Prompted Output | 도구 호출은 광범위하게 지원, Prompted는 최후 수단 |
| 스키마가 매우 크거나 재귀 구조 | OpenAI Native는 <code>$ref</code>·재귀로 가능, Anthropic은 평탄화하거나 Tool Output으로 폴백 | Anthropic은 재귀 미지원·문법 복잡도 한도 |
| 스트리밍 중 부분 결과를 그려야 함 | Tool Output의 인자 조각 또는 Native의 텍스트 조각 + 부분 파싱 | 어느 쪽이든 조각 자체는 신뢰하지 않고 최종 검증을 따름 |

## 5. 스트리밍: 조각을 언제 '완료된 필드'로 볼 것인가

구조화 출력의 스트리밍은 "완성된 JSON 객체의 부분 버전"을 보내 주지 않습니다. 문자열 조각의 연속일 뿐이고, 제공자마다 이벤트 이름과 도구 호출 인자 처리 방식이 다릅니다.

| SDK / 제공자 | 스트림 이벤트 | 최종 결과 읽기 | 주의 |
| --- | --- | --- | --- |
| OpenAI Responses | <code>response.output_text.delta</code>, <code>response.refusal.delta</code>, <code>response.completed</code>, <code>response.failed</code>, <code>response.incomplete</code>, <code>error</code> | <code>client.responses.stream(..., text_format=Model)</code> 안에서 이벤트를 돌고 <code>stream.get_final_response()</code>의 <code>output_parsed</code> | <code>responses.parse(stream=True)</code>는 오류(이슈 #2305). 스트리밍은 <code>responses.stream()</code>을 씀 |
| Anthropic Messages | <code>content_block_delta</code>의 <code>text_delta</code>(JSON 조각), 도구 호출이면 <code>input_json_delta</code>(부분 JSON) | <code>messages.stream(..., output_format=Model)</code> 후 <code>get_final_message()</code>의 <code>parsed_output</code> | API가 도구 인자의 키·값을 완성될 때까지 버퍼링하므로 이벤트 사이에 간격이 생길 수 있음 |
| LangChain <code>create_agent</code> | <code>stream_mode="messages"</code>의 <code>AIMessageChunk.tool_call_chunks</code>(인자 조각), <code>stream_mode="values"</code>의 상태 스냅샷 | <code>values</code>의 <code>structured_response</code> | 메시지 스트림은 다른 도구 호출도 섞이고 조각만 담기므로 최종 응답 식별에 쓰면 안 됨 |
| PydanticAI | <code>result.stream_output(debounce_by=0.1)</code>가 <strong>누적 스냅샷</strong>을 산출 | 마지막 전체 검증 결과, <code>get_output()</code> | 스냅샷은 델타가 아니라 누적값. 매 산출을 이어 붙이지 말고 그려 대체 |

OpenAI 공식 예제의 스트림 처리 루프는 다음과 같은 모양입니다. 핵심은 중간 조각은 표시용으로만 쓰고, <code>response.completed</code> 이벤트 뒤 <code>get_final_response()</code>로 최종 응답을 읽는다는 점입니다.

```python
with client.responses.stream(
    model="gpt-6.3-astra",
    input=[{"role": "user", "content": meeting_notes}],
    text_format=ReleasePlan,
) as stream:
    for event in stream:
        if event.type == "response.output_text.delta":
            render_preview(event.delta)          # 아직 스키마 검증 전
        elif event.type == "response.refusal.delta":
            show_refusal(event.delta)
        elif event.type == "error":
            raise RuntimeError(event.message)
        elif event.type in ("response.failed", "response.incomplete"):
            raise RuntimeError(f"stream ended: {event.type}")
        elif event.type == "response.completed":
            break

    final_response = stream.get_final_response()
plan = final_response.output_parsed   # 거부면 None 일 수 있음
```

Anthropic은 <code>text_delta</code>로 JSON 문자열 조각이 오므로, 조각을 모아 두었다가 마지막 메시지에서 <code>parsed_output</code>을 읽습니다. Python SDK의 <code>messages.stream()</code>은 이벤트를 누적해 최종 메시지를 만들어 주고, <code>text_stream</code>으로 텍스트 조각을 바로 받을 수 있습니다.

```python
with client.messages.stream(
    model="claude-opus-5-5",
    max_tokens=2048,
    messages=[{"role": "user", "content": meeting_notes}],
    output_format=ReleasePlan,
) as stream:
    for text in stream.text_stream:      # text_delta = JSON 조각
        feed_preview(text)
    message = stream.get_final_message()
plan = message.parsed_output
```

Python SDK는 <code>output_format</code>을 받으면 스트림이 완전히 소비된 뒤 <code>get_final_message()</code>가 돌려주는 누적 메시지의 <code>parsed_output</code>에 파싱 결과를 붙입니다. 텍스트 블록이 끝나는 <code>content_block_stop</code> 시점에 파싱하므로, <strong>실시간 부분 파싱은 SDK가 해 주지 않습니다.</strong> 스트리밍 중 화면에 부분 값을 그리려면 위의 <code>text_stream</code> 조각을 모아 jiter나 Pydantic 부분 검증을 직접 붙여야 합니다.

LangChain에서 도구 호출 전략의 스트림을 읽을 때는 <code>values</code> 모드만 최종 검증 결과를 준다는 점이 중요합니다.

```python
for chunk in agent.stream(
    {"messages": [{"role": "user", "content": meeting_notes}]},
    stream_mode=["messages", "values"],
    version="v2",
):
    if chunk["type"] == "messages":
        token, _meta = chunk["data"]
        if isinstance(token, AIMessageChunk):
            for part in token.tool_call_chunks or []:
                print(part.get("args") or "", end="")   # JSON 조각, 단독 JSON 아님
    elif chunk["type"] == "values":
        plan = chunk["data"].get("structured_response")  # 최종 검증 결과
```

PydanticAI에서도 <code>stream_output()</code>은 매 산출에 부분 검증을 적용한 <strong>누적 스냅샷</strong>을 내고, 최종 산출에 전체 검증을 적용합니다. 문서가 강조하는 대로 필드나 리스트 항목은 부분 검증을 통과할 만큼 데이터가 쌓이기 전까지는 스냅샷에서 빠져 있을 수 있으므로, 렌더러는 각 스냅샷으로 화면을 <strong>대체</strong>해야 합니다. <code>debounce_by</code> 기본값은 0.1초이고, 긴 구조화 출력에서 청크마다 검증하는 비용을 줄이려는 장치입니다. 도구 호출 인자 스트리밍을 지원하지 않는 모델에서는 이 경로가 동작하지 않으므로 Native Output이나 Prompted Output을 씁니다.

### 5.1 jiter로 부분 JSON 파싱하기

부분 JSON 파싱은 jiter가 널리 쓰이고, Pydantic의 부분 검증도 내부적으로 jiter의 부분 파싱을 씁니다. jiter의 <code>partial_mode</code>는 세 가지입니다.

| <code>partial_mode</code> | 입력이 중간에서 끝났을 때 |
| --- | --- |
| <code>False</code> 또는 <code>"off"</code> | <code>ValueError</code>를 던짐(기본값) |
| <code>True</code> 또는 <code>"on"</code> | 완전히 파싱된 값만 돌려줌 |
| <code>"trailing-strings"</code> | <code>"on"</code>과 같고, 잘린 마지막 문자열도 포함 |

로컬 jiter 0.21.0에서 문서 예제를 실행해 확인한 동작은 다음과 같습니다.

```python
import jiter

for raw in (
    b'[1, 2',
    b'[1, 2,',
    b'[1, 2.',
    b'{"a": {"b": [1',
    b'{"a": 1, "b"',
    b'{"a": 1, "b": tr',
    b'{"a": 1, "b": "x\\u00',
):
    print(raw, "->", jiter.from_json(raw, partial_mode="trailing-strings"))

# b'[1, 2'          -> [1, 2]
# b'[1, 2,'         -> [1, 2]
# b'[1, 2.'         -> [1]
# b'{"a": {"b": [1' -> {'a': {'b': [1]}}
# b'{"a": 1, "b"'   -> {'a': 1}
# b'{"a": 1, "b": tr' -> {'a': 1}
# b'{"a": 1, "b": "x\\u00' -> {'a': 1, 'b': 'x'}
```

이 표만 봐도 UI 규칙이 따라옵니다.

- <strong>닫히지 않은 배열·객체는 지금까지 들어온 항목으로 돌아옵니다.</strong> 하지만 마지막 항목은 아직 완성되지 않았을 수 있습니다.
- <strong>끝에서 잘린 값은 키와 함께 빠집니다.</strong> <code>"trailing-strings"</code>에서만 마지막 문자열이 포함됩니다. 잘린 키는 어느 모드에서도 빠집니다.
- <strong>맨 끝의 숫자는 유지될 수 있지만 더 긴 숫자의 앞자리일 수 있습니다.</strong> <code>[1, 2</code>가 <code>[1, 2]</code>로 보이지만 다음 바이트가 <code>3</code>이면 <code>23</code>이 됩니다. <code>2.</code>처럼 그 자체로 완성될 수 없는 숫자는 버려집니다.
- <strong>잘린 이스케이프 시퀀스는 버려집니다.</strong> <code>"x\\u00</code>은 <code>'x'</code>가 됩니다.
- <strong>끝나기 전에 문법이 틀리면 모든 모드에서 <code>ValueError</code>입니다.</strong> <code>[1 2</code>는 부분 모드도 용서하지 않습니다. 빈 입력도 오류입니다. 첫 값 뒤의 여분 바이트는 부분 모드에서 무시됩니다.

그리고 jiter는 호출 사이에 상태를 갖지 않습니다. 스트림을 따라가려면 지금까지 받은 바이트를 누적해 매 청크마다 처음부터 다시 파싱해야 합니다. 파싱 비용이 입력 길이에 비례하므로 스트림 전체로는 길이의 제곱에 비례하고, 문서는 큰 문서라면 매 청크가 아니라 몇 청크마다 파싱하고, 스트림이 끝나면 <code>partial_mode</code> 없이 마지막으로 한 번 더 파싱해 완전한 문서인지 확인하라고 안내합니다. 청크 경계가 멀티바이트 UTF-8 문자 중간에 걸릴 수 있으므로, 청크를 문자열로 각각 디코딩하지 말고 <strong>바이트로 모아</strong> 파싱해야 합니다. 로컬에서 <code>{"title":"한글"}</code>을 12바이트에서 자르면 <code>{'title': ''}</code>처럼 잘린 문자를 버린 값이 돌아왔습니다. UI에서 "한"이 아직 안 보이는 순간이 생기는 이유입니다.

### 5.2 Pydantic 부분 검증: 만능이 아니라 "유효한 인스턴스 아니면 예외"

Pydantic은 <code>TypeAdapter.validate_json()</code>·<code>validate_python()</code>·<code>validate_strings()</code>에 <code>experimental_allow_partial</code> 인자를 받습니다. 값은 <code>False</code>/<code>"off"</code>, <code>True</code>/<code>"on"</code>, <code>"trailing-strings"</code>입니다. 문서의 표현이 정확합니다. "부분 검증은 Pydantic의 zen을 따른다. 입력 데이터가 원래 무엇이었는지에 대해서는 아무 보장도 하지 않지만, 요구한 타입의 유효한 인스턴스를 돌려주거나 <code>ValidationError</code>를 던지는 것은 보장한다."

문서가 밝힌 동작과 한계는 다음과 같습니다.

- 입력의 <strong>마지막 요소에서 난 오류를 모두 무시</strong>합니다. 문자열 <code>MinLen(5)</code> 제약이 붙은 필드에 <code>"Sam</code>만 온 경우, <code>int</code>에 <code>Ge(10)</code>이 붙었는데 <code>1</code>만 온 경우, 필수 필드가 아직 안 온 경우가 모두 여기 해당합니다.
- 그래서 <strong>완전히 틀린 값도 마지막 요소라면 조용히 통과</strong>할 수 있습니다. <code>Ge(10)</code> 제약 목록에 <code>[20, 30, 4]</code>가 오면 <code>[20, 30]</code>으로 통과합니다.
- Pydantic 2.10 문서 기준으로 <code>TypeAdapter</code>에서만 쓸 수 있고, 부분 검증을 이해하는 컬렉션은 <code>list</code>, <code>set</code>, <code>frozenset</code>, <code>dict</code>, <code>TypedDict</code>(필수 아닌 필드만 빠질 수 있음) 등 일부입니다. <code>BaseModel</code>은 그 문서 시점에 "전부 아니면 전무"로 검증됩니다.
- 이 글의 로컬 pydantic 2.14.4에서는 <code>TypeAdapter(Plan).validate_json(raw, experimental_allow_partial="trailing-strings")</code>가 리스트 안의 <code>BaseModel</code> 항목까지 부분 값(<code>Step(index=1, title='Re', done=False)</code>)으로 돌려줬습니다. 반면 같은 입력에 <code>experimental_allow_partial=True</code>를 주면 잘린 <code>title</code>이 빠지면서 필수 필드 누락으로 <code>ValidationError</code>가 났습니다. 버전에 따라 부분 검증 범위가 달라질 수 있으므로 <strong>미리보기용 타입과 최종 검증용 타입을 분리</strong>하는 편이 안전합니다.

이 글의 데모는 그 분리를 그대로 따릅니다. 미리보기에는 모든 필드가 <code>NotRequired</code>인 <code>TypedDict</code>(<code>PlanPreview</code>)를 쓰고, 최종 검증에는 <code>pattern</code>·<code>min_length</code>·<code>Literal</code>·<code>ge</code>·<code>le</code>와 합계·유일성 규칙을 가진 <code>ReleasePlan</code> 모델을 씁니다. 실행 출력에서 <code>owner</code>가 <code>'in'</code>으로 잘려 온 조각이 미리보기 타입 검증을 통과하는데, 최종 모델의 <code>Literal['backend', 'frontend', 'infra']</code>는 이를 거부합니다. 부분 타입은 <strong>화면을 그리기 위한 느슨한 계약</strong>이고, 최종 모델만이 진짜 계약입니다.

```python
from pydantic import TypeAdapter

received = b""
for chunk in chunks:
    received += chunk
    partial = jiter.from_json(received, partial_mode="trailing-strings")
    render_preview(partial)

    try:
        typed_preview = PREVIEW_ADAPTER.validate_json(
            received, experimental_allow_partial="trailing-strings"
        )
    except ValidationError:
        pass  # 아직 필수 필드가 안 왔거나 타입이 깨진 순간

# 스트림 종료: 부분 모드 없이 완전한 JSON으로 최종 검증
plan = PLAN_ADAPTER.validate_python(jiter.from_json(received))
```

## 6. UI 경계 설계: 미리보기와 커밋을 가르기

스트리밍 구조화 출력을 화면에 그리는 일은 "JSON이 도착하는 대로 화면에 반영"이 아니라 <strong>두 상태를 분리하는 일</strong>입니다. 미리보기(preview)는 언제든 폐기될 수 있는 파생 상태이고, 커밋(committed)은 최종 검증을 통과한 상태입니다. 이 둘을 섞으면 거부나 잘림, 업무 규칙 위반 때 이미 본 내용을 조용히 지우거나 잘못된 값을 확정하게 됩니다.

### 6.1 상태 기계

```text
IDLE
  └─ 첫 조각 도착 ─▶ STREAMING ──(finish_reason=length | refusal)──▶ FAILED
                        │                                              (미리보기 폐기)
                        ├─ 스트림 정상 종료 ─▶ VALIDATING
                        │                        ├─ 전체 검증 통과 ─▶ COMMITTED
                        │                        └─ 검증 실패 ─▶ ROLLED_BACK
                        │                                ├─ 교정 예산 남음 ─▶ REPAIRING ─▶ STREAMING
                        │                                └─ 예산 소진 ─▶ FAILED
```

### 6.2 필드 상태와 커밋 경계

| 필드 상태 | 언제 | 화면 표시 | 부작용 허용 |
| --- | --- | --- | --- |
| PREVIEW | 스트림 도중 값이 도착함 | 회색 글씨, "생성 중" 표시 | 없음 |
| PENDING_FINAL | 교차 필드 규칙(합계·유일성·참조)에 얽혀 가치가 정해지지 않음 | "검증 중" 배지, 확정값 아님 | 없음 |
| COMMITTED | 스트림 정상 종료 + 전체 스키마·업무 규칙 검증 통과 | 정상 표시, 편집·제출 가능 | DB 쓰기·메일·결제 등 허용 |
| RETRACTED | 롤백·실패로 폐기 | 사라짐, 또는 "다시 시도" 안내 | 없음 |

여기서 실무 규칙을 몇 가지로 정리할 수 있습니다.

1. <strong>자체 검증 가능한 필드와 교차 필드 규칙 필드를 나눕니다.</strong> 문자열 제목, 닫힌 enum, 타입이 확정된 숫자는 그 필드만으로 검증되지만, <code>total_hours</code>는 모든 <code>tasks[].estimate_hours</code>가 다 온 뒤에야 의미가 정해집니다. 데모의 <code>ReleasePlan</code>에서 합계와 ID 유일성은 <code>model_validator</code>에 있고, 스트리밍 중에는 이 규칙을 실행하지 않습니다.
2. <strong>"열려 있는 마지막 필드"는 항상 미완성입니다.</strong> jiter의 <code>trailing-strings</code>는 잘린 문자열을 값처럼 보여 주고, 끝의 숫자는 앞자리일 수 있습니다. 화면에 보이는 마지막 문자열·숫자는 "확정"이 아니라 "타이핑 중"입니다. 가능하면 완성된 필드만 커밋 후보로 올립니다.
3. <strong>부작용은 커밋 뒤에만 실행합니다.</strong> DB 쓰기, 메일 발송, 결제, 도구 호출은 최종 검증을 통과한 객체에서만 트리거합니다. PydanticAI에서 <code>run_stream()</code>을 쓰면 출력 함수와 출력 검증기가 <strong>부분 산출마다 여러 번</strong> 호출되므로, 부작용이 있는 출력 함수·검증기는 <code>RunContext.partial_output</code>이 <code>False</code>일 때만 실행해야 합니다.
4. <strong>롤백은 이전 커밋 스냅샷과의 차이로 표현합니다.</strong> 마지막으로 커밋된 스냅샷(없으면 빈 객체)을 들고 있다가, 실패 시 <code>json_patch(미리보기, 커밋)</code> 같은 JSON Patch(RFC 6902)를 만들어 UI에 적용합니다. 데모에서는 <code>remove /title</code>, <code>remove /total_hours</code>, <code>remove /tasks</code>처럼 이미 그려 둔 필드를 되돌립니다.
5. <strong>교정 중에는 이전 시도를 지우고 새 스트림을 그립니다.</strong> 롤백을 한 뒤 교정 피드백을 보내고, 새 시도의 미리보기를 빈 상태에서 다시 그립니다. 이전 시도의 미리보기와 새 시도의 미리보기를 섞으면 어느 값이 어느 시도에서 왔는지 추적할 수 없습니다.

### 6.3 버퍼링이냐, 낙관적 렌더냐

| 접근 | 첫 표시 지연 | 구현 복잡도 | 실패 시 화면 | 맞는 화면 |
| --- | --- | --- | --- | --- |
| 전체 버퍼링 | 스트림 종료 + 검증까지 | 가장 낮음 | 아무것도 안 그렸으므로 깔끔 | 짧은 응답, 폼 자동 채우기 |
| 낙관적 미리보기 + 롤백 | 첫 조각 즉시 | 높음(상태 기계·패치·재시도) | 미리보기를 되돌리고 안내 | 긴 문서 생성, 초안 검토 화면 |
| 하이브리드 | 필드별로 다름 | 중간 | 확정 필드는 유지, 미확정만 폐기 | 대부분의 에이전트 UI |

실무에서는 하이브리드가 무난합니다. 제목·요약처럼 독립적으로 검증되는 긴 텍스트는 미리보기로 바로 보여 주고, 합계·목록·참조처럼 규칙에 얽힌 부분은 "검증 중"으로 둔 뒤 커밋과 함께 확정합니다. 무엇을 미리 보여도 되는지는 <strong>"이 값이 틀렸을 때 사용자가 무엇을 잘못된 결정으로 이어 갈 수 있는가"</strong>로 판단합니다.

## 7. 검증 실패 복구: 스트림이 끝난 뒤에야 알 수 있는 것들

실패는 크게 네 갈래이고, 각각 신호와 복구 방법이 다릅니다.

| 실패 유형 | OpenAI 신호 | Anthropic 신호 | 스트리밍 중 감지 | UI 처리 | 복구 |
| --- | --- | --- | --- | --- | --- |
| 거부(refusal) | 콘텐츠 파트 <code>type: "refusal"</code>(<code>status</code>는 <code>completed</code>일 수 있음), Chat은 <code>message.refusal</code> | <code>stop_reason: "refusal"</code>, HTTP 200, 과금, <code>stop_details</code>, 거부 메시지가 스키마보다 우선 | 델타(<code>response.refusal.delta</code>)로 보일 수 있음 | 거부 사유 표시, 미리보기 폐기 | 같은 입력으로 재시도 금지. 문서가 안내하는 다른 모델 폴백 또는 사람 대기열 |
| 길이 잘림 | <code>status: "incomplete"</code>, <code>incomplete_details.reason: "max_output_tokens"</code>(또는 <code>content_filter</code>, <code>max_messages</code>, <code>steered</code>, <code>reasoning_deadline_exceeded</code>) | <code>stop_reason: "max_tokens"</code>, <code>model_context_window_exceeded</code> | 종료 이벤트에서만 | 미리보기 폐기, "잘림" 안내 | <code>max_tokens</code>를 올려 재시도(문서 권고). 1024→2048→4096처럼 배로 올리고 상한(예: 3회)을 둠 |
| 스키마·형식 위반 | strict가 아닌 경로로 보내졌거나, SDK 변환 | enum 대소문자, SDK가 지운 제약(<code>minimum</code> 등), <code>transform: false</code> | 최종 검증에서만 | 폐기 후 재시도 | 오류 위치·메시지를 피드백해 1회 교정 |
| 업무 규칙 위반 | (신호 없음. 애플리케이션 검증) | (신호 없음. 애플리케이션 검증) | 최종 검증에서만 | 롤백, "다시 계산 중" 안내 | 검증 오류를 그대로 돌려주고 교정 재시도, 예산 소진 시 사람 대기열 |

거부와 잘림을 "JSON 파싱 오류"로 처리하면 안 됩니다. 거부는 <code>status</code>가 <code>completed</code>(OpenAI)일 수 있고 <code>stop_reason</code>이 <code>refusal</code>(Anthropic)이면서 HTTP 200으로 오기 때문에, 본문을 파싱하기 전에 <strong>종료 신호를 먼저 읽어야</strong> 합니다. Anthropic 문서의 stop reasons 표는 <code>end_turn</code>, <code>max_tokens</code>, <code>stop_sequence</code>, <code>tool_use</code>, <code>pause_turn</code>, <code>refusal</code>, <code>model_context_window_exceeded</code>를 나열하고, 잘림이면 텍스트 뒤에 안내를 붙이거나(<code>Ensuring complete responses</code>), <code>max_tokens</code>를 올려 재시도하라고 안내합니다.

### 7.1 교정 피드백 루프

업무 규칙 위반은 모델에게 다시 물을 수 있는 가장 좋은 실패입니다. 오류가 "어디가 어떻게 틀렸다"로 나오기 때문입니다. 데모의 출력이 그대로 피드백 문장이 됩니다.

```text
Value error, total_hours(18) != sum(tasks.estimate_hours)=14
→ total_hours를 14로 고쳐 다시 출력하세요.
```

PydanticAI에서는 같은 일을 출력 검증기와 <code>ModelRetry</code>로 표현합니다. 스트리밍 중간 호출에서는 통과시키고 최종 산출에서만 규칙을 검사합니다.

```python
from pydantic_ai import Agent, ModelRetry, RunContext

agent = Agent(
    "openai:gpt-6.1-sol",
    output_type=ReleasePlan,
    retries={"output": 2},
)

@agent.output_validator
def check_total(ctx: RunContext[None], plan: ReleasePlan) -> ReleasePlan:
    if ctx.partial_output:
        return plan  # 스트리밍 중간 스냅샷은 검사하지 않음

    actual = sum(t.estimate_hours for t in plan.tasks)
    if actual != plan.total_hours:
        raise ModelRetry(
            f"total_hours({plan.total_hours})가 작업 합계 {actual}와 다릅니다. "
            "합계에 맞춰 다시 출력하세요."
        )
    return plan
```

이 <code>ModelRetry</code>는 출력 재시도 예산 1단위를 씁니다. 기본값은 1회이므로, 위처럼 <code>retries={"output": 2}</code>로 명시하지 않으면 한 번의 교정 기회만 있습니다. 예산을 다 쓰면 <code>OutputRetriesExceeded</code>가 나고, 그때는 사람 대기열이나 실패 카드로 넘깁니다. LangChain <code>ToolStrategy</code>의 <code>handle_errors</code>(기본 <code>True</code>)는 <code>StructuredOutputValidationError</code>·<code>MultipleStructuredOutputsError</code>를 도구 메시지로 모델에게 돌려주며 재시도합니다. 다만 앞서 본 대로 원시 JSON Schema 딕셔너리는 검증하지 않으므로 Pydantic 모델·dataclass·TypedDict를 넘겨야 이 복구가 동작합니다. 재시도 횟수·백오프·비용 상한 설계는 앞선 도구 실패 복구 글이 다뤘으므로 여기서는 출력 교정 예산이 도구 예산과 별도라는 점만 강조합니다.

### 7.2 잘림·거부 뒤에 하지 말아야 할 것

- <strong>잘린 미리보기를 최종 값으로 저장하지 않습니다.</strong> jiter 부분 파싱 결과나 Pydantic 부분 검증 결과는 화면용입니다. DB·캐시·다음 단계 도구 입력에 쓰면 안 됩니다.
- <strong>거부를 같은 프롬프트로 반복 재시도하지 않습니다.</strong> Anthropic은 "같은 Claude 모델이 거부한 요청은 다른 모델로 재시도하면 대개 응답을 얻는다"고 안내하지만, <code>reasoning_extraction</code> 거부는 프롬프트를 바꾸라고 따로 적습니다. 무작정 재시도하면 토큰만 과금됩니다.
- <strong>잘림은 <code>max_tokens</code>만 올리지 말고 출력 스키마 크기도 봅니다.</strong> 모든 필드가 필수여서 스키마가 큰 경우, 필드를 줄이거나 목록 길이를 제한하는 편이 먼저입니다. 데모 시나리오 3처럼 <code>finish_reason="length"</code>면 미리보기를 폐기하고 재시도로 넘어갑니다.

## 8. 스키마 진화와 하위 호환성

구조화 출력 스키마는 한 번 정하고 끝나는 계약이 아닙니다. 필드가 늘고, nullable이 되고, 유니온 분기가 붙습니다. OpenAI와 Anthropic 모두 "모든 필드는 필수이고, 객체는 여분 키를 거부한다"는 성질이 있어서 <strong>"없는 필드"와 "null 필드"가 다른 의미</strong>라는 점이 진화 설계의 출발점입니다.

| 스키마 변경 | OpenAI | Anthropic | 하위 호환 | 권장 순서·대응 |
| --- | --- | --- | --- | --- |
| 필드 추가(값은 nullable) | 키를 <code>required</code>에 두고 <code>["T","null"]</code> | <code>required</code>에 두고 nullable, 또는 선택 필드로 둘 수 있음 | 신규 필드는 항상 실려 오므로 구 코드가 여분 키를 거부하면 깨짐 | 먼저 읽는 쪽을 "모르는 필드 허용/무시"로 배포한 뒤 스키마에 필드 추가 |
| 필드 이름 변경·삭제 | breaking(<code>required</code>에서 빠지면 스키마 오류) | breaking | 높음 | 새 이름을 nullable로 병행 추가 → 이관 → 옛 필드 제거. <code>schema_version</code> 필드로 구분 |
| 타입을 nullable로 확장(<code>T</code> → <code>T \| None</code>) | <code>type: ["T","null"]</code> | nullable 타입 | 구 코드가 null을 못 받으면 깨짐 | 읽는 쪽에 null 처리부터 배포 |
| nullable을 필수로 좁힘 | breaking | breaking | 높음 | 새 버전 스키마로 분리. 기존 소비자와 동시에 바꾸지 않음 |
| enum 값 추가 | 허용되지만 enum 한도(1,000개) 확인 | 허용 | 구 코드가 모르는 값 거부 시 깨짐 | 구 코드는 알 수 없는 enum을 보류·로그 처리 |
| enum 값 이름 변경·삭제 | breaking | breaking, 대소문자까지 검증 | 높음 | 매핑 레이어 또는 새 필드 |
| 유니온(<code>anyOf</code>) 분기 추가 | 루트 <code>anyOf</code> 불가. 객체 속성 안에서만 | <code>oneOf</code> 불가, <code>anyOf</code>는 <code>type</code>·<code>properties</code>와 같은 객체에 못 둠 | 분기 식별자 필요 | 판별 필드(<code>kind</code>)를 모든 분기에 두고 객체 루트로 감쌈. PydanticAI는 유니온 멤버를 별도 출력 도구로 등록 |
| 재귀 구조 | <code>$defs</code>/<code>$ref</code>로 지원 | 미지원 | — | Anthropic에서는 평탄화하거나 Tool Output으로 폴백 |
| 스키마 구조 변경 | — | 문법 캐시 무효화, <code>output_config.format</code> 변경 시 프롬프트 캐시 무효화 | — | 배포 시 첫 요청 지연·캐시 미스 비용을 감안 |
| 필드 <code>description</code>·<code>name</code> 변경 | 모델 품질에 영향 | 문법 캐시는 유지 | 낮음 | 자유롭게 조정 가능하나 eval로 확인 |

대화가 이어지면서 스키마가 바뀌는 경우도 있습니다. OpenAI Python SDK의 <code>responses.parse()</code>는 이전 응답이 다른 출력 형식을 쓰고 있었다면 <code>parse_as</code>로 로컬 파싱 타입을 지정할 수 있고, <code>parse_as=None</code>으로 이전 턴이 재설정한 형식의 원시 텍스트를 읽을 수 있습니다. 입력의 <code>configuration_update</code> 항목으로 형식을 바꿀 수도 있고, 일반 텍스트로 돌아가려면 <code>{"type": "text"}</code>를 보냅니다. 이런 기능을 쓸 때도 <code>schema_version</code>이나 <code>kind</code> 같은 명시적 판별 필드를 스키마에 두면 소비하는 코드가 어느 버전의 형태인지 안전하게 분기할 수 있습니다.

## 9. 실전 Python 데모: 부분 파싱 → 낙관적 UI → 롤백

이 글의 주장을 코드로 확인하기 위해 <code>work/structured-output-demo/stream_validator.py</code>(266줄)를 작성해 로컬에서 실행했습니다. 외부 API 없이 스트림 청크와 종료 사유를 시뮬레이션하고, jiter 부분 파싱과 Pydantic 부분·최종 검증, UI 상태 기계를 실제 라이브러리로 돌립니다.

### 9.1 최종 스키마와 업무 규칙

```python
class Task(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(pattern=r"^T-\d+$")
    title: str = Field(min_length=3)
    owner: Literal["backend", "frontend", "infra"]
    estimate_hours: int = Field(ge=1, le=40)


class ReleasePlan(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1)
    total_hours: int = Field(ge=1)
    tasks: list[Task] = Field(min_length=1)

    @model_validator(mode="after")
    def business_rules(self) -> "ReleasePlan":
        actual = sum(t.estimate_hours for t in self.tasks)
        if actual != self.total_hours:
            raise ValueError(
                f"total_hours({self.total_hours}) != sum(tasks.estimate_hours)={actual}"
            )
        ids = [t.id for t in self.tasks]
        if len(ids) != len(set(ids)):
            raise ValueError("task id must be unique")
        return self
```

<code>total_hours</code>와 합계의 일치, <code>id</code> 유일성은 스키마 제약이 아니라 <code>model_validator</code>의 몫입니다. 제약 디코딩이 스키마를 완벽하게 지켜도 이 규칙은 깨질 수 있습니다.

### 9.2 스트리밍 처리와 UI 리듀서

스트리밍 루프는 청크를 누적해 jiter로 부분 파싱하고, 느슨한 <code>PlanPreview</code> 타입으로 부분 검증을 시도한 뒤, 리듀서에 미리보기를 넘깁니다. 스트림이 끝나면 종료 사유부터 확인하고, 정상 종료일 때만 <code>partial_mode</code> 없이 완전한 JSON을 최종 검증합니다.

```python
def stream_attempt(ui: UIReducer, attempt: Attempt) -> tuple[bool, str | None]:
    buf = b""
    for chunk in attempt.chunks:
        buf += chunk
        snapshot = jiter.from_json(buf, partial_mode="trailing-strings")
        try:
            PREVIEW_ADAPTER.validate_json(buf, experimental_allow_partial="trailing-strings")
        except ValidationError:
            pass
        ui.on_partial(snapshot)

    if attempt.finish_reason == "refusal":
        ui.on_failed("model refusal")
        return False, "refusal"
    if attempt.finish_reason == "length":
        ui.on_failed("truncated: finish_reason=length")
        return False, "length"

    ui.on_validating()
    try:
        plan = PLAN_ADAPTER.validate_python(jiter.from_json(buf))
    except ValidationError as exc:
        first = exc.errors()[0]
        loc = ".".join(str(x) for x in first["loc"])
        reason = f"{loc}: {first['msg']}" if loc else first["msg"]
        ui.on_rejected(reason, keep_preview=False)
        return False, reason

    ui.on_committed(plan)
    return True, None
```

리듀서는 커밋 전에는 미리보기만 갱신하고, 실패 시 이전 커밋 스냅샷과의 차이를 JSON Patch 연산으로 만듭니다.

```python
def on_rejected(self, reason: str, keep_preview: bool) -> None:
    rollback = json_patch(self.preview, self.committed or {})
    self.phase = Phase.REPAIRING if keep_preview else Phase.ROLLED_BACK
    print(f"[rollback] phase={self.phase.value} reason={reason!r} ops={rollback}")
    self.preview = self.committed or {}
```

### 9.3 실제 실행 출력(발췌)

시나리오 1은 정상 스트림입니다. 14개 청크 동안 미리보기가 조금씩 자라고, 마지막에 검증과 커밋이 일어납니다.

```text
=== 시나리오 1: 정상 스트림 → 최종 검증 통과 → 커밋 ===

--- attempt 1 (good) (finish_reason=stop) ---
  [preview] phase=STREAMING shape={'title': 'str'}
  [chunk 1] typed preview ok: {'title': '12월 3주차 '}
  ...
  [chunk 3] typed preview ok: {'title': '12월 3주차 릴리스 계획', 'total_hours': 14, 'tasks': [{}]}
  [chunk 4] typed preview ok: {'title': '12월 3주차 릴리스 계획', 'total_hours': 14, 'tasks': [{'id': 'T-1', 'title': '결제 '}]}
  ...
  [chunk 9] typed preview ok: {..., {'id': 'T-2', 'title': '오류 대시보드 정리', 'owner': 'in'}]}
  ...
  [chunk 14] typed preview ok: {..., 'estimate_hours': 3}]}
  [validate] phase=VALIDATING (미리보기 동결, 커밋 대기)
  [commit] phase=COMMITTED patch_ops=3 -> ['add /title', 'add /total_hours', 'add /tasks']
  [final] committed plan: {"title":"12월 3주차 릴리스 계획","total_hours":14,...}
```

시나리오 2는 스키마는 맞지만 합계가 틀린 경우입니다. <code>total_hours=18</code>인데 작업 합계는 <code>8+3+3=14</code>입니다. 검증이 실패하자 미리보기를 폐기하고 교정 피드백을 만든 뒤, 두 번째 시도에서 합계를 14로 고친 응답을 받아 커밋합니다.

```text
=== 시나리오 2: 스키마는 맞지만 업무 규칙 위반 → 롤백 → 교정 피드백 후 재시도 ===

--- attempt 1 (business rule violation) (finish_reason=stop) ---
  ...
  [chunk 14] typed preview ok: {..., 'total_hours': 18, ...}
  [validate] phase=VALIDATING (미리보기 동결, 커밋 대기)
  [rollback] phase=ROLLED_BACK reason='Value error, total_hours(18) != sum(tasks.estimate_hours)=14' ops=['remove /total_hours', 'remove /title', 'remove /tasks']
  [repair prompt] 'Value error, total_hours(18) != sum(tasks.estimate_hours)=14 — total_hours를 14로 고쳐 다시 출력하세요.'

--- attempt 2 (repaired) (finish_reason=stop) ---
  ...
  [commit] phase=COMMITTED patch_ops=3 -> ['add /title', 'add /total_hours', 'add /tasks']
```

시나리오 3은 <code>finish_reason="length"</code>로 잘린 스트림입니다. 부분 파싱으로는 <code>title</code>, <code>total_hours</code>, 첫 번째 작업, 두 번째 작업의 제목 조각까지 그럴듯하게 보이지만, 종료 사유가 잘림이므로 최종 검증 없이 실패 처리하고 미리보기를 되돌립니다.

```text
=== 시나리오 3: 토큰 한도로 잘린 스트림 → 부분 결과 버리고 실패 처리 ===

--- attempt 1 (truncated) (finish_reason=length) ---
  ...
  [chunk 8] typed preview ok: {..., {'id': 'T-2', 'title': '오류 대'}]}
  [failed] phase=FAILED reason='truncated: finish_reason=length' retracted_ops=3
```

시나리오 4는 거부입니다. 본문이 JSON이 아니라서 모든 청크의 파싱이 실패하고, 종료 사유가 <code>refusal</code>이므로 그대로 실패 처리합니다.

```text
=== 시나리오 4: 모델 거부(refusal) → JSON이 아예 오지 않음 → 실패 처리 ===

--- attempt 1 (refusal) (finish_reason=refusal) ---
  [chunk 1] invalid JSON: expected ident at line 1 column 2
  [chunk 2] invalid JSON: expected ident at line 1 column 2
  [failed] phase=FAILED reason='model refusal' retracted_ops=0

=== 요약 ===
{
  "1_committed": true,
  "2_rejected_then_committed": true,
  "2_rejection_reason": "Value error, total_hours(18) != sum(tasks.estimate_hours)=14",
  "3_rolled_back": true,
  "3_reason": "length",
  "4_refused": true,
  "4_reason": "refusal"
}
```

전체 실행 출력은 <code>work/structured-output-demo/out.txt</code>에 있습니다. 이 데모가 확인한 것은 세 가지입니다. 첫째, 스키마를 만족하는 응답도 교차 필드 규칙에서 실패할 수 있고 그때 미리보기를 이전 커밋 상태로 되돌리는 패치가 필요합니다. 둘째, 잘림과 거부는 JSON 파싱보다 <strong>종료 신호</strong>를 먼저 봐야 합니다. 셋째, 부분 검증 타입은 느슨하게 두고 최종 검증 모델은 엄격하게 두는 2단 구성이 UI와 안전성 모두에 맞습니다.

## 10. 도입 체크리스트

1. <strong>스키마를 세 층으로 나눠 적습니다.</strong> 문법적으로 강제할 것, 스키마로 강제할 것(required·enum·패턴·범위), 애플리케이션에서 검증할 것(합계·유일성·참조·권한)을 표로 만듭니다.
2. <strong>제공자별 제약을 미리 확인합니다.</strong> OpenAI strict의 all-required·<code>additionalProperties: false</code>·루트 객체·한도를 확인하고, Anthropic이면 재귀·<code>oneOf</code>·숫자/문자열 제약·<code>minItems</code> 제한과 SDK 변환 동작을 확인합니다.
3. <strong>강제 방식을 명시적으로 고릅니다.</strong> 도구를 쓰는 에이전트는 Tool Output/strict tool use, 사용자 응답은 Native Structured Output, 지원하지 않는 모델은 Tool Output 또는 Prompted Output. LangChain은 원시 JSON Schema 딕셔너리를 남용하지 않습니다.
4. <strong>종료 신호를 먼저 읽습니다.</strong> OpenAI는 <code>status</code>·<code>incomplete_details.reason</code>·<code>refusal</code> 콘텐츠 파트, Anthropic은 <code>stop_reason</code>(<code>refusal</code>, <code>max_tokens</code>, <code>model_context_window_exceeded</code>)을 본문 파싱 전에 확인합니다.
5. <strong>스트림은 바이트로 모아 파싱합니다.</strong> jiter <code>partial_mode="trailing-strings"</code>로 미리보기를 만들고, 매 청크 파싱 비용을 고려해 큰 문서는 간격을 둡니다. 스트림 종료 후에는 <code>partial_mode</code> 없이 완전한 JSON을 최종 파싱합니다.
6. <strong>미리보기 타입과 최종 타입을 분리합니다.</strong> 미리보기에는 <code>NotRequired</code>/기본값이 있는 느슨한 타입, 최종에는 <code>extra="forbid"</code>와 validator·<code>Literal</code>·<code>pattern</code>을 가진 엄격한 모델을 씁니다.
7. <strong>UI 상태 기계를 먼저 그립니다.</strong> STREAMING → VALIDATING → COMMITTED와 STREAMING → FAILED, VALIDATING → ROLLED_BACK/REPAIRING. 마지막 커밋 스냅샷을 보관하고 롤백은 JSON Patch로 표현합니다.
8. <strong>부작용을 커밋 뒤로 모읍니다.</strong> 스트리밍 콜백, 출력 함수, 출력 검증기는 부분 산출에서 여러 번 불리고, PydanticAI에서는 <code>ctx.partial_output</code>으로 최종 호출을 구분합니다.
9. <strong>교정 예산을 정합니다.</strong> 출력 검증 실패의 재시도 횟수(예: 1–2회)와 <code>max_tokens</code> 상향 횟수(예: 3회)를 정하고, 소진 시 사람 대기열·실패 카드로 넘깁니다. 거부는 재시도 예산에 넣지 않습니다.
10. <strong>스키마 변경을 버전으로 관리합니다.</strong> 필드 추가는 소비자 먼저, 이름 변경·삭제·nullable 좁힘은 breaking으로 취급하고 <code>schema_version</code>·<code>kind</code> 같은 판별 필드를 둡니다. enum 값 추가 시 구 코드가 모르는 값을 어떻게 다룰지 정합니다.

## 정리

구조화 출력은 "JSON을 예쁘게 받는 기술"이 아니라 <strong>모델과 애플리케이션 사이의 계약을 세 겹으로 나누는 일</strong>입니다.

- <strong>문법과 스키마</strong>는 OpenAI strict JSON Schema와 Anthropic <code>output_config.format</code>이 문법 수준에서 강제합니다. 다만 OpenAI는 모든 필드 <code>required</code>·모든 객체 <code>additionalProperties: false</code>·루트 객체라는 규칙이 있고, Anthropic은 재귀·제약 키워드에 한계가 있어 SDK가 제약을 설명으로 옮기고 로컬 검증합니다. 결정적으로 두 제공자 모두 거부와 잘림, 그리고 Anthropic의 enum 대소문자 같은 예외를 남겨 둡니다.
- <strong>의미</strong>는 어떤 스키마도 대신하지 못합니다. 합계·유일성·참조 무결성은 Pydantic validator로 검증하고, 실패하면 검증 오류를 그대로 모델에 돌려주어 교정 예산 안에서 다시 받습니다. 예산이 끝나면 사람 대기열로 넘깁니다.
- <strong>스트리밍</strong>에서는 조각이 단독 JSON이 아니고, jiter의 부분 파싱 결과와 Pydantic 부분 검증 결과는 "유효한 인스턴스 아니면 예외"라는 성질을 기억해야 합니다. 그래서 화면은 미리보기와 커밋을 가르고, 마지막 커밋 스냅샷과의 JSON Patch로 롤백하며, 부작용은 커밋 뒤에만 실행합니다.

마지막으로 한 줄. 스트리밍 구조화 출력에서 가장 위험한 순간은 JSON이 깨지는 때가 아니라, <strong>사용자가 아직 검증되지 않은 숫자를 이미 확정으로 읽은 뒤</strong>입니다. 경계는 모델의 응답이 아니라 커밋 상태에 둡니다.

### 참고한 자료

- OpenAI API Docs, Structured model outputs: https://developers.openai.com/api/docs/guides/structured-outputs
- OpenAI Docs, Function calling (strict mode): https://developers.openai.com/api/docs/guides/function-calling#strict-mode
- OpenAI Docs, Responses API reference (ResponseFormatTextJSONSchemaConfig, incomplete_details): https://developers.openai.com/api/reference/resources/responses/methods/retrieve
- openai-python, Structured Outputs parsing helpers: https://github.com/openai/openai-python/blob/main/helpers.md
- openai-python, examples/responses/streaming.py: https://github.com/openai/openai-python/blob/main/examples/responses/streaming.py
- openai-python, Issue #2305 (responses.parse와 streaming): https://github.com/openai/openai-python/issues/2305
- Anthropic Claude Platform Docs, Structured outputs: https://platform.claude.com/docs/en/build-with-claude/structured-outputs
- Anthropic Claude Platform Docs, Stop reasons and fallback: https://platform.claude.com/docs/en/build-with-claude/handling-stop-reasons
- Anthropic Claude Platform Docs, Streaming messages: https://platform.claude.com/docs/en/build-with-claude/streaming
- Anthropic SDK TypeScript, examples/structured-outputs-streaming.ts: https://github.com/anthropics/anthropic-sdk-typescript/blob/main/examples/structured-outputs-streaming.ts
- PydanticAI Docs, Output: https://pydantic.dev/docs/ai/core-concepts/output/
- PydanticAI Docs, Retries: https://pydantic.dev/docs/ai/core-concepts/retries/
- PydanticAI Docs, pydantic_ai.result (stream_output): https://pydantic.dev/docs/ai/api/pydantic-ai/result/
- Pydantic Docs, Experimental — Partial Validation: https://pydantic.dev/docs/validation/2.10/concepts/experimental/
- Pydantic Docs, jiter — Partial JSON: https://pydantic.dev/docs/jiter/python/partial/
- LangChain Docs, Structured output: https://docs.langchain.com/oss/python/langchain/structured-output
- LangChain Docs, Streaming: https://docs.langchain.com/oss/python/langchain/streaming
- LangChain Reference, JsonOutputParser: https://reference.langchain.com/python/langchain-core/output_parsers/json
- 이 글의 실행 예제: <code>work/structured-output-demo/stream_validator.py</code>, 실행 출력 <code>work/structured-output-demo/out.txt</code> (2026-12-18 로컬 실행 검증)
