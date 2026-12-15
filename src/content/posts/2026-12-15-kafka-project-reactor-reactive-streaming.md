---
title: "Kafka를 Flux로 읽는 것의 값: reactor-kafka로 백프레셔·오프셋 커밋·재시도/DLQ 설계하기"
description: "reactor-kafka 1.3.x의 실행 모델(ack/commit/prefetch)을 기준으로 백프레셔가 실제로 걸리는 지점, 오프셋 커밋과 리밸런스, 레코드 단위 재시도와 DLQ 발행 순서, AI 에이전트 이벤트 파이프라인에 붙일 때의 판단까지 정리합니다. 2025년 유지보수 종료 이후의 선택지도 함께 다룹니다."
pubDate: 2026-12-15
tags: ["Kafka", "Reactor", "Reactive Streams", "Backpressure", "Java"]
series: "kafka-operations"
draft: false
---

Kafka 컨슈머를 리액티브 파이프라인에 붙이는 이유는 대개 하나입니다. **처리 속도가 들쭉날쭉한 다운스트림을 폴링 루프가 아니라 요청량으로 제어하고 싶다**는 것. LLM 호출이 끼는 파이프라인이라면 이 요구가 더 분명해집니다. 같은 토픽에서 들어온 이벤트라도 어떤 것은 200ms에 끝나고 어떤 것은 게이트웨이 429로 30초를 기다립니다. 컨슈머 스레드가 그 시간을 그대로 붙잡고 있으면, 파티션은 멈추고 `max.poll.interval.ms`는 넘기고 리밸런스가 시작됩니다.

`reactor-kafka`는 이 문제를 `Flux<ReceiverRecord>` 하나로 감쌉니다. 그런데 실제로 붙여 보면 어려운 것은 `receive()`를 호출하는 일이 아니라 그 뒤입니다. **어디까지 처리했으면 오프셋을 커밋해도 되는가**, **실패한 레코드를 어디서 몇 번 재시도하고 어디로 보낼 것인가**, **백프레셔가 어느 지점에서 조용히 사라지는가**. 이 글은 그 세 가지를 코드와 함께 정리합니다.

## 먼저 짚어야 할 사실: reactor-kafka는 더 이상 유지보수되지 않습니다

기술 선택을 논하기 전에 2026년 12월 기준 상태를 먼저 적습니다. 이 사실을 모르고 글을 읽으면 판단이 틀어집니다.

- **2025-05-20, Project Reactor 팀이 Reactor Kafka 유지보수 종료를 발표**했습니다. 사유는 채택률·다운로드 추세·프로젝트 활동량 감소입니다.
- **1.3이 마지막 마이너 버전**이고, OSS 지원은 **2026-06-30 종료**되었습니다. 저장소는 `spring-attic/reactor-kafka`로 아카이브 상태이며 기본 브랜치는 `1.3.x`입니다.
- 마지막 배포는 **1.3.25(2025-11-07)** 로, `2024.0.12` 릴리스 트레인에 포함되고 `kafka-clients 3.9.1`을 씁니다.
- Reactor BOM에서 제거되었고, Spring Cloud Stream의 Reactor Kafka 바인더와 Spring for Apache Kafka의 Reactive template도 폐기 예정으로 표시되었습니다. 공식 README는 대안으로 **Atleon**을 안내합니다.

그래서 "신규 프로젝트에 무엇을 쓸 것인가"와 "이미 쓰는 코드를 어떻게 운영할 것인가"를 나눠 봐야 합니다. 다만 이 글의 본문, 즉 **ack/commit의 의미, 백프레셔가 걸리는 지점, 재시도와 DLQ의 순서**는 클라이언트를 무엇으로 바꾸든 그대로 남는 문제입니다. 1.3.25의 API는 지금도 정상 동작하고, 아래 코드는 1.3.x 기준으로 그대로 컴파일되는 형태입니다.

