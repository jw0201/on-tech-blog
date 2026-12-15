---
title: "LLM 파인튜닝, 무엇을 언제 학습시킬 것인가: 선택 기준부터 QLoRA·DPO·서빙까지"
description: "프롬프트·RAG·파인튜닝을 가르는 기준, Full FT와 LoRA/QLoRA의 메모리 회계, SFT 데이터 큐레이션과 합성 데이터 함정, TRL 1.x·PEFT 기준의 실제 코드, 그리고 loss 대신 태스크 계약으로 검증하고 vLLM으로 어댑터를 서빙하는 절차를 정리합니다."
pubDate: 2026-12-15
tags: ["Fine-tuning", "LoRA", "QLoRA", "DPO", "TRL", "PEFT"]
series: "llm-post-training"
draft: false
---

파인튜닝을 검토하는 상황은 대개 비슷합니다. 프롬프트를 몇 번 고쳐 봤고, RAG도 붙여 봤는데, 모델이 **원하는 형식으로 말하지 않거나**, **도구를 엉뚱한 순서로 호출하거나**, **큰 모델의 토큰 비용이 감당이 안 되는** 지점에 도달했을 때입니다. 여기서 "파인튜닝하자"가 나오는데, 문제는 그다음부터입니다. 무엇을, 어떤 방식으로, 얼마나 학습시키고, 무엇을 근거로 "됐다"고 판단할 것인가.

이 글은 그 순서를 정리합니다. 앞부분은 판단 기준이고, 중반부터는 `trl`·`peft`·`bitsandbytes`를 쓴 실제 코드와 2026년 12월 기준 라이브러리 상태, 마지막은 평가와 서빙입니다. 코드는 TRL 1.20.0, PEFT 0.22.x, Transformers v5 기준으로 지금 그대로 실행되는 형태입니다.

## 파인튜닝은 마지막 수단이 아니라 특정 문제의 정답입니다

흔한 두 가지 실수가 있습니다. 하나는 **모든 문제를 파인튜닝으로 풀려는 것**, 다른 하나는 **파인튜닝을 무조건 최후의 수단으로 미루는 것**입니다. 둘 다 비용이 큽니다.

파인튜닝이 잘못된 선택인 경우는 대체로 명확합니다. **사실 지식이 자주 바뀌고, 출처를 대야 하고, 사용자별 권한에 따라 답이 달라져야 한다면** 가중치에 지식을 넣는 것은 답이 아닙니다. 학습한 지식은 지우기 어렵고, 갱신하려면 다시 학습해야 하며, 답변에 출처를 붙일 방법도 없습니다. 이 경우 RAG가 맞습니다.

반대로 파인튜닝이 사실상 유일한 답인 경우도 분명합니다. 모델이 **지식이 없어서가 아니라 습관이 달라서** 틀릴 때입니다. 출력 포맷, 도구 호출 순서와 인자 구성, 도메인 특유의 어조, 거절해야 하는 요청의 경계, 그리고 "답을 모르면 모른다고 말하고 도구를 부르지 않는다" 같은 규율은 프롬프트로 잡으면 토큰을 계속 쓰면서도 확률적으로만 지켜집니다. 이걸 작은 모델에 옮겨 심으면 지연과 비용이 같이 줄어듭니다.

## 무엇을 학습시킬 것인가: 프롬프트 / RAG / SFT / 선호 정렬

| 하려는 일 | 먼저 시도할 것 | 파인튜닝이 맞는 경우 | 이유 |
| --- | --- | --- | --- |
| 최신 정책·문서 사실을 답하게 | RAG, 검색 도구 호출 | 거의 없음 | 지식은 갱신·삭제·출처 표기가 필요합니다. 가중치는 셋 다 어렵습니다 |
| 사내 용어와 문서 구조 이해 | RAG + 검색 인덱스 설계 | 검색이 불가능한 입력(로그, 코드, 장비 출력)을 해석할 때 | 도메인 어휘가 토크나이저·표현 수준에서 어긋나면 검색도 같이 흔들립니다 |
| JSON 스키마를 정확히 지키게 | 구조화 출력(문법 제약 디코딩) | 스키마만으로 표현되지 않는 판단(어느 필드를 채울지, 어떤 도구를 고를지)이 섞여 있을 때 | 포맷만 문제라면 학습 없이 디코딩 제약으로 끝납니다 |
| 도구 호출 패턴(순서·인자·중단 조건) | 프롬프트 + few-shot | 반복 실패가 남을 때 | 이건 지식이 아니라 정책이라 SFT가 잘 먹습니다 |
| 도메인 어조·말투·거절 경계 | 시스템 프롬프트 | 프롬프트가 길어지고 비용·지연이 문제일 때 | 매 요청 토큰을 쓰지 않게 됩니다 |
| 큰 모델 품질을 작은 모델로 | 증류(작은 모델 SFT) | 거의 항상 여기로 수렴 | 지연·비용이 목적이면 파인튜닝이 곧 최적화입니다 |
| 두 답 중 선호하는 쪽으로 성향 조정 | SFT로 먼저 맞춘 뒤 DPO/ORPO | SFT만으로 톤·형식이 안 잡힐 때 | 선호 정렬은 "무엇이 틀렸는지"보다 "어느 쪽이 나은지"를 학습합니다 |

