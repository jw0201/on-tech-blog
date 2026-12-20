---
title: "AI Engineer 학습 로드맵 ②: RAG·임베딩·벡터DB·검색 품질 개선(Reranking·GraphRAG)"
description: "RAG가 필요한 이유부터 임베딩·청킹 설계, pgvector·Qdrant·Chroma·Pinecone 비교, BM25+벡터 하이브리드(RRF)·크로스 인코더 리랭킹·GraphRAG 확장 기준, Recall@k·MRR·Context Precision·Faithfulness 측정까지 4부작 로드맵의 2부로 정리합니다."
pubDate: 2026-12-20T16:32:00+09:00
tags: ["AI Engineer", "로드맵", "RAG", "임베딩", "벡터DB", "Reranking", "GraphRAG"]
draft: false
---

AI Engineer 면접 단골 질문은 "사내 문서 10,000개 위에 상담 도우미를 설계하라"입니다. 기본 RAG(Retrieval-Augmented Generation, 검색 증강 생성)로 뼈대를 잡기는 쉽지만, <strong>검색 품질 차이를 숫자로 설명하고 하이브리드 검색·리랭킹·GraphRAG를 언제 붙이는지</strong> 말하는 지원자는 드뭅니다. 「AI Engineer 학습 로드맵」 4부작의 2부로 검색을 깊게 다룹니다(기준일 2026년 12월 20일, 수치는 PyPI와 각 공식 문서 확인).

## 핵심 요약(TL;DR)

- <strong>RAG는 LLM에게 오픈북 시험을 보게 하는 것입니다.</strong> 답을 쓰기 전에 관련 문서 조각을 검색해 함께 넣어 주므로, 재학습 없이 최신 사내 문서에 근거한 답을 만듭니다.
- <strong>품질은 "의미 있는 청크 → 하이브리드(BM25+벡터, RRF) → 리랭킹" 순서로 올립니다.</strong> 다단계 관계나 전체 요약 질문이 실제로 있을 때만 GraphRAG로 확장합니다.
- <strong>품질은 지표로 측정합니다.</strong> 검색은 Recall@k·MRR·Context Precision/Recall, 생성은 Faithfulness로 보고, 개선 전후를 같은 평가셋으로 비교합니다.

## 1. RAG는 왜 필요하고, 파인튜닝과는 어떻게 다른가요?

RAG는 질문이 들어오면 LLM이 답을 쓰기 전에 <strong>관련 문서 조각(청크)을 검색해 프롬프트에 붙여 주는</strong> 방식입니다. 모델은 학습 시점 이후의 일과 비공개 문서를 모르고, 아는 것도 그럴듯하게 지어낼 수 있어, 답의 재료를 외부에서 공급해 두 문제를 함께 줄입니다.

- <strong>최신·사내 지식</strong>: 문서를 고치면 인덱스만 갱신하면 됩니다.
- <strong>출처</strong>: 어떤 문서를 근거로 답했는지 보여 줄 수 있어 감사가 쉽습니다.
- <strong>비용</strong>: 임베딩과 검색은 재학습보다 훨씬 싸고, 문서가 늘어도 그대로입니다.
- <strong>한계</strong>: 검색이 놓친 문서는 답에 쓸 수 없습니다. 검색 실패와 생성 실패를 나눠 봐야 하는 이유입니다.

파인튜닝과는 대상이 다릅니다. <strong>지식·최신성·근거 인용은 RAG</strong>, <strong>출력 형식·말투·습관은 파인튜닝과 구조화 출력</strong>이 맡습니다. LoRA·QLoRA·DPO는 앞선 글 「LLM 파인튜닝, 무엇을 언제 학습시킬 것인가」에서 다뤘습니다.

## 2. 임베딩과 청킹은 어떻게 설계하나요?

### 임베딩과 코사인 유사도란 무엇인가요?

<strong>임베딩(Embedding)</strong>은 문장을 의미의 위치를 나타내는 숫자 목록(벡터)으로 바꾼 것입니다. 도서관에서 "내용이 비슷한 책끼리 가까이 꽂아 둔 좌표"로 책을 찾는 것과 같아, "강아지"와 "반려견"은 단어가 달라도 가까워집니다.

