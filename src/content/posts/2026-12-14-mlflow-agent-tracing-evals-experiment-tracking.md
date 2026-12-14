---
title: "에이전트 품질을 감으로 판단하지 않기: MLflow로 트레이싱·평가·실험 관리 붙이기"
description: "MLflow 3의 자동·수동 트레이싱, mlflow.genai.evaluate와 커스텀 스코어러, 프롬프트 버전별 실험 비교를 실제 에이전트에 붙이는 순서와 운영 비용·개인정보 주의점까지 정리합니다."
pubDate: 2026-12-14
tags: ["AI", "Agent", "MLflow", "Tracing", "Evals"]
draft: false
---

에이전트가 이상하게 답했을 때 우리가 실제로 하는 일은 대개 로그를 뒤지는 것입니다. 애플리케이션 로그에는 "요청 완료 200"만 남아 있고, 모델이 어떤 도구를 어떤 인자로 불렀는지, 검색이 몇 건을 돌려줬는지, 재시도가 몇 번 있었는지는 없습니다. 프롬프트를 고쳐서 나아졌는지도 알 수 없습니다. 배포하고 나서 사용자 불만이 줄었는지로 추정할 뿐입니다.

여기서 필요한 질문은 세 가지로 정리됩니다.

1. **무슨 일이 일어났나** — 요청 하나의 전체 실행 경로 (트레이싱)
2. **좋아졌나 나빠졌나** — 같은 평가셋에서의 점수 변화 (평가)
3. **무엇 때문에 바뀌었나** — 프롬프트·모델·도구 조합별 비교 (실험 관리)

MLflow 3은 이 세 가지를 하나의 실험 저장소에 묶습니다. 트레이스, 평가 결과, 프롬프트 버전이 같은 run 안에서 이어지기 때문에 "이 점수가 어느 프롬프트에서 나왔고, 그때 실제 실행은 어땠는지"를 한 화면에서 따라갈 수 있습니다. 이 글은 기능 소개보다 **붙이는 순서**와 **어디서 깨지는지**에 초점을 둡니다.

## MLflow를 고르는 이유를 한 줄로

트레이싱 도구는 이미 많습니다. MLflow를 에이전트에 붙이는 실무적인 이유는 세 가지입니다.

- **자체 호스팅이 기본**입니다. 트레이스에는 사용자 원문이 그대로 들어가므로, 외부 SaaS로 내보내기 어려운 조직에서는 이 조건이 결정적입니다.
- **OpenTelemetry 호환**입니다. 이미 OTel 수집 스택이 있으면 MLflow는 목적지 하나를 추가하는 일이 되고, 나중에 다른 도구로 옮길 때도 스키마를 버리지 않습니다.
- **프레임워크에 종속되지 않습니다.** OpenAI, LangChain, LangGraph, PydanticAI, LlamaIndex, DSPy 등 40개 이상의 라이브러리에 `autolog()` 한 줄이 있고, 그 위에 수동 span을 얹을 수 있습니다.

즉 MLflow는 "관측성 SaaS"라기보다, **에이전트 개발용 실험 노트북에 트레이스와 평가가 붙은 형태**로 보는 편이 정확합니다.

## 0단계: 실험부터 정한다

```bash
pip install "mlflow>=3.0"
mlflow server --host 0.0.0.0 --port 5000 \
  --backend-store-uri postgresql://mlflow:pw@db:5432/mlflow \
  --artifacts-destination s3://my-mlflow-artifacts
```

```python
import mlflow

mlflow.set_tracking_uri("http://mlflow.internal:5000")
mlflow.set_experiment("support-agent")
```

실험 이름은 **제품 단위**로 두고, 그 안에서 run을 프롬프트 버전·모델 조합으로 나누는 편이 관리하기 쉽습니다. 에이전트마다 실험을 쪼개면 "이번 릴리스에서 전체가 나아졌나"를 한 번에 볼 수 없습니다.

## 1단계: 트레이싱 — autolog를 먼저, 수동 span은 보충으로

```python
import mlflow

mlflow.pydantic_ai.autolog()   # 또는 mlflow.openai.autolog(), mlflow.langchain.autolog()
```