표를 한 줄로 줄이면 이렇습니다. **지식은 검색으로, 형식은 디코딩 제약으로, 습관은 학습으로.** 세 가지를 한 번에 파인튜닝으로 해결하려는 계획은 대개 데이터 품질에서 무너집니다.

## 파인튜닝이 실제로 값을 하는 세 경우

**1) 출력 계약을 지키게 만들 때.** 에이전트가 매 스텝 `{"tool": "...", "args": {...}}`를 내야 하고, 인자 타입이 틀리면 실행 계층에서 예외가 납니다. 큰 모델에 긴 지시를 넣어 확률 95%로 맞추는 것보다, 작은 모델이 99%로 맞추는 편이 운영이 편합니다. 실패 1건이 사용자에게 보이는 워크플로에서는 이 차이가 큽니다.

**2) 도구 호출 정책을 학습시킬 때.** "검색 결과가 비면 재검색하지 말고 사용자에게 조건을 묻는다", "쓰기 도구는 승인 플래그가 있을 때만 부른다" 같은 규칙은 프롬프트로도 되지만, 대화가 길어지면 지시가 희석됩니다. 학습 데이터에 이 경계 사례를 넣으면 짧은 프롬프트로도 유지됩니다.

**3) 지연·비용을 줄일 때.** 이게 가장 계산이 명확합니다. 30B 모델에 2,000토큰 시스템 프롬프트를 넣어 호출하던 경로를, 8B 모델에 300토큰 프롬프트로 바꾸면 **요청당 토큰과 GPU 시간이 함께 줄어듭니다**. 모델 크기 4배, 프롬프트 6배 차이면 대략 한 자릿수 비용 차이입니다. 단, 이 계산은 **파인튜닝된 작은 모델이 태스크 정확도를 유지한다는 전제**에서만 성립하므로, 평가 세트 없이는 시작할 수 없습니다.

## 먼저 지식이 아니라 행동을 학습시킵니다

파인튜닝 프로젝트가 실패하는 가장 흔한 이유는 기술이 아니라 목표 설정입니다. "우리 도메인 지식을 학습시킨다"는 목표를 세우면, 데이터는 문서 요약문이 되고, 모델은 요약문을 그럴듯하게 재생하는 법을 배웁니다. 이때 생기는 문제는 세 가지입니다.

- **갱신 불가**: 정책이 바뀌면 다시 학습해야 합니다. RAG는 인덱스 한 줄 바꾸면 끝납니다.
- **출처 없음**: 규제·감사 대응이 필요한 도메인에서는 인용할 수 없는 답이 위험합니다.
- **환각의 이동**: 모르는 것을 모른다고 하던 모델이, 학습한 문서의 문체로 그럴듯하게 지어내기 시작합니다.

그래서 실무 순서는 이렇게 잡는 편이 안전합니다. **RAG로 지식을 붙이고 → 남는 실패를 유형별로 분류하고 → 그중 "행동"에 해당하는 것만 SFT 데이터로 만듭니다.** 이때 학습 데이터의 입력에는 실제 RAG 컨텍스트를 그대로 넣습니다. 추론 시점과 학습 시점의 프롬프트 모양이 다르면, 모델은 배운 형식과 다른 입력을 받게 됩니다.

## Full Fine-Tuning과 PEFT의 메모리 회계

방식을 고르는 기준은 대개 "GPU가 있는가"로 끝나지만, 실제로는 **무엇이 메모리를 먹는지**를 알아야 판단이 됩니다. 7B 모델을 bf16 혼합 정밀도로 전체 학습할 때의 대략적인 회계입니다.

