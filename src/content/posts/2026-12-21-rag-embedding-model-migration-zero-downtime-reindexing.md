---
title: "서비스 중단 없이 RAG 임베딩 모델 바꾸기: 무중단 재인덱싱과 전환 검증 설계"
description: "임베딩 모델이나 청킹 전략을 바꿀 때 기존 인덱스를 덮어쓰지 않고 블루-그린 별칭 전환, 이중 쓰기, 체크포인트 백필, 섀도우 트래픽과 Recall@k·MRR 게이트로 무중단 전환하는 설계를 정리합니다."
pubDate: 2026-12-21
tags: ["AI", "RAG", "VectorDB", "Architecture"]
draft: false
---

RAG 서비스에서 더 좋은 임베딩 모델이 나왔다고 운영 중인 인덱스를 그대로 덮어쓰면 검색이 조용히 망가집니다. 오류 없이 엉뚱한 문서가 검색되고, 품질 저하는 불만이 쌓인 뒤에야 드러납니다. 이 글은 임베딩 모델·차원·청킹 전략을 바꿀 때 서비스를 멈추지 않고 새 인덱스를 준비해 전환·검증·롤백하는 방법을 다룹니다(기준일 2026년 12월 21일. Qdrant 1.18–1.20, pgvector 1.0.0, OpenAI Embeddings·Batch API 공식 문서 기준). 임베딩과 벡터 검색 기초는 [AI Engineer 로드맵 ②](https://jw0201.github.io/on-tech-blog/posts/2026-12-20-ai-engineer-roadmap-2-rag-embeddings-vector-db-reranking-graphrag/)에서 다뤘으므로 여기서는 운영 전환에만 집중합니다.

## 핵심 요약(TL;DR)

- <strong>임베딩 모델을 바꾸면 차원이 같아도 벡터 공간이 달라집니다.</strong> 구 모델로 만든 문서 벡터와 신 모델로 만든 질의 벡터를 섞으면 오류 없이 의미 없는 유사도가 나오므로, 한 번에 덮어쓰지 않고 새 인덱스를 옆에 만든 뒤 스위치만 바꿉니다.
- <strong>Qdrant는 원자적 별칭(Alias) 전환이나 1.18+ 네임드 벡터, pgvector는 듀얼 컬럼·동시 인덱스·읽기 플래그가 기본 패턴입니다.</strong> 어느 쪽이든 이중 쓰기(Dual-Write)와 재시작 가능한 백필(Backfill)이 핵심입니다.
- <strong>전환 전 골든셋·섀도우 트래픽으로 Recall@k·MRR을 비교하고, 관찰 기간 동안 구 인덱스를 남겨 롤백 스위치를 둡니다.</strong> 100만 청크(약 3.5억 토큰)를 text-embedding-3-large Batch API로 다시 임베딩하는 비용은 약 $22.75입니다.

## 1. 왜 기존 인덱스를 덮어쓰면 안 되나요?

<strong>임베딩</strong>은 글을 숫자 좌표 목록으로 바꾸는 일이고, 모델이 만든 그 좌표계가 <strong>벡터 공간</strong>입니다. 모델 A의 17번째 숫자와 모델 B의 17번째 숫자는 아무 관계가 없습니다. 차원이 같아도 마찬가지입니다. 모델 B로 질의를 임베딩해 모델 A의 문서 벡터와 코사인 유사도를 계산하면 코드는 정상 실행되고 점수도 나오지만 순위는 사실상 무작위입니다. <strong>재인덱싱</strong>은 그래서 문서와 질의를 같은 새 모델로 다시 색인하는 작업입니다.

<strong>불변 조건은 하나입니다. 한 번의 검색에 쓰이는 질의 벡터와 문서 벡터는 반드시 같은 모델·같은 버전·같은 차원·같은 전처리에서 나와야 합니다.</strong> 그래서 전환의 전부는 "모든 순간에 구 세트 아니면 신 세트 하나만 보이게 하면서, 문서를 신 세트로 옮긴다"로 요약됩니다.

| 바꾸는 것 | 재인덱싱 필요? | 이유와 주의점 |
| --- | --- | --- |
| 임베딩 모델 교체 | 필요 | 벡터 공간이 다릅니다. 문서와 질의를 둘 다 새 모델로 바꿉니다 |
| 차원 축소(`dimensions`) | 필요 | 잘라낸 벡터도 새 좌표계입니다. 저장된 벡터를 직접 자르면 길이 1로 재정규화해야 합니다 |
| 청킹 전략(크기·겹침·구분자) | 필요 | 문서 벡터의 단위와 ID가 달라져 기존 청크와 1:1로 맞바꿀 수 없습니다 |
| 거리 함수 변경 | 인덱스 재구축 | 코사인과 내적은 정규화된 벡터에서 같은 순위이지만, 정규화하지 않았다면 점수 보정과 재구축이 필요합니다 |

## 2. 블루-그린 별칭과 네임드 벡터, 듀얼 컬럼은 어떻게 다른가요?

<strong>블루-그린 전환</strong>은 새 인덱스를 옆에 만들어 채워 두고, 트래픽이 보는 이름만 바꾸는 방식입니다. 이 이름이 <strong>별칭(Alias)</strong>입니다. Qdrant는 `POST /collections/aliases` 한 요청에 삭제와 생성을 함께 넣어 별칭 변경을 원자적으로 처리하므로, 전환 순간의 요청도 구 아니면 신 컬렉션 한쪽만 봅니다. Qdrant 1.18(2026-05-11)부터는 기존 컬렉션에 네임드 벡터 이름을 추가·삭제할 수도 있습니다(스키마만 바꾸고 세그먼트는 재구축하지 않음). 공식 마이그레이션 튜토리얼은 1.19.0에서 검증됐고, 최신은 1.20(2026-10-22)입니다.

pgvector는 테이블에 새 컬럼(`embedding_v2`)을 추가하고 백필한 뒤, `CREATE INDEX CONCURRENTLY`로 새 HNSW 인덱스를 만들고 읽기 플래그로 컬럼을 바꾸는 <strong>듀얼 컬럼</strong> 패턴을 씁니다. nullable 컬럼을 기본값 없이 추가하는 것은 메타데이터만 바꾸므로 빠릅니다. `CREATE INDEX CONCURRENTLY`는 쓰기를 막지 않지만 트랜잭션 블록 안에서는 실행할 수 없고, 중간에 실패하면 `INVALID` 인덱스가 남으므로 `pg_index.indisvalid`를 확인하고 `DROP INDEX CONCURRENTLY` 후 다시 만들어야 합니다. pgvector 1.0.0(2026-12-08)은 HNSW 반복(iterative) 스캔을 기본으로 켰습니다.

| 방식 | 저장 구조 | 전환 스위치 | 장점 | 주의점 |
| --- | --- | --- | --- | --- |
| Qdrant 블루-그린 | 컬렉션 2개 | 별칭 원자 전환 | 모든 컬렉션 유형 가능, 별칭만 되돌리면 롤백 | 페이로드가 두 벌, 백필 중 삭제·부분 수정은 멈추거나 별도 처리, 백필 쓰기는 `INSERT_ONLY`(1.16+)로 최신 값을 보호 |
| Qdrant 네임드 벡터(1.18+) | 컬렉션 1개 | 검색의 `using` 벡터 이름 | ID·페이로드 유지, 복사 없음, 롤백이 쉬움 | 처음부터 네임드 벡터로 만든 컬렉션·1.18+ 전제, 백필 중 기존 포인트 update·delete 일시 중지, 구 벡터 삭제는 되돌릴 수 없음 |
| pgvector 듀얼 컬럼 | 테이블 1개 | 앱 읽기 플래그 | SQL 트랜잭션과 기존 도구를 그대로 사용 | 인덱스·컬럼 디스크가 약 2배, 인덱스는 반드시 `CONCURRENTLY`로, 3,072차원은 `halfvec`(인덱스 4,000차원까지)나 차원 축소 필요 |

## 3. 이중 쓰기(Dual-Write)와 버전 태그는 어떻게 설계하나요?

<strong>이중 쓰기</strong>는 전환 기간에 새 문서와 수정본을 구·신 인덱스 양쪽에 함께 쓰는 것입니다. 백필은 과거 데이터를 채우는 동안 계속 새 데이터가 들어오므로, 이중 쓰기가 없으면 백필이 끝나자마자 인덱스가 다시 낡습니다. 핵심 규칙은 다섯 가지입니다.

- <strong>구 인덱스가 서비스의 기준입니다.</strong> 구 쪽 쓰기가 실패하면 요청을 실패시키고, 신 쪽 쓰기가 실패하면 요청은 살린 채 재시도 큐(아웃박스)에 남겨 백필 워커가 나중에 채우게 합니다.
- <strong>모든 벡터에 버전 태그와 내용 해시를 붙입니다.</strong> `embedding_version: "v2"`, `content_hash: sha256(청크 텍스트)`를 저장하면 지연 백필이 최신 벡터를 오래된 텍스트로 덮는 사고를 막습니다.
- <strong>질의 임베딩 모델과 검색 인덱스는 설정 값 하나로 묶습니다.</strong> 별칭과 모델 이름이 따로 배포되면 그 사이 요청이 새 질의를 구 인덱스에 보내는 섞임이 생깁니다. `embedding_version` 하나로 둘을 함께 바꾸고 질의 캐시 키에도 버전을 넣습니다.
- <strong>삭제·부분 수정·페이로드 변경은 양쪽에 똑같이 반영합니다.</strong> Qdrant 튜토리얼도 블루-그린에서 `delete`, `update_vectors`, `set_payload` 같은 연산은 백필 중 일시 중지하거나 별도 로직이 필요하다고 경고합니다.
- <strong>신 인덱스 쓰기는 조건부로 합니다.</strong> Qdrant는 `update_mode=INSERT_ONLY`, pgvector는 `WHERE content_hash = $3` 가드로 이미 최신인 행을 덮어쓰지 않게 합니다.

```python
from dataclasses import dataclass, field
from typing import Callable

@dataclass
class MigrationRouter:
    """쓰기는 양쪽 인덱스에, 읽기는 버전 값 하나로 구/신 인덱스를 고른다."""
    old_index: dict
    new_index: dict
    old_embed: Callable[[str], list[float]]
    new_embed: Callable[[str], list[float]]
    new_version: str
    read_version: str = "v1"                 # 전환 스위치: "v1" 또는 "v2"
    retry_queue: list = field(default_factory=list)

    def upsert(self, doc_id: str, text: str, content_hash: str) -> None:
        # 1) 구 인덱스: 서비스 기준이므로 실패를 그대로 올린다
        self.old_index[doc_id] = {"vector": self.old_embed(text), "content_hash": content_hash}
        # 2) 신 인덱스: 실패해도 요청은 살리고 큐에 적어 두었다가 나중에 다시 쓴다
        try:
            self.new_index[doc_id] = {
                "vector": self.new_embed(text),
                "content_hash": content_hash,
                "embedding_version": self.new_version,
            }
        except Exception as exc:
            self.retry_queue.append((doc_id, content_hash, str(exc)))

    def delete(self, doc_id: str) -> None:
        self.old_index.pop(doc_id, None)
        self.new_index.pop(doc_id, None)

    def search(self, query: str, top_k: int = 2) -> list[str]:
        if self.read_version == "v2":
            index, qvec = self.new_index, self.new_embed(query)
        else:
            index, qvec = self.old_index, self.old_embed(query)
        scores = {d: sum(a * b for a, b in zip(row["vector"], qvec)) for d, row in index.items()}
        return sorted(scores, key=scores.get, reverse=True)[:top_k]
```

## 4. 백필(Backfill)은 얼마나 걸리고 비용은 얼마인가요?

<strong>백필</strong>은 기존 데이터를 한꺼번에 다시 채우는 작업입니다. 전체를 한 번에 읽지 말고 Qdrant `scroll`의 `offset`이나 SQL 키셋 페이징(`id > 마지막 id`)으로 작게 나눠 읽고, 성공한 배치마다 체크포인트를 저장해 실패 지점부터 이어 갑니다. 쓰기에는 내용 해시 가드를 걸어 백필 중 사용자가 고친 청크의 새 벡터를 낡은 텍스트로 덮지 않게 하고, 완료 후 `count`와 행 수를 비교해 누락을 확인합니다.

비용은 "청크 수 × 평균 토큰 × 토큰 단가"로 먼저 계산합니다. 아래는 100만 청크·청크당 평균 350토큰(총 3.5억 토큰) 기준 예시입니다(2026-12-21 OpenAI 가격). 실시간 질의는 표준 엔드포인트를, 바로 필요 없는 백필은 Batch API를 쓰면 비용이 50% 줄어듭니다.

| 모델 | 차원 | 표준 가격(1M 토큰) | 100만 청크 표준 | 100만 청크 Batch(50% 할인) |
| --- | --- | --- | --- | --- |
| text-embedding-3-small | 1,536 | $0.02 | $7.00 | $3.50 |
| text-embedding-3-large | 3,072 | $0.13 | $45.50 | $22.75 |

속도는 Batch API 한도가 결정합니다. 한 배치에 최대 50,000개 요청·입력 파일 200MB이고, 임베딩 배치는 배치당 50,000개 입력으로 제한됩니다. 처리 기한은 24시간, 시간당 2,000개 배치 생성, 모델당 최대 100만 개 임베딩 요청 대기가 가능합니다. 대기 중인 입력 토큰은 제출 시점에 Batch/Background 한도에 잡히며 표준 RPM·TPM과는 별도입니다. 100만 청크는 50,000개씩 최소 20개 배치가 되고, 24시간은 상한이지 보장된 완료 시간이 아니므로 체크포인트와 재제출 설계가 필요합니다.

```python
import hashlib
import json

def content_hash(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()

def backfill(rows, embed_batch, write_batch, checkpoint_path, batch_size: int = 100):
    """rows: (doc_id, text) 오름차순 이터레이터. 성공한 배치의 마지막 id를 저장한다."""
    state = {"cursor": None, "done": 0}
    try:
        with open(checkpoint_path, encoding="utf-8") as f:
            state = json.load(f)
    except FileNotFoundError:
        pass

    batch = []

    def flush():
        vectors = embed_batch([text for _, text, _ in batch])
        # 쓰기 시점 가드: 해시가 바뀐 행은 이중 쓰기가 이미 최신 벡터를 넣었으므로 건너뛴다
        write_batch([(doc_id, vec, h) for (doc_id, _, h), vec in zip(batch, vectors)])

    for doc_id, text in rows:
        if state["cursor"] is not None and doc_id <= state["cursor"]:
            continue
        batch.append((doc_id, text, content_hash(text)))
        if len(batch) == batch_size:
            flush()
            state = {"cursor": batch[-1][0], "done": state["done"] + len(batch)}
            with open(checkpoint_path, "w", encoding="utf-8") as f:
                json.dump(state, f)
            batch.clear()
    if batch:
        flush()
        state["cursor"] = batch[-1][0]
        state["done"] += len(batch)
        with open(checkpoint_path, "w", encoding="utf-8") as f:
            json.dump(state, f)
    return state
```

## 5. 섀도우 트래픽과 카나리는 어떤 지표로 판정하나요?

<strong>섀도우 트래픽</strong>은 사용자에게는 구 인덱스 결과를 돌려주면서 같은 질의를 신 인덱스에도 보내 결과만 기록하는 것입니다. 신 인덱스가 느리거나 실패해도 사용자 응답에는 영향이 없습니다. <strong>카나리</strong>는 5%→25%→100%처럼 일부 사용자에게만 신 인덱스로 실제 응답하는 단계입니다. 판정 기준은 평가셋과 실트래픽 두 축으로 둡니다.

- <strong>오프라인 골든셋</strong>: 실제 로그에서 뽑은 질의 100–300개에 정답 문서를 붙여 신·구 인덱스의 Recall@k와 MRR을 비교합니다. Qdrant 가이드는 RAG에는 Recall@k, 첫 결과가 중요한 FAQ에는 MRR, 순위 가중치가 중요한 재정렬에는 NDCG@k를 권하며 k도 실제 사용량에 맞춥니다(화면에 5개면 @5, LLM에 10개를 넘기면 @10).
- <strong>섀도우 실트래픽</strong>: 질의별 상위 k개 겹침 비율, 신 인덱스만 놓친 정답, 빈 결과율, p95 지연을 쌓습니다. 구 인덱스 대비 Recall@10이 2%포인트 넘게 떨어지거나 p95가 1.2배를 넘으면 전환하지 않는 식의 기준을 미리 정합니다(예시 수치).
- <strong>롤백 트리거</strong>: 카나리에서 빈 결과·오류율·사용자 피드백(싫어요, 인용 클릭)이 기준을 벗어나면 별칭이나 읽기 플래그를 되돌립니다. 이중 쓰기를 끄기 전까지는 되돌리는 즉시 구 인덱스가 최신 상태로 살아 있습니다.

```python
def _recall_vs_at_k(ids, relevant, k):
    return len(set(ids[:k]) & relevant) / max(1, len(relevant))

def _mrr(ids, relevant):
    for rank, doc_id in enumerate(ids, start=1):
        if doc_id in relevant:
            return 1.0 / rank
    return 0.0

def compare_golden(golden, old_search, new_search, k: int = 10):
    """golden: [(query, {정답 doc_id})]. 두 인덱스의 Recall@k·MRR 평균을 비교한다."""
    report = {"old_recall": 0.0, "new_recall": 0.0, "old_mrr": 0.0, "new_mrr": 0.0}
    for query, relevant in golden:
        old_ids, new_ids = old_search(query, k), new_search(query, k)
        report["old_recall"] += _recall_vs_at_k(old_ids, relevant, k) / len(golden)
        report["new_recall"] += _recall_vs_at_k(new_ids, relevant, k) / len(golden)
        report["old_mrr"] += _mrr(old_ids, relevant) / len(golden)
        report["new_mrr"] += _mrr(new_ids, relevant) / len(golden)
    return report

def shadow_query(query, serve_old, test_new, log):
    served = serve_old(query)              # 사용자에게는 구 인덱스 결과만 반환한다
    try:
        log(query=query, old=served, new=test_new(query))
    except Exception:
        pass                               # 신 인덱스 오류가 응답에 전파되지 않는다
    return served
```

## 6. 전환과 롤백은 어떤 순서로 하나요?

1. <strong>기준선 저장</strong>: 골든셋으로 구 인덱스 Recall@k·MRR·p95를 측정하고, 구 컬렉션 스냅샷을 뜹니다.
2. <strong>새 그릇 준비</strong>: Qdrant 블루-그린이면 새 컬렉션과 별칭, 네임드 벡터면 `create_vector_name`, pgvector면 `embedding_v2` 컬럼을 추가합니다.
3. <strong>이중 쓰기 켜기</strong>: 새 쓰기마다 두 벡터와 버전 태그·해시를 기록하고, 신 쪽 실패는 재시도 큐로 보냅니다.
4. <strong>백필 실행</strong>: 체크포인트와 해시 가드로 오래된 데이터를 채우고, 완료 후 양쪽 개수와 누락을 대조합니다.
5. <strong>섀도우 검증</strong>: 골든셋과 실트래픽으로 게이트를 통과해야 카나리를 엽니다. 통과하지 못하면 이중 쓰기만 끄고 끝냅니다.
6. <strong>원자적 전환과 관찰</strong>: 별칭을 한 요청으로 바꾸거나 읽기 플래그를 올리고 5%→25%→100%로 확대합니다. 이중 쓰기는 1–2주 관찰 기간 동안 유지합니다.
7. <strong>정리</strong>: 문제가 없으면 이중 쓰기를 끄고, 구 컬렉션 스냅샷을 남긴 뒤 구 벡터·컬럼·인덱스를 삭제합니다. 구 네임드 벡터를 지우면 그 벡터를 쓰는 질의가 실패하고 되돌리려면 재임베딩이 필요하며, 이중 쓰기를 끈 뒤의 롤백은 그동안의 쓰기를 잃습니다.

## 자주 묻는 질문(FAQ)

### Q1. 차원만 줄이는 것도 재인덱싱인가요?

네. `dimensions` 인자로 3,072차원을 1,024차원으로 줄여도 새 임베딩이므로 새 인덱스가 필요합니다. 저장된 벡터의 끝을 직접 잘랐다면 길이 1로 재정규화해야 하고, 그래도 다시 임베딩하는 편이 안전합니다.

### Q2. 블루-그린과 네임드 벡터 중 무엇을 골라야 하나요?

Qdrant 1.18 이상이고 컬렉션이 처음부터 네임드 벡터로 만들어졌다면 네임드 벡터가 유리합니다. 복사와 저장 중복이 없고 ID·페이로드가 그대로라 롤백도 쉽습니다. 이름 없는 벡터 컬렉션이거나 페이로드 구조·샤딩·양자화 설정까지 바꾸거나 다른 벡터DB를 쓴다면 블루-그린을 씁니다.

### Q3. Qdrant 별칭만 바꾸면 애플리케이션 코드는 그대로인가요?

아니요. 별칭과 동시에 질의 임베딩 모델도 바뀌어야 합니다. 앱이 `embedding_version` 하나로 질의 모델과 별칭(또는 벡터 이름)을 함께 고르게 먼저 배포해 두면, 설정 값만 바꿔 배포 없이 전환·롤백할 수 있습니다.

### Q4. 이중 쓰기를 계속 켜 두면 비용이 두 배 아닌가요?

전환·관찰 기간에만 켭니다. 관찰이 끝나면 신 인덱스에만 쓰고, 구 인덱스는 삭제 대신 스냅샷으로 보관합니다. 새 문서 임베딩이 두 번 드는 비용보다 큰 백필 비용이 훨씬 크므로, 백필은 Batch API와 해시 가드로 한 번만 계산되게 설계합니다.

## 정리

무중단 재인덱싱의 순서는 정해져 있습니다. 같은 모델·같은 전처리라는 불변 조건을 지키고 → 새 인덱스를 옆에 만들고 → 이중 쓰기와 버전 태그로 새 데이터를 따라잡고 → 체크포인트 백필로 과거를 채우고 → 섀도우 트래픽과 Recall@k·MRR 게이트로 품질을 확인한 뒤 → 별칭이나 플래그로 원자적으로 전환하고 → 관찰 기간 동안 롤백 스위치를 남긴 다음 정리합니다. 중요한 것은 새 모델이 얼마나 좋은지가 아니라, <strong>전환 중에도 한 번의 검색이 항상 하나의 벡터 공간 안에서 이뤄진다는 것</strong>입니다.

### 참고한 자료

- Qdrant "Migrate to a New Embedding Model with Zero Downtime in Qdrant"(1.19.0 검증) https://qdrant.tech/documentation/tutorials-operations/embedding-model-migration/
- Qdrant Collections(Alias·Update Vector Schema 1.18.0) https://qdrant.tech/documentation/manage-data/collections/
- Qdrant "Measuring Retrieval Relevance" https://qdrant.tech/documentation/search-evaluation/retrieval-relevance/
- pgvector v1.0.0 README·CHANGELOG(1.0.0, 2026-12-08) https://github.com/pgvector/pgvector
- OpenAI Vector embeddings·Batch API·text-embedding-3-large https://developers.openai.com/api/docs/guides/embeddings · https://developers.openai.com/api/docs/guides/batch · https://developers.openai.com/api/docs/models/text-embedding-3-large
- 관련 글: AI Engineer 로드맵 ② RAG·임베딩·벡터DB https://jw0201.github.io/on-tech-blog/posts/2026-12-20-ai-engineer-roadmap-2-rag-embeddings-vector-db-reranking-graphrag/
- 코드 검증: 이 글의 Python 코드 3블록을 Python 3.12에서 실행 검증(이중 쓰기 라우터, 체크포인트 백필, Recall@k·MRR 비교와 섀도우 래퍼)
