---
title: "LangGraph 체크포인터 실전 설계: PostgresSaver 내부 구조부터 Interrupt 재실행 함정, 타임트래블, 스키마 마이그레이션까지"
description: "체크포인터는 대화를 기억하는 저장소가 아니라 그래프 실행의 재현 가능한 이력입니다. PostgresSaver의 4개 테이블과 커넥션 조건, interrupt() 재개 시 노드가 처음부터 다시 도는 함정과 @task·노드 분리, pending writes·타임트래블·스키마 진화·직렬화 허용 목록·비대화 정리까지 1차 문서와 로컬 실행으로 검증해 정리합니다."
pubDate: 2026-12-18
tags: ["AI", "Agent", "LangGraph", "Architecture"]
draft: false
---

새벽 2시, 결제 승인 대기 중이던 에이전트가 재개되자마자 고객 카드에 같은 금액이 두 번 청구됐습니다. 코드는 분명히 `interrupt()` 뒤에 결제를 넣었는데, 로그에는 결제 노드가 한 번만 찍혔습니다. 다른 팀은 더 조용하게 당했습니다. 상태 스키마에서 필드 이름 하나를 바꿔 배포했더니, 그 시각 승인 대기 중이던 스레드 백여 개가 재개하자마자 `KeyError`로 멈췄습니다. 그리고 반년쯤 뒤에는 체크포인트 테이블이 수백 GB를 넘겨 디스크 알림이 울렸습니다.

세 사건의 공통점은 모델도 프롬프트도 아닙니다. <strong>LangGraph 체크포인터의 동작 모델을 잘못 알고 있었던 것</strong>입니다. 이 글은 PydanticAI와 LangGraph 비교나 메모리 계층론으로 돌아가지 않고, <strong>BaseCheckpointSaver / PostgresSaver 자체의 프로덕션 운영과 장애 지점</strong>만 다룹니다.

글에 인용한 클래스명·메서드 시그니처·테이블 DDL·옵션 기본값은 2026년 12월 18일에 LangGraph 공식 문서(Persistence, Checkpointers, Interrupts, Time travel, Functional API, Backward compatibility)와 설치한 패키지 소스(`langgraph` 1.3.4, `langgraph-checkpoint` 4.4.1, `langgraph-checkpoint-postgres` 3.3.0, `langgraph-checkpoint-sqlite` 3.2.0)를 직접 확인한 값입니다. 이 글의 모든 실행 출력은 같은 날 로컬에서 <code>work/langgraph-checkpointer-demo/checkpointer_demo.py</code>를 실제로 돌려 확인했습니다(InMemorySaver·SqliteSaver, 소스 검토는 PostgresSaver 3.3.0). Postgres 서버를 띄운 실측이 아닌 부분은 "소스 기준"으로 구분해 적었습니다.

## 한눈에 정리

- <strong>체크포인트는 슈퍼스텝(super-step) 경계마다 찍힙니다.</strong> `START -> A -> B -> END` 그래프는 입력(step -1)과 A(step 0), B(step 1), 종료(step 2)까지 5개의 스냅샷을 남깁니다. 타임트래블은 이 경계에서만 시작할 수 있습니다.
- <strong>PostgresSaver는 테이블 4개로 동작합니다.</strong> `checkpoints`(메타·채널 버전), `checkpoint_blobs`(채널 값, `(channel, version)` 유니크), `checkpoint_writes`(노드별 쓰기·pending writes), `checkpoint_migrations`(스키마 버전). 블롭은 `ON CONFLICT DO NOTHING`으로 중복을 피하고, 인덱스 3개는 `CREATE INDEX CONCURRENTLY`로 만듭니다.
- <strong>커넥션 조건은 세 가지입니다.</strong> `autocommit=True`, `row_factory=dict_row`, 그리고 공식 `from_conn_string()`이 함께 넣는 `prepare_threshold=0`. `setup()`은 최초 한 번 반드시 호출해야 하고, 커넥션 풀을 쓸 때는 `kwargs`로 이 셋을 넘깁니다.
- <strong>`interrupt()`에서 재개하면 노드는 처음부터 다시 돕니다.</strong> `interrupt()` 앞에 둔 부수효과(결제·메일·DB 쓰기)는 재개할 때마다 다시 실행됩니다. 로컬 실행에서 단일 노드는 2회, 승인 노드와 결제 노드를 나누면 1회, 같은 노드 안에서 `@task`로 감싸도 1회였습니다.
- <strong>병렬 분기에서는 성공한 노드를 다시 돌리지 않습니다.</strong> 한 분기가 실패해도 다른 분기의 쓰기는 `checkpoint_writes`에 이미 남아 있고, `invoke(None, config)`로 재개하면 성공한 노드는 건너뜁니다(로컬 실행: a=1회, b=2회).
- <strong>타임트래블은 재실행이고, 분기는 스레드 head를 옮깁니다.</strong> 과거 `checkpoint_id`로 `invoke(None, snapshot.config)`를 부르면 이후 노드가 다시 돕니다. `update_state(..., as_node=...)`는 원본을 지우지 않고 새 체크포인트를 붙이지만, 그 분기가 스레드의 최신 상태가 됩니다.
- <strong>LangGraph는 최신 배포 코드를 기존 스레드에 즉시 적용합니다.</strong> `NotRequired`/`Optional` 필드 추가는 안전하지만, 필드 이름 변경은 기존 값을 고아로 만들고, 타입 변경은 오류 없이 지나가다 노드에서 `AttributeError`로 터집니다(로컬: `int`에 `.strip()` → `AttributeError`). 이름 변경은 확장-이중읽기-제거, 동작 변경은 스레드 시작 시 `flow_version` 기록으로 다룹니다.
- <strong>직렬화는 기본적으로 관대하고, strict 모드는 조용히 타입을 잃습니다.</strong> `JsonPlusSerializer`는 msgpack 기반이고 허용 목록 미지정 시 미등록 타입을 경고만 하고 통과시킵니다. `LANGGRAPH_STRICT_MSGPACK=true`나 `allowed_msgpack_modules=None`에서는 막히는데, 예외가 아니라 <strong>원시 dict로 복원</strong>됩니다(로컬 확인). 상태는 JSON 기본형과 허용된 타입으로 제한하고 `pickle_fallback`은 꺼 두는 편이 안전합니다.
- <strong>정리는 직접 해야 합니다.</strong> 체크포인터에는 TTL이 없습니다(스토어 TTL과 별개). `delete_thread`/`adelete_thread`는 세 테이블을 지우고, `prune(strategy="keep_latest"|"delete")`는 <strong>PostgresSaver 3.3.0에만 구현</strong>돼 있습니다(SqliteSaver·InMemorySaver는 `NotImplementedError`, 로컬 확인). 25턴 대화가 체크포인트 75행·약 55KB를 만들었습니다.

## 1. 체크포인터가 저장하는 것: 스레드·슈퍼스텝·네임스페이스

체크포인터의 단위는 "대화 메시지 배열"이 아니라 <strong>스레드(thread)</strong>와 <strong>슈퍼스텝(super-step)</strong>입니다. 이 두 단어를 정확히 잡지 않으면 뒤의 모든 장애가 설명되지 않습니다.

| 용어 | 뜻 | 어디에 보이나 |
| --- | --- | --- |
| 스레드(`thread_id`) | 체크포인트의 주 키. 실행 하나가 아니라 대화·작업의 누적 이력 | `config["configurable"]["thread_id"]` |
| 체크포인트(`checkpoint_id`) | 특정 시점의 그래프 상태 스냅샷. 슈퍼스텝 경계마다 하나 | `StateSnapshot.config["configurable"]["checkpoint_id"]` |
| 슈퍼스텝 | 이번 "틱"에 예약된 노드들이 실행되는 단위. 그 틱이 끝나면 스냅샷이 커밋 | `StateSnapshot.metadata["step"]` |
| 네임스페이스(`checkpoint_ns`) | 루트 그래프는 `""`, 서브그래프는 `노드명` 또는 `노드명:uuid` | `StateSnapshot.config["configurable"]["checkpoint_ns"]` |
| pending writes | 슈퍼스텝이 끝나기 전에 노드별로 이미 기록된 쓰기. 부분 실패 복구용 | `checkpoint_writes` 테이블 |
| `StateSnapshot` | `values`, `next`, `config`, `metadata`(`source`·`step`·`parents`), `created_at`, `parent_config`, `tasks` | `graph.get_state(config)` |