| 항목 | Full Fine-Tuning | LoRA (bf16) | QLoRA (4bit) |
| --- | --- | --- | --- |
| 가중치 | 14GB (bf16) + 28GB (fp32 master) | 14GB (동결) | 약 3.5GB (NF4) |
| 그래디언트 | 14GB 이상 | 어댑터만 | 어댑터만 |
| 옵티마이저 상태 | AdamW m/v fp32 약 56GB | 어댑터만 | 어댑터만 |
| 학습 파라미터 | 70억 개 전체 | 수천만 개(1% 미만) | 수천만 개 |
| 대략 필요 메모리 | 110GB 이상 + 활성값 | 20GB대 + 활성값 | 8~16GB + 활성값 |
| 산출물 크기 | 모델 전체(수십 GB) | 어댑터 100MB 안팎 | 어댑터 100MB 안팎 |

핵심은 **옵티마이저 상태**입니다. full fine-tuning은 파라미터당 대략 16바이트(가중치·그래디언트·모멘트)를 요구한다고 보면 되고, 이건 배치를 1로 줄여도 줄지 않습니다. LoRA는 학습 대상이 어댑터뿐이라 이 항목이 거의 사라지고, QLoRA는 여기에 더해 동결된 가중치까지 4비트로 눌러 담습니다.

**QLoRA의 구성 요소**는 세 가지로 기억하면 됩니다. 가중치를 **NF4**(정규분포 가중치에 정보이론적으로 맞춘 4비트 형식)로 저장하고, 양자화 상수를 한 번 더 양자화하는 **이중 양자화**로 파라미터당 약 0.37비트를 더 줄이며, 옵티마이저 상태가 몰릴 때 CPU로 넘기는 **paged optimizer**를 씁니다. QLoRA 논문은 이 조합으로 65B 모델을 48GB GPU 한 장에서 학습했다고 보고합니다. 실무 감각으로는 **24GB 한 장에 7–8B 모델을 r=16–32로 학습하는 구성**이 현실적인 상한선입니다. 그 이상은 활성값과 시퀀스 길이가 먼저 걸립니다.

한 가지 주의할 점. **QLoRA와 full fine-tuning은 같은 것이 아닙니다.** 4비트로 눌린 가중치 위에서 학습하므로, 원본 정밀도 학습 대비 품질 손실이 있을 수 있고, 어댑터를 4비트 가중치에 그대로 병합하지도 않습니다(병합은 아래 서빙 절에서 다룹니다). 데이터가 크고 품질이 중요한 continued pretraining이라면 A100/H100에서 bf16 LoRA나 full FT를 보는 편이 낫습니다.

## LoRA 설정: rank, alpha, target_modules

LoRA는 가중치 갱신 `ΔW`를 `B·A` 두 개의 작은 행렬로 분해하고, 스케일 `α/r`을 곱합니다. 설정값 중 실제로 결과를 바꾸는 것은 세 개입니다.

| 설정 | 시작값 | 올릴 때 | 주의 |
| --- | --- | --- | --- |
| `r` (rank) | 16 | 출력 형식·도구 정책처럼 복잡한 행동을 학습할 때 32~64 | 용량이 데이터보다 작으면 손실이 어느 지점에서 더 내려가지 않습니다 |
| `lora_alpha` | `2r` (r=16이면 32) | 비율을 유지한 채 함께 올리기 | 실효 스케일은 `alpha/r`입니다. alpha만 올리면 학습률을 올린 것과 같습니다 |
| `target_modules` | `"all-linear"` | — | attention만 지정하면 같은 파라미터 수를 맞춰도 성능이 떨어집니다 |
| `lora_dropout` | 0.05 | 과적합 시 0.1 | 0으로 두는 구성도 흔합니다 |
| `bias` | `"none"` | — | `"all"`은 이득 대비 관리 비용이 큽니다 |

`target_modules`는 논쟁이 있는 지점이라 근거를 붙입니다. QLoRA 논문은 모든 linear 레이어에 어댑터를 붙였고, PEFT 문서도 QLoRA 구성에서 `"all-linear"`를 권합니다. 2025년 Thinking Machines의 실험 글 *LoRA Without Regret*(Schulman et al., 2025-09)은 이걸 더 분명하게 정리합니다.

- 소규모~중규모 instruction·reasoning 데이터셋에서는 **LoRA가 full fine-tuning과 같은 표본 효율과 최종 성능**을 냅니다.
- 데이터가 어댑터 용량을 넘으면 full FT보다 나빠집니다. 손실이 바닥에서 멈추는 게 아니라, 데이터 대비 용량 비율에 따라 학습 효율이 떨어지는 형태입니다.
- **attention에만 붙인 LoRA는, 같은 파라미터 수가 되도록 rank를 올려도 성능이 낮습니다.** MLP·MoE 레이어까지 붙여야 합니다.
- LoRA는 큰 배치 크기에 full FT보다 민감합니다. 이 패널티는 rank를 올려도 사라지지 않습니다.
- 강화학습에서는 작은 rank로도 full FT와 동등했습니다.