- OpenAI 예시: `text-embedding-3-large`는 3,072차원·입력 8,192토큰·100만 토큰당 $0.13(Batch $0.065), `text-embedding-3-small`은 1,536차원·$0.02입니다.
- 한 요청에 최대 2,048개·합계 300,000토큰까지 보냅니다. 문서와 질문은 같은 모델로 임베딩해야 좌표계가 맞습니다.
- `dimensions`로 차원을 줄일 수 있고, 3-large는 256차원에서도 MTEB 기준 ada-002(1,536차원)보다 높다고 OpenAI는 밝힙니다.
- <strong>코사인 유사도</strong>는 두 벡터가 가리키는 방향이 얼마나 같은지 재는 값(-1–1)으로, 1에 가까울수록 의미가 비슷합니다. pgvector에서는 `1 - (embedding <=> query)`입니다.

### 청킹(Chunking)은 어떻게 해야 하나요?

<strong>청킹</strong>은 긴 문서를 검색 단위로 자르는 일입니다. 통째로 넣으면 질문과 겉도는 부분까지 딸려 오고, 너무 잘게 자르면 "어느 제품 이야기인지" 같은 문맥이 사라집니다. 실무 출발점은 300–600토큰·겹침(overlap) 10–20%입니다.

| 전략 | 방법 | 장점 | 주의점 |
| --- | --- | --- | --- |
| 고정 길이 | 토큰 수 기준 분할 | 단순하고 크기 예측이 쉬움 | 문장·표가 끊기고 제목이 분리됨 |
| 구조 기반 | 제목(h1–h3)·문단·표 단위 분할 | 문맥이 자연스럽고 인용 위치가 명확 | 문서마다 구조 품질 차이 |
| 의미 기반 | 인접 문장 임베딩 유사도가 떨어질 때 분할 | 주제 경계를 잘 따라감 | 계산 비용, 결과가 들쭉날쭉 |

- <strong>메타데이터 보존</strong>: 청크마다 `source`, 제목 경로(`section`), `updated_at`, `acl`, `doc_id`를 붙입니다. 제목 경로를 본문 앞에 붙이면 "환경 변수" 조각도 "설치 가이드 > 사전 준비 > 환경 변수" 문맥을 갖습니다.
- <strong>문맥 보강(Contextual Retrieval)</strong>: Anthropic이 2024-09-19 공개한 방법으로, 청크마다 50–100토큰짜리 설명을 앞에 붙여 임베딩과 BM25 색인을 만듭니다. 상위 20개 검색 실패율이 5.7%→3.7%(문맥 임베딩)→2.9%(+BM25)→1.9%(+리랭킹)로 줄었습니다(49%·67% 감소).
- <strong>한국어 주의점</strong>: 조사·어미 때문에 토큰 수가 영문보다 빠르게 늘고, 표·코드 블록은 문장 단위 분할에 취약합니다. 토큰 수는 `tiktoken` 0.14.0으로 근사치를 세되, 임베딩 모델 토크나이저와 다르다는 점을 기억합니다.

```python
import re
import tiktoken

ENC = tiktoken.get_encoding("cl100k_base")  # 임베딩 모델 토크나이저와 달라 크기 근사치로만 쓴다
def ntok(text: str) -> int:
    return len(ENC.encode(text, disallowed_special=()))

def chunk_markdown(md: str, source: str, max_tokens: int = 500, overlap: int = 75):
    # h1~h3 경로를 유지하며 문단 단위로 자르고, 앞 청크 꼬리를 겹친다
    parts = re.split(r"(?m)^(#{1,3} .+)$", md)
    path, sections = [], []
    for i in range(1, len(parts), 2):
        level = len(parts[i]) - len(parts[i].lstrip("#"))
        path = [(lv, t) for lv, t in path if lv < level] + [(level, parts[i].lstrip("# ").strip())]
        sections.append((" > ".join(t for _, t in path), parts[i + 1].strip()))

    chunks = []
    for section, body in sections:
        paragraphs = [p.strip() for p in re.split(r"\n\s*\n", body) if p.strip()]
        buf, tail = [], []
        for p in paragraphs:
            if buf and ntok(" ".join(buf + [p])) > max_tokens:
                chunks.append({"source": source, "section": section, "text": " ".join(tail + buf)})
                tail, acc = [], 0
                for prev in reversed(buf):
                    tail.insert(0, prev)
                    acc += ntok(prev)
                    if acc >= overlap:
                        break
                buf = []
            buf.append(p)
        if buf:
            chunks.append({"source": source, "section": section, "text": " ".join(tail + buf)})
    return chunks
```