## Reactor로 읽는 것이 값을 하는 경우와 아닌 경우

값을 하는 경우는 대개 이 셋입니다.

- **처리 시간이 가변적이고 외부 의존이 느리다.** LLM·검색 API·원격 문서 변환처럼 p99가 p50의 수십 배인 다운스트림.
- **동시성 상한을 코드가 아니라 파이프라인 구조로 표현하고 싶다.** `flatMap(fn, concurrency)`와 `limitRate`가 곧 설정값이 되고, 그것이 메모리·비용·레이트리밋의 상한이 됩니다.
- **같은 애플리케이션 안에 리액티브 스택(WebFlux, R2DBC, Reactor Netty)이 이미 있다.** 블로킹 경계를 하나 줄이는 효과가 큽니다.

값을 하지 않는 경우도 분명합니다.

- 초당 수십~수백 건의 단순 적재, 정산, 로그 집계. 이 경우 `@KafkaListener`의 스레드 동시성이 더 단순하고, 디버깅도 쉽습니다. 리액티브 파이프라인은 스택 트레이스가 짧아지는 대신 **어느 연산자가 요청을 몇 개 만들었는지**를 읽어야 하는 비용이 붙습니다.
- 운영 인력이 1~2명이고 장애 시 로그만으로 원인을 찾아야 하는 조직. 비동기 경계가 늘어난 만큼 추적 비용이 늘어납니다.

## 실행 모델: ack, commit, prefetch는 서로 다른 것입니다

`reactor-kafka`에서 가장 많이 헷갈리는 지점입니다. 세 가지를 분리해서 봐야 합니다.

- **prefetch** — `receive(prefetch)`의 인자. 내부적으로 `publishOn` 큐의 크기(폴링해 둘 배치 수)로 쓰이고 **기본값은 1**입니다. 여기에 `max.poll.records`(기본 500)를 곱한 값이 대략적인 미확인 레코드 상한이 됩니다. `receive(8)`은 "레코드 8건"이 아니라 "배치 8개"입니다.
- **acknowledge** — "이 레코드까지 처리했다"는 표시. `ReceiverOffset.acknowledge()`의 문서는 명확합니다. *이 오프셋을 ack하면 같은 파티션의 그 이전 오프셋도 모두 처리된 것으로 간주한다.* 이 한 줄이 `flatMap` 병렬 처리의 위험을 설명합니다.
- **commit** — ack된 오프셋을 브로커에 저장하는 일. `commitInterval`(기본 5초)과 `commitBatchSize`(기본 0)로 자동 수행되고, `ReceiverOffset.commit()`으로 직접 할 수도 있습니다.

소비 모드도 네 가지로 나뉩니다. 용도가 다르니 이름을 정확히 알고 골라야 합니다.

| 메서드 | ack/commit | 맞는 용도 |
| --- | --- | --- |
| `receive(prefetch)` | 수동 ack, 설정에 따라 자동 커밋 | 기본값. 최소 한 번(at-least-once) |
| `receiveBatch(prefetch)` | 수동 ack | poll 배치 단위로 묶어 처리(벌크 적재, 1.3.21+) |
| `receiveAutoAck(prefetch)` | 레코드 전달 즉시 ack | 유실을 감수하는 로그성 데이터 |
| `receiveAtmostOnce(prefetch)` | 전달 전에 커밋 | 중복이 더 비싼 경우(멱등하지 않은 외부 호출) |
| `receiveExactlyOnce(txManager)` | 트랜잭션 | consume-transform-produce를 원자적으로 |

## 최소 소비 파이프라인

먼저 형태를 잡습니다. 여기서 중요한 것은 옵션 값보다 **왜 `concatMap`인가**입니다.