이 내용을 실무 규칙으로 옮기면 이렇습니다. **`target_modules="all-linear"`, `r=16`에서 시작하고, 데이터가 수만 건 규모이거나 형식이 복잡하면 `r=32~64`로 올린 뒤 홀드아웃으로 비교합니다. 배치를 키우고 싶다면 학습률을 다시 스윕합니다.**

## 데이터가 성능의 대부분입니다: SFT 데이터셋 큐레이션

코드보다 데이터가 어렵습니다. TRL 1.x의 SFTTrainer가 받는 형식은 네 가지(텍스트, 대화형 `messages`, `prompt`+`completion`, 위 둘의 조합)이고, 실무에서는 <strong>대화형 <code>messages</code> 형식</strong>이 기본입니다. ChatML 계열 JSONL 한 줄은 이렇게 생깁니다.

```json
{"messages": [
  {"role": "system", "content": "너는 사내 로그 분석 에이전트다. 도구는 search_logs, get_host_info 두 개만 쓴다."},
  {"role": "user", "content": "어제 10시쯤 web-03에서 5xx가 늘었어. 원인 봐줘."},
  {"role": "assistant", "content": null, "tool_calls": [
    {"type": "function", "function": {"name": "search_logs", "arguments": "{\"host\":\"web-03\",\"from\":\"2026-12-14T10:00:00+09:00\",\"to\":\"2026-12-14T11:00:00+09:00\",\"level\":\"error\"}"}}
  ]},
  {"role": "tool", "content": "{\"count\": 412, \"top\": \"upstream timeout to api-gw\"}"},
  {"role": "assistant", "content": "api-gw 업스트림 타임아웃이 원인입니다. web-03 자체 오류가 아니라 호출 대상 지연입니다."}
]}
```

데이터를 만들 때 실제로 성능을 가르는 것은 다음 네 가지입니다.

**첫째, 성공 사례만 넣지 않습니다.** 로그에서 성공한 트레이스를 그대로 쓰면 모델은 "항상 도구를 부르는" 쪽으로 기웁니다. **도구를 부르면 안 되는 요청**(이미 답이 컨텍스트에 있는 질문, 권한이 없는 요청, 애매해서 되물어야 하는 요청)을 같은 비중으로 넣어야 경계가 생깁니다. 실패한 트레이스를 교정한 버전도 좋은 데이터입니다. 사람이 고친 최종 답변과, 왜 그렇게 고쳤는지가 남아 있으면 그게 곧 선호 데이터입니다.

**둘째, 시스템 프롬프트를 하나로 고정하지 않습니다.** 모든 샘플에 같은 system 메시지를 넣으면 모델은 그 문장에 과적합합니다. 운영에서 시스템 프롬프트를 조금 바꾸는 순간 성능이 떨어집니다. 2~3개의 변형을 섞거나, 시스템 프롬프트를 짧게/길게 바꿔가며 넣는 편이 안전합니다.

**셋째, 합성 데이터는 생성보다 검증이 중요합니다.** teacher 모델로 대량 생성하는 방식은 빠르지만, 검증 없이 넣으면 세 가지가 섞여 들어옵니다. **포맷 편향**(모든 답이 같은 문장으로 시작), **오염**(평가 세트의 질문·정답이 학습 데이터에 포함), **자기 오류의 증폭**(teacher가 틀린 것을 student가 더 자신 있게 배웁니다). 최소한 이 필터는 코드로 겁니다. 스키마 검증, 도구 호출의 실제 실행 가능성(모의 서버에 던져 보기), 정답 케이스의 결정론적 검증, 그리고 학습/평가 세트 간 n-gram·임베딩 중복 제거입니다.

**넷째, 크기보다 반복이 문제입니다.** 태스크가 좁으면 1,000건 안팎에서 시작해 홀드아웃 손실을 보며 늘리는 편이 낫습니다. epoch를 3 이상 돌리면 좁은 데이터에서는 급격히 외워 버립니다. 시작값은 **1~2 epoch, `learning_rate=1e-4`**(LoRA는 새 파라미터만 배우므로 full FT보다 높게 잡습니다), eval 손실이 오르기 전 체크포인트를 채택하는 것입니다.

## 코드 1: QLoRA로 SFT (TRL 1.x)

먼저 버전 이야기입니다. TRL은 **2026-03-31에 v1.0**, 현재 **v1.20.0(2026-12-09)** 입니다. v1에서 안정(stable) 표면은 SFT·DPO·보상 모델·RLOO·GRPO이고, ORPO·CPO·BCO 같은 방법은 `trl.experimental`로 옮겨졌습니다. 그리고 Transformers가 v5로 올라가면서 `torch_dtype`이 `dtype`으로 바뀌었습니다. 예전 블로그의 코드를 그대로 붙이면 이 두 곳에서 먼저 걸립니다.

