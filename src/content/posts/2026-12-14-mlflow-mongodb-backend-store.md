---
title: "MLflow 저장소를 MongoDB로: mlflow-mongodb 플러그인의 구조와 버전 함정"
description: "실험·Run·트레이스·프롬프트를 MongoDB에 저장하는 공식 mlflow-mongodb 플러그인의 구조, 컬렉션·인덱스 설계, 3.5와 3.6+의 트레이스 조회 차이, 3.9+ 집계 메트릭 제약과 운영 체크리스트를 정리합니다."
pubDate: 2026-12-14
tags: ["AI", "Agent", "MLflow", "MongoDB", "Observability"]
draft: false
---

앞선 글에서 MLflow에 트레이싱·평가·프롬프트 버전 관리를 붙이는 순서를 다뤘습니다. 그 글에는 한 가지 전제가 깔려 있었습니다. **MLflow 서버 뒤에 PostgreSQL이 하나 더 있다**는 전제입니다. 에이전트 하나 관측하려고 RDS 인스턴스, 백업 정책, 계정 관리, 업그레이드 일정을 하나 더 떠안는 셈입니다.

에이전트를 운영하는 팀은 대개 이미 애플리케이션 데이터베이스를 가지고 있습니다. 2026년 12월 8일 MongoDB가 공개한 `mlflow-mongodb`는 그 데이터베이스를 MLflow의 백엔드 스토어로 쓰게 해 주는 플러그인입니다. 이 글은 패키지 소개가 아니라, **바꿔서 무엇이 좋아지고 어디서 깨지는지**를 정리합니다.

## 데이터베이스를 하나 더 두는 비용

MLflow의 저장 계층은 두 갈래입니다.

- **백엔드 스토어**: 실험, Run, 파라미터, 메트릭, 태그, 트레이스, 프롬프트, 모델 레지스트리 같은 작은 메타데이터
- **아티팩트 스토어**: 모델 가중치, 체크포인트, 데이터셋, 트레이스 페이로드 같은 큰 파일

지금까지 백엔드 스토어의 선택지는 로컬 파일 또는 SQL 데이터베이스였습니다. 규모가 조금만 커지면 파일은 답이 아니고, 결국 PostgreSQL이나 MySQL이 들어옵니다.

이 구성의 문제는 비용보다 **맥락이 갈라진다**는 쪽입니다. 에이전트가 주문 상태를 잘못 안내했을 때, 그 판단의 근거는 트레이스에 있고 에이전트가 읽은 주문 데이터는 애플리케이션 DB에 있습니다. 두 시스템을 오가며 시각과 ID를 맞춰야 원인을 찾을 수 있습니다. MongoDB를 이미 쓰는 팀이라면 트레이스와 애플리케이션 데이터가 **같은 클러스터, 같은 백업, 같은 접근 제어** 아래 놓이는 것만으로도 조사 시간이 줄어듭니다.

## 무엇이 MongoDB로 가고, 무엇이 남는가

과장 없이 정리하면 이렇습니다.

| 구분 | 저장 위치 | 내용 |
| --- | --- | --- |
| 트래킹 스토어 | MongoDB | 실험, Run, 파라미터·메트릭·태그, 로그된 모델, 트레이스와 스팬, 평가(assessment) |
| 모델 레지스트리 | MongoDB | 등록 모델, 버전, 별칭(alias), 태그, 프롬프트 템플릿 |
| 아티팩트 스토어 | S3 / 로컬 / 기타 | 모델 파일, 데이터셋, 트레이스 페이로드 |

플러그인은 **MLflow 서버 프로세스 안에서** 도는 저장 계층 구현입니다. 별도 마이크로서비스나 사이드카가 아니라, MLflow가 `--backend-store-uri`를 해석할 때 끼어드는 플러그인입니다. 따라서 파일 시스템이나 객체 스토리지를 대체하지 않습니다. 아티팩트 위치는 그대로 지정해야 합니다.