```java
import java.time.Duration;
import java.util.List;
import java.util.Map;
import org.apache.kafka.clients.consumer.ConsumerConfig;
import org.apache.kafka.common.serialization.StringDeserializer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import reactor.core.publisher.Mono;
import reactor.kafka.receiver.KafkaReceiver;
import reactor.kafka.receiver.ReceiverOptions;
import reactor.kafka.receiver.ReceiverRecord;

public final class AgentEventConsumer {

    private static final Logger log = LoggerFactory.getLogger(AgentEventConsumer.class);

    public static void main(String[] args) {
        ReceiverOptions<String, String> options = ReceiverOptions.<String, String>create(Map.of(
                        ConsumerConfig.BOOTSTRAP_SERVERS_CONFIG, "kafka:9092",
                        ConsumerConfig.GROUP_ID_CONFIG, "agent-worker",
                        ConsumerConfig.AUTO_OFFSET_RESET_CONFIG, "earliest",
                        ConsumerConfig.MAX_POLL_RECORDS_CONFIG, 100))
                .withKeyDeserializer(new StringDeserializer())
                .withValueDeserializer(new StringDeserializer())
                .commitInterval(Duration.ofSeconds(1))   // 기본 5초
                .commitBatchSize(50)                     // ack 50건이 쌓이면 커밋 시도
                .maxDeferredCommits(0)                   // 기본 0: 커밋 순서를 어기지 않는다
                .subscription(List.of("agent.events"));

        KafkaReceiver.create(options)
                .receive(2)                              // 미리 받아둘 poll 배치 수(기본 1)
                .concatMap(AgentEventConsumer::handleAndAck)
                .doOnError(e -> log.error("receive stream terminated", e))
                .blockLast();                            // 프로세스를 붙잡아 두는 용도
    }

    private static Mono<Void> handleAndAck(ReceiverRecord<String, String> record) {
        return process(record.value())
                .then(Mono.fromRunnable(() -> record.receiverOffset().acknowledge()));
    }
}
```

`concatMap`을 쓰는 이유는 순서가 아니라 **ack의 의미** 때문입니다. `flatMap`으로 12번 레코드가 11번보다 먼저 끝나면 12번을 ack하는 순간 11번까지 처리된 것으로 간주됩니다. 11번이 실패해서 재시도 중이었다면, 그 레코드는 커밋된 오프셋 뒤로 밀려 **재시작 후 다시 오지 않습니다**. 파티션 키로 순서를 보장하는 토픽이라면 `concatMap`, 순서가 무관하고 처리량이 필요하면 파티션 내부 순서를 포기한 `flatMap` + 명시적 중복 처리 설계가 필요합니다.

## 오프셋 커밋: 커밋 횟수와 유실 폭의 맞교환

커밋은 "몇 건마다 저장할 것인가"의 문제이고, 그 값이 곧 **장애 시 재처리되는 레코드 수**입니다.

- `commitInterval(1s).commitBatchSize(50)` — 둘 다 설정하면 **먼저 도달한 쪽**에서 커밋합니다. 대량 구간에서 초당 커밋 부하를 줄이고, 한산한 구간에서도 1초 안에 진행이 남습니다.
- `maxDeferredCommits` — 기본 0은 커밋 순서를 엄격히 지킵니다. 양수로 두면 순서가 뒤바뀐 커밋을 지연시켜 허용하고, 그 수를 넘으면 컨슈머를 일시정지합니다. **ack의 "이전 오프셋 포함" 의미는 바뀌지 않으므로**, 병렬 처리의 유실 위험을 이 옵션으로 해결할 수는 없습니다.
- 커밋 실패는 `RetriableCommitFailedException`에 한해 `maxCommitAttempts`(기본 100)와 `commitRetryInterval`(기본 500ms)로 재시도됩니다. 자동 커밋에서 이 횟수를 넘기면 수신 스트림 자체가 종료됩니다. 종료를 삼키지 말고 슈퍼바이저가 재기동하게 두는 편이 낫습니다.