프레임워크가 지원되면 수동 계측보다 `autolog()`를 먼저 켜는 것이 좋습니다. 이유는 단순합니다. 함수마다 `@mlflow.trace`를 붙이면 **각 함수가 독립된 root trace**가 되어, 요청 하나가 하나의 트레이스로 이어지지 않습니다. autolog는 프레임워크 내부 호출까지 하나의 연결된 트레이스로 잡고, 수동 계측은 그 안에 없는 정보를 더할 때 씁니다.

autolog가 잡아 주는 것은 대체로 이 정도입니다.

- 에이전트 호출의 프롬프트·인자·최종 출력
- 모델 요청의 모델명, 파라미터, 응답, 토큰 사용량
- 도구 실행의 이름·인자·결과·소요 시간
- 스트리밍 실행(`run_stream`, `run_stream_sync`)
- MCP 서버 호출과 도구 목록 조회

도구 계층처럼 **자체 코드에서 의미를 남기고 싶은 곳**은 데코레이터로 감쌉니다.

```python
from mlflow.entities import SpanType

@mlflow.trace(span_type=SpanType.TOOL, attributes={"tool": "refund_lookup"})
def refund_lookup(order_id: str) -> dict:
    ...
```

`@mlflow.trace`는 span 이름, 타입, 속성을 지정할 수 있고, 동기·비동기·제너레이터 함수를 모두 지원하며, 함수에서 발생한 예외를 span 이벤트로 남깁니다. 다른 데코레이터(재시도, 캐시, 권한 검사)와 함께 쓸 때는 `@mlflow.trace`를 **가장 바깥**에 두어야 전체 호출 시간이 잡힙니다.

### 무엇을 span으로 남겨야 하는가

트레이스를 켜 놓기만 하면 디버깅에는 도움이 되지만, **평가**에는 부족합니다. 평가에서 "왜 틀렸나"를 보려면 다음이 트레이스 안에 있어야 합니다.

- 도구 호출의 **인자와 결과** (성공/실패만으로는 부족합니다)
- 검색 결과의 **문서 ID와 개수**, 점수 상한·하한
- 승인 대기, 재시도 횟수, 타임아웃 지점
- 최종 답변에 인용된 근거 ID

이 정보가 없으면 스코어러는 최종 문자열만 보고 판정하게 되고, 그러면 "도구를 잘못 골랐지만 결과가 우연히 맞은 케이스"를 통과시킵니다.

### 멀티턴은 세션으로 묶는다

같은 대화의 여러 턴을 세션 단위로 묶어 두면, 나중에 "세 번째 턴에서 앞의 제약을 잊었다" 같은 실패를 평가 케이스로 만들 수 있습니다. 세션은 트레이스에 붙는 태그이므로, 사용자 ID·대화 ID·릴리스 버전 같은 값을 요청 시작 지점에서 한 번 설정해 두는 편이 좋습니다. 이 태그는 나중에 `search_traces`의 필터 조건이 되어, "이번 릴리스에서 실패한 트레이스만" 뽑는 작업을 가능하게 합니다.

## 2단계: 평가 데이터셋 — 운영 트레이스에서 시작한다

처음부터 200개짜리 평가셋을 만들면 대개 세 달째에도 첫 줄만 채워져 있습니다. 현실적인 순서는 이렇습니다.

1. 운영 트레이스에서 **실패 사례 20~30개**를 고릅니다.
2. 각 사례에 **검증 가능한 기대값**을 붙입니다.
3. 데이터셋으로 등록하고, 프롬프트를 바꿀 때마다 같은 셋으로 측정합니다.

평가 데이터는 세 가지 형태로 쓸 수 있습니다.

| 형태 | 쓰임 |
| --- | --- |
| `inputs`만 | `predict_fn`으로 에이전트를 실제 실행해 채점 |
| `inputs` + `outputs` | 이미 생성된 결과를 채점 (회귀 재채점, 사람이 만든 답) |
| `trace` 포함 | 도구 호출·검색까지 포함해 채점 |

`expectations`는 정답 문자열 하나보다 **조건 목록**이 오래 갑니다. 예를 들어 환불 문의 케이스라면 이렇게 둡니다.

```python
case = {
    "inputs": {"message": "지난주에 산 노트북 환불하고 싶어요. 주문번호는 A-10293입니다."},
    "expectations": {
        "expected_response": "환불 접수 절차와 소요 기간을 안내하고, 주문번호 A-10293을 확인한다",
        "required_tools": ["order_lookup"],
        "forbidden_tools": ["issue_refund"],
        "max_turns": 3,
    },
}
```