```python
import torch
from datasets import load_dataset
from peft import LoraConfig
from transformers import BitsAndBytesConfig
from trl import SFTConfig, SFTTrainer

BASE = "Qwen/Qwen3-8B"

# 1) 4bit 적재: NF4 + 이중 양자화 + bf16 연산
bnb = BitsAndBytesConfig(
    load_in_4bit=True,
    bnb_4bit_quant_type="nf4",
    bnb_4bit_use_double_quant=True,
    bnb_4bit_compute_dtype=torch.bfloat16,
)

# 2) 어댑터: all-linear, alpha=2r
lora = LoraConfig(
    r=32,
    lora_alpha=64,
    lora_dropout=0.05,
    target_modules="all-linear",
    bias="none",
    task_type="CAUSAL_LM",
)

args = SFTConfig(
    output_dir="out/qwen3-8b-logagent-sft",
    model_init_kwargs={"dtype": torch.bfloat16},   # v5: torch_dtype 아님
    max_length=4096,
    packing=False,
    assistant_only_loss=True,     # assistant 응답 토큰에만 손실
    per_device_train_batch_size=2,
    gradient_accumulation_steps=8,
    learning_rate=1e-4,
    num_train_epochs=2,
    lr_scheduler_type="cosine",
    warmup_steps=20,
    bf16=True,
    gradient_checkpointing=True,
    logging_steps=10,
    eval_strategy="steps",
    eval_steps=100,
    save_strategy="steps",
    save_steps=100,
    save_total_limit=3,
    report_to="none",
)

trainer = SFTTrainer(
    model=BASE,                                  # 문자열로 넘기면 내부에서 from_pretrained
    args=args,
    train_dataset=load_dataset("json", data_files="train.jsonl", split="train"),
    eval_dataset=load_dataset("json", data_files="dev.jsonl", split="train"),
    quantization_config=bnb,                     # peft_config와 함께 주면 QLoRA
    peft_config=lora,
)
trainer.train()
trainer.save_model("adapter/qwen3-8b-logagent-v1")   # 어댑터만 저장됩니다
```

몇 가지는 설명이 필요합니다.

- <strong><code>assistant_only_loss=True</code></strong>는 대화형 데이터에서 assistant 응답에만 손실을 겁니다. user·system·tool 메시지를 외우지 않게 하는 가장 간단한 방법이지만, **채팅 템플릿에 `{% generation %}` 구간이 정의되어 있어야** 합니다. Qwen 계열은 TRL이 알아서 패치하지만, 다른 모델은 템플릿을 먼저 확인해야 합니다. 확인하지 않고 켜면 조용히 전체 시퀀스 손실로 돌아가거나 템플릿 오류가 납니다.
- <strong><code>packing</code></strong>은 짧은 샘플을 이어 붙여 처리량을 올립니다. 다만 대화형 + `assistant_only_loss` 조합에서는 경계 처리를 직접 확인하는 편이 좋습니다. 처음에는 `False`로 두고, 처리량이 병목일 때 켜서 품질이 유지되는지 비교하십시오.
- <strong><code>max_length</code></strong>는 TRL v1에서 `max_seq_length`가 아니라 `max_length`입니다(기본 1024). 도구 호출 트레이스는 길어서 4096 이상이 필요한 경우가 많고, 이 값이 곧 메모리입니다.
- **저장 단위는 어댑터**입니다. `save_model`로 나온 디렉터리에는 `adapter_config.json`과 수십~100MB의 가중치만 들어갑니다. 베이스 모델 경로가 그 안에 기록되므로, 서빙할 때 베이스와 어댑터를 짝으로 관리해야 합니다.

## 코드 2: DPO로 선호 정렬

SFT는 "정답을 따라 하기"를 가르칩니다. DPO는 "두 답 중 어느 쪽이 나은지"를 가르칩니다. 형식은 거의 맞는데 **톤이 어긋나거나, 불필요하게 길거나, 위험한 요청을 정중히 거절하지 못하는** 문제는 SFT 데이터를 더 넣는 것보다 선호 쌍으로 잡는 편이 효율적입니다.

선호 데이터는 `prompt` / `chosen` / `rejected` 세 필드입니다.