리밸런스는 커밋과 직접 얽힙니다. ack된 오프셋은 파티션 회수(revoke) 시점에 커밋을 시도하고, `maxDelayRebalance`(기본 60초, 1.3.12+)가 처리 중인 레코드를 마무리할 시간을 벌어 줍니다. 이 값은 `max.poll.interval.ms`보다 작아야 하고, 그 사이에도 `commitIntervalDuringDelay`(기본 100ms)로 커밋이 나갑니다. 여기서 실무적인 결론은 하나입니다. **레코드 하나의 처리 시간 상한을 정하고, 그 상한 × 동시성이 `max.poll.interval.ms` 안에 들어오게** 설정해야 합니다. 리액티브라고 해서 이 제약이 사라지지 않습니다.

그리고 최소 한 번 전달인 이상, 다운스트림은 멱등해야 합니다. 가장 값싼 방법은 이벤트 ID 유니크 제약입니다.

```java
// 이미 처리한 이벤트면 insert가 0행 → 조용히 건너뛴다
int inserted = jdbc.update(
        "insert into processed_event(event_id) values (?) on conflict do nothing", eventId);
if (inserted == 0) {
    return Mono.empty();
}
```

## 재시도: 스트림 재시도와 레코드 재시도를 섞지 않습니다

`retryWhen`을 파이프라인 끝에 한 번 걸면 편해 보이지만, 그 위치가 의미를 바꿉니다. 수신 스트림 전체에 걸면 **receive Flux가 재구독되고 컨슈머가 재생성되며 리밸런스가 발생**합니다. 실패한 레코드부터 다시 읽는 것은 맞지만, 그 대가로 처리 중이던 다른 레코드와 커밋 타이밍이 함께 흔들립니다. 이 방식은 "스트림이 통째로 죽었을 때 재기동"에 쓰고, **레코드 하나의 실패는 레코드 안에서 끝내는 편**이 예측 가능합니다.

```java
// 앞의 handleAndAck을 교체합니다. RateLimitException·TransientException은 직접 정의한 타입입니다.
private static Mono<Void> handleAndAck(ReceiverRecord<String, String> record) {
    return process(record.value())
            .retryWhen(Retry.backoff(4, Duration.ofMillis(300))
                    .maxBackoff(Duration.ofSeconds(10))
                    .jitter(0.5)
                    .filter(AgentEventConsumer::isRetryable)
                    .onRetryExhaustedThrow((spec, signal) -> signal.failure()))
            .onErrorResume(error -> publishToDlq(record, error))
            .then(Mono.fromRunnable(() -> record.receiverOffset().acknowledge()));
}

private static boolean isRetryable(Throwable error) {
    return error instanceof RateLimitException || error instanceof TransientException;
}
```

재시도 여부를 예외 타입으로 나누는 것이 핵심입니다. 같은 5xx라도 게이트웨이 503·429·타임아웃은 재시도 가치가 있고, 스키마 불일치·검증 실패·권한 오류는 몇 번을 돌려도 결과가 같습니다. 후자를 재시도 예산에 넣으면 DLQ 도달 시간만 늦어지고, 그동안 파티션이 멈춰 있습니다.

알아 둘 함정이 두 개 더 있습니다.

- **역직렬화 실패는 리액티브 파이프라인 밖에서 발생합니다.** `poll()` 안에서 예외가 나면 레코드가 아니라 스트림이 죽습니다. 방어적 역직렬화(실패 시 원본 바이트와 오류를 담은 봉투로 반환)를 쓰거나, Spring Kafka의 `ErrorHandlingDeserializer`처럼 예외를 레코드로 바꿔 주는 계층을 앞에 둬야 DLQ로 보낼 수 있습니다.
- **`RetryExhaustedException`의 cause를 확인하세요.** `onRetryExhaustedThrow`로 원 예외를 그대로 올리지 않으면 DLQ 헤더에 래퍼 클래스 이름이 찍혀 원인 분석이 어려워집니다.

## DLQ: 발행과 ack의 순서가 전부입니다