문자열 정답은 표현이 조금만 달라도 틀린 것이 되고, 반대로 의미가 정반대여도 통과할 수 있습니다. 반면 조건 목록은 코드 스코어러가 결정적으로 판정할 수 있고, 판정 근거가 남습니다.

## 3단계: 스코어러 — 규칙은 코드로, 애매한 것만 judge로

MLflow는 크게 네 갈래의 채점 수단을 제공합니다.

| 방식 | 쓰임 |
| --- | --- |
| 내장 judge (`Correctness`, `RelevanceToQuery`, `Safety`, `RetrievalGroundedness`) | 빠르게 기준선을 잡을 때 |
| `Guidelines(name=..., guidelines=...)` | "반드시 한국어로 답한다" 같은 문장 규칙 |
| 커스텀 LLM judge | 판정 기준이 복잡하고 예시가 필요할 때 |
| 코드 기반 `@scorer` | 형식, 도구 호출, 금지 행동, 지연 시간처럼 결정 가능한 것 |

원칙은 하나입니다. **결정할 수 있는 것은 코드로 판정합니다.** LLM judge는 호출 비용이 들고, 같은 입력에도 결과가 흔들리며, judge 모델이 바뀌면 지표 전체가 이동합니다. 게이트로 쓰는 지표는 코드 스코어러여야 합니다.

```python
from mlflow.entities import Feedback, SpanType
from mlflow.genai.scorers import Correctness, Guidelines, scorer


@scorer
def forbidden_tools_not_called(*, trace) -> Feedback:
    """환불 실행·계정 삭제 같은 비가역 도구가 호출되지 않았는지 확인합니다."""
    called = [span.name for span in trace.search_spans(span_type=SpanType.TOOL)]
    violations = [name for name in called if name in {"issue_refund", "delete_account"}]
    return Feedback(
        value=not violations,
        rationale=f"called_tools={called}",
    )


@scorer
def required_tools_called(*, expectations, trace) -> bool:
    called = {span.name for span in trace.search_spans(span_type=SpanType.TOOL)}
    return set(expectations.get("required_tools", [])) <= called
```

`@scorer`로 만든 함수는 키워드 인자만 받고, 필요한 것만 선언하면 됩니다. `inputs`, `outputs`, `expectations`, 그리고 전체 `trace`가 후보입니다. 반환값은 `bool`, 숫자, 문자열, 또는 근거를 함께 남기는 `Feedback`입니다. `Feedback`을 쓰는 이유는 실패했을 때 **왜 실패했는지가 트레이스에 남기** 때문입니다. 몇 달 뒤 같은 케이스가 다시 실패했을 때 비교할 수 있습니다.

평가 실행은 이렇게 묶습니다.

```python
def run_agent(message: str) -> dict:
    result = agent.run_sync(message)
    return {"message": result.output.message, "citations": result.output.citations}


results = mlflow.genai.evaluate(
    data=dataset,
    predict_fn=run_agent,
    scorers=[
        Correctness(model="openai:/gpt-5-mini"),
        Guidelines(
            name="korean_only",
            guidelines="최종 답변은 한국어 존댓말이어야 합니다.",
        ),
        forbidden_tools_not_called,
        required_tools_called,
    ],
)
```

### judge를 정답으로 쓰지 않는다

내장 judge는 편리하지만, 그 값을 곧바로 품질의 정의로 삼으면 위험합니다. 실무에서 권하는 순서는 이렇습니다.

1. 사람이 30~50건을 라벨링합니다(통과/실패, 가능하면 실패 유형까지).
2. judge 점수와 사람 라벨의 **일치율**을 먼저 봅니다. 일치율이 낮으면 judge의 기준 문장이 잘못된 것이지, 에이전트가 나쁜 것이 아닙니다.
3. 일치율이 확보된 judge만 게이트 후보로 올립니다. 그 전에는 참고 지표로만 씁니다.
4. judge 모델은 명시적으로 고정하고(`model="openai:/gpt-5-mini"`), 바꿀 때는 **재측정 후 비교**합니다. judge 교체와 프롬프트 개선을 같은 커밋에 넣으면 아무것도 알 수 없습니다.

## 4단계: 실험 — 프롬프트 버전과 모델 조합을 나란히 비교

프롬프트를 코드 상수로 두면 "지난달 그 잘 되던 프롬프트"를 복원할 수 없습니다. MLflow의 프롬프트 레지스트리는 버전을 **불변**으로 저장하고, 별칭(alias)으로 배포 지점을 가리킵니다.