### 벡터 DB는 무엇을 기준으로 고르나요?

<strong>벡터 DB</strong>는 벡터를 저장하고 "질문 벡터와 가까운 순서"로 찾아 주는 저장소입니다. 전부 비교(정확 검색)하면 느리므로 HNSW(작은 세계 그래프)나 IVFFlat(클러스터 목록) 같은 <strong>근사 최근접 이웃(ANN)</strong> 인덱스로 속도와 재현율(recall)을 맞바꿉니다. 2026-12-20 기준 최신 버전은 다음과 같습니다.

| 항목 | pgvector 1.0.0 | Qdrant 1.20.4 | Chroma 1.5.9 | Pinecone (SDK 11.1.0) |
| --- | --- | --- | --- | --- |
| 형태·운영 | Postgres 확장, DB·백업·권한 통합 | 전용 벡터 DB(셀프호스트·클라우드) | 임베디드·단일 노드, 클라우드 제공 | 완전 관리형 서버리스 |
| 규모 감 | 이미 Postgres면 첫 선택(수백만 벡터 이하) | 수천만 이상·필터·다중 테넌트에 강함 | 로컬 개발·프로토타입 | 운영 인력 없이 탄력적으로 |
| 하이브리드 | FTS(`ts_rank`)+SQL 결합, RRF는 앱에서 | `prefetch`+`RrfQuery`/DBSF, BM25·희소 벡터 내장 | 검색 API에 RRF·그룹핑 | 2026-07 문서 인덱스: dense·sparse·BM25 통합 |
| 주의점 | `vector` 2,000차원 상한 → 3,072차원은 `halfvec`·축소 | 운영·튜닝 지식 필요 | 단일 노드 규모 한계 | 사용량 비례 비용, 데이터 상주·종속성 |

- pgvector 1.0.0(2026-12-08)은 HNSW <strong>반복 인덱스 스캔</strong>이 기본이 되어 `WHERE` 필터의 "과다 필터링"을 줄였습니다. HNSW 기본값은 `m=16`, `ef_construction=64`, `hnsw.ef_search=40`입니다.
- 여러 테넌트가 ANN 인덱스를 공유하면 recall이 흔들려 pgvector는 파티셔닝·테이블 분리를 권합니다.
- 판단 순서는 <strong>"이미 가진 DB가 Postgres인가 → 하이브리드·필터·규모 요구가 큰가 → 운영 인력이 있나"</strong>입니다. 도구를 먼저 고르지 않습니다.

## 3. 검색 품질을 끌어올리는 3단계는 무엇인가요?

파이프라인은 깔때기입니다. 1차 검색이 <strong>넓게 후보를 모으고(40–50개)</strong>, 리랭커가 <strong>5–8개로 줄이고</strong>, 필요할 때만 그래프 검색을 더합니다. 1차 검색이 놓친 문서는 뒤 단계가 되살릴 수 없으므로 recall을 먼저 올립니다.

### 1단계: BM25와 벡터를 합친 하이브리드 검색(RRF)이란?

<strong>BM25</strong>는 예전 검색 엔진이 쓰던 키워드 점수로, 단어 빈도(TF)·희귀도(IDF)·문서 길이 보정을 합친 방식입니다. "TS-999 오류", 함수 이름, 제품 코드처럼 <strong>정확히 같은 토큰</strong>이 답을 가르는 질문에 강합니다. 반면 벡터 검색은 "로그인이 안 돼요"와 "인증 실패"처럼 <strong>다르게 표현한 같은 의미</strong>에 강해, 둘을 함께 씁니다.