### 1.1 슈퍼스텝마다 스냅샷이 찍힌다

`intake -> approve -> charge` 세 노드짜리 주문 그래프를 SqliteSaver로 돌리고 `get_state_history()`를 출력하면 이렇게 나옵니다(로컬 실행 출력).

```
invoke 결과: {'order_id': 'A-100', 'status': 'charged', 'log': ['intake', 'approve', 'charge']}
  [0] step= 3 source=loop  next=()           ns='' id=...107f691c
  [1] step= 2 source=loop  next=('charge',)  ns='' id=...831e35bb
  [2] step= 1 source=loop  next=('approve',) ns='' id=...53ff4696
  [3] step= 0 source=loop  next=('intake',)  ns='' id=...f27f5901
  [4] step=-1 source=input next=('__start__',) ns='' id=...6e42f278
checkpoints 행=5, writes 행=12
```

`step=-1`(source `input`)은 입력을 받은 직후 `__start__`를 실행하기 전 상태입니다. 그리고 <strong>`next`가 그 시점 이후에 실행될 노드</strong>입니다. `next=('charge',)`인 체크포인트가 곧 "approve까지 끝났고 이제 charge 차례"라는 표지이므로, 타임트래블은 이 체크포인트를 골라 그 이후를 다시 실행하는 것입니다. `metadata.source`는 `input`, `loop`, `update`, `fork` 중 하나입니다(로컬에서 네 가지 모두 확인). `created_at`과 `parent_config`가 있어 한 스레드가 체크포인트 체인을 이룹니다.

문서의 상태 스냅샷 필드 설명은 다음과 같습니다.

| 필드 | 타입 | 설명 |
| --- | --- | --- |
| `values` | `dict` | 이 체크포인트의 채널(상태 키) 값 |
| `next` | `tuple[str, ...]` | 다음에 실행할 노드. `()`면 완료 |
| `config` | `dict` | `thread_id`, `checkpoint_ns`, `checkpoint_id` |
| `metadata` | `dict` | `source`(`input`/`loop`/`update`/`fork`), `step`, `parents` |
| `created_at` | `str` | ISO 8601 시각 |
| `parent_config` | `dict \| None` | 직전 체크포인트. 첫 체크포인트는 `None` |
| `tasks` | `tuple[PregelTask, ...]` | 이 단계의 작업. 각 작업에 `id`, `name`, `error`, `interrupts`, 선택적으로 `state`(서브그래프) |

### 1.2 같은 `thread_id`로 다시 부를 때 무엇이 일어나는가

"같은 thread_id로 다시 부르면 이어서 실행된다"는 말은 절반만 맞습니다. 문서가 정리한 표가 정확합니다.

| 목표 | 호출 | 실행 |
| --- | --- | --- |
| 새 입력 제출 | `graph.invoke(input, config)` | 저장된 상태에 입력을 적용하고 진입점부터 시작 |
| 오류 뒤 계속 | `graph.invoke(None, config)` | 최신 체크포인트를 읽고 미완료 작업을 재시도. `checkpoint_id` 생략 |
| `interrupt()` 응답 | `graph.invoke(Command(resume=answer), config)` | 인터럽트 반환값 전달. <strong>중단된 노드는 처음부터 다시 실행</strong> |
| 과거 재생 | `graph.invoke(None, snapshot.config)` | 그 체크포인트 이후 노드를 다시 실행 |

새 입력은 스레드를 비우지 않습니다. 상태 리듀서가 적용되어 누적되며, 비우고 싶으면 새 `thread_id`를 써야 합니다. 그리고 최신 체크포인트에 남은 작업이 없으면 `Command(resume=...)`은 노드를 돌리지 않고 저장된 결과를 그대로 반환합니다.

### 1.3 durability 모드: 성능과 내구성의 거래

체크포인트를 <strong>언제</strong> 커밋할지도 고릅니다. `invoke`/`stream`의 `durability` 인자로 정하며, 기본값은 `"async"`입니다(소스 `Pregel` 기본 해석).

| 모드 | 커밋 시점 | 대가 |
| --- | --- | --- |
| `"exit"` | 실행이 끝날 때(성공·오류·인터럽트)만 | 중간 상태가 없어 프로세스 크래시에서 복구 불가 |
| `"async"` | 다음 스텝이 도는 동안 비동기로 | 크래시 시 마지막 체크포인트 유실 가능 |
| `"sync"` | 다음 스텝 시작 전에 동기로 | 내구성 최고, 지연 비용 |

로컬에서 같은 그래프를 세 모드로 돌린 체크포인트 수는 `exit=1`, `async=5`, `sync=5`였습니다. `exit`는 실행이 끝나야 쓰므로 중간 스냅샷이 하나도 없습니다. 금전·권한 변경이 걸린 그래프라면 `sync`나 최소한 `interrupt` 직전까지는 스냅샷이 남는 모드를 의식적으로 고르는 편이 낫습니다. 참고로 새 스레드에서 첫 체크포인트가 durable 해지기 전에 크래시하면, "한 번도 받은 적 없는 스레드"와 구분이 되지 않습니다(`get_tuple()`이 `None`이고 `invoke(None, config)`는 `EmptyInputError`). 접수 여부를 구분해야 하면 체크포인터 밖의 outbox 테이블에 먼저 기록하라고 문서는 안내합니다.

## 2. PostgresSaver 내부 구조: 테이블 4개와 저장 경로

`langgraph-checkpoint-postgres` 3.3.0 소스의 `MIGRATIONS`를 그대로 옮기면 스키마는 이렇습니다.

```sql
-- 0. 마이그레이션 버전
CREATE TABLE IF NOT EXISTS checkpoint_migrations (v INTEGER PRIMARY KEY);

-- 1. 체크포인트(메타 + 채널 버전 지도)
CREATE TABLE IF NOT EXISTS checkpoints (
    thread_id TEXT NOT NULL,
    checkpoint_ns TEXT NOT NULL DEFAULT '',
    checkpoint_id TEXT NOT NULL,
    parent_checkpoint_id TEXT,
    type TEXT,
    checkpoint JSONB NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}',
    PRIMARY KEY (thread_id, checkpoint_ns, checkpoint_id)
);

-- 2. 채널 값(블롭) - (thread, ns, channel, version) 유니크
CREATE TABLE IF NOT EXISTS checkpoint_blobs (
    thread_id TEXT NOT NULL,
    checkpoint_ns TEXT NOT NULL DEFAULT '',
    channel TEXT NOT NULL,
    version TEXT NOT NULL,
    type TEXT NOT NULL,
    blob BYTEA,
    PRIMARY KEY (thread_id, checkpoint_ns, channel, version)
);

-- 3. 노드별 쓰기 / pending writes
CREATE TABLE IF NOT EXISTS checkpoint_writes (
    thread_id TEXT NOT NULL,
    checkpoint_ns TEXT NOT NULL DEFAULT '',
    checkpoint_id TEXT NOT NULL,
    task_id TEXT NOT NULL,
    idx INTEGER NOT NULL,
    channel TEXT NOT NULL,
    type TEXT,
    blob BYTEA NOT NULL,
    PRIMARY KEY (thread_id, checkpoint_ns, checkpoint_id, task_id, idx)
);

-- 이후 마이그레이션
ALTER TABLE checkpoint_blobs ALTER COLUMN blob DROP NOT NULL;
CREATE INDEX CONCURRENTLY IF NOT EXISTS checkpoints_thread_id_idx ON checkpoints(thread_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS checkpoint_blobs_thread_id_idx ON checkpoint_blobs(thread_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS checkpoint_writes_thread_id_idx ON checkpoint_writes(thread_id);
ALTER TABLE checkpoint_writes ADD COLUMN IF NOT EXISTS task_path TEXT NOT NULL DEFAULT '';
```