```json
{"prompt": [{"role": "user", "content": "web-03 5xx 원인 봐줘"}],
 "chosen": [{"role": "assistant", "content": "api-gw 업스트림 타임아웃입니다. web-03 자체 오류가 아닙니다. (로그 412건, 최다 메시지: upstream timeout)"}],
 "rejected": [{"role": "assistant", "content": "여러 가지 원인이 있을 수 있습니다. 서버 상태, 네트워크, 애플리케이션 코드, DNS, 방화벽, 디스크, 메모리 등을 확인해 보시기 바랍니다."}]}
```

```python
import torch
from datasets import load_dataset
from peft import AutoPeftModelForCausalLM, LoraConfig
from trl import DPOConfig, DPOTrainer

# SFT 어댑터를 이어받아 학습 가능한 PeftModel로 적재
model = AutoPeftModelForCausalLM.from_pretrained(
    "adapter/qwen3-8b-logagent-v1",
    is_trainable=True,
)

dpo_args = DPOConfig(
    output_dir="out/qwen3-8b-logagent-dpo",
    beta=0.1,
    loss_type=["sigmoid"],
    max_length=4096,
    per_device_train_batch_size=2,
    gradient_accumulation_steps=8,
    learning_rate=5e-6,          # DPO는 SFT보다 낮게
    num_train_epochs=1,
    bf16=True,
    gradient_checkpointing=True,
    report_to="none",
)

trainer = DPOTrainer(
    model=model,
    args=dpo_args,
    train_dataset=load_dataset("json", data_files="pref.jsonl", split="train"),
    peft_config=LoraConfig(target_modules="all-linear", r=16, lora_alpha=32, task_type="CAUSAL_LM"),
)
trainer.train()
trainer.save_model("adapter/qwen3-8b-logagent-dpo-v1")
```

DPO에서 사람들이 가장 많이 헷갈리는 부분이 **참조 정책(reference policy)** 입니다. 정리하면 이렇습니다(TRL 1.x 구현 기준).

- **새 어댑터(`peft_config`)를 얹으면** 참조는 어댑터를 끈 상태, 즉 베이스 모델입니다. LoRA의 `B`가 0으로 초기화되어 학습 시작 시점의 어댑터는 항등이므로, 이는 "학습 시작 시점 정책"과 정확히 같습니다. 참조 모델을 따로 GPU에 올리지 않습니다.
- **이미 학습된 어댑터를 넘기면**(위 코드처럼) TRL은 그 어댑터의 복사본을 `ref`라는 이름으로 하나 더 만들어 참조로 씁니다. 즉 SFT 결과물이 기준이 됩니다. PEFT 0.20.0 미만에서 `target_parameters`를 쓰는 LoRA라면 이 경로가 막혀 베이스 모델이 참조가 되고 경고가 뜹니다.
- **`sync_ref_model=True`는 PEFT에서 지원되지 않습니다.** 별도 참조 인스턴스가 없기 때문입니다. 참조를 주기적으로 SFT 모델 쪽으로 당기고 싶다면 full fine-tuning으로 가야 합니다.
- 참조 모델을 메모리에서 아예 빼고 싶으면 **`precompute_ref_log_probs=True`** 로 학습 전에 참조 로그확률을 미리 계산해 두는 방법이 있습니다(IterableDataset과는 함께 쓸 수 없습니다).

그리고 DPO에서 자주 나오는 함정 두 개. **길이 편향**: 원래 DPO 손실은 시퀀스 로그확률을 합으로 쓰기 때문에 긴 답을 싫어하는 경향이 있습니다. 길이를 정규화한 변형이 `loss_type="sigmoid_norm"`(SimPO)입니다. **`rewards/accuracies`는 품질 지표가 아닙니다**: 그건 학습이 선호를 얼마나 분리했는지를 보는 신호일 뿐, 실제 답이 좋아졌는지는 홀드아웃 태스크로 따로 재야 합니다.

**ORPO**는 참조 모델 없이 SFT 손실에 odds ratio 항을 붙여 선호 정렬을 한 번에 끝내는 방법입니다(홍지우 등, 2024). 데이터가 선호 쌍 형태로 이미 있고 SFT 단계를 따로 두기 싫을 때 매력적이지만, TRL v1에서는 안정 표면이 아니라 실험 표면에 있습니다.

```python
from trl.experimental.orpo import ORPOConfig, ORPOTrainer   # trl 최상위 아님
```

실험 표면은 시맨틱 버저닝 보장이 없으므로, 운영 파이프라인에 넣을 때는 버전을 고정하고 업그레이드 시 테스트를 다시 돌리는 편이 안전합니다.

## 평가: loss가 아니라 태스크 계약으로 검증합니다

학습 손실은 "데이터를 외웠는가"를 알려 줍니다. 우리가 알고 싶은 것은 "운영에서 덜 틀리는가"입니다. 둘은 자주 어긋납니다. 손실이 내려가는데 파싱 실패율이 올라가는 일은 흔합니다.