DLQ 설계에서 규칙은 하나로 요약됩니다. **DLQ 발행이 성공한 뒤에 ack합니다.** 순서를 바꾸면 발행 실패 시 레코드가 사라지고, ack을 아예 하지 않으면 같은 레코드가 영원히 돌아옵니다. 그래서 "발행 실패 → ack 안 함 → 스트림 종료 → 재기동 시 재처리"가 기본 동작이 되어야 합니다.

```java
private static final KafkaSender<String, String> SENDER = KafkaSender.create(
        SenderOptions.<String, String>create(Map.of(
                        ProducerConfig.BOOTSTRAP_SERVERS_CONFIG, "kafka:9092",
                        ProducerConfig.ACKS_CONFIG, "all",
                        ProducerConfig.ENABLE_IDEMPOTENCE_CONFIG, true))
                .withKeySerializer(new StringSerializer())
                .withValueSerializer(new StringSerializer())
                .maxInFlight(256)      // 미확인 상태로 파이프라인에서 끌어올 최대 레코드 수
                .stopOnError(false));  // 한 건 실패가 배치 전체를 죽이지 않게

private static Mono<Void> publishToDlq(ReceiverRecord<String, String> record, Throwable error) {
    SenderRecord<String, String, String> dlq = SenderRecord.create(
            new ProducerRecord<>("agent.events.dlq", record.key(), record.value(), dlqHeaders(record, error)),
            record.key());

    return SENDER.send(Mono.just(dlq))
            .concatMap(result -> result.exception() == null
                    ? Mono.<Void>empty()
                    : Mono.<Void>error(new IllegalStateException("DLQ publish failed", result.exception())))
            .then();
}

private static Iterable<Header> dlqHeaders(ReceiverRecord<String, String> record, Throwable error) {
    Charset utf8 = StandardCharsets.UTF_8;
    return List.of(
            new RecordHeader("x-original-topic", record.topic().getBytes(utf8)),
            new RecordHeader("x-original-partition", ByteBuffer.allocate(4).putInt(record.partition()).array()),
            new RecordHeader("x-original-offset", ByteBuffer.allocate(8).putLong(record.offset()).array()),
            new RecordHeader("x-error-type", error.getClass().getName().getBytes(utf8)),
            new RecordHeader("x-error-message", String.valueOf(error.getMessage()).getBytes(utf8)),
            new RecordHeader("x-failed-at", Instant.now().toString().getBytes(utf8)));
}
```

DLQ 운영에서 실제로 문제가 되는 것은 발행 코드가 아니라 그 뒤입니다.

- **원본 위치를 헤더에 남깁니다.** 토픽·파티션·오프셋이 없으면 재처리할 때 어디로 되돌릴지 알 수 없습니다. 키를 보존하는 것도 같은 이유입니다. 키를 잃으면 파티션 매핑이 바뀌어 순서가 깨집니다.
- **DLQ 토픽의 파티션 수와 보존 기간은 원본과 다르게 잡습니다.** 트래픽은 적고 보존은 길어야 합니다. 원본과 같은 파티션 수를 유지하면 재발행 시 순서 복원이 쉽습니다.
- **DLQ를 다시 소비하는 파이프라인을 같은 그룹으로 두지 않습니다.** 실패한 레코드가 다시 실패하면 DLQ의 DLQ가 필요해집니다. 재처리는 사람이 트리거하는 별도 잡으로 두는 편이 안전합니다.
- **DLQ로 보내는 것과 실패 상태를 알리는 것은 별개입니다.** 사용자 화면이 "처리 중"에서 멈추지 않도록, 실패 상태 전이 이벤트를 별도로 발행합니다.

## 백프레셔가 조용히 사라지는 다섯 지점

리액티브 파이프라인에서 백프레셔는 자동으로 생기지 않습니다. 요청 신호가 다운스트림까지 이어져야 하고, 중간에 버퍼나 스레드 경계가 있으면 거기서 끊깁니다.