핵심은 <strong>`checkpoints` 행에는 값이 직접 들어가지 않는다</strong>는 점입니다. `checkpoint` JSONB 안에 `channel_versions`(채널명 → 버전)가 있고, 실제 값은 `checkpoint_blobs`에서 `(channel, version)`으로 조인해 읽습니다. 블롭을 쓰는 SQL은 `INSERT ... ON CONFLICT (thread_id, checkpoint_ns, channel, version) DO NOTHING`입니다. 즉 <strong>값이 바뀌지 않은 채널은 새 버전을 만들지 않으므로 블롭이 중복 저장되지 않습니다</strong>. 반대로 `messages`처럼 매 턴 커지는 리듀서 채널은 매번 새 버전을 만들기 때문에, 체크포인트 수만큼 블롭이 늘고 전체 크기는 대화 길이의 제곱에 가깝게 불어납니다.

`checkpoint_writes`는 슈퍼스텝이 끝나기 전에 각 노드가 이미 낸 쓰기를 `(checkpoint_id, task_id, idx)` 단위로 기록합니다. 병렬 분기 중 한 노드가 실패했을 때 성공한 노드의 결과가 여기 남아 있고, 재개 시 그 노드를 다시 돌리지 않는 근거가 됩니다. `task_path` 컬럼은 나중에 추가된 마이그레이션입니다.

### 2.1 커넥션 조건과 `setup()`

패키지 README와 문서, `from_conn_string()` 소스가 강조하는 조건은 다음 셋입니다.

| 옵션 | 넣는 곳 | 이유 |
| --- | --- | --- |
| `autocommit=True` | `psycopg.connect(...)` 또는 풀 `kwargs` | `setup()`이 마이그레이션과 테이블 생성을 커밋하도록. `CREATE INDEX CONCURRENTLY`도 트랜잭션 밖에서 돈다 |
| `row_factory=dict_row` | 같음(`psycopg.rows.dict_row`) | `PostgresSaver`가 `row["column_name"]`으로 읽는다. 기본 tuple_row면 `TypeError: tuple indices must be integers or slices, not str` |
| `prepare_threshold=0` | 같음 | 공식 `from_conn_string()`이 함께 넣는 값. pgbouncer 트랜잭션 풀링 같은 중간 프록시에서 서버 측 prepared statement가 깨지지 않게 하는 보수적 설정 |

`PostgresSaver.from_conn_string(DB_URI)`는 내부적으로 `Connection.connect(conn_string, autocommit=True, prepare_threshold=0, row_factory=dict_row)`를 열고, `AsyncPostgresSaver.from_conn_string(...)`도 같은 옵션으로 `AsyncConnection.connect`를 엽니다. 서버리스처럼 호출마다 커넥터를 여는 상황이 아니면 <strong>풀을 만들어 넘기는 것이 정석</strong>입니다.

```python
from psycopg.rows import dict_row
from psycopg_pool import AsyncConnectionPool
from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver

pool = AsyncConnectionPool(
    conninfo=DB_URI,
    max_size=20,
    open=False,
    kwargs={"autocommit": True, "prepare_threshold": 0, "row_factory": dict_row},
)
saver = AsyncPostgresSaver(pool)

async def startup() -> None:
    await pool.open()
    await saver.setup()   # 최초 배포 때 한 번. 프로세스마다가 아니라 마이그레이션 단계에서 실행하는 편이 낫다
```

`setup()`은 `checkpoint_migrations` 테이블을 만든 뒤 현재 최댓값부터 `MIGRATIONS` 목록을 순서대로 실행하며, 각 마이그레이션 뒤에 버전 번호를 `INSERT`합니다. 그래서 <strong>여러 워커가 동시에 첫 요청을 받을 때 각자 `setup()`을 부르면 DDL 경합이 납니다.</strong> 배포 파이프라인이나 일회성 잡에서 한 번 실행하고, 런타임 역할은 `SELECT/INSERT/UPDATE/DELETE`만 주는 편이 안전합니다. 참고로 문서의 트러블슈팅은 `thread_id`를 255자 미만으로 유지하라고 권합니다(스키마상 컬럼은 `TEXT`지만 운영상 길이를 묶어 두라는 안내입니다).

### 2.2 체크포인터 인터페이스와 선택 기능

`BaseCheckpointSaver`가 요구하는 필수 메서드는 다섯 개입니다.

| 메서드(동기/비동기) | 역할 |
| --- | --- |
| `put` / `aput` | 체크포인트와 메타데이터 저장 |
| `put_writes` / `aput_writes` | 체크포인트에 연결된 중간 쓰기(pending writes) 저장 |
| `get_tuple` / `aget_tuple` | `thread_id`(+선택 `checkpoint_id`)로 체크포인트 조회 |
| `list` / `alist` | 조건에 맞는 체크포인트 나열. `config=None`이면 모든 스레드 |
| `delete_thread` / `adelete_thread` | 스레드의 체크포인트·쓰기 전부 삭제 |

여기에 선택 기능이 있습니다. `prune`/`aprune`(스레드 이력 정리), `copy_thread`/`acopy_thread`(스레드 복제), `delete_for_runs`/`adelete_for_runs`(실행 단위 롤백), `get_delta_channel_history`(DeltaChannel 복원). 문서에 따르면 Agent Server는 체크포인터가 어떤 선택 메서드를 구현했는지 시작 시점에 감지해 해당 기능을 켭니다. 3.3.0 기준으로 <strong>`prune`은 PostgresSaver에만 구현</strong>되어 있고, SqliteSaver·InMemorySaver에서는 부모 클래스 기본 구현이 `NotImplementedError`를 냅니다(로컬 확인).

### 2.3 네임스페이스: 루트와 서브그래프

문서에 따르면 `checkpoint_ns`는 루트 그래프가 `""`, 노드로 호출된 서브그래프가 `"노드명:uuid"`, 중첩되면 `|`로 이어 붙입니다. 로컬에서 확인한 결과는 조금 더 구체적입니다.

- 기본(부모 체크포인터 상속)으로 노드에 붙은 서브그래프는 부모 입장에서 <strong>한 슈퍼스텝</strong>으로 취급되어 부모 레벨에 체크포인트가 하나만 생깁니다. 안쪽 노드 사이로 타임트래블할 수 없습니다.
- `subgraph.compile(checkpointer=True)`로 자기 이력을 가진 서브그래프는 `checkpoint_ns='child'`(노드명) 네임스페이스로 별도 체크포인트를 쌓았습니다(로컬: 루트 `''` 4행, 서브 `'child'` 3행).
- 노드 안에서 `config["configurable"]["checkpoint_ns"]`를 읽으면 현재 네임스페이스를 알 수 있습니다.

## 3. `interrupt()`와 재개: 노드는 처음부터 다시 돈다

가장 많은 장애가 여기서 나옵니다. `interrupt()`는 호출 지점에서 실행을 멈추고, 재개하면 <strong>그 줄부터가 아니라 노드 함수의 첫 줄부터</strong> 다시 실행합니다. 공식 문서 표현을 그대로 옮기면, "런타임은 전체 노드를 처음부터 재시작하며, `interrupt()` 호출 전에 실행된 코드는 다시 실행된다"입니다.

### 3.1 왜 결제가 두 번 나갔는가: 로컬 재현