```bash
pip install mlflow-mongodb

export MLFLOW_MONGODB_URI="mongodb+srv://mlflow-app:${PW}@cluster0.example.mongodb.net/mlflow"

mlflow server \
  --backend-store-uri "$MLFLOW_MONGODB_URI" \
  --registry-store-uri "$MLFLOW_MONGODB_URI" \
  --artifacts-destination "s3://my-mlflow-artifacts" \
  --host 127.0.0.1 --port 5000
```

### 두 스토어를 따로 지정할 수 있습니다

`--backend-store-uri`와 `--registry-store-uri`는 독립적입니다. 한쪽만 MongoDB로 두는 구성이 가능합니다.

```bash
# 트레이스는 MongoDB에, 모델 레지스트리는 기존 PostgreSQL에
mlflow server \
  --backend-store-uri "mongodb://mlflow-app:${PW}@mongo.internal:27017/mlflow?authSource=admin" \
  --registry-store-uri "postgresql://mlflow:${PW}@pg.internal:5432/mlflow" \
  --artifacts-destination "s3://my-mlflow-artifacts"
```

전면 이관이 부담스러울 때 쓸 수 있는 경로입니다. 다만 프롬프트 레지스트리는 모델 레지스트리 스토어에 속하므로, 프롬프트를 MongoDB로 옮기고 싶다면 두 스토어 모두 MongoDB여야 합니다.

## 알아 두면 시간을 아끼는 세 가지 동작

**URI에 데이터베이스 이름이 반드시 들어가야 합니다.** `mongodb://host:27017`만 쓰면 어느 DB에 쓸지 알 수 없어 실패합니다. `mongodb://host:27017/mlflow`처럼 경로를 지정합니다. 인증, TLS, 레플리카셋 옵션은 표준 MongoDB 연결 문자열 문법을 그대로 씁니다. `mongodb://`와 `mongodb+srv://` 두 스킴을 모두 지원하므로 Atlas 연결 문자열을 그대로 붙여도 됩니다.

**플러그인은 서버 환경에 설치되어야 합니다.** 플러그인은 `mlflow.tracking_store`와 `mlflow.model_registry_store` 엔트리 포인트에 `mongodb`, `mongodb+srv` 스킴을 등록합니다. MLflow는 URI 스킴으로 스토어 클래스를 찾기 때문에, `mlflow server`를 띄우는 가상환경(또는 컨테이너 이미지)에 패키지가 없으면 `mongodb://` URI는 해석되지 않고 "지원하지 않는 URI"류의 오류로 끝납니다. 트레이스를 보내는 **클라이언트 애플리케이션에는 이 패키지가 필요 없습니다.** 클라이언트는 HTTP로 서버와만 이야기합니다.

**서버 없이 직접 붙는 것도 가능합니다.** 소규모 실험이라면 `mlflow.set_tracking_uri("mongodb://.../mlflow")`처럼 클라이언트에서 스토어에 직접 접근할 수 있습니다. 다만 이 경우 UI가 없고, 권한이 DB 계정 단위로만 갈리며, 여러 프로세스가 같은 스토어에 동시에 쓰는 상황을 직접 감당해야 합니다. 팀 단위 운영에는 서버 모드를 권합니다.

## 버전 매트릭스: 핀을 먼저 박습니다

플러그인의 지원 범위는 README에 명시되어 있습니다.

| 구성 요소 | 최소 | 테스트 상한 |
| --- | --- | --- |
| Python | 3.11 | 3.14 |
| MLflow | 3.5 | 3.17 |
| PyMongo | 4.0 | 4.19 |
| MongoDB | 7.0 | 8.0 |

MLflow 4.x는 지원하지 않습니다. 그리고 여기서 실무적으로 중요한 지점이 하나 있습니다. **2026년 12월 9일 기준 MLflow 최신 버전은 3.18.1이고, 플러그인의 테스트 상한은 3.17입니다.** "설치했더니 최신 MLflow가 같이 깔려서 테스트 범위를 벗어나는" 상황이 흔하게 생깁니다.