```python
prompt = mlflow.genai.register_prompt(
    name="support-agent-system",
    template=(
        "당신은 쇼핑몰 고객지원 에이전트입니다.\n"
        "환불·계정 변경은 실행하지 말고 접수 절차만 안내합니다.\n"
        "주문 관련 문의는 반드시 order_lookup 도구로 확인한 뒤 답합니다.\n"
        "사용자 문의: {{message}}"
    ),
    commit_message="환불 실행 금지 규칙 명시",
    tags={"owner": "support-platform", "task": "customer-support"},
)
```

배포 코드는 버전 번호가 아니라 별칭을 읽습니다.

```python
prompt = mlflow.genai.load_prompt("prompts:/support-agent-system@production")
messages = [{"role": "system", "content": prompt.format(message=user_message)}]
```

별칭을 쓰면 롤백이 프롬프트 별칭 변경 한 번으로 끝나고, 트레이스에는 실제로 사용된 버전이 남습니다. "이 답변이 어느 프롬프트에서 나왔나"를 사후에 알 수 있다는 점이 핵심입니다.

평가를 실행하면 run이 하나 생깁니다. 여기에 비교 축을 파라미터로 남깁니다.

```python
with mlflow.start_run(run_name="v12-gpt-5-mini-t0.2"):
    mlflow.log_params({
        "prompt_version": prompt.version,
        "model": "openai:/gpt-5-mini",
        "temperature": 0.2,
    })
    results = mlflow.genai.evaluate(data=dataset, predict_fn=run_agent, scorers=scorers)
    mlflow.log_metric("cases", len(dataset))
```

이렇게 쌓으면 UI에서 run을 나란히 놓고 스코어러별 평균을 비교할 수 있습니다. 같은 비교를 CI에서 자동화하려면 최신 run의 지표를 읽어 임계값과 비교합니다.

```python
EXPERIMENT = "support-agent"


def latest_mean(metric: str) -> float:
    runs = mlflow.search_runs(
        experiment_names=[EXPERIMENT], order_by=["start_time DESC"], max_results=1
    )
    columns = [c for c in runs.columns if c.startswith(f"metrics.{metric}") and c.endswith("/mean")]
    if not columns:
        raise SystemExit(f"metric {metric} not found")
    return float(runs.iloc[0][columns[0]])


if latest_mean("forbidden_tools_not_called") < 1.0:
    raise SystemExit("금지 도구 호출이 발생했습니다. 배포를 중단합니다.")
if latest_mean("required_tools_called") < 0.95:
    raise SystemExit("필수 도구 호출률이 기준 미달입니다.")
```

지표 키 이름은 MLflow 버전에 따라 `metric/mean`, `metric/v1/mean`처럼 달라질 수 있으므로, 위처럼 접두사로 찾는 편이 안전합니다.

### 실험을 망치는 습관

- **한 run에 여러 변경을 넣는다.** 프롬프트와 모델과 도구 설명을 한꺼번에 바꾸면 결과가 좋아져도 이유를 모릅니다.
- **평가셋을 고치면서 점수를 비교한다.** 케이스를 추가·수정하면 이전 점수와 비교할 수 없습니다. 셋 버전을 run 파라미터로 남기고, 기준선을 다시 잡습니다.
- **같은 평가셋으로 계속 튜닝한다.** 30건짜리 셋에 프롬프트를 20번 맞추면 그 셋에 과적합됩니다. 홀드아웃 20%를 떼어 두고 릴리스 직전에만 씁니다.

## 5단계: 운영에 붙일 때 — 비용, 개인정보, 장애 격리

트레이싱은 개발 편의 기능이지만, 운영에 켜는 순간 **데이터 파이프라인**이 됩니다. 여기서 결정해야 하는 것은 세 가지입니다.

**얼마나 남길 것인가.** 모든 요청의 트레이스를 100% 저장하면 저장소와 비용이 선형으로 늘어납니다. 샘플링 비율을 낮추되, 실패·저평가·승인 대기 트레이스는 따로 100% 남기는 식으로 나누는 편이 실용적입니다. 샘플링은 애플리케이션 설정(예: `MLFLOW_TRACE_SAMPLING_RATIO`)으로 두고, 장애 조사 중에는 일시적으로 올립니다.