```python
def naive_pay_node(state: PayState) -> dict:
    charge_calls_single.append(state["request"])      # interrupt보다 앞: 재개 때 다시 실행
    ok = interrupt({"action": "charge", "request": state["request"]})
    return {"approved": bool(ok)}
```

이 노드를 처음 `invoke`하면 `charge_calls_single`에 1건이 들어가고 `interrupt`에서 멈춥니다. `Command(resume=True)`로 재개하면 노드가 처음부터 다시 돌아 <strong>같은 목록에 2건이 찍힙니다</strong>. 로컬 실행 출력은 이렇습니다.

```
단일 노드에서 interrupt 앞 부수효과 실행 횟수 : 2 (1회여야 하는데 2회)
노드 분리(승인 노드 -> 결제 노드) 실행 횟수   : 1
같은 노드 안 @task로 감싼 부수효과 실행 횟수  : 1 (재개 시 캐시된 task 결과를 복원)
```

### 3.2 해결 패턴 세 가지

| 패턴 | 구조 | 재개 시 부수효과 | 언제 쓰나 |
| --- | --- | --- | --- |
| ① 승인 노드와 실행 노드 분리 | `approve` 노드는 `interrupt()`만, `charge` 노드는 승인 뒤 별도 슈퍼스텝 | 1회 | 가장 기본이자 권장. 문서도 "부수효과를 별도 노드로 분리" |
| ② 같은 노드 안 `@task` | 부수효과를 `@task`로 감싸 future를 만든 뒤 `interrupt()` | 1회(체크포인트에 저장된 task 결과 복원) | 노드 안에 재시도·LLM 호출 등 비결정적 작업이 여러 개일 때 |
| ③ 멱등성 키 | 부수효과 자체를 `(run_id, step, sha256(args))` 같은 키로 upsert·중복 차단 | 재실행돼도 결과 1회 | 외부 결제·메일 API처럼 노드가 끝나기 전에 실패할 수 있는 경우 |

분리 패턴은 이렇게 씁니다.

```python
def approve_node(state: PayState) -> dict:
    ok = interrupt({"action": "charge", "request": state["request"]})
    return {"approved": bool(ok)}

def charge_node(state: PayState) -> dict:
    if state.get("approved"):          # 승인된 뒤에만 실행
        payments.charge(state["request"], idempotency_key=f"{state['request']}:charge")
    return {"receipt": "rcpt-1"}
```

`@task` 패턴은 이렇습니다(로컬 1.3.4에서 Graph API 노드 안에서도 동작·복원 확인).

```python
from langgraph.func import task

@task
def charge_task(request: str) -> str:
    return payments.charge(request)

def pay_node(state: PayState) -> dict:
    fut = charge_task(state["request"])     # 결과가 체크포인트에 저장된다
    ok = interrupt({"action": "charge", "request": state["request"]})
    return {"approved": bool(ok), "receipt": fut.result()}
```

둘 다에 해당하는 주의사항이 있습니다. 문서는 "노드가 부수효과를 커밋한 뒤 완료 전에 실패하면 재시도가 그 효과를 반복할 수 있으니, 승인 뒤라도 멱등성이 필요하다"고 명시합니다. 오래 대기한 인터럽트라면 <strong>재개 후 변경 작업 전에 가격·재고·정책을 외부에서 다시 읽어라</strong>는 안내도 있습니다. 멈추기 전의 세상이 여전히 유효하다고 가정하지 말라는 것입니다.

### 3.3 interrupt 규칙 표

문서의 "Rules of interrupts"를 운영 관점으로 정리했습니다.

| 규칙 | 어기면 | 대응 |
| --- | --- | --- |
| `interrupt()`를 맨 `try/except Exception`으로 감싸지 않는다 | 인터럽트 예외를 함수가 삼켜 그래프가 멈추지 않는다 | `interrupt` 뒤에서 개별 예외 타입만 잡거나, 인터럽트를 먼저 호출 |
| 노드 안 `interrupt` 호출 순서를 바꾸지 않는다 | 재개 값이 <strong>인덱스 기준</strong>으로 매칭되어 엉뚱한 호출에 전달된다 | 호출 순서를 결정적으로 유지. 조건부 생략·비결정 반복 금지 |
| `while True` + `interrupt` 재질문 루프를 쓰지 않는다 | 재개할 때마다 앞선 반복까지 다시 실행되어 1회차 1번, 2회차 2번, 3회차 3번으로 늘어난다 | 질문을 상태에 두고 노드는 `interrupt` 1회, 오답이면 조건부 엣지로 노드를 다시 호출 |
| `interrupt`에 JSON 직렬화 가능한 값만 넘긴다 | 체크포인터에 따라 직렬화 실패 | 함수·클래스 인스턴스 금지, dict·list·원시값 사용 |
| `interrupt` 앞 부수효과는 멱등하게 | 중복 결제·중복 메일·중복 레코드 | 노드 분리·`@task`·멱등키 |
| 승인이 그래프 밖 시스템에 있다 | 재개 값만 믿으면 승인되지 않은 작업이 나갈 수 있다 | 잡을 먼저 제출하고 식별자를 체크포인트에 둔 뒤, 재개 시 외부에서 상태를 확인. 아직 대기면 새로 제출하지 말고 다시 `interrupt` |

여러 병렬 분기가 동시에 인터럽트를 걸면, 재개 시 `Command(resume={interrupt_id: value, ...})`처럼 매핑으로 넘겨 각 응답을 짝지을 수 있습니다. `langgraph` 1.2.12 이상에서는 `interrupt(..., response_schema=PydanticModel)`로 응답 스키마를 붙여 재개 값을 검증하고, 잘못된 입력은 `ValidationError` 뒤 같은 스레드에서 다시 `Command(resume=...)`로 시도할 수 있습니다(로컬 1.3.4의 `inspect.signature(interrupt)`는 `(value, *, response_schema=None)`).

또 하나, 문서가 강조하는 구분입니다. `Command(resume=...)`만 `invoke`/`stream`의 입력으로 쓰는 패턴입니다. `Command(update=...)`·`goto`·`graph`는 노드 함수의 반환값용이지, 멀티턴 대화를 잇는 입력으로 쓰지 않습니다. 새 턴은 일반 dict 입력을 넘깁니다. 응답 표면도 갈립니다. 기본 v1 `invoke`는 `result["__interrupt__"]`에 `Interrupt` 리스트를 담지만, `version="v2"`를 주면 `GraphOutput`의 `.interrupts`와 `.value`로 나뉩니다(로컬 확인).

## 4. pending writes: 병렬 분기 하나가 실패해도 성공한 쪽은 다시 안 돈다

`START`에서 두 노드 `a`, `b`로 팬아웃하고, `b`가 첫 시도에서 `RuntimeError`를 던지게 한 뒤 `invoke(None, config)`로 재개했습니다(로컬 출력).

```
  첫 invoke 실패: RuntimeError: B failed
  실패 직후 attempts: {'a': 1, 'b': 1}
  checkpoint_writes 행: [('__error__', -1), ('x', 0), ('a_out', 0), ('log', 1), ('log', 1), ('branch:to:b', 2), ('branch:to:a', 3)]
  next: ('b',) tasks: [('a', None), ('b', "RuntimeError('B failed')")]
  재개 결과: {'x': 1, 'a_out': 'A', 'b_out': 'B', 'log': ['a', 'b']}
  재개 후 attempts: {'a': 1, 'b': 2} -> a는 다시 실행되지 않았다
```

문서의 설명과 일치합니다. 슈퍼스텝이 끝나기 전에 각 노드가 끝나면 그 출력이 `checkpoint_writes`에 task 단위로 기록되고, 슈퍼스텝 전체가 끝나야 온전한 스냅샷이 커밋됩니다. 실패한 노드에는 `__error__` 쓰기가 남아 `tasks`의 `error`로 보입니다. 재개할 때 성공한 노드 `a`는 다시 돌지 않고 `b`만 재시도합니다.