```bash
pip install "mlflow-mongodb==1.0.*" "mlflow>=3.5,<3.18" "pymongo>=4.0,<5"
```

플러그인 자체도 아직 초기입니다. 2026년 11월 16일에 1.0.0이 나왔고 그 이전은 0.1.x 베타 라인이었습니다. 1.0.0 이후 API는 안정적이지만, 운영에 넣을 때는 패치 버전까지 고정하고 업그레이드는 스테이징에서 먼저 확인하는 편이 안전합니다.

## 저장 구조: 컬렉션 열 개를 알면 디버깅이 쉬워집니다

플러그인은 다음 컬렉션을 사용합니다.

| 컬렉션 | 내용 |
| --- | --- |
| `experiments` | 실험 문서 (이름, 아티팩트 위치, 태그, 생명주기) |
| `experiment_id_counters` | 실험 ID 발급용 카운터 |
| `runs` | Run 문서 (파라미터, 태그, 최신 메트릭, 입력 데이터셋) |
| `run_metrics` | step별 메트릭 이력 |
| `traces` | 트레이스 메타데이터 (상태, 소요 시간, 입출력 미리보기, 태그, 연결된 프롬프트, run_ids) |
| `spans` | 스팬 본문 (이름, 타입, 상태, 시각, 속성, 토큰·비용) |
| `assessments` | 평가 결과 (feedback / expectation, 집계값) |
| `logged_models` | 로그된 모델 |
| `registered_models`, `model_versions` | 모델 레지스트리와 프롬프트 버전 |

몇 가지 설계 의도가 읽힙니다.

**Run 하나가 문서 하나입니다.** 파라미터, 태그, 최신 메트릭, 입력 데이터셋이 한 문서에 모여 있습니다. Compass에서 Run 하나를 열면 그 실행의 설정과 결과를 나란히 볼 수 있습니다.

```javascript
// runs 컬렉션의 한 문서 (요약)
{
  _id: "848b44d87761499198a3e343438959bd",
  experiment_id: "1",
  name: "v12-gpt-5-mini-t0.2",
  status: "FINISHED",
  tags: [ { k: "mlflow.runName", v: "v12-gpt-5-mini-t0.2" }, { k: "team", v: "support" } ],
  params: [ { k: "temperature", v: "0.2" } ],
  metrics: [ { k: "required_tools_called/mean", v: 0.97, step: 0 } ]
}
```

**메트릭 이력은 별도 컬렉션입니다.** step마다 남는 값은 `run_metrics`에 `(run_id, k, timestamp)` 인덱스로 쌓입니다. 볼륨이 가장 빠르게 늘어나는 곳이 여기입니다. 학습 곡선을 step 단위로 남기는 팀이라면 이 컬렉션의 증가 속도를 먼저 계산해 두는 편이 좋습니다.

**스팬은 `(trace_id, span_id)` 유니크 인덱스로 멱등하게 저장됩니다.** 같은 스팬이 두 번 도착해도 중복 문서가 생기지 않습니다. 비동기 로깅이나 재시도가 끼어드는 환경에서 중요한 성질입니다. `traces`에는 `(experiment_id, request_time)` 인덱스가 있어 시간 범위 조회가 인덱스를 탑니다. `assessments`는 `(trace_id)`, `(experiment_id)` 인덱스를 가집니다.

**실험 ID는 카운터 문서의 `$inc`로 발급됩니다.** `experiment_id_counters`의 문서 하나를 원자적으로 증가시키는 방식이라 ID가 중복되지 않습니다. 실험을 만드는 순간에만 닿는 문서이므로 Run 생성 부하와는 무관하지만, 실험을 스크립트로 수천 개 찍어내는 작업을 한다면 이 문서 하나에 쓰기가 몰린다는 점은 기억해 둘 만합니다.

## Compass에서 바로 쓰는 질의

구조를 알면 MLflow UI가 제공하지 않는 조회를 직접 만들 수 있습니다. 예를 들어 이런 질문들입니다.