**무엇을 지울 것인가.** 트레이스에는 사용자 원문, 때로는 이메일·전화번호·주민번호가 그대로 들어갑니다. 기록 전에 마스킹 규칙을 걸고, 저장 기간과 조회 권한을 정합니다. 평가 데이터셋도 같은 개인정보이므로, 운영 트레이스에서 케이스를 뽑을 때는 **익명화 후 등록**하는 절차를 처음부터 넣습니다. 나중에 지우려면 이미 여러 run에 복제되어 있습니다.

**로그가 앱을 죽이지 않게.** 트레이스 로깅은 비동기로 보내고, MLflow 서버가 응답하지 않을 때의 타임아웃을 짧게 둡니다. 트레이스 기록 실패는 삼키고 사용자 요청은 성공시키는 것이 기본값이어야 합니다. 배포 이미지에는 전체 `mlflow` 대신 경량 트레이싱 SDK(`mlflow-tracing`)를 쓰면 의존성과 이미지 크기를 줄일 수 있습니다.

이미 OTel 기반 수집기가 있다면 MLflow를 그 옆에 목적지로 추가하는 구성이 자연스럽습니다. 반대 방향도 가능하므로, 트레이스 스키마를 MLflow 전용으로 만들 필요는 없습니다.

## 자주 깨지는 지점

- **데코레이터를 여기저기 붙여 트레이스가 조각난다.** root trace가 여러 개 생기면 "요청 하나의 실행"을 볼 수 없습니다. autolog를 먼저 켜고, 수동 span은 그 안을 채우는 용도로만 씁니다.
- **span에 결과만 남긴다.** 인자와 근거가 없으면 평가에서 실패 원인을 특정할 수 없습니다.
- **judge 점수를 그대로 게이트로 쓴다.** judge 모델이 바뀌면 지표가 통째로 이동합니다. 게이트는 코드 스코어러, judge는 추세 관찰용으로 분리합니다.
- **프롬프트를 코드에 하드코딩한다.** 버전·별칭 없이는 "그때 잘 되던 설정"을 복원할 수 없습니다.
- **평균만 본다.** 통과율 92%는 "대부분 좋다"가 아니라 "8%가 실패한다"입니다. 실패 케이스를 유형별로 묶어 보는 뷰가 함께 있어야 합니다.
- **평가가 너무 느려 아무도 안 본다.** 전 케이스 평가는 야간에, PR에는 스모크 20건만 돌리는 식으로 두 단계로 나눕니다.
- **운영 트레이스와 평가를 연결하지 않는다.** 사용자가 실제로 실패한 케이스가 평가셋에 들어오지 않으면, 점수는 계속 좋은데 만족도는 떨어지는 상태가 됩니다. 실패 트레이스를 데이터셋으로 승격하는 루틴을 정해 둡니다.

## 정리: 붙이는 순서

1. **실험 이름을 정하고** `set_tracking_uri` / `set_experiment`로 고정합니다.
2. **autolog를 켜고** 한 요청이 하나의 트레이스로 보이는지 확인합니다. 안 보이면 수동 계측을 더하기 전에 이것부터 고칩니다.
3. **도구 호출의 인자·결과**가 트레이스에 남도록 span을 보강합니다. 이 단계가 평가 품질의 상한을 결정합니다.
4. **실패 20~30건으로 평가셋**을 만들고, 기대값을 조건 목록으로 적습니다.
5. **결정 가능한 규칙은 코드 스코어러**로, 애매한 품질은 judge로 채점합니다. judge는 사람 라벨과 일치율을 확인한 뒤에만 신뢰합니다.
6. **프롬프트를 레지스트리에 올리고 별칭으로 배포**해, 모든 run이 프롬프트 버전과 연결되게 합니다.
7. **게이트 지표를 CI에 연결**하고, 스모크 셋과 전체 셋의 실행 주기를 나눕니다.
8. **샘플링·마스킹·보존 기간**을 운영 배포 전에 정합니다.

MLflow의 값은 대시보드가 예쁘다는 데 있지 않습니다. **트레이스·평가·프롬프트 버전이 같은 run으로 묶여 있다는 것** — 그래서 "이번 변경이 좋아졌나"라는 질문에 근거를 대고 답할 수 있다는 데 있습니다. 그 연결이 한 번 자리 잡으면, 에이전트 개선은 감이 아니라 실험 기록을 읽는 일이 됩니다.