평가 세트는 최소 세 층으로 만듭니다.

| 층 | 무엇을 재는가 | 예시 지표 | 게이트 예시 |
| --- | --- | --- | --- |
| 태스크 정확도 | 목표 행동을 하는가 | 도구 선택 정확도, 인자 exact match, 정답 포함률 | 기존 대비 -2%p 이내 |
| 출력 계약 | 기계가 읽을 수 있는가 | JSON 스키마 유효율, 파싱 성공률, 필수 필드 누락률 | 파싱 성공률 ≥ 99.5% |
| 회귀 | 원래 하던 것을 잃지 않았는가 | 일반 지시 수행(IFEval 계열), 자체 QA 세트, 거절 케이스 | 회귀 세트 -3%p 이내 |

**데이터 분할은 시간 기준으로** 하십시오. 무작위 분할은 같은 대화의 앞뒤 턴이 학습과 평가에 나뉘어 들어가 성능을 부풀립니다. 최근 2주 로그를 통째로 평가로 떼어 두는 방식이 운영 현실에 가깝습니다. 그리고 학습 데이터와 평가 데이터 사이의 중복을 반드시 제거합니다. 합성 데이터를 쓸 때는 특히요.

구조화 출력은 코드로 검증합니다. 태스크별 사람 채점은 표본만 돌립니다.

```python
import json
from jsonschema import ValidationError, validate

SCHEMA = {
    "type": "object",
    "required": ["tool", "args"],
    "properties": {
        "tool": {"enum": ["search_logs", "get_host_info", "answer"]},
        "args": {"type": "object"},
    },
    "additionalProperties": False,
}

def parse_rate(outputs: list[str]) -> float:
    ok = 0
    for text in outputs:
        try:
            validate(json.loads(text), SCHEMA)
            ok += 1
        except (json.JSONDecodeError, ValidationError):
            pass
    return ok / len(outputs)
```

이 지표를 CI 게이트로 걸어 두면, 다음 어댑터를 학습했을 때 **파싱률이 99.5% 아래로 떨어지는 체크포인트는 배포 후보에서 자동으로 빠집니다.** LLM judge를 쓴다면 judge도 하나의 측정기로 취급하십시오. 같은 프롬프트·같은 모델·같은 샘플로 고정하고, judge 점수가 사람 표본과 어긋나는지 주기적으로 확인해야 합니다. judge가 좋아졌다는 말은 judge가 좋아졌다는 뜻일 수 있습니다.

## 배포: 어댑터로 서빙할 것인가, 병합할 것인가

마지막 결정입니다. 두 방식의 차이는 **메모리 × 유연성**입니다.

**어댑터 서빙**(vLLM 기준)은 베이스 모델 하나를 올리고 어댑터를 이름으로 골라 씁니다. 여러 태스크·여러 고객용 어댑터를 한 서버에서 돌릴 때 유리합니다.

```bash
vllm serve Qwen/Qwen3-8B \
  --enable-lora \
  --lora-modules logagent=adapter/qwen3-8b-logagent-dpo-v1 \
  --max-lora-rank 32 \
  --max-loras 4 \
  --max-cpu-loras 8
```

```bash
curl http://localhost:8000/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model": "logagent",
       "messages": [{"role": "user", "content": "web-03 5xx 원인 봐줘"}]}'
```

주의할 기본값이 있습니다. **`--max-loras`의 기본값은 1**이라, 그대로 두면 배치에 어댑터가 하나만 들어갑니다. 동시에 몇 개의 어댑터가 요청을 처리할지 세고 그만큼 올려야 합니다. 나머지 어댑터는 `--max-cpu-loras`로 CPU에 두고 필요할 때 올립니다. **`--max-lora-rank`는 실제로 학습한 최대 rank로 맞추십시오**(기본 16). 32로 학습했는데 256을 잡으면 메모리를 낭비하고 성능이 떨어질 수 있습니다. 등록한 어댑터는 `/v1/models`에 베이스 모델과 함께 나오고, 요청의 `model` 필드로 선택합니다.

런타임에 어댑터를 추가·교체하는 기능(`VLLM_ALLOW_RUNTIME_LORA_UPDATING`)은 편리하지만, 공식 문서가 신뢰된 격리 환경이 아니면 쓰지 말라고 경고합니다. 운영에서는 시작 시 등록하는 방식으로 두는 편이 낫습니다.