운영에서 주의할 점은 두 가지입니다.

- <strong>부분 성공은 슈퍼스텝 안에서만 보장됩니다.</strong> 노드 `a`가 외부에 부수효과를 냈는데 그 <strong>노드 자체가</strong> 완료 전에 실패하면 쓰기가 커밋되지 않아 재실행됩니다. pending writes는 "완료된 노드"를 지켜 줄 뿐 실패한 노드의 부수효과는 지켜 주지 않습니다.
- <strong>타임트래블은 슈퍼스텝 경계에서만 됩니다.</strong> pending writes는 온전한 스냅샷이 아니므로 과거로 되감기의 출발점이 될 수 없습니다.

## 5. 타임트래블과 분기: `get_state_history`, `update_state(as_node=...)`

### 5.1 재생(replay)

`make_topic -> write_draft -> polish` 그래프의 히스토리에서 `next=('write_draft',)`인 체크포인트를 찾아 그 config로 `invoke(None, ...)`을 호출하면 `write_draft`와 `polish`가 다시 돕니다(로컬 출력).

```
  최초 실행 노드: ['make_topic', 'write_draft', 'polish']
  write_draft 직전 체크포인트에서 replay 재실행 노드: ['write_draft', 'polish']
```

문서가 강조하는 점은 <strong>재생은 캐시 읽기가 아니라 재실행</strong>이라는 것입니다. LLM 호출·API 요청·`interrupt`가 다시 실행되고 다른 결과를 낼 수 있습니다. 완료된 마지막 체크포인트에서 재생하면 아무 일도 일어나지 않습니다.

### 5.2 분기(fork)

`update_state(before_draft.config, {"topic": "chickens"}, as_node="make_topic")`은 <strong>원본 체크포인트를 고치지 않고</strong> 새 체크포인트를 붙입니다(로컬 출력).

```
  update_state(as_node='make_topic') 뒤 재실행 노드: ['write_draft', 'polish']
  분기 결과: {'topic': 'chickens', 'draft': 'chickens draft', 'final': '[chickens] chickens draft!'}
  스레드 head(최신 상태) 값: [chickens] chickens draft! | 전체 히스토리 수: 11
  분기가 남긴 기록: [(4, 'loop', 'chickens', ...), (3, 'loop', 'chickens', ''), (2, 'update', 'chickens', ''), (4, 'loop', 'socks', ...), ...]
```

기억해야 할 동작이 셋 있습니다.

1. <strong>`update_state`는 롤백이 아니라 분기입니다.</strong> 원본 히스토리는 남지만, <strong>스레드의 최신 상태(head)는 새 분기로 옮겨갑니다.</strong> 그래서 위 출력에서 원본의 마지막 결과(`[socks] ...`)는 히스토리 안에는 남아 있지만 `get_state(config)`는 `[chickens] ...`를 돌려줍니다. 원래 줄기로 돌아가려면 그 줄기의 `checkpoint_id`를 지정해야 합니다.
2. <strong>값은 리듀서를 거칩니다.</strong> `update_state`에 준 값은 노드가 낸 업데이트처럼 리듀서로 적용됩니다. 리듀서가 누적형이면 덮어쓰기가 아니라 누적됩니다.
3. <strong>`as_node`가 다음 실행 노드를 정합니다.</strong> 갱신을 특정 노드가 낸 것으로 간주하고 그 노드의 후속부터 실행합니다. 문서에 따르면 보통은 버전 이력으로 추론되지만, 병렬 분기에서 여러 노드가 같은 스텝에 갱신했을 때(`InvalidUpdateError`), 이력이 없는 새 스레드에 초기 상태를 심을 때, 특정 노드를 건너뛰고 싶을 때는 `as_node`를 명시해야 합니다.

인터럽트가 걸린 체크포인트를 재생하거나 분기하면 <strong>인터럽트도 항상 다시 걸립니다.</strong> 새 `Command(resume=...)`을 기다립니다. `update_state`로 분기해 다른 답을 주는 테스트를 할 수 있습니다.

## 6. 스키마 진화: 최신 코드가 기존 스레드에 즉시 적용된다

LangGraph는 워크플로 엔진처럼 "시작한 코드 버전에 런을 고정"하지 않습니다. 문서 표현으로는 "배포하는 모든 변경이 기존 체크포인트에 대한 하위 호환 API 변경"입니다. 버그 수정이 진행 중인 대화에 바로 적용되는 장점의 대가는, <strong>기존 스레드가 새 코드로 안전하게 로드돼야 한다</strong>는 의무입니다.

### 6.1 변경 유형별 호환성

| 변경 | 안전한가 | 실제 동작(문서·로컬 확인) |
| --- | --- | --- |
| 새 필드를 `NotRequired`/`Optional[...] = None`으로 추가 | 안전 | 기존 체크포인트는 기본값/부재로 통과. 단, `.get()`이 아니라 직접 읽으면 `KeyError` |
| 새 필수를 기본값 없이 추가 | 위험 | 기존 스레드가 스키마를 만족하지 못한다 |
| 안 쓰는 필드 제거 | 대체로 안전 | 옛 체크포인트의 값은 무시된다. 최소 한 사이클은 남겨 두는 감가상각 권장 |
| 필드 이름 변경 | 위험 | 옛 값은 고아가 되고 새 필드는 비어 있다(제거+추가로 보인다) |
| 타입 변경(좁힘·호환 불가) | 위험 | 기존 값이 옛 타입 그대로 남아 노드에서 터진다 |
| 스레드가 멈춰 있는 노드의 이름 변경·제거 | 위험 | 재개 시 저장된 노드명을 찾지 못해 실패 |
| 엣지 추가·제거·변경 | 안전 | 토폴로지는 체크포인트에 저장되지 않는다 |

로컬에서 세 가지를 실제로 재현했습니다.

```
  v1 중단 상태 값: {'customer_name': '김종민', 'amount': 50000}
  v2(이중 읽기) 재개 결과: {'customer_name': '김종민', 'amount': 50000, 'approved': True, 'risk_level': 'low'} -> 기존 스레드가 v2로 이어졌다
  새 필드 직접 접근: KeyError: 'display_name'
  v3(amount:int -> str) 기존 스레드 재개: AttributeError: 'int' object has no attribute 'strip'
  v3 새 스레드 정상 종료: {'customer_name': '김종민', 'amount': '50000', 'approved': True}
```

v1에서 `customer_name`으로 승인 대기 중이던 스레드를 v2에서 `display_name`으로 바꾸면, 이전 값은 `customer_name` 채널에 그대로 남고 `display_name`은 없습니다. 그래서 `state["display_name"]`을 직접 읽으면 `KeyError`입니다. `amount`를 `int`에서 `str`로 바꾼 경우처럼 <strong>타입 변경은 로드 단계에서 막아 주지 않습니다.</strong> 옛 스레드에는 `50000`(정수)이 그대로 들어와 노드가 문자열 메서드를 부르는 순간 `AttributeError`가 납니다. 새 스레드는 같은 코드로 정상 동작하기 때문에 테스트에서 놓치기 쉽습니다.

### 6.2 안전한 진화 패턴

