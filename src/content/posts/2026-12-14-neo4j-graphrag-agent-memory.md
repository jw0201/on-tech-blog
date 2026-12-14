---
title: "벡터 검색이 놓치는 관계, Neo4j GraphRAG로 에이전트 장기 메모리 설계하기"
description: "임베딩 유사도만으로는 답할 수 없는 다단계 관계·시점·권한 질의를 Neo4j 지식그래프로 푸는 방법과, 읽기 전용 Cypher 도구를 안전하게 붙이는 패턴을 정리합니다."
pubDate: 2026-12-14
tags: ["AI", "Agent", "Neo4j", "GraphRAG"]
draft: false
---

사내 문서를 벡터 DB에 넣고 RAG를 붙이면 처음 몇 주는 잘 동작합니다. "배포 절차 알려줘", "이 에러 코드 뭐야" 같은 질문에는 임베딩 유사도만으로 충분합니다. 문제는 질문이 관계를 요구하기 시작할 때 나옵니다. "지난 화요일 기준으로 결제 서비스 온콜이 누구였고, 그 사람이 승인한 변경이 이번 장애와 이어지나", "이 라이브러리를 쓰는 서비스 중에서 아직 옛 버전에 남아 있는 건 어디야" 같은 질문입니다.

이런 질문에서 벡터 검색은 조용히 실패합니다. 에러가 나지 않고, 그럴듯한 문서 조각을 몇 개 돌려주고, 모델이 그것을 근거로 자신 있게 틀린 답을 만듭니다. 문장의 의미는 비슷하지만 **개체 사이의 경로**가 답의 핵심이기 때문입니다.

Neo4j를 에이전트 메모리로 붙이는 이유가 여기에 있습니다. 다만 그래프를 붙이는 순간 새로운 실패 모드가 생깁니다. 모델이 만든 Cypher가 데이터를 지우거나, 자유롭게 생성된 관계 타입이 몇 달 뒤 아무도 해석할 수 없는 쓰레기 그래프가 되는 식입니다. 이 글은 그 두 지점 — **무엇을 그래프로 옮길 것인가**와 **에이전트에게 그래프를 어떻게 쥐여 줄 것인가** — 를 실무 순서로 정리합니다.

## 벡터 검색이 답하지 못하는 네 가지

### 1. 다단계 관계

"이 장애의 영향 범위"는 문서 유사도로 계산되지 않습니다. 장애 → 영향 서비스 → 그 서비스를 호출하는 상위 서비스 → 각 서비스의 소유 팀, 이 경로를 따라가야 합니다. 벡터 검색은 각 노드에 대해 비슷한 텍스트를 찾을 뿐이고, 그 텍스트들을 잇는 작업은 매번 프롬프트 안에서 다시 추론됩니다. 홉이 하나 늘 때마다 정확도가 떨어지고, 근거도 흐려집니다.

### 2. 시점

"지난주 화요일 기준"이라는 조건은 벡터 인덱스가 다루는 축이 아닙니다. 문서를 갱신하면 이전 값은 덮어써지고, 남은 것은 최신 문장뿐입니다. 시점 질의를 하려면 **값과 함께 유효 구간이 저장되어야** 하고, 그건 그래프의 노드·관계 속성으로 자연스럽게 표현됩니다.

### 3. 권한

벡터 검색은 상위 k개를 뽑은 뒤 애플리케이션에서 권한을 거릅니다. 그러면 두 가지가 깨집니다. 하나는 k개를 뽑았는데 그중 절반이 권한 밖이라 실제로 쓸 수 있는 근거가 줄어드는 것이고, 다른 하나는 **검색 결과의 존재 자체가 정보가 되는** 경우입니다. 필터를 검색 조건 안에 넣으려면 권한이 노드 속성으로 있어야 하고, 그러면 질의 시점에 조건으로 쓸 수 있습니다.

### 4. 의존성과 인과

"이 변경이 왜 이 서비스에 영향을 줬나"는 인과 체인입니다. 변경 → 배포 → 서비스 → 의존 관계 → 장애. LLM이 문서 몇 조각에서 이 체인을 재구성하게 두면, 그럴듯하지만 검증되지 않은 연결을 만듭니다. 체인이 그래프의 경로로 존재하면 답은 **조회 결과**가 되고, 모델의 추론 부담이 줄어듭니다.