**병합(merge)** 은 어댑터를 베이스 가중치에 더해 단일 모델로 만듭니다. 서빙이 단순해지고, 어댑터별 오버헤드가 사라집니다. 다만 **QLoRA 어댑터를 4비트 가중치에 그대로 병합하지는 않습니다.** 병합은 bf16 원본으로 베이스를 올려서 합니다.

```python
import torch
from peft import PeftModel
from transformers import AutoModelForCausalLM, AutoTokenizer

base = AutoModelForCausalLM.from_pretrained("Qwen/Qwen3-8B", dtype=torch.bfloat16)
merged = PeftModel.from_pretrained(base, "adapter/qwen3-8b-logagent-dpo-v1").merge_and_unload()
merged.save_pretrained("merged/qwen3-8b-logagent-v1")
AutoTokenizer.from_pretrained("Qwen/Qwen3-8B").save_pretrained("merged/qwen3-8b-logagent-v1")
```

운영 기준 몇 가지를 덧붙입니다.

- **버전을 이름에 박아 둡니다.** 어댑터 이름에 학습일·데이터 스냅샷·베이스 모델 해시를 넣습니다. 베이스 모델이 조용히 갱신되면 어댑터는 더 이상 같은 모델이 아닙니다.
- **롤백은 어댑터 교체로** 합니다. 병합 모델을 쓰면 롤백이 곧 모델 배포입니다. 어댑터 서빙이면 `--lora-modules`에 이전 버전을 함께 등록해 두고 이름만 바꾸는 방식이 가능합니다.
- **어댑터 단위로 관측합니다.** 파싱 실패율, 도구 호출 실패율, 출력 토큰 길이를 어댑터 이름 라벨로 나눠 봅니다. 전체 평균은 좋은데 특정 어댑터만 망가지는 상황이 자주 생깁니다.
- **프롬프트를 함께 버전 관리합니다.** 학습 시 쓴 시스템 프롬프트와 서빙 시 프롬프트가 다르면, 모델 품질 문제와 프롬프트 문제를 구분할 수 없게 됩니다.

## 체크리스트

- 문제가 지식인가, 형식인가, 습관인가. 지식이면 RAG로 돌려보냈는가.
- 형식만 문제라면 구조화 출력 제약으로 먼저 해결해 봤는가.
- 학습 목표를 "행동" 단위 문장으로 쓸 수 있는가. ("로그 분석 요청에서 도구 인자를 시각 포함 ISO8601로 낸다")
- 평가 세트를 학습 전에, 시간 기준으로 떼어 두었는가. 학습·평가 중복을 제거했는가.
- 네거티브 샘플(도구를 부르면 안 되는 요청, 되물어야 하는 요청)이 들어 있는가.
- 시스템 프롬프트가 한 가지로 고정되어 과적합되지 않았는가.
- `target_modules="all-linear"`, `r`·`alpha`를 데이터 규모에 맞춰 정했는가.
- `assistant_only_loss`를 켰다면 채팅 템플릿에 `{% generation %}` 구간이 있는지 확인했는가.
- QLoRA라면 병합·서빙 경로가 4비트 가정에 묶여 있지 않은가.
- DPO 참조 정책이 무엇인지(베이스/`ref` 복사본/명시 모델) 확인했는가.
- 파싱률·태스크 정확도·회귀 세트를 CI 게이트로 걸었는가.
- vLLM의 `--max-loras`, `--max-lora-rank`를 실제 부하와 학습 rank에 맞췄는가.
- 어댑터·프롬프트·평가 세트의 버전이 함께 기록되는가.

## 참고 자료

- TRL SFT Trainer: https://huggingface.co/docs/trl/sft_trainer
- TRL DPO Trainer: https://huggingface.co/docs/trl/dpo_trainer
- TRL v1.0 릴리스 노트: https://github.com/huggingface/trl/releases/tag/v1.0.0
- TRL v0 → v1 마이그레이션: https://github.com/huggingface/trl/blob/main/MIGRATION.md
- PEFT LoRA: https://huggingface.co/docs/peft/package_reference/lora
- PEFT 양자화 가이드(QLoRA 구성): https://huggingface.co/docs/peft/developer_guides/quantization
- QLoRA 논문(Dettmers et al., 2023): https://huggingface.co/papers/2305.14314
- LoRA 논문(Hu et al., 2021): https://huggingface.co/papers/2106.09685
- DPO 논문(Rafailov et al., 2023): https://huggingface.co/papers/2305.18290
- ORPO 논문(Hong et al., 2024): https://huggingface.co/papers/2403.07691
- LoRA Without Regret(Thinking Machines, 2025-09): https://thinkingmachines.ai/blog/lora/
- vLLM LoRA 어댑터 서빙: https://github.com/vllm-project/vllm/blob/main/docs/features/lora.md