```javascript
// 최근 1시간 동안 실패한 트레이스
db.traces.find(
  { state: "ERROR", request_time: { $gte: Date.now() - 3600_000 } },
  { request_preview: 1, execution_duration: 1, run_ids: 1 }
).sort({ request_time: -1 }).limit(20)

// 특정 도구를 호출한 트레이스 찾기
db.spans.find(
  { name: "refund_lookup", type: "TOOL" },
  { trace_id: 1, status: 1, start_time_ns: 1 }
).sort({ start_time_ns: -1 }).limit(20)

// 모델별 토큰 사용량 (기간 한정)
db.spans.aggregate([
  { $match: { type: "LLM", start_time_ns: { $gte: NumberLong("1765700000000000000") } } },
  { $group: {
      _id: "$dimension_attributes.model",
      spans: { $sum: 1 },
      tokens: { $sum: "$token_usage.total_tokens" }
  } },
  { $sort: { tokens: -1 } }
])

// 평가에서 떨어진 케이스만
db.assessments.find(
  { "content.assessment_name": "required_tools_called", aggregate_value: { $lt: 1 } },
  { trace_id: 1, "content.feedback.rationale": 1 }
).limit(20)
```

이게 가능한 이유는 평가 데이터가 **직렬화된 JSON 문자열이 아니라 구조화된 문서**로 저장되기 때문입니다. 기대값(expectation)의 답변·언어·인용 필드를 Compass에서 펼쳐 보거나, `aggregate_value`로 바로 필터링할 수 있습니다. 기존 SQL 백엔드에서도 조회는 되지만, JSON 컬럼을 파싱해야 하는 경우와 비교하면 차이가 큽니다.

한 가지 주의할 점이 있습니다. **읽기 전용으로만 쓰십시오.** `spans`와 `assessments`를 손으로 고치면 `traces`의 `span_stats`, 평가 개수, 집계 메트릭이 어긋납니다. 정리가 필요하면 API(`mlflow.delete_traces`, 실험 삭제)를 쓰고, 직접 쿼리는 조사와 리포팅 용도로 한정하는 편이 안전합니다.

## 3.5와 3.6+가 섞이면 트레이스가 사라진 것처럼 보입니다

이 플러그인에서 가장 헷갈리는 부분입니다. 원인은 MLflow 자체가 **스팬을 어디에 두는지**를 버전에 따라 다르게 다루기 때문입니다.

- **MLflow 3.5**: 클라이언트가 트레이스 전체 페이로드를 아티팩트 스토어에 업로드하고, 스팬은 MongoDB에도 기록됩니다. 서버의 트레이스 조회는 아티팩트를 읽습니다.
- **MLflow 3.6 이상**: 최신 클라이언트는 MongoDB에서 직접 트레이스를 읽습니다.

그래서 **3.5 클라이언트는, 최신 클라이언트가 MongoDB에만 쓴 트레이스를 읽지 못합니다.** 아티팩트에 페이로드가 함께 있지 않으면 빈 트레이스가 되거나 조회가 실패합니다. 플러그인 README도 이 교차 버전 읽기를 보장하지 않는다고 명시합니다.

증상은 대개 이렇게 나타납니다.

- 트레이스 목록에는 항목이 보이는데 열면 스팬이 비어 있습니다.
- `Trace with ID ... is not fully exported yet` 같은 404가 간헐적으로 납니다. 플러그인은 이 상황을 내부에서 1초·2초 간격으로 세 번 재시도한 뒤 오류를 돌려줍니다. 즉, 재시도로도 안 될 만큼 스팬 기록이 늦다는 뜻입니다.

진단은 트레이스 문서의 태그로 합니다. 스팬이 어디에 있는지가 `mlflow.trace.spansLocation` 태그에 남습니다.

```javascript
db.traces.find(
  { "tags.k": "mlflow.trace.spansLocation" },
  { "tags.$": 1 }
).limit(5)
```