## 그래프를 메모리로 쓸 때의 세 가지 결정

### 결정 1: 스키마를 고정하고 자유 생성을 막는다

가장 흔한 실패는 모델이 관계 타입을 자유롭게 만들게 두는 것입니다. 같은 의미가 `AFFECTS`, `affects`, `IMPACTS`, `HAS_IMPACT_ON`으로 갈라지고, 6개월 뒤 그래프에는 아무도 전체를 파악하지 못하는 타입이 수십 개 남습니다. Cypher는 타입이 고정되어야 인덱스도, 질의도, 리뷰도 됩니다.

그래서 엔티티 타입과 관계 타입을 **코드의 상수로 두고**, LLM에게는 그 목록 중에서 고르게 합니다. 도구 정의의 `Literal` 타입이나 열거형으로 넘기면 모델이 새 타입을 발명할 방법이 없습니다.

```python
from typing import Literal

EntityType = Literal["Service", "Incident", "Change", "Person", "Document", "Memory"]
RelationType = Literal[
    "OWNS", "AFFECTS", "DEPENDS_ON", "CAUSED_BY",
    "ABOUT", "MENTIONS", "APPROVED", "SUPERSEDES",
]
```

이 제약은 창의성을 줄이는 것이 아니라, **검증 가능한 그래프**를 유지하는 조건입니다. 새 관계가 필요하면 코드 리뷰를 거쳐 상수에 추가합니다. 그 한 줄이 스키마 변경 이력이 됩니다.

### 결정 2: 메모리 노드에 출처·시점·신뢰도를 붙인다

에이전트 메모리는 사람이 쓴 위키와 다릅니다. 잘못된 사실이 자신 있게 들어오고, 반년 뒤에도 그대로 남습니다. 노드에 최소 네 가지를 함께 저장합니다.

- `source` — 어디서 왔는가(대화 ID, 문서 URL, 사람 이메일)
- `valid_from` / `valid_to` — 언제부터 언제까지 참인가
- `confidence` — 검증된 사실인지, 모델이 추출한 추정인지
- `created_by` — 에이전트가 쓴 것인지 사람이 승인한 것인지

`valid_to`를 비워 두는 대신 새 사실이 들어오면 **기존 노드의 `valid_to`를 닫고** 새 노드를 만듭니다. 값을 덮어쓰지 않습니다. 이 규칙 하나로 "그때는 그랬다"는 질문에 답할 수 있게 되고, 잘못된 메모리를 나중에 지우는 대신 무효화할 수 있습니다. `SUPERSEDES` 관계는 이 이력의 감사 링크로 남깁니다.

### 결정 3: 읽기 경로와 쓰기 경로를 분리한다

에이전트가 그래프를 읽는 것과 쓰는 것은 위험도가 다릅니다. 읽기는 잘못해도 잘못된 답으로 끝나지만, 쓰기는 데이터 자체를 바꿉니다. 실무에서는 **에이전트에게는 읽기 전용 도구만 주고**, 쓰기는 검증된 파이프라인(추출 → 검증 → 병합)을 통해서만 일어나게 합니다.

메모리 쓰기가 필요하면 도구를 하나 더 주는 대신, 에이전트가 "메모리 후보"를 구조화된 출력으로 내보내고 별도 워커가 검증 후 병합하게 합니다. 이 분리가 있으면 모델이 실행 중에 그래프를 오염시키는 사고가 원천적으로 줄어듭니다.

## 최소 스키마 예시

거창한 온톨로지가 필요한 게 아닙니다. 아래 정도면 앞의 네 가지 질문에 모두 답할 수 있습니다.