1. <strong>추가는 선택 필드로:</strong> `summary: NotRequired[str]` 또는 `Optional[str] = None`. 노드에서는 `.get()`으로 읽습니다.
2. <strong>이름 변경은 확장-이중읽기-제거:</strong> 새 필드를 추가하고, 한 사이클 동안 `state.get("display_name") or state.get("customer_name")`처럼 이중으로 읽고(위 v2 실행), 쓰기는 양쪽에 하거나 마이그레이션으로 채운 뒤, 진행 중 스레드가 없어진 뒤 옛 키를 뺍니다.
3. <strong>동작 변경은 비즈니스 호환성 문제:</strong> 기술적으로 로드는 되지만 기존 스레드에는 옛 경로를 태우고 싶을 때가 있습니다. 이때는 스레드 시작 노드에서 `flow_version`을 기록하고(`return {"flow_version": state.get("flow_version", 2)}`), 조건부 엣지로 `flow_version >= 2`일 때만 새 단계를 타게 합니다. 새 스레드는 `2`로 찍히고, `triage` 이후에 멈춰 있던 옛 스레드는 값이 없어 기본 `1`로 옛 경로를 걷습니다.
4. <strong>노드 이름 변경·제거 전에는 진행 중 스레드를 셉니다.</strong> LangGraph 자체는 스레드 상태 검색 인덱스를 유지하지 않습니다. 특정 스레드는 `get_state`/`get_state_history`로 확인하고, LangSmith Agent Server 환경이면 스레드 목록의 `status`(`idle`/`busy`/`interrupted`/`error`) 필터로 `interrupted`·`busy`를 일괄 조회합니다. 추적(tracing)으로 어떤 노드가 아직 진입하는지 보는 것도 문서가 권하는 방법입니다.
5. <strong>Functional API만의 비결정성:</strong> `@entrypoint`는 재개 시 처음부터 다시 돌며 `@task` 결과를 캐시로 건너뜁니다. 그래서 재개 지점 앞의 `@task`·`interrupt` 호출을 추가·삭제·재정렬하면 캐시가 한 칸씩 밀려 엉뚱한 값이 복원됩니다. `time.time()`·`random()`·네트워크 호출도 `@task` 밖에 두면 재생 때 다른 값이 나옵니다. 변경이 크면 진행 중 런을 비운 뒤 배포하거나, 새 로직을 새 `@task`로 감싸거나, 새 이름으로 등록합니다.

### 6.3 기존 스레드 백필하기

이미 이름을 바꿨거나 새 필수를 채워야 한다면, `update_state`로 스레드별 체크포인트를 하나씩 갱신하는 배치를 씁니다. `update_state(config, {"display_name": old}, as_node=...)`는 원본을 덮어쓰지 않고 새 체크포인트를 만들므로, 문제가 생겨도 이전 체크포인트가 남습니다. 다만 수만 개 스레드에 이 방법을 쓰면 체크포인트가 그만큼 늘어나므로, <strong>설계 단계에서 확장-이중읽기를 먼저 택하는 편이 훨씬 싸다</strong>는 것이 이 절의 결론입니다.

## 7. 직렬화와 보안: `JsonPlusSerializer`

체크포인터는 채널 값을 `SerializerProtocol` 구현으로 직렬화합니다. 기본값은 `JsonPlusSerializer`이고, 내부적으로 <strong>ormsgpack 기반 msgpack</strong>과 JSON을 씁니다. 문서에 따르면 LangChain·LangGraph 프리미티브, datetime, enum 등을 폭넓게 다룹니다.

### 7.1 무엇이 직렬화되는가

로컬에서 확인한 결과는 이렇습니다.

- Pydantic `BaseModel`과 `dataclass` 인스턴스: msgpack 확장 타입으로 직렬화되고 복원도 됩니다. 다만 기본 설정에서는 `Deserializing unregistered type ... This will be blocked in a future version` 경고가 한 번 나옵니다.
- 임의의 사용자 클래스(일반 `__init__` 객체): `TypeError: Type is not msgpack serializable`로 거부됩니다.
- 상태의 순수 dict·list·str·int·set·datetime·UUID 등은 안전 목록(`SAFE_MSGPACK_TYPES`)에 들어 있어 그대로 통과합니다.

### 7.2 허용 목록과 strict 모드의 조용한 함정

패키지 README는 "기본값은 체크포인트 데이터에 있는 어떤 Python 타입이든 허용한다. 새 애플리케이션은 `LANGGRAPH_STRICT_MSGPACK=true` 환경변수나 `allowed_msgpack_modules` 목록으로 제한하라"고 씁니다. 소스의 기본값은 `allowed_msgpack_modules=True`(관대, 경고 후 허용)이고, strict 모드는 `SAFE_MSGPACK_TYPES`만 허용합니다.

주의할 점은 <strong>막힌 타입이 예외를 내지 않고 원시 데이터로 복원된다</strong>는 것입니다(소스 주석: "We default to returning the raw data"). 로컬 출력이 이를 보여 줍니다.

```
  직렬화 타입 태그: msgpack / msgpack
  기본(허용 목록 True) 복원 타입: Ticket
  허용 목록 미지정(strict) 복원 타입: dict {'a': 1} (오류 대신 원시 dict 반환)
  허용 목록에 Ticket 추가 후 복원 타입: Ticket
```

즉 strict 모드를 켜고 허용 목록에 자기 Pydantic 모델을 넣지 않으면, 재개한 스레드의 상태에서 그 값이 <strong>같은 내용의 dict</strong>로 바뀝니다. 노드가 `.field` 속성을 쓰면 `AttributeError`가 나고, `dict`도 `.get()`과 `["key"]`를 둘 다 지원하므로 한참 뒤에야 이상한 동작으로 드러나기도 합니다. 운영에서는 다음처럼 명시적으로 허용 목록을 관리하는 것이 좋습니다.

```python
from langgraph.checkpoint.serde.jsonplus import JsonPlusSerializer

serde = JsonPlusSerializer(
    allowed_msgpack_modules=[Ticket, Note],   # 상태에 실제로 넣는 사용자 타입만 명시
    pickle_fallback=False,                    # 기본값 False. pandas DataFrame 등은 pickle 없이 직렬화 불가
)
```

`pickle_fallback=True`는 msgpack이 다루지 못하는 객체(문서 예: pandas DataFrame)를 pickle로 떨어뜨려 저장합니다. 편리한 대신 체크포인트를 읽을 때 임의 코드 실행으로 이어질 수 있는 경로가 열리므로, 정말 필요하지 않으면 켜지 않습니다. DB가 침해될 수 있다고 가정하면 허용 목록을 명시하고(또는 `LANGGRAPH_STRICT_MSGPACK=true`), 저장 중인 상태가 민감하면 `EncryptedSerializer.from_pycryptodome_aes()`(환경변수 `LANGGRAPH_AES_KEY`를 읽거나 `key` 인자)를 `serde`로 넘깁니다. LangSmith에서는 `LANGGRAPH_AES_KEY`가 있으면 자동으로 켜진다고 문서가 안내합니다.

## 8. 체크포인트 비대화와 정리 전략

### 8.1 왜 불어나는가

체크포인트는 슈퍼스텝마다 <strong>상태 채널 전체의 값</strong>을 스냅샷합니다. PostgresSaver는 블롭을 `(channel, version)`으로 중복 제거하지만, `messages` 같은 누적형 리듀서 채널은 턴마다 새 버전이 생겨 매 스텝 새 블롭이 쌓입니다. 로컬에서 `messages` 리듀서 하나짜리 1노드 그래프를 25턴 돌린 결과는 이렇습니다.

```
  25턴 뒤: checkpoints=75행, writes=75행, checkpoint BLOB 합계=55,587바이트
  히스토리 길이: 75
```

1턴에 체크포인트 3개(입력·노드·종료)가 생겼고, 길이 50개짜리 리스트가 스냅샷마다 복사되어 저장됩니다. 대화가 길어질수록 총량은 대략 <strong>턴 수 × 최근 대화 길이</strong>로 늘어납니다. 문서도 "긴 대화에서 체크포인트가 무한히 쌓여 지연과 저장 비용이 커진다"며 주기적 정리나 보존 정책을 권합니다.

### 8.2 도구: `delete_thread`, `prune`, 그리고 TTL 부재