<strong>하이브리드 검색</strong>은 두 목록을 합치는 일입니다. BM25 점수(0–수십)와 코사인 유사도(0–1)는 단위가 달라 그냥 더하면 한쪽이 잡아먹습니다. <strong>RRF(Reciprocal Rank Fusion)</strong>는 점수 대신 <strong>순위</strong>만 씁니다. 문서 d의 점수는 `Σ 1 / (k + rank_i)`이고 원 논문의 k는 60입니다. 구현마다 기본값이 달라 Qdrant RRF는 k=2에 0부터 시작하는 순위를 씁니다. `prefetch`로 BM25와 dense 검색을 각각 돌린 뒤 `RrfQuery`로 합치고 `weights`로 한쪽을 우대합니다.

한국어 BM25는 토큰화가 관건입니다. 조사·어미 때문에 공백 기준 토큰이 잘 안 맞아 형태소 분석기(Kiwi, mecab-ko)를 붙이거나 벡터 가중치를 높이는 편이 안전합니다.

### 2단계: 리랭킹(Reranking)은 왜 효과가 큰가요?

임베딩 모델(바이 인코더)은 질문과 문서를 <strong>따로</strong> 압축해 벡터를 비교합니다. 빠르지만 둘이 서로를 읽지 않습니다. <strong>크로스 인코더 리랭커</strong>는 질문과 문서를 한 쌍으로 넣고 <strong>함께 읽어</strong> 관련도를 계산합니다. 정확하지만 느리므로 1차 후보 30–50개에만 적용합니다.

- Cohere Rerank 5(2026-10-21 출시)는 `rerank-v5.0-pro`·`rerank-v5.0-fast` 두 등급이며 32,768토큰(질문+문서 합산), 100개 이상 언어(한국어 포함), 0–1 보정 점수를 제공합니다. 가격은 100만 토큰당 Pro $0.05·Fast $0.02, 문서당 기본 4,096토큰에서 잘립니다. 오픈소스 대안은 `sentence-transformers` 6.3.0의 `CrossEncoder`입니다.
- 실무 조합은 "RRF 상위 40개 → 리랭킹 상위 6개 → LLM"입니다. 보정 점수에 문턱값을 두어 낮으면 "문서에서 찾지 못했다"고 답하게 합니다.

```python
import cohere
from qdrant_client import QdrantClient, models

qdrant = QdrantClient(url="http://localhost:6333")
co = cohere.ClientV2()  # COHERE_API_KEY 환경변수

def search(query: str, vector: list[float], top_k: int = 6) -> list[dict]:
    # 1) content 필드(BM25 색인)와 dense 벡터에서 각각 50개 → RRF로 융합해 40개 후보
    candidates = qdrant.query_points(
        collection_name="docs",
        prefetch=[
            models.Prefetch(query=models.TextQuery(text=query), using="content", limit=50),
            models.Prefetch(query=vector, using="dense", limit=50),
        ],
        query=models.RrfQuery(rrf=models.Rrf(k=60, weights=[1.0, 1.0])),
        limit=40,
        with_payload=True,
    ).points
    # 2) 크로스 인코더 리랭킹: 질문과 문서를 함께 읽고 상위 top_k만 남긴다
    docs = [p.payload["content"] for p in candidates]
    reranked = co.rerank(model="rerank-v5.0-fast", query=query, documents=docs, top_n=top_k)
    return [{"chunk": docs[r.index], "score": r.relevance_score} for r in reranked.results]
```

### 3단계: GraphRAG는 언제 도입하나요?

<strong>GraphRAG</strong>는 문서에서 엔티티(사람·서비스·정책)와 관계를 뽑아 지식 그래프를 만들고, 그 지도를 따라 검색하는 방식입니다. Microsoft GraphRAG(3.3.0, 2026-10-08)는 텍스트를 TextUnit으로 나눠 엔티티·관계를 추출하고, Leiden 기법으로 커뮤니티 계층과 요약을 만듭니다. 질의 방식은 엔티티 주변을 펼치는 <strong>Local</strong>, 커뮤니티 요약을 map-reduce로 훑는 <strong>Global</strong>, 둘을 섞은 <strong>DRIFT</strong>, 일반 벡터 검색인 <strong>Basic</strong>입니다. 단, 저장소 README는 "연구 프로젝트, 현재는 주로 유지보수 모드"라며 색인 비용이 크니 작게 시작하라고 경고합니다.