```cypher
CREATE CONSTRAINT service_name IF NOT EXISTS
FOR (s:Service) REQUIRE s.name IS UNIQUE;

CREATE CONSTRAINT incident_id IF NOT EXISTS
FOR (i:Incident) REQUIRE i.id IS UNIQUE;

CREATE CONSTRAINT memory_id IF NOT EXISTS
FOR (m:Memory) REQUIRE m.id IS UNIQUE;

CREATE INDEX memory_valid_from IF NOT EXISTS
FOR (m:Memory) ON (m.valid_from);

CREATE VECTOR INDEX memory_embedding IF NOT EXISTS
FOR (m:Memory) ON m.embedding
OPTIONS { indexConfig: {
  `vector.dimensions`: 1536,
  `vector.similarity_function`: 'cosine'
}};
```

관계는 방향을 의미 있게 잡는 것이 중요합니다. `(a:Service)-[:DEPENDS_ON]->(b:Service)`는 "a가 b에 의존한다"로 통일하고, 반대 방향 질의는 `<-`로 뒤집어 씁니다. 방향 규칙이 흔들리면 같은 질문에 두 가지 Cypher가 생기고, 둘 중 하나는 틀린 답을 냅니다.

## Cypher: 시점 질의와 다단계 질의

### 시점 질의

```cypher
MATCH (m:Memory)-[:ABOUT]->(s:Service {name: $service})
WHERE m.valid_from <= datetime($as_of)
  AND (m.valid_to IS NULL OR m.valid_to > datetime($as_of))
RETURN m.id    AS id,
       m.summary AS summary,
       m.source  AS source,
       m.confidence AS confidence
ORDER BY m.confidence DESC, m.valid_from DESC
LIMIT 20
```

`valid_to IS NULL`을 "아직 참"으로 두는 대신, 갱신 시점에 명시적으로 닫는 편이 안전합니다. NULL을 열린 구간으로 해석하는 규칙은 문서 한 줄로 끝나지만, 그 한 줄을 모르는 사람이 쿼리를 쓰면 조용히 틀립니다. 닫는 쪽을 기본으로 하고, 열린 구간은 정말 진행 중인 사실에만 씁니다.

### 다단계 질의

```cypher
MATCH (i:Incident {id: $incident_id})-[:AFFECTS]->(s:Service)
OPTIONAL MATCH (caller:Service)-[:DEPENDS_ON]->(s)
RETURN s.name  AS affected,
       s.tier  AS tier,
       s.owner_team AS owner,
       collect(DISTINCT caller.name) AS callers
LIMIT 50
```

여기서 실무적으로 자주 걸리는 지점이 하나 있습니다. **관계 길이(`*1..3`)는 파라미터로 줄 수 없습니다.** 홉 수를 사용자 입력이나 모델 출력에서 받아 `${hops}`처럼 끼워 넣는 순간 인젝션 통로가 열리고, 길이를 고정하면 유연성이 사라집니다. 그래서 홉 수는 **질의 템플릿 집합으로 미리 정의**하고, 모델에게는 "1홉 / 2홉" 중 어느 템플릿을 쓸지만 고르게 합니다. 이 결정이 뒤에 나올 안전한 도구 설계와 자연스럽게 이어집니다.

## 벡터 + 그래프 하이브리드 검색

GraphRAG의 실용적인 형태는 벡터 검색을 **입구**로, 그래프 순회를 **정밀화**로 쓰는 것입니다.

```cypher
CALL db.index.vector.queryNodes('memory_embedding', 20, $vector)
YIELD node AS m, score
MATCH (m)-[:ABOUT]->(s:Service)
WHERE s.name IN $services
  AND any(g IN m.acl_groups WHERE g IN $user_groups)
RETURN m.summary AS summary,
       s.name    AS service,
       score
ORDER BY score DESC
LIMIT 10
```

세 가지가 한 질의에 들어 있습니다. 의미 유사도로 후보를 좁히고, 구조 조건(`$services`)으로 범위를 제한하고, **권한 필터를 검색 단계에서** 적용합니다. 권한을 나중에 거르는 방식과의 차이는 앞에서 본 것처럼 k개 예산을 낭비하지 않는다는 점입니다.

한 단계 더 나아가려면 벡터 히트에서 한 홉 확장해 **구조화된 이웃을 컨텍스트에 붙입니다**.