`TRACKING_STORE`면 MongoDB에, `ARTIFACT_REPO`면 아티팩트에 스팬이 있다는 뜻입니다. 두 값이 섞여 나온다면 클라이언트 버전이 섞여 있다는 신호입니다.

대응은 단순하지만 소홀하기 쉽습니다. **서버·클라이언트·평가 스크립트·CI 러너의 MLflow 버전을 한 줄로 맞추고, 혼재 기간에는 아티팩트 스토어 접근 권한을 유지합니다.** 특히 노트북에서 오래된 MLflow를 쓰는 사람이 남아 있으면 조용히 빈 트레이스가 생깁니다. 배포 이미지와 노트북 이미지를 같은 베이스로 관리하는 편이 좋습니다.

## 집계 메트릭은 3.9부터입니다

MLflow 3.9(2026년 1월)에서 트레이스 집계 메트릭 API가 들어왔습니다. 실험 화면의 Overview 탭, 지연 시간 분포, 도구 호출 요약, 평가 점수 추이가 이 백엔드 위에서 동작합니다.

정확히는 다음과 같습니다.

- 집계 질의는 **MLflow 3.9 이상**이 필요합니다. 그 미만에서는 Overview 같은 집계 뷰가 동작하지 않습니다.
- 사용 가능한 메트릭과 차원은 설치된 MLflow 버전에 따라 다릅니다.
- 3.9 미만에서도 스팬 자체는 보존됩니다. 다만 최신 버전이 하는 OTel 변환이 적용되지 않고, 비용 요약은 MLflow의 비용 집계기가 제공될 때만 계산됩니다.
- **Run 메트릭 로깅은 이 제약과 무관합니다.** `mlflow.log_metric`은 어느 버전에서나 정상 동작합니다. 헷갈리기 쉬운 부분입니다.

3.9 미만에서 집계가 필요하면 두 가지 길이 있습니다. MLflow를 올리거나, MongoDB aggregation으로 직접 계산하거나. 후자는 위의 `db.spans.aggregate` 예시처럼 가능하지만, **시간 범위를 반드시 좁히십시오.** 집계는 결국 스팬 문서를 훑는 작업이라 기간 조건이 없으면 운영 클러스터에 부담이 갑니다. `traces`의 `(experiment_id, request_time)` 인덱스를 먼저 태우고, 그 결과의 `trace_id`로 스팬을 좁히는 순서가 안전합니다.

## 운영: 권한, 백업, 보존, 성능

**권한은 데이터베이스 단위로 최소화합니다.** MLflow 전용 데이터베이스(예: `mlflow`)를 만들고, 그 DB에만 `readWrite` 역할을 가진 계정을 씁니다. 애플리케이션 계정을 재사용하면 MLflow 쪽 버그나 잘못된 쿼리가 서비스 데이터에 닿을 수 있습니다. Atlas라면 서버의 아웃바운드 IP를 액세스 리스트에 넣고, TLS는 끄지 않습니다. 연결 문자열에 비밀번호를 넣을 때는 셸 히스토리에 남지 않도록 환경 변수나 시크릿 매니저를 씁니다.

**백업은 두 곳을 함께 맞춰야 합니다.** MongoDB 백업(`mongodump` 또는 Atlas 연속 백업)과 아티팩트 버킷이 서로 다른 시점을 가리키면, 복구 후 메타데이터는 있는데 페이로드가 없는 트레이스가 생깁니다. 보존 기간과 만료 정책도 두 저장소에 같은 기준으로 겁니다.

**보존은 API로 정리합니다.** TTL 인덱스를 `traces`에 직접 걸면 트레이스 문서만 사라지고 `spans`, `assessments`에는 고아 문서가 남습니다. 그러면 저장 공간은 줄지 않으면서 조회만 이상해집니다. `mlflow.delete_traces`나 실험 단위 삭제를 쓰고, 장기 보관이 필요한 데이터는 별도 실험으로 옮겨 아카이빙하는 편이 깔끔합니다.