1. **`flatMap`의 concurrency와 프리페치의 곱.** `receive(2)` × `max.poll.records(100)` × `flatMap(…, 16)`이면 미확인 레코드가 수천 건까지 열립니다. 배치 처리 파이프라인이라면 `limitRate`로 요청 단위를 제한하고, 처리 결과를 즉시 흘려보내는 구조로 만듭니다.
2. **블로킹 JDBC.** `subscribeOn(Schedulers.boundedElastic())`으로 옮겨도 스레드 풀 크기가 곧 동시성 상한입니다. 커넥션 풀이 10인데 동시성이 32면 백프레셔는 DB가 아니라 대기 큐에 쌓이고, 그 대기 시간이 `max.poll.interval.ms`를 넘기면 리밸런스가 납니다. **커넥션 풀 크기 ≥ 동시성**을 맞추거나, 동시성을 풀 크기에 맞춥니다.
3. **LLM 호출 동시성과 비용.** 처리량을 올리려고 concurrency를 늘리면 토큰 비용과 429가 같이 늘어납니다. 동시성은 파이프라인 옵션이 아니라 **비용·레이트리밋 예산의 표현**으로 다뤄야 합니다.
4. **`max.poll.interval.ms` 초과.** 파이프라인이 느린 것이 아니라 레코드 하나가 오래 걸리는 경우입니다. 처리 시간 상한을 두고, 넘으면 그 레코드는 실패로 처리해 DLQ로 보냅니다.
5. **회로가 열렸을 때 파티션을 멈추지 않는 것.** 다운스트림이 죽었는데 계속 읽으면 재시도만 쌓입니다. 이때는 컨슈머 자체를 일시정지하는 편이 낫습니다.

```java
// 게이트웨이가 죽었을 때: 읽기를 멈추고 회복되면 다시 연다 (1~5초 간격으로 호출)
receiver.doOnConsumer(consumer -> {
            if (circuitBreaker.isOpen()) {
                consumer.pause(consumer.assignment());
            } else {
                consumer.resume(consumer.assignment());
            }
            return null;
        })
        .subscribe();
```

## AI 에이전트 이벤트 파이프라인에 붙일 때의 판단

에이전트 워크플로를 Kafka 위에 올릴 때 가장 흔한 실수는 **토큰 스트림을 토픽에 넣는 것**입니다. 큐에는 상태 전이만 넣고, 화면으로 나가는 스트림은 SSE/WebSocket에 맡깁니다. 토큰 단위 이벤트는 볼륨·순서·재생 비용이 모두 나쁘고, 소비자가 하나라도 느리면 전체가 밀립니다.

- **키는 `run_id`.** 같은 실행의 이벤트가 같은 파티션에 들어가야 순서가 보장됩니다. 파티션 수를 늘리면 키 매핑이 바뀌어 진행 중인 실행의 순서가 깨질 수 있으니, 실행 단위로 짧게 끝나는 워크플로라면 파티션 수 변경을 배포 창구에 묶어 둡니다.
- **이벤트는 상태 전이 단위로.** `run.requested`, `step.started`, `tool.completed`, `run.failed`처럼요. `step.started`에는 `attempt`를 함께 넣어, 재시도가 몇 번째인지가 이벤트 자체에 남게 합니다.
- **재시도 예산은 이벤트에 실어 보냅니다.** `attempt`를 헤더로 넘기고, 늘어난 attempt는 지수 백오프로 늘려 프로바이더 레이트리밋을 피합니다. 예산을 넘긴 이벤트는 DLQ가 아니라 **실패 상태 전이**로 바꿔 사용자에게 보여 줍니다.
- **멱등성 키는 `run_id + step_id + attempt`.** 최소 한 번 전달이므로 같은 이벤트가 두 번 올 수 있습니다. 도구 실행이 외부 부수 효과를 만든다면(메일 발송, 결제) 그 앞에 이 키를 둔 중복 차단이 있어야 합니다.
- **처리 중 상태를 오래 들고 있지 않습니다.** 에이전트 실행은 초 단위가 아니라 분 단위입니다. 파티션을 오래 붙잡는 구조 대신, `run.requested`를 받아 별도 실행 큐(또는 실행 상태 테이블)에 등록하고 ack하는 편이 리밸런스에 강합니다.