```cypher
CALL db.index.vector.queryNodes('memory_embedding', 5, $vector)
YIELD node AS m, score
OPTIONAL MATCH (m)-[:MENTIONS]->(entity)
RETURN m.summary AS summary,
       score,
       collect(DISTINCT labels(entity)[0] + ':' + coalesce(entity.name, entity.id)) AS entities
ORDER BY score DESC
```

모델에게 넘기는 것은 `summary`뿐 아니라 `entities` 목록입니다. 그러면 모델이 "이 요약이 어떤 서비스·사람과 연결되어 있는지"를 알고, 후속 도구 호출의 인자를 정확히 만들 수 있습니다. 벡터 검색이 주는 것은 문장이고, 그래프가 더해 주는 것은 그 문장이 가리키는 대상입니다.

## 읽기 전용 Cypher 도구를 안전하게 만드는 법

여기가 사고가 나는 지점입니다. 원칙은 하나로 요약됩니다. **모델이 Cypher를 작성하지 않게 한다.**

### 원칙 1: 템플릿 + 파라미터 바인딩

도구는 정해진 질의에 파라미터만 채웁니다. 문자열 보간은 어떤 형태로도 쓰지 않습니다.

```python
cypher = """
MATCH (m:Memory)-[:ABOUT]->(s:Service {name: $service})
WHERE m.valid_from <= datetime($as_of)
  AND (m.valid_to IS NULL OR m.valid_to > datetime($as_of))
RETURN m.summary AS summary, m.source AS source
LIMIT 20
"""
# 올바름: 값은 파라미터로
records = session.run(cypher, service=service, as_of=as_of)

# 잘못됨: 문자열 보간. service에 따옴표가 섞이면 질의가 바뀝니다.
cypher_bad = f"... {{name: '{service}'}} ..."
```

파라미터 바인딩은 Cypher 인젝션을 막는 유일하게 신뢰할 수 있는 방법입니다. 이스케이프 함수를 직접 쓰거나 정규식으로 위험 문자를 지우는 방식은 정상적인 값(따옴표가 들어간 서비스 이름 등)까지 망가뜨리면서 완전하지도 않습니다.

### 원칙 2: 읽기 전용 트랜잭션과 읽기 전용 계정

파라미터 바인딩이 값을 안전하게 만들지만, 템플릿 자체는 여전히 코드입니다. 코드가 실수로 쓰기를 포함하지 않도록 **실행 계층에서** 막습니다.

```python
from neo4j import READ_ACCESS, GraphDatabase


class GraphReader:
    """에이전트가 쓰는 읽기 전용 그래프 도구 모음."""

    def __init__(self, uri: str, auth: tuple[str, str]) -> None:
        self._driver = GraphDatabase.driver(uri, auth=auth)

    def close(self) -> None:
        self._driver.close()

    def _read(self, cypher: str, **params: object) -> list[dict]:
        with self._driver.session(default_access_mode=READ_ACCESS) as session:
            return session.execute_read(
                lambda tx: tx.run(cypher, **params).data()
            )

    def incident_impact(self, incident_id: str) -> list[dict]:
        return self._read(INCIDENT_IMPACT_1HOP, incident_id=incident_id)

    def incident_impact_2hop(self, incident_id: str) -> list[dict]:
        return self._read(INCIDENT_IMPACT_2HOP, incident_id=incident_id)

    def service_memory(self, service: str, as_of: str) -> list[dict]:
        return self._read(SERVICE_MEMORY_AS_OF, service=service, as_of=as_of)

    def search_memory(self, vector: list[float], services: list[str],
                      user_groups: list[str]) -> list[dict]:
        return self._read(
            MEMORY_HYBRID_SEARCH,
            vector=vector,
            services=services,
            user_groups=user_groups,
        )
```

`READ_ACCESS` 세션은 쓰기 구문을 만나면 실패합니다. 실수로 `SET`이 들어간 템플릿이 배포되는 것을 애플리케이션 코드에서 막는 셈이고, 여기에 **DB 계정 자체를 읽기 전용 role로** 두면 이중 방어가 됩니다. Neo4j 5에서는 role에 `GRANT MATCH {*} ON GRAPH * ELEMENTS *`만 주고 `DENY WRITE`를 함께 걸어, 애플리케이션 버그와 무관하게 쓰기 권한이 없도록 만드는 구성을 권합니다. 에이전트용 계정과 배치용 계정을 분리하면 사고 반경이 그 계정의 권한까지로 줄어듭니다.