**성능에서 먼저 봐야 할 것은 컬렉션별 증가율입니다.** `run_metrics`는 step 수만큼, `spans`는 요청당 스팬 수만큼 늘어납니다. 에이전트는 요청 하나에 스팬이 수십 개씩 생기므로 `spans`가 가장 빠르게 커집니다. 플러그인이 필요한 인덱스를 스스로 만들기 때문에 추가 인덱스는 신중하게 결정하십시오. 인덱스는 읽기를 돕고 쓰기를 느리게 합니다. 트레이스 로깅 경로에서는 후자가 더 아픕니다.

**트레이스 기록 실패가 사용자 요청을 실패시키지 않게 하십시오.** 트레이스 로깅은 비동기로 보내고 타임아웃을 짧게 둡니다. MongoDB 쪽에 순간적인 write conflict가 나면 플러그인은 짧은 간격으로 몇 번 재시도하지만, 그 사이에도 에이전트 응답은 정상 반환되어야 합니다. 이 격리는 앞선 글에서 다룬 샘플링·마스킹 설정과 함께 운영 배포 전에 정해 두는 항목입니다.

## 그래도 SQL이 나은 경우

- 이미 PostgreSQL을 운영 중이고, MLflow용 DB 하나를 더 얹는 것이 부담이 아닌 팀. 운영 지식이 이미 있는 쪽이 낫습니다.
- Databricks 관리형 MLflow를 쓰는 경우. 스토리지를 직접 고를 일이 없습니다.
- MongoDB 운영 경험이 없는 팀. 백업, 업그레이드, 샤딩, 인덱스 관리를 새로 배우는 비용이 "DB 하나 덜 관리" 이득보다 클 수 있습니다.
- 기존 SQL 백엔드의 데이터를 그대로 가져와야 하는 경우. 이 패키지에는 마이그레이션 도구가 들어 있지 않습니다. 옮기려면 MLflow API로 실험·Run·트레이스를 읽어 새 스토어에 다시 쓰는 스크립트를 직접 만들어야 하고, 그 과정에서 프롬프트 버전과 별칭을 수동으로 다시 연결해야 합니다.

## 도입 체크리스트

1. **MongoDB 7.0 이상**인지, MLflow 전용 데이터베이스를 따로 만들었는지 확인합니다.
2. `mlflow-mongodb==1.0.*`와 `mlflow>=3.5,<3.18`을 **함께** 핀 고정합니다.
3. `--backend-store-uri`와 `--registry-store-uri`를 명시하고, URI에 **DB 이름**을 넣습니다.
4. `--artifacts-destination`을 S3 등으로 지정합니다. MongoDB는 아티팩트를 저장하지 않습니다.
5. 플러그인을 **서버 이미지**에 설치합니다. 클라이언트 이미지에는 불필요합니다.
6. 서버·클라이언트·CI의 MLflow 버전을 한 줄로 맞춥니다.
7. 스테이징에서 트레이스 하나를 쓰고, `mlflow.trace.spansLocation` 태그와 스팬 조회를 확인합니다.
8. 백업·보존·샘플링 정책을 MongoDB와 아티팩트 스토어 양쪽에 맞춰 정합니다.

## 정리

`mlflow-mongodb`의 값은 "설치가 세 줄"이라는 데 있지 않습니다. **에이전트 트레이스가 애플리케이션 데이터와 같은 곳에 놓인다**는 데 있습니다. 에이전트가 잘못 판단한 순간, 그 스팬과 그 스팬이 읽은 데이터를 같은 쿼리로 볼 수 있다는 것은 조사 방식 자체를 바꿉니다.

대신 버전 경계가 생각보다 날카롭습니다. 스팬 저장 위치가 3.5와 3.6+에서 갈리고, 집계 메트릭은 3.9부터입니다. 도입 전에 버전을 한 줄로 맞추고, 스팬 위치 태그를 확인하는 습관 하나만 들이면 이 플러그인은 조용하고 튼튼한 저장소가 됩니다.