## 2026년 12월 기준, 무엇을 쓸 것인가

| 선택지 | 현재 상태 | 맞는 경우 | 비용·주의 |
| --- | --- | --- | --- |
| `reactor-kafka` 1.3.25 | 유지보수 종료, 저장소 아카이브 | 이미 운영 중이고 워크로드가 안정적 | 신규 기능·보안 패치 없음, `kafka-clients` 업그레이드는 직접 검증 |
| Spring for Apache Kafka | 활발 | 신규 백엔드 대부분 | 리액티브 아님(스레드 동시성 기반). 대신 `DefaultErrorHandler`, `DeadLetterPublishingRecoverer`, `@RetryableTopic` 같은 재시도·DLQ 지원이 두텁습니다 |
| Atleon | Apache 2.0, At Least Once 추상화, Kafka·RabbitMQ·SQS 지원 | 리액티브 스트림을 유지하면서 대안이 필요 | 커뮤니티가 작습니다. 도입 전 유지보수 리스크를 직접 확인해야 합니다 |
| 직접 어댑터 | 직접 구현 | 특수한 요구, 학습 목적 | 아래 목록을 모두 떠안습니다 |

직접 어댑터를 만든다면 `reactor-kafka`가 대신해 주던 일이 무엇인지 먼저 세어 봐야 합니다. 단일 스레드 폴링, 요청량에 따른 poll 제어, 파티션 pause/resume, ack와 커밋의 연계(오프셋 상한 관리), 리밸런스 훅, 종료 시 커밋, 그리고 Micrometer 관측입니다. 이 중 하나만 빠져도 조용히 중복되거나 조용히 유실됩니다. 그래서 "직접 만들기"는 대체로 마지막 선택지이고, 리액티브가 꼭 필요하지 않다면 Spring Kafka로 내려가는 편이 유지비가 낮습니다.

## 체크리스트

- 소비 모드를 의식적으로 골랐는가. `receive` / `receiveBatch` / `receiveAutoAck` / `receiveAtmostOnce`의 차이를 설명할 수 있는가.
- 파티션 내 순서가 필요한 토픽에 `flatMap`을 쓰고 있지는 않은가. ack는 "이전 오프셋 포함"이다.
- 레코드 하나의 처리 시간 상한과 동시성을 곱해 `max.poll.interval.ms` 안에 들어오는가.
- 재시도 가능한 예외와 불가능한 예외를 코드로 구분했는가.
- DLQ 발행 성공 후에만 ack하는가. 발행 실패 시 스트림이 종료되고 재기동되는가.
- DLQ 헤더에 원본 토픽·파티션·오프셋·예외 타입·시각이 남는가. 키를 보존하는가.
- 역직렬화 실패가 스트림을 죽이지 않도록 방어했는가.
- 다운스트림이 멱등한가. 멱등 키가 `이벤트 ID` 또는 `run_id + step + attempt`로 고정되어 있는가.
- 회로가 열렸을 때 파티션을 멈추는 경로가 있는가.
- 클라이언트의 유지보수 상태를 인지하고 있고, 업그레이드·교체 시점을 정해 두었는가.

## 참고 자료

- Reactor Kafka 저장소(아카이브): https://github.com/spring-attic/reactor-kafka
- 유지보수 종료 공지(2025-05-20): https://spring.io/blog/2025/05/20/reactor-kafka-discontinued
- `reactor-kafka` 1.3.25 릴리스 노트: https://github.com/spring-attic/reactor-kafka/releases/tag/v1.3.25
- Atleon: https://atleon.io/atleon