| 도구 | 있는 곳 | 하는 일 |
| --- | --- | --- |
| `delete_thread(thread_id)` / `adelete_thread` | 모든 체크포인터 | 그 스레드의 `checkpoints`·`checkpoint_blobs`·`checkpoint_writes`(SQLite는 `writes`) 전부 삭제 |
| `prune(thread_ids, strategy="delete")` | PostgresSaver 3.3.0 | 여러 스레드를 한 트랜잭션에서 전부 삭제 |
| `prune(thread_ids, strategy="keep_latest")` | PostgresSaver 3.3.0 | 네임스페이스별 최신 체크포인트(및 그 pending writes·참조 블롭)만 남기고 나머지 삭제 |
| 내장 TTL | 체크포인터에는 없음 | TTL은 스토어(`TTLConfig`·스위퍼) 기능이며 스레드 단기 상태에는 적용되지 않음 |

로컬에서 확인한 사실 두 가지를 먼저 적습니다.

- SqliteSaver와 InMemorySaver에서 `saver.prune(["chat-1"], strategy="keep_latest")`는 `NotImplementedError`를 냅니다. `prune`은 `BaseCheckpointSaver`의 선택 메서드이고 3.3.0에서 구현한 것은 PostgresSaver입니다.
- `delete_thread("chat-1")` 뒤에는 `checkpoints`·`writes` 행이 (0, 0)이 됐습니다.

PostgresSaver 3.3.0의 `prune` docstring에서 확인한 동작은 다음과 같습니다.

- `"keep_latest"`는 <strong>네임스페이스별</strong> 최신 체크포인트 하나(`get_tuple`이 읽는 것)와 그 pending writes, 그 체크포인트가 참조하는 블롭만 남깁니다. 남긴 체크포인트의 부모는 삭제되면 `parent_checkpoint_id`가 NULL이 됩니다. 일반 서브그래프 호출 네임스페이스는 루트 체크포인트와 함께 지워지고, `checkpointer=True` 서브그래프는 자기 최신 체크포인트를 유지합니다.
- 스레드마다 <strong>별도 트랜잭션</strong>을 열고 `SET TRANSACTION ISOLATION LEVEL REPEATABLE READ` 스냅샷 위에서 돕니다. 그래서 같은 스레드에 실행이 추가되는 중이어도 안전합니다. 다만 <strong>삭제 대상 체크포인트로의 타임트래블·분기는 더 이상 안 됩니다.</strong> 동시에 두 번째 prune이 같은 스레드를 건드리면 `SerializationFailure`·`DeadlockDetected`가 나고, 앞선 스레드까지는 처리된 상태이므로 재시도는 안전합니다.
- <strong>`DeltaChannel`을 쓰는 스레드는 `"keep_latest"`가 거부됩니다.</strong> `DeltaChannel`은 최신 값만 저장하지 않고 조상 쓰기를 거슬러 올라가 복원하기 때문입니다. 하나라도 섞여 있으면 아무 스레드도 지우지 않고 `NotImplementedError`를 냅니다.

`DeltaChannel`은 `langgraph` 1.2 이상의 베타 채널로, 누적형 채널에 전체 값 대신 표지(sentinel)만 저장하고 `snapshot_frequency`(기본 100)마다 스냅샷을 찍습니다. `messages`처럼 자주 커지는 채널의 스냅샷 크기를 O(1)로 줄이는 대신, 구현·프루닝·API 모두 아직 베타입니다.

### 8.3 운영 보존 정책 설계

체크포인터에는 TTL이 없으므로 보존은 직접 만듭니다. 무난한 순서는 이렇습니다.

1. <strong>보존 등급을 정합니다.</strong> 예: 승인 대기(`interrupted`)와 실행 중(`busy`) 스레드는 <strong>무기한</strong>, 완료된 스레드는 최근 N일 이력은 전부 보존, 그 뒤 `prune(keep_latest)`로 현재 상태만 남김, 폐쇄·삭제 요청 스레드는 `delete_thread`.
2. <strong>후보를 찾습니다.</strong> `checkpoints`에서 마지막 갱신 시각(`checkpoint->>'ts'` 또는 쓰기 시각)과 상태를 봅니다. 예: 오래된 스레드 상위 목록.

```sql
-- 스레드별 체크포인트 수와 마지막 체크포인트 시각(운영 확인용)
SELECT thread_id,
       count(*)                                   AS checkpoints,
       max((checkpoint->>'ts')::timestamptz)      AS last_checkpoint_at
FROM checkpoints
WHERE checkpoint_ns = ''
GROUP BY thread_id
ORDER BY checkpoints DESC
LIMIT 20;
```

3. <strong>배치에서 `prune`을 호출합니다.</strong> 한 번에 수만 스레드를 넘기지 말고 청크로 나눠 `prune(thread_ids, strategy="keep_latest")`를 부릅니다. 잠금·동시성 오류(`SerializationFailure`, `DeadlockDetected`)는 그 청크만 재시도합니다.
4. <strong>아카이빙은 삭제 전에.</strong> 감사·디버깅용으로 남길 스레드는 지우기 전에 체크포인트 행과 블롭을 오브젝트 스토리지나 냉금 저장소로 내보냅니다. `checkpoints`가 참조하는 블롭이 버전 키이므로, 내보낼 때는 스레드의 `channel_versions`가 가리키는 블롭만 모으면 됩니다.
5. <strong>파티셔닝은 `thread_id` 해시 기준이 무난합니다.</strong> 스레드 단위 작업(조회·삭제·prune)이 한 파티션으로 모여 대량 삭제가 쉬워집니다. 다만 기본 DDL에는 `thread_id` 인덱스만 있고 시간 기반 컬럼 인덱스는 없으므로, 수억 행 규모가 되면 시각 인덱스나 파티션을 추가한 뒤 정리 목록을 매번 전체 스캔하지 않게 합니다.

## 9. 장애 체크리스트

| 증상 | 흔한 원인 | 확인·대응 |
| --- | --- | --- |
| `relation "checkpoints" does not exist` | 최초 `setup()`을 부르지 않음 | 마이그레이션 단계에서 한 번 실행. `autocommit=True` 확인 |
| `TypeError: tuple indices must be integers or slices, not str` | 커넥션에 `row_factory=dict_row` 누락 | 커넥션·풀 `kwargs` 확인 |
| `setup()`이 아무 일도 안 한 듯 | `autocommit=False` | 커밋되지 않아 테이블이 사라짐. `autocommit=True` |
| 재개하자마자 결제·메일이 두 번 | `interrupt()` 앞 부수효과가 노드 재실행으로 두 번 실행 | 승인 노드 분리, `@task`, 멱등키 |
| 재개 값이 엉뚱한 질문에 전달 | `interrupt` 순서·개수가 재실행 사이에 달라짐 | 결정적 순서 유지, `while True` 루프 대신 조건부 엣지 |
| 배포 뒤 승인 대기 스레드가 `KeyError` | 필드 이름 변경, 필수 필드 추가 | `NotRequired` 추가, 이중 읽기, `flow_version` |
| 배포 뒤 일부 스레드만 `AttributeError` | 타입 변경 후 옛 값이 옛 타입으로 남음 | 상태는 기존 타입을 깨지 않게 확장, 파서를 새 필드로 분리 |
| 재개 시 노드를 찾지 못함 | 멈춰 있는 노드 이름 변경·제거 | 진행 중 스레드 비운 뒤 제거 |
| strict 모드 뒤 어떤 필드가 `dict`로 바뀜 | 허용 목록 미지정 타입이 원시 데이터로 복원됨 | `allowed_msgpack_modules`에 타입 명시 |
| 체크포인트 테이블 급증 | 히스토리 보존 정책 없음, `messages` 전체 누적 | `prune(keep_latest)` 배치, DeltaChannel 검토, 파티셔닝 |
| `prune`이 `NotImplementedError` | PostgresSaver가 아닌 체크포인터, 또는 DeltaChannel 스레드 | 저장소 확인, DeltaChannel이면 해당 스레드 제외 |
| 첫 스레드가 사라짐 | `durability="exit"` 또는 첫 커밋 전 크래시 | `durability="sync"` 검토, 접수는 outbox에 먼저 기록 |