### 원칙 3: 자유 생성을 허용해야 한다면 최소한의 울타리

분석가용 내부 도구처럼 Cypher 자유 생성이 정말 필요한 경우가 있습니다. 그때도 울타리는 필요합니다.

- **타임아웃**: 트랜잭션 타임아웃을 짧게(예: 5초) 두어 폭주 질의가 커넥션을 잡지 않게 합니다.
- **결과 상한**: 반환 행 수를 제한하고, 스트리밍 결과가 무한정 커지지 않게 합니다.
- **금지 구문 검사**: `CREATE`, `MERGE`, `DELETE`, `SET`, `REMOVE`, `LOAD CSV`, `CALL` 중 쓰기 프로시저를 차단합니다. 다만 키워드 검사는 우회 가능하므로 **보조 수단**으로만 봅니다.
- **`EXPLAIN` 선검사**: 실행 전에 계획을 확인해 전체 스캔이 예상되는 질의를 거부합니다.

키워드 필터를 1차 방어선으로 믿는 설계는 위험합니다. 주 방어선은 항상 **계정 권한과 읽기 전용 트랜잭션**이고, 나머지는 비용·성능 보호 장치로 이해해야 합니다.

## PydanticAI·LangChain에 붙이는 형태

### PydanticAI

도구 함수의 인자 타입이 곧 모델이 볼 스키마입니다. `Literal`로 선택지를 좁히면 모델이 홉 수나 관계 타입을 발명할 여지가 줄어듭니다.

```python
from dataclasses import dataclass
from typing import Literal

from pydantic import BaseModel
from pydantic_ai import Agent, RunContext


class ImpactAnswer(BaseModel):
    affected: list[str]
    owners: list[str]
    evidence: list[str]


@dataclass
class Deps:
    graph: GraphReader


agent = Agent(
    "openai:gpt-5",
    deps_type=Deps,
    output_type=ImpactAnswer,
    instructions=(
        "장애 영향 범위를 조사합니다. 먼저 incident_impact로 직접 영향 서비스를 확인하고, "
        "필요하면 incident_impact_2hop으로 상위 호출자를 확인합니다. "
        "답의 근거에는 반드시 조회 결과에 있던 서비스 이름만 사용합니다."
    ),
)


@agent.tool
def incident_impact(ctx: RunContext[Deps], incident_id: str) -> list[dict]:
    """장애 ID로 직접 영향받은 서비스를 조회합니다."""
    return ctx.deps.graph.incident_impact(incident_id)


@agent.tool
def incident_impact_2hop(ctx: RunContext[Deps], incident_id: str) -> list[dict]:
    """장애 ID로 2홉까지 영향 범위를 조회합니다."""
    return ctx.deps.graph.incident_impact_2hop(incident_id)


@agent.tool
def service_memory(
    ctx: RunContext[Deps],
    service: str,
    as_of: Literal["now", "last_week", "last_month"] = "now",
) -> list[dict]:
    """서비스에 대한 장기 메모리를 시점 기준으로 조회합니다."""
    return ctx.deps.graph.service_memory(service, resolve_as_of(as_of))
```

여기서 눈에 띄는 점은 도구가 **네 개의 얇은 함수**라는 것입니다. 모델이 할 수 있는 일이 이 네 가지로 제한되고, 각각은 파라미터 바인딩된 고정 질의입니다. 에이전트의 자유도는 프롬프트가 아니라 도구 표면에서 결정됩니다.

### LangChain

`langchain-neo4j`의 `Neo4jGraph`는 스키마 조회에 유용하고, `GraphCypherQAChain`은 빠른 프로토타이핑에 편합니다. 다만 후자는 이름 그대로 **LLM이 Cypher를 생성**합니다. 신뢰할 수 있는 분석가가 읽기 전용 계정으로 쓰는 내부 도구라면 괜찮지만, 사용자 입력이 그대로 들어오는 경로에 두는 것은 권하지 않습니다. 그 경우에는 위의 `GraphReader`를 `@tool`로 감싸는 편이 낫습니다.

