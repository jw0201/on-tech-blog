---
title: "[멀티에이전트 완전 정리 3/4] 멀티에이전트의 장단점과 도입 기준: 언제 쪼개고, 언제 단일 에이전트로 남겨야 할까"
description: "멀티에이전트의 장단점을 공개 연구 수치로 비교하고, 단일과 멀티를 가르는 도입 기준, Cognition 반론, 안티패턴과 예산 가드레일을 정리합니다."
pubDate: 2026-12-24T16:23:00+09:00
tags: ["AI", "Agent", "Multi-Agent", "Architecture", "Cost", "Guardrails"]
draft: false
---

[1/4편](https://jw0201.github.io/on-tech-blog/posts/2026-12-24-multi-agent-complete-guide-1-definition-usecases/)에서 멀티에이전트가 무엇이고 어디에 쓰이는지, [2/4편](https://jw0201.github.io/on-tech-blog/posts/2026-12-24-multi-agent-complete-guide-2-architecture-patterns/)에서 여섯 가지 패턴을 봤습니다. 실무에서 진짜 막히는 질문은 그다음이거든요. "그래서 우리 일은 쪼개야 하나, 말아야 하나?"

기본값은 단일 에이전트입니다. 쪼개는 이득을 숫자로 대야 하고, 그 숫자가 토큰·지연 배수와 운영 비용을 넘어야 멀티에이전트가 됩니다. 핸드오프 루프 가드·권한 봉투·MAST 실패 모드 같은 구현은 [멀티 에이전트 오케스트레이션 실전 설계](https://jw0201.github.io/on-tech-blog/posts/2026-12-18-multi-agent-orchestration-supervisor-handoff-isolation/)에 있으니 링크로 대신합니다. 아래 수치와 인용은 2026년 12월 24일 기준으로 공개 원문을 직접 확인했습니다.

<figure>
  <img src="/on-tech-blog/images/multi-agent-2026/03-multi-agent-pros-cons-decision-tree.png" alt="단일 에이전트와 멀티에이전트를 가르는 의사결정 트리. 병렬화, 컨텍스트 오염, 권한 분리(쓰기), 비용 예산 네 관문을 통과하면 멀티에이전트, 걸리면 단일 에이전트 또는 단일 쓰기와 읽기 전용 서브에이전트로 간다." width="1920" height="1080" loading="lazy" decoding="async" />
  <figcaption>병렬화 · 컨텍스트 오염 · 권한 분리(쓰기) · 비용 예산 네 관문으로 보는 도입 판단 트리. (2026-12-24 공개 자료 기준 직접 제작)</figcaption>
</figure>

## 핵심 요약(TL;DR)

- <strong>멀티에이전트의 값은 전문화·컨텍스트 격리·병렬화·권한 분리에서 나오고, 대가는 토큰·지연 배수와 컨텍스트 분절·디버깅 난도입니다.</strong> 공개 연구 기준 토큰 1.4–4.7배, 지연 2.6–5.8배를 쓰면서 이득은 작은 경우가 흔합니다.
- <strong>쪼개는 조건은 "독립 갈래 2개 이상 + 컨텍스트·도구 과부하 + 쓰기 분산 없음 + 예산 정당화"입니다.</strong> 하나라도 걸리면 단일로 남기고, 쓰기가 섞이면 "단일 쓰기 + 읽기 전용 서브에이전트"가 먼저입니다.
- <strong>Cognition은 2025년 "Don't Build Multi-Agents"로 경고했고, 2026년에는 "쓰기는 한 스레드로 두고 지능만 나눠 쓰는" 좁은 패턴만 실전에 쓴다고 밝혔습니다.</strong> 예산 가드 없이 붙이면 비용만 늘어납니다.

## 1. 멀티에이전트의 장점은 무엇인가요?

<strong>전문화, 컨텍스트 격리, 병렬화, 권한 분리 네 가지이고, 각각 다른 문제를 풉니다.</strong> "에이전트 수를 늘리면 생기는" 이득이 아니라 구조가 받쳐 줄 때만 나타납니다.

### ① 전문화 — 좁은 역할은 프롬프트와 도구로 강제됩니다

프롬프트에 조건문이 넘치고 도구가 겹쳐 헷갈리면 역할을 나누는 것이 답이 될 수 있습니다. 에이전트마다 좁은 목표, 정해진 출력 형식, 제한된 도구 집합을 주면 선택지가 줄어 실수가 줄어듭니다. Google Research 실험에서도 도구가 16개 이상이면 조정 세금이 불균형하게 커졌습니다.

### ② 컨텍스트 격리 — 지저분한 조사는 워커 창에서 끝냅니다

검색 결과와 로그, 긴 문서를 한 창에 밀어 넣으면 앞서 받은 지시가 흐려집니다(컨텍스트 롯). 서브에이전트가 이 일을 자기 창에서 처리하고 요약과 출처만 돌려주면 부모의 작업 공간은 깨끗하게 남습니다. Cognition이 맥락을 공유하지 않는 리뷰 에이전트로 같은 효과를 봤다는 사례는 5장에 나옵니다.

### ③ 병렬화 — 독립 갈래를 동시에 팝니다

하위 작업이 서로 독립이면 동시에 돌려 시간을 줄입니다. Google Research 실험에서 금융 추론 과제는 중앙 오케스트레이터형이 단일보다 정확도가 <strong>80.9%</strong> 높았습니다(0.631 대 0.349). 수익 추이·비용 구조·시장 비교처럼 원래 따로 분석할 갈래가 있었기 때문입니다.

### ④ 권한 분리 — 읽기와 쓰기, 승인을 다른 에이전트에 둡니다

조사 담당에는 읽기 도구만, 코드·데이터 변경과 승인은 오케스트레이터나 사람에게 둡니다. 사고는 "하지 말아야 할 도구를 불렀거나 부모의 상태·비밀을 봤거나" 둘로 줄어드는데, 프롬프트가 아니라 도구 목록과 실행 코드로 막아야 합니다.

## 2. 단점과 비용은 얼마나 되나요?

<strong>토큰과 지연이 몇 배로 늘고, 컨텍스트가 갈리며 결정이 어긋나고, 디버깅과 평가가 에이전트 수만큼 어려워집니다.</strong> Anthropic 자료의 토큰 배수는 [앞선 글](https://jw0201.github.io/on-tech-blog/posts/2026-12-18-multi-agent-orchestration-supervisor-handoff-isolation/) 3장에 있으니 여기서는 독립 연구 숫자로 보겠습니다.

### ① 토큰 비용 배수와 지연

2026년 11월 프리프린트(arXiv 2611.12953)는 13개 기업형 표준 업무 절차에서 모델·도구를 고정하고 아키텍처만 바꿔 8개 구성을 비교했습니다. 조정이 들어간 구성은 모두 단일 에이전트의 <strong>토큰 1.4–4.7배, 지연 2.6–5.8배</strong>를 썼고, 기준선을 유의하게 이긴 구성(75.6% 대 67.4%)도 대가는 토큰 4.7배였습니다. 저자는 "단일 에이전트가 비용 축 최저이면서 정확도도 경쟁력 있어 파레토 최적"이라고 정리합니다. 작은 오픈소스 모델 비교(Array, 2026-06-30)에서는 지연 1.88–7.92배, 출력 토큰 8.44–11.76배였습니다.

### ② 컨텍스트 분절, 오류 증폭, 디버깅 난이도

Google Research 실험에서 서로 대화하지 않는 독립형은 오류 증폭이 최대 <strong>17.2배</strong>, 오케스트레이터가 검증하는 중앙형은 4.4배였습니다. 순차 의존이 강한 PlanCraft에서는 모든 변형이 단일보다 <strong>39%에서 70%</strong> 낮았고, 전체 평균도 −3.5%(95% 신뢰구간 −18.6%에서 +25.7%)로 "어디에나 이득"이라는 가정과 거리가 멉니다. 같은 연구진의 Nature Machine Intelligence 논문(2026-07-24, 260개 구성)은 "능력 포화 임계값"을 제시합니다. 단일 기준선이 이미 높으면 에이전트를 더 붙여도 오르기 어렵고, 이 임계값이 SWE-bench Verified와 Terminal-Bench 검증 구성의 94%에서 맞았습니다.

디버깅과 평가는 그 자체로 비용입니다. 같은 질문에도 경로가 매번 달라 한 번 돌린 점수로는 판단할 수 없고, 여러 번 돌린 분포와 추적 로그, 에이전트별 토큰 귀속을 함께 봐야 합니다. 실패율과 14개 실패 모드는 [앞선 글](https://jw0201.github.io/on-tech-blog/posts/2026-12-18-multi-agent-orchestration-supervisor-handoff-isolation/)에 정리해 두었습니다.

## 3. 장단점을 한눈에 비교하면?

| 구분 | 장점으로 작동할 때 | 단점으로 돌아설 때 | 공개 근거·수치 |
| --- | --- | --- | --- |
| 전문화 | 역할마다 도구·출력 계약이 좁아져 선택 오류 감소 | 이름만 나누면 같은 실수 반복 | 도구 16개 이상에서 조정 비용 급증(Google Research) |
| 컨텍스트 격리 | 긴 조사·검색을 워커가 처리하고 요약만 반환 | 받는 쪽이 맥락을 몰라 결정이 어긋남(분절) | 순차 의존 과제에서 −39%에서 −70% |
| 병렬화 | 독립 갈래를 동시에 돌려 조사 시간 단축 | 느린 워커가 전체를 막고 호출·토큰이 곱해짐 | 금융 추론 +80.9%, 전체 평균 −3.5% |
| 권한 분리 | 읽기 전용 조사와 쓰기·승인을 나눠 사고 범위 축소 | 권한 없이 호출만 오가면 책임 없이 지연만 증가 | 독립형 오류 증폭 17.2배, 중앙형 4.4배 |
| 토큰 비용 | 과제 가치가 크고 성공률 이득이 확인될 때 | 작은 이득에 몇 배 비용, 상한 없으면 폭주 | 토큰 1.4–4.7배, 출력 토큰 8.44–11.76배 |
| 지연 | 병렬 구간이 길 때 체감 대기 감소 | 홉마다 호출이 붙고 합성이 끝나야 답이 나옴 | 지연 2.6–5.8배(최대 7.92배) |
| 디버깅·평가 | 단계별 추적 로그가 원인 분리를 도움 | 경로가 매번 달라 재현·평가가 어렵고 비용 귀속이 꼬임 | 에이전트 span 토큰 집계가 구현마다 다름(OTel #890) |

## 4. 언제 쪼개고, 언제 단일 에이전트로 남겨야 할까요?

<strong>독립 갈래가 둘 이상이고, 컨텍스트·도구가 과부하이며, 쓰기가 한곳에 머물 수 있고, 예산이 이득을 정당화할 때만 쪼갭니다.</strong> 하나라도 아니면 단일 에이전트가 "최신 기법"입니다.

| 기준 | 단일로 남긴다 | 멀티로 쪼갠다 | 어떻게 재나(정량/정성) |
| --- | --- | --- | --- |
| 병렬 독립 갈래 | 1개, 또는 앞 결과가 다음 입력 | 2개 이상, 서로 참고 없이 동시에 가능 | 동시 실행 가능한 잎의 수 |
| 직렬 의존 | 단계마다 앞 결과가 다음 입력 | 병렬 조사 뒤 한 곳에서 합성 | 최장 직렬 경로 단계 수 |
| 컨텍스트·도구 | 한 창에 들어오고 도구가 겹치지 않음 | 창을 넘거나 도구가 겹쳐 오선택이 반복됨 | 입력 토큰 추정, 도구 중복도 |
| 같은 결정 공유 | 스타일·정책·가정을 여러 작업이 공유 | 조사 사실만 모으고 마지막에 합성 | 쓰기 작업 여부(정성) |
| 권한 분리 | 모든 작업이 같은 권한으로 충분 | 읽기 전용과 쓰기·승인을 나눠야 함 | 권한 표, 되돌리기 어려운 행동 |
| 기준선 성공률 | 이미 높다(능력 포화 구간 근처) | 낮고 병렬 조사로 개선 폭이 보임 | 단일로 20–30건 평가 기록 |
| 단위 경제 | 과제 가치가 비용 배수보다 작다 | 예상 이득 × 과제 가치가 비용보다 크다 | 이득 × 과제 가치 대 4.7 × 단일 단가 |

정성 기준은 세 질문입니다. 최종 답을 누가 쓰는가, 합성 규칙이 있는가, 예산과 추적을 붙일 수 있는가.

## 5. Cognition은 왜 "멀티에이전트를 만들지 말라"고 했나요?

<strong>병렬 에이전트가 서로 보지 못한 채 내린 암묵적 결정이 충돌하면 합치는 비용이 병렬화 이득보다 커지기 때문입니다.</strong> 다만 2025년 글만 인용하면 오해가 생기니 2026년 4월 후속 글까지 함께 봐야 정확합니다.

### 2025년 6월: 원문의 두 원칙

Cognition의 Walden Yan은 "Don't Build Multi-Agents"(2025-06-12)에서 두 원칙을 세웁니다. ① "Share context, and share full agent traces, not just individual messages"(개별 메시지가 아니라 전체 트레이스를 공유하라) ② "Actions carry implicit decisions, and conflicting decisions carry bad results"(행동은 암묵적 결정을 담고, 충돌하는 결정은 나쁜 결과를 낳는다)입니다.

예시는 Flappy Bird 복제본입니다. "배경과 충돌 판정"과 "움직이는 새"로 나눴더니 한 워커는 마리오풍 배경을, 다른 워커는 다른 새를 만들었습니다. 실제 대화는 여러 턴이고 쪼개기까지 도구 호출이 끼어들어, 과제 전체를 브리프에 복사해도 부족하다고 저자는 말합니다. 그래서 "이 두 원칙을 어기는 아키텍처는 기본적으로 배제하라"고 씁니다. 대안은 단일 스레드 선형 에이전트와 긴 작업용 기록 압축 모델입니다.

### 2026년 4월: "Multi-Agents: What's Actually Working"

10개월 뒤 후속 글에서 저자는 실제로 작동하는 멀티에이전트를 운영하기 시작했다며, 다만 병렬 쓰기 무리에 대한 원래 관찰은 그대로라고 못 박습니다. 실전에 들어간 것은 좁은 부류입니다.

> "setups where multiple agents contribute intelligence to a task while writes stay single-threaded" — 여러 에이전트가 지능은 보태되 쓰기는 한 스레드에 머무는 구조.

맥락을 공유하지 않는 리뷰 에이전트는 PR당 평균 2건(약 58%가 로직 오류·보안 취약점 같은 중대 결함)의 버그를 잡았고, 비싼 프론티어 모델을 도구로 부르는 "스마트 프렌드" 패턴은 Claude와 GPT 조합으로 운영에서 이득을 냈습니다. 비구조적 스웜은 "대체로 distraction", 실용적 형태는 "map-reduce-and-manage"라고 정리합니다.

> "multi-agent systems work best today when writes stay single-threaded and the additional agents contribute intelligence rather than actions."

### 그래서 어떻게 받아들여야 하나

Cognition의 반론은 멀티에이전트 반대가 아니라 <strong>격리의 적용 범위 제한</strong>입니다. 병렬 조사·검토엔 깨끗한 컨텍스트를 주고, 쓰기와 스타일·정책 결정은 한 스레드에 둡니다. Anthropic의 병렬 조사 사례도 읽기 전용이라 이 범위와 겹칩니다. 갈리는 지점은 병렬 쓰기와, 협업인 척하는 도구 호출입니다.

## 6. 대표적인 안티패턴은 무엇인가요?

<strong>쪼갤 이유 없이 쪼개는 조기 분해, 같은 프롬프트 복사, 최종 답의 주인이 없는 왕복 호출이 가장 흔합니다.</strong> 증상이 보이면 모델보다 구조부터 의심하세요.

| 안티패턴 | 전형적인 증상 | 대신 할 것 |
| --- | --- | --- |
| ① 조기 분해 | 첫날부터 에이전트 5개, 순차 의존 과제에서 성능 하락 | 단일로 기준선을 먼저 측정하고 독립 갈래 2개 이상 확인 |
| ② 프롬프트 복사 | 역할 이름만 바꾸고 같은 시스템 프롬프트와 전체 이력을 복사 | 목표·범위·출력 형식·예산 네 요소의 브리프(앞선 글 4.1절) |
| ③ 책임 없는 왕복 호출 | A가 B에게 묻고 B가 A에게 되묻는 핑퐁, 최종 답을 아무도 쓰지 않음 | 최종 답 권한을 한 에이전트로, 목적지별·재방문 횟수 상한 |
| ④ 병렬 쓰기 | 두 워커가 같은 파일·같은 스타일 결정을 동시에 바꿈 | 쓰기는 단일 스레드, 병렬 워커는 읽기·제안만 |
| ⑤ 합성 없는 전달 | 요약이 요약을 타고 손실, 부모가 요약을 다시 해석 | 합성은 한 곳에서 원출처 인용과 함께, 중간 산출물은 스키마 검증 |
| ⑥ 상한 없는 위임·팬아웃 | 재귀 위임과 워커 수 폭주, 예산 소진 뒤에야 실패 | 턴·토큰·비용·깊이·동시성 상한을 코드로 강제, 초과 시 부분 결과 |

## 7. 비용과 실패를 막는 가드레일은 무엇인가요?

<strong>상한, 출력 계약, 관측성, 사람 게이트 네 가지를 먼저 붙이고 멀티에이전트를 엽니다.</strong> 프롬프트의 "3번까지만 반복해"는 가드레일이 아니고, 실제 차단은 코드가 해야 합니다.

- <strong>상한은 코드가 강제합니다.</strong> 실행 전체의 턴·토큰·비용, 깊이·동시 실행 수, 재시도를 정합니다. 상한에 닿으면 예외로 멈추되 "부분 결과 + 미해결 사유 + 쓴 비용"을 돌려줍니다. 프레임워크 기본값은 [앞선 글](https://jw0201.github.io/on-tech-blog/posts/2026-12-18-multi-agent-orchestration-supervisor-handoff-isolation/) 5.3절에 있습니다.
- <strong>출력 계약을 먼저 씁니다.</strong> 서브에이전트 결과는 스키마(필수 필드, 출처 URL, 모르면 "모름", 최대 길이)로 받고, 검증을 LLM 평가보다 먼저 통과시킵니다.
- <strong>토큰은 한 번만 셉니다.</strong> OpenTelemetry GenAI 의미 규약 #890(2026-12-22 병합)으로 에이전트 span의 <code>gen_ai.usage.*</code>는 "그 호출이 직접 낸 추론만" 합산하게 정리됐습니다. 트리 전체 합계를 보고하는 구현과 섞으면 span을 더할 때 두 번 세게 됩니다. 토큰은 추론 토큰 메트릭으로 집계하고 <code>gen_ai.agent.name</code>·<code>invoke_agent</code>/<code>invoke_workflow</code>로 귀속을 봅니다.
- <strong>실패 신호와 사람 게이트를 남깁니다.</strong> 중복 위임, 핑퐁, 스키마 미통과, 예산 초과를 이벤트로 기록하고, 결제·삭제·외부 발송처럼 되돌리기 어려운 쓰기는 승인 대기로 둡니다. 자식 권한은 부모보다 넓어질 수 없습니다.

## 8. Python으로 보는 의사결정·예산 가드

의사결정 트리와 예산 가드를 표준 라이브러리로 옮기면 아래와 같습니다. 값은 자기 과제로 측정해 넣으면 됩니다.

```python
from dataclasses import dataclass

@dataclass(frozen=True)
class TaskProfile:
    parallel_branches: int      # 동시에 풀 독립 갈래 수
    context_overflow: bool      # 창을 넘거나 도구가 겹쳐 헷갈림
    parallel_writes: bool       # 쓰기를 여러 워커가 나눠 해야 함
    baseline_success: float     # 단일 기준 성공률 (0–1)
    single_cost_usd: float      # 단일 실행 1회 비용
    expected_gain: float        # 기대 성공률 개선 폭 (0–1)
    value_per_success_usd: float

def choose_architecture(t: TaskProfile) -> str:
    if t.parallel_branches < 2:                 # 관문 1: 쪼갤 갈래가 없다
        return "single"
    if not t.context_overflow:                  # 관문 2: 컨텍스트 이득이 없다
        return "single"
    if t.parallel_writes:                       # 관문 3: 쓰기는 한 스레드로
        return "single-writer+reviewers"
    if t.baseline_success >= 0.80:              # 기준선이 높으면 포화 구간
        return "single"
    gain_usd = t.expected_gain * t.value_per_success_usd
    worst_cost = 4.7 * t.single_cost_usd        # 공개 연구 상한: 토큰 1.4–4.7배
    return "multi" if gain_usd > worst_cost else "single"

class BudgetExceeded(Exception):
    pass

@dataclass
class Budget:
    max_turns: int
    max_tokens: int
    max_usd: float
    turns: int = 0
    tokens: int = 0
    usd: float = 0.0

def charge(budget: Budget, tokens: int, usd: float) -> None:
    budget.turns += 1
    budget.tokens += tokens
    budget.usd += usd
    if (budget.turns > budget.max_turns or budget.tokens > budget.max_tokens
            or budget.usd > budget.max_usd):
        raise BudgetExceeded(f"turn={budget.turns}/{budget.max_turns} "
                             f"token={budget.tokens}/{budget.max_tokens} "
                             f"usd={budget.usd:.2f}/{budget.max_usd:.2f}")
```

포인트는 셋입니다. <strong><code>baseline_success >= 0.80</code></strong>은 능력 포화 임계값을 옮긴 예시값, <strong><code>worst_cost = 4.7 * t.single_cost_usd</code></strong>는 공개 연구 최악 배수와 비교하는 보수적 기준입니다. <strong><code>charge()</code></strong>는 상한 초과 시 예외를 던져 부분 결과와 사유를 내게 합니다. 상한을 올리는 대신 작업을 쪼개거나 사람에게 넘기세요.

### 다음 편 예고 — 4/4

**OpenAI와 Anthropic은 멀티에이전트를 어떻게 다르게 보나: 단일 극대화파와 병렬 오케스트레이션파의 차이**

## 자주 묻는 질문(FAQ)

### Q1. 에이전트를 많이 붙이면 항상 더 정확해지나요?

아닙니다. Google Research 실험에서 멀티에이전트의 전체 평균 이득은 −3.5%였고, 병렬화 가능한 금융 추론(+80.9%)과 순차 의존이 강한 PlanCraft(−39%에서 −70%)가 정반대로 갈렸습니다. 갈래가 독립적인지가 핵심입니다.

### Q2. 토큰 예산 상한은 얼마로 잡아야 하나요?

단일 에이전트 비용을 먼저 재고, 공개 연구의 상한 배수(토큰 4.7배, 지연 5.8배)를 보수적 천장으로 두세요. 실행 전체 상한과 워커별 상한을 따로 두고, 상한에 닿으면 부분 결과와 사유를 남기게 합니다.

### Q3. Cognition 말대로면 멀티에이전트는 쓰지 말라는 건가요?

아닙니다. 2025년 글은 병렬 쓰기 무리에 대한 경고였고, 2026년 후속 글에서 Cognition는 쓰기는 한 스레드로 두고 조사·검토 지능을 나누는 패턴을 직접 운영한다고 밝혔습니다. 읽기 전용 서브에이전트와 클린 컨텍스트 리뷰어는 그가 권하는 범위 안입니다.

### Q4. 처음 쪼갤 때 무엇부터 떼어 내나요?

읽기 전용 조사·검색 서브에이전트가 가장 안전합니다. 되돌리기 쉽고 컨텍스트 절약 효과가 바로 보입니다. 그다음 별도 컨텍스트의 리뷰어, 마지막에 병렬 조사 워커 순서가 무난합니다.

## 정리

멀티에이전트는 "더 좋은 아키텍처"가 아니라 특정 조건에서만 이득을 내는 비싼 도구입니다. 갈래가 둘 이상인가, 컨텍스트가 넘치는가, 쓰기가 한곳인가, 예산이 받쳐 주는가. 넷 다 통과하면 그때 쪼개고, 상한과 관측성부터 붙이세요.

### 참고한 자료

- 기준일 2026-12-24. 아래 원문을 직접 확인했습니다.
- Google Research: Towards a science of scaling agent systems (2026-01-28) https://research.google/blog/towards-a-science-of-scaling-agent-systems-when-and-why-agent-systems-work/ · arXiv 2512.08296 https://arxiv.org/abs/2512.08296 · Kim et al., Nature Machine Intelligence 8, 1157–1172 (2026-07-24) https://www.nature.com/articles/s42256-026-01268-y
- Nandi: Agent Architecture Cost–Success Trade-offs (2026-11-07, 프리프린트) https://arxiv.org/abs/2611.12953
- Vallverdú & Xu: Do multi-agent LLMs improve causal identification? (Array, 2026-06-30) https://doi.org/10.1016/j.array.2026.101010
- Cognition: Don't Build Multi-Agents (Walden Yan, 2025-06-12) https://cognition.ai/blog/dont-build-multi-agents · Multi-Agents: What's Actually Working (2026-04-22) https://cognition.com/blog/multi-agents-working
- OpenTelemetry GenAI 의미 규약: agent spans https://github.com/open-telemetry/semantic-conventions-genai/blob/main/docs/gen-ai/invoke-agent.md · PR #890 (2026-12-22) https://github.com/open-telemetry/semantic-conventions-genai/pull/890