## 10. 프로덕션 조립 예시

로컬에서 검증한 동작과 소스 확인을 기준으로, 최소한의 프로덕션 조립은 이렇게 됩니다.

```python
import asyncio
from contextlib import asynccontextmanager
from typing import Annotated, NotRequired, TypedDict

from psycopg.rows import dict_row
from psycopg_pool import AsyncConnectionPool
from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
from langgraph.graph import StateGraph, START, END
from langgraph.types import Command, interrupt

class State(TypedDict):
    request_id: str
    customer_name: str
    display_name: NotRequired[str]     # 새 필드는 선택으로
    approved: bool
    receipt: NotRequired[str]
    flow_version: NotRequired[int]

def approve(state: State) -> dict:
    who = state.get("display_name") or state.get("customer_name")   # 이중 읽기
    ok = interrupt({"action": "charge", "who": who, "request_id": state["request_id"]})
    return {"approved": bool(ok), "flow_version": state.get("flow_version", 2)}

def charge(state: State) -> dict:
    if not state.get("approved"):
        return {"receipt": None}
    # 멱등키: 재시도·재실행이 겹쳐도 한 번만 결제된다
    receipt = payments.charge(state["request_id"], idempotency_key=f"{state['request_id']}:charge")
    return {"receipt": receipt}

def build_graph(saver: AsyncPostgresSaver):
    return (
        StateGraph(State)
        .add_node("approve", approve)
        .add_node("charge", charge)
        .add_edge(START, "approve")
        .add_edge("approve", "charge")
        .add_edge("charge", END)
        .compile(checkpointer=saver)
    )

@asynccontextmanager
async def app_lifespan(db_uri: str):
    pool = AsyncConnectionPool(
        conninfo=db_uri,
        max_size=20,
        open=False,
        kwargs={"autocommit": True, "prepare_threshold": 0, "row_factory": dict_row},
    )
    await pool.open()
    saver = AsyncPostgresSaver(pool)
    await saver.setup()          # 운영에서는 배포 잡으로 분리하는 편이 낫다
    try:
        yield build_graph(saver)
    finally:
        await pool.close()

async def handle_turn(graph, thread_id: str, payload: dict):
    config = {"configurable": {"thread_id": thread_id}}
    result = await graph.ainvoke(payload, config, durability="sync", version="v2")
    if result.interrupts:        # 승인 대기: 화면에 payload 전달
        return {"pending": [i.value for i in result.interrupts]}
    return {"state": result.value}

async def handle_resume(graph, thread_id: str, decision: bool):
    config = {"configurable": {"thread_id": thread_id}}
    result = await graph.ainvoke(Command(resume=decision), config, durability="sync", version="v2")
    return result.value
```

포인트를 짚으면 이렇습니다. `approve` 노드는 `interrupt()`만 하고 부수효과는 `charge` 노드로 분리했으며, `charge`는 `request_id` 기반 멱등키를 씁니다. 새 필드는 `NotRequired`로 추가하고 이중 읽기로 옛 값을 받습니다. `flow_version`은 스레드 시작 노드에서 찍어 동작 변경을 나중에 분기할 재료로 남깁니다. `durability="sync"`는 금전 변경이 걸린 경로에서 성능을 조금 내주고 스냅샷을 확실히 남기는 선택입니다. `setup()`은 마이그레이션 잡으로 옮기는 것이 더 낫습니다. 워커 수만큼 DDL이 동시에 치고 들어오지 않게 하기 위해서입니다.

정리 유지보수도 별도 잡으로 둡니다.

```python
async def retention_job(saver: AsyncPostgresSaver, idle_thread_ids: list[str]):
    for i in range(0, len(idle_thread_ids), 500):
        chunk = idle_thread_ids[i : i + 500]
        try:
            await saver.aprune(chunk, strategy="keep_latest")
        except Exception:
            # SerializationFailure·DeadlockDetected는 그 청크만 재시도하면 안전하다
            raise
```

## 정리

체크포인터를 "대화를 기억하는 저장소"로 이해하면 세 가지를 놓칩니다.

- <strong>실행 모델:</strong> 체크포인트는 슈퍼스텝 경계마다 찍히는 스냅샷이고, pending writes는 노드별 부분 성공을 재개 너머로 지켜 줍니다. `interrupt()` 재개는 노드를 처음부터 다시 돌리므로 부수효과는 승인 노드 뒤로 옮기거나 `@task`·멱등키로 격리해야 합니다.
- <strong>저장 구조:</strong> PostgresSaver는 `checkpoints`·`checkpoint_blobs`·`checkpoint_writes`·`checkpoint_migrations`와 `autocommit=True`, `row_factory=dict_row`, `prepare_threshold=0`으로 동작합니다. `setup()`은 배포 단계에서 한 번, 블롭은 버전 키로 조인된다는 점을 알아야 정리와 아카이빙 쿼리를 짤 수 있습니다.
- <strong>시간 축:</strong> LangGraph는 배포 즉시 최신 코드를 모든 스레드에 적용합니다. 그래서 상태 스키마와 노드 이름은 사실상 공개 API입니다. `NotRequired` 추가·이중 읽기·`flow_version`·진행 중 스레드 확인이 배포 절차에 들어가야 하고, 히스토리 보존은 TTL이 없으므로 `prune`/`delete_thread` 배치로 직접 설계해야 합니다.

마지막으로 한 줄. 체크포인트에서 가장 위험한 순간은 결제가 두 번 나가는 순간이 아니라, <strong>재개된 노드가 이미 끝난 줄 알고 처음부터 다시 도는 줄 모르는 순간</strong>입니다. 경계는 저장소 크기가 아니라 노드의 부수효과 위치에 둡니다.

### 참고한 자료

- LangChain Docs, Persistence: https://docs.langchain.com/oss/python/langgraph/persistence
- LangChain Docs, Checkpointers: https://docs.langchain.com/oss/python/langgraph/checkpointers
- LangChain Docs, Interrupts: https://docs.langchain.com/oss/python/langgraph/interrupts
- LangChain Docs, Use time-travel: https://docs.langchain.com/oss/python/langgraph/use-time-travel
- LangChain Docs, Functional API overview: https://docs.langchain.com/oss/python/langgraph/functional-api
- LangChain Docs, Backward compatibility: https://docs.langchain.com/oss/python/langgraph/backward-compatibility
- LangChain Docs, Memory (add-memory): https://docs.langchain.com/oss/python/langgraph/add-memory
- LangChain Support KB, Managing state schema changes across LangSmith deployment versions: https://kb.langchain.com/articles/1785884356-managing-state-schema-changes-across-langsmith-deployment-versions
- langgraph-checkpoint-postgres 3.3.0 (PyPI·소스): https://pypi.org/project/langgraph-checkpoint-postgres/
- langgraph-checkpoint README (직렬화 보안·인터페이스): https://github.com/langchain-ai/langgraph/tree/main/libs/checkpoint
- LangGraph 소스(설치본): `langgraph/checkpoint/postgres/base.py`, `postgres/__init__.py`, `postgres/aio.py`, `serde/jsonplus.py`, `serde/_msgpack.py`, `checkpoint/sqlite/__init__.py`
- 이 글의 실행 예제: <code>work/langgraph-checkpointer-demo/checkpointer_demo.py</code>, 실행 출력 <code>work/langgraph-checkpointer-demo/demo_output.txt</code> (2026-12-18 로컬 실행 검증: langgraph 1.3.4, langgraph-checkpoint 4.4.1, langgraph-checkpoint-sqlite 3.2.0, langgraph-checkpoint-postgres 3.3.0 소스 검토)