도입은 세 질문이 모두 "예"일 때 검토합니다.

1. 질문이 <strong>2홉 이상의 관계</strong>를 따라가야 답할 수 있는가? (장애 → 영향 서비스 → 호출하는 상위 서비스)
2. <strong>코퍼스 전체를 요약</strong>하는 질문이 있는가? (Global Search가 겨냥하는 질문)
3. <strong>시점·권한</strong> 조건을 검색 단계에서 구조적으로 걸러야 하는가?

하나라도 아니라면 하이브리드 검색과 리랭킹으로 충분합니다. 관계 스키마 고정, Cypher 인젝션 방지, 읽기 전용 도구 설계는 앞선 글 「벡터 검색이 놓치는 관계, Neo4j GraphRAG로 에이전트 장기 메모리 설계하기」에서 이미 다뤘으니 그쪽을 이어 보면 됩니다.

## 4. 검색 품질은 어떻게 측정하나요?

평가는 <strong>검색</strong>과 <strong>생성</strong>을 나눠 합니다. 답이 틀렸을 때 검색 실패와 생성 실패가 섞이면 어디를 고칠지 알 수 없기 때문입니다. 질문 50–100개와 정답 문서 ID·기준 답을 미리 만듭니다.

| 지표 | 쉬운 풀이 | 계산 | 주로 보는 곳 |
| --- | --- | --- | --- |
| Recall@k | 정답 근거가 상위 k개 안에 왔나 | 맞힌 근거 수 ÷ 전체 근거 수 | 1차 검색 |
| MRR | 첫 정답이 몇 위에 왔나 | 1 ÷ 첫 정답 순위의 평균 | 정답이 하나인 질문 |
| nDCG@k | 정답을 위쪽에, 관련성이 높을수록 가중 | DCG@k ÷ IDCG@k | 순위 품질 전반 |
| Context Precision | 관련 청크가 앞쪽에 몰렸나 | 관련 청크 위치의 precision@k 평균(Ragas 0.4.4) | 리랭커 |
| Context Recall | 기준 답의 각 주장을 검색 문맥이 뒷받침하나 | 뒷받침된 주장 수 ÷ 전체 주장 수 | 청킹·검색 누락 |
| Faithfulness | 답변의 각 주장이 검색 문맥에 근거하나 | 지지된 주장 수 ÷ 전체 주장 수 | 생성(환각) |

- Ragas 0.4.4(2026-11-14)는 `ragas.metrics.collections`의 `Faithfulness`, `ContextPrecision`처럼 지표 클래스를 `llm`과 함께 만들어 `ascore(...)`로 호출합니다. 구 `metrics` API는 0.4에서 deprecated, 1.0에서 제거 예정입니다.
- 개선 전후 비교는 <strong>같은 평가셋·같은 후보 수·같은 k</strong>로 합니다. 리랭킹은 후보 집합의 순서만 바꾸므로 후보 단계 Recall@40이 낮으면 리랭크로 되살릴 수 없습니다.

```python
import math

def recall_at_k(ranked, relevant, k):
    return len(set(ranked[:k]) & set(relevant)) / len(relevant) if relevant else 0.0

def mrr(ranked, relevant):
    rel = set(relevant)
    return next((1 / i for i, doc in enumerate(ranked, 1) if doc in rel), 0.0)

def ndcg_at_k(ranked, relevant, k):
    rel = set(relevant)
    dcg = sum(1 / math.log2(i + 1) for i, d in enumerate(ranked[:k], 1) if d in rel)
    idcg = sum(1 / math.log2(i + 1) for i in range(1, min(len(rel), k) + 1))
    return dcg / idcg if idcg else 0.0

# evalset = [{"question": ..., "gold_doc_ids": [...]}], runs = [{"ranked": [...], "latency_ms": ...}]
scores = [recall_at_k(r["ranked"], e["gold_doc_ids"], k=10) for r, e in zip(runs, evalset)]
print(f"Recall@10 = {sum(scores) / len(scores):.3f}")
```

## 5. 2부 실전 학습 체크리스트

1주 미니 프로젝트로 "사내 문서 1,000청크 검색기"를 만들고 아래를 저장소에 남깁니다.