```python
from langchain_core.tools import tool

reader = GraphReader(NEO4J_URI, (NEO4J_USER, NEO4J_PASSWORD))


@tool
def incident_impact(incident_id: str) -> list[dict]:
    """장애 ID로 직접 영향받은 서비스를 조회합니다."""
    return reader.incident_impact(incident_id)
```

프레임워크가 무엇이든 도구 계층이 같은 이유는, **그래프 접근을 한 클래스에 모아 두면 권한·타임아웃·로깅을 한 곳에서 걸 수 있기** 때문입니다.

## 운영에서 자주 깨지는 지점

- **그래프가 커지면 질의가 느려진다.** 조회 조건에 쓰는 속성에는 인덱스를 걸고, 배포 전에 `EXPLAIN`으로 전체 스캔이 없는지 확인합니다. 특히 `MATCH (n)`으로 시작하는 질의는 데이터가 늘면 반드시 문제가 됩니다.
- **중복 노드가 생긴다.** `MERGE`의 키 설계가 전부입니다. 이름으로 병합하면 동명이 서비스가 합쳐지고, ID로 병합하면 같은 대상이 두 번 들어옵니다. 보통은 외부 시스템 ID를 키로 두고 이름은 속성으로 관리합니다.
- **메모리가 무한히 늘어난다.** 모든 대화를 메모리 노드로 만들면 몇 달 만에 질의가 느려지고 검색 품질이 떨어집니다. `confidence` 하한, 유효기간, `SUPERSEDES` 체인 정리(오래된 노드 아카이빙)를 처음부터 정합니다.
- **모델이 만든 사실이 그대로 들어온다.** 추출 파이프라인에 검증 단계를 두고, 검증되지 않은 메모리는 `confidence`를 낮게 두어 조회 결과에서 후순위로 밀리게 합니다. 사람이 승인한 메모리와 에이전트가 추정한 메모리를 같은 신뢰도로 섞으면, 그 그래프는 더 이상 근거로 쓸 수 없습니다.
- **스키마 변경 비용을 과소평가한다.** 관계 타입을 추가하는 것은 쉽지만, 기존 타입의 의미를 바꾸는 것은 어렵습니다. 타입 이름에 의미를 담고(`APPROVED` vs `REVIEWED`), 의미가 다르면 새 타입을 만듭니다.

## 정리: 그래프를 붙이기 전에 확인할 것

- 내 질문 중 **경로를 따라가야 답할 수 있는 것**이 실제로 있는가. 없다면 벡터 검색으로 충분하고, 그래프는 비용만 늘립니다.
- **"언제 기준"** 질문이 들어오는가. 들어온다면 값 덮어쓰기를 중단하고 유효 구간을 저장해야 합니다.
- 엔티티·관계 타입을 **코드 상수로 고정**했는가. 아니라면 몇 달 뒤 그래프는 해석 불가능해집니다.
- 에이전트가 쓰는 도구가 **모두 읽기 전용**인가. 쓰기가 필요하면 별도 파이프라인으로 분리했는가.
- Cypher에 값이 들어가는 모든 지점이 **파라미터 바인딩**인가. 문자열 보간이 한 곳이라도 남아 있으면 거기서 끝입니다.
- 홉 수·정렬·반환 상한이 **템플릿 집합**으로 관리되는가. 사용자 입력을 질의 구조에 넣지 않는가.

GraphRAG는 벡터 검색을 대체하는 기술이 아닙니다. 벡터 검색이 잘하는 일(의미로 찾기)은 그대로 두고, 그 뒤에 오는 **관계·시점·권한**을 그래프에 맡기는 구성입니다. 그래서 설계의 무게중심도 모델이 아니라 스키마와 도구 표면에 있습니다. 그 두 곳이 단단하면, 에이전트는 그럴듯한 추측 대신 조회된 경로를 근거로 답하게 됩니다.