- [ ] <strong>베이스라인</strong>: 벡터 단독 Recall@10을 먼저 측정한다.
- [ ] <strong>청킹</strong>: 제목 경로·겹침 15%·메타데이터(`source`·`section`·`updated_at`·`acl`)를 붙인다.
- [ ] <strong>하이브리드</strong>: 같은 평가셋으로 RRF와 리랭킹 후 Recall@10·MRR 변화를 표로 남긴다.
- [ ] <strong>생성 평가</strong>: Faithfulness·Context Precision을 측정하고 실패 10건을 "검색 실패/생성 실패"로 분류한다.
- [ ] <strong>비용·지연</strong>: 임베딩·리랭커 비용과 p95 지연을 기록하고, 검색기를 3부 에이전트 도구(`search_docs`)로 감싼다.

## 자주 묻는 질문(FAQ)

### Q1. RAG와 파인튜닝 중 무엇을 먼저 해야 하나요?

RAG를 먼저 합니다. 최신 지식·사내 문서·출처 제시는 RAG가 싸고 정확하며 문서가 바뀌어도 재학습이 필요 없습니다. 프롬프트·RAG·구조화 출력으로도 형식·말투가 안 잡힐 때 파인튜닝을 검토합니다.

### Q2. 청크 크기는 몇 토큰이 적당한가요?

정답은 없고 300–600토큰·겹침 10–20%에서 시작해 평가셋으로 비교합니다. 청크 앞에 제목 경로를 붙이면 문맥 손실을 줄이고, 표·코드·계약 조항은 문단 단위로 유지합니다.

### Q3. 벡터 DB는 무엇으로 시작하나요?

이미 Postgres를 쓴다면 pgvector가 운영 부담이 가장 적습니다. 하이브리드·필터·수천만 벡터 요구가 커지면 Qdrant나 Pinecone, 로컬 실험은 Chroma로 충분합니다. 인덱스보다 청킹과 평가셋이 품질을 좌우합니다.

### Q4. GraphRAG를 꼭 써야 하나요?

아니요. 여러 홉의 관계 질문이나 코퍼스 전체 요약 질문이 실제로 있을 때만 효과가 큽니다. 일반 질의응답은 하이브리드 검색과 리랭킹으로 충분한 경우가 많고, GraphRAG는 색인·유지보수 비용이 큽니다.

### 다음 편 예고

3부(12월 20일 19:23)는 <strong>AI 에이전트 – 도구 호출(Tool Calling)·메모리·MCP 실전</strong>입니다. 2부의 검색기를 도구로 감싸 에이전트가 스스로 검색하게 만들고, 대화 기억과 MCP 서버 연결까지 다룹니다.

## 정리

2부의 핵심은 <strong>"검색은 깔때기, 품질은 지표"</strong>입니다. 좋은 청크 → RRF 하이브리드 → 크로스 인코더 리랭킹 순으로 올리고, Recall@k·MRR·Context Precision·Faithfulness로 개선 폭을 숫자로 확인합니다. GraphRAG는 필요할 때만 붙입니다.

### 참고한 자료

- OpenAI Embeddings https://developers.openai.com/api/docs/guides/embeddings · Anthropic Contextual Retrieval https://www.anthropic.com/research/contextual-retrieval · Ragas Metrics https://docs.ragas.io/en/v0.4.0/concepts/metrics/available_metrics/
- pgvector https://github.com/pgvector/pgvector · Qdrant Hybrid Queries https://qdrant.tech/documentation/concepts/hybrid-queries/ · Pinecone https://docs.pinecone.io/guides/index-data/indexing-overview
- Cohere Rerank https://docs.cohere.com/v2/docs/rerank · Microsoft GraphRAG https://microsoft.github.io/graphrag/
- 버전(2026-12-20, PyPI): pgvector 0.5.1 · 확장 1.0.0 · qdrant-client 1.20.1 · Qdrant 1.20.4 · chromadb 1.5.9 · pinecone 11.1.0 · cohere 7.4.0 · sentence-transformers 6.3.0 · tiktoken 0.14.0 · ragas 0.4.4 · GraphRAG 3.3.0
