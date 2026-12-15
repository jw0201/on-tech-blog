---
title: "H2와 목으로는 부족할 때: Spring Boot에서 Testcontainers로 통합 테스트 만들기"
description: "H2 인메모리 DB와 목이 검증하지 못하는 것을 정리하고, Spring Boot 3.1+ @ServiceConnection으로 PostgreSQL·Kafka·Redis 실물 컨테이너에 붙는 방법과 @DynamicPropertySource와의 차이, 슬라이스 테스트, 컨테이너 기동 횟수를 줄이는 패턴, Ryuk·DinD·Flyway 같은 CI 함정까지 예제 코드로 다룹니다."
pubDate: 2026-12-15
tags: ["Testcontainers", "Spring Boot", "Testing", "PostgreSQL", "Kafka", "Docker"]
series: "spring-testing"
draft: false
---

통합 테스트가 초록불인데 운영에서 터지는 경우는 대개 비슷한 지점에서 시작합니다. 스테이징에 올렸더니 `ON CONFLICT`가 문법 오류로 죽고, JSONB 컬럼 조회가 이상한 값을 돌려주고, Kafka 컨슈머가 재시작 후 오프셋을 엉뚱한 곳에서 잡습니다. 테스트는 H2와 목으로 통과했는데, H2에는 그 SQL이 없었고 목은 우리가 생각한 호출만 돌려줬기 때문입니다.

Testcontainers는 이 간극을 Docker 컨테이너로 메웁니다. 테스트가 PostgreSQL, Kafka, Redis를 실제 이미지로 띄우고, 끝나면 버립니다. Spring Boot는 3.1부터 `@ServiceConnection`으로 이 컨테이너를 자동 구성에 연결하는 방법을 제공합니다. 이 글은 왜 필요한지에서 시작해, 2026년 12월 기준 버전 지도, 실제 동작하는 예제, 컨테이너를 몇 번 띄울지 결정하는 패턴, 그리고 CI에서 사람을 괴롭히는 함정까지 정리합니다.

## H2와 목이 검증하지 못하는 것

먼저 무엇이 검증되지 않는지 정확히 하는 편이 좋습니다. "테스트 커버리지"가 아니라 "무엇을 실행했는가"의 문제입니다.

| 검증 대상 | H2·목으로 확인되는 것 | 실물 컨테이너가 필요한 이유 |
| --- | --- | --- |
| SQL 방언 | 표준 SQL 문법 일부 | JSONB와 GIN 인덱스, 부분 인덱스(`CREATE INDEX ... WHERE`), `ON CONFLICT` upsert, `SELECT ... FOR UPDATE SKIP LOCKED`, advisory lock, `LISTEN/NOTIFY`, 배열 타입은 H2 PostgreSQL 모드에서도 없거나 다릅니다 |
| 마이그레이션 | 테이블이 만들어졌는지 | Flyway·Liquibase 파일이 운영 방언이면 H2에서는 실행조차 되지 않아 테스트에서 빠집니다. 마이그레이션이 검증되지 않는 가장 흔한 이유입니다 |
| 트랜잭션·잠금 | 커밋과 롤백 | 격리 수준, 잠금 대기와 타임아웃, 데드락 감지 순서. JPA `@Lock(PESSIMISTIC_WRITE)`의 실제 대기 동작도 다릅니다 |
| 메시징 | 직렬화 결과 | 토픽 자동 생성, 파티션 할당, 컨슈머 그룹 리밸런스, 오프셋 커밋, `max.poll.interval.ms` 초과 시 동작 |
| 캐시 | get/set | TTL 만료, Lua 스크립트 원자성, 키 만료 이벤트 |
| 외부 API 목 | "이렇게 호출할 것"이라는 우리 가정 | 상대가 실제로 보내는 헤더·에러 형식·타임아웃. 목은 우리가 아는 만큼만 돌려줍니다 |

마지막 줄이 목의 근본적인 한계입니다. 목은 계약을 검증하는 도구가 아니라, 우리가 계약이라고 믿는 것을 코드로 옮긴 것입니다. 상대가 바뀌어도 목은 조용합니다.

반대로 Testcontainers가 만능은 아닙니다. 컨테이너 기동은 느리고, 도메인 규칙을 검증하는 데는 아무 도움이 되지 않습니다. 실무에서 잡아 둔 경계는 이렇습니다.

- 도메인 로직, 상태 전이, 계산: 순수 단위 테스트로 초 단위에 끝냅니다.
- 쿼리, 마이그레이션, 직렬화, 컨슈머 동작: 컨테이너를 띄우는 통합 테스트로 확인합니다.
- 브로커 장애, 정확히 한 번 처리, 네트워크 단절: 컨테이너로도 재현이 어렵습니다. 별도의 카오스 테스트나 운영 관측으로 다룹니다.

## 2026년 12월의 버전 지도

여기서 한 번 기준을 맞춰야 합니다. Testcontainers는 2.x로 넘어오면서 아티팩트 이름과 패키지가 바뀌었고, Spring Boot 4가 2.x를 관리합니다. 검색으로 나오는 1.x 예제를 Boot 4 프로젝트에 붙이면 컴파일부터 실패합니다.

| Spring Boot | 관리하는 Testcontainers | PostgreSQL 아티팩트 | 컨테이너 클래스 |
| --- | --- | --- | --- |
| 3.5.x (3.5.16) | 1.21.4 | `org.testcontainers:postgresql` | `org.testcontainers.containers.PostgreSQLContainer<?>` |
| 4.0.x (4.0.10) | 2.0.5 | `org.testcontainers:testcontainers-postgresql` | `org.testcontainers.postgresql.PostgreSQLContainer` |
| 4.1.x (4.1.3) | 2.0.5 | 위와 같음 | 위와 같음 |
| 4.2.x (4.2.0) | 2.0.5 | 위와 같음 | 위와 같음 |

Testcontainers 2.0.0은 2025-10-14에 나왔고, 바뀐 것은 세 가지입니다.

1. JUnit 4 지원이 제거됐습니다. `@Rule`·`@ClassRule` 기반 테스트는 컴파일되지 않습니다.
2. 모든 모듈 아티팩트에 `testcontainers-` 접두사가 붙었습니다. 예: `mysql`이 `testcontainers-mysql`로.
3. 컨테이너 클래스가 기술별 패키지로 이동했습니다. 예: `org.testcontainers.containers.PostgreSQLContainer`가 `org.testcontainers.postgresql.PostgreSQLContainer`로.

2.0.x에는 1.x 위치의 클래스가 deprecated 상태로 남아 있어 컴파일은 되지만, 1.x 아티팩트 이름은 Boot 4의 BOM이 버전을 관리하지 않습니다. Maven이라면 "version is missing"이, Gradle이라면 의존성 해석 실패가 납니다. Boot 4로 올릴 때 가장 먼저 만나는 벽입니다.

Kafka는 별도로 주의해야 합니다. 이미지와 클래스가 짝을 이룹니다.

| 이미지 | 1.x에서 쓰던 클래스 | 2.x 클래스 |
| --- | --- | --- |
| `confluentinc/cp-kafka:7.4.0` 이상 | `org.testcontainers.containers.KafkaContainer` (deprecated) | `org.testcontainers.kafka.ConfluentKafkaContainer` |
| `apache/kafka`, `apache/kafka-native` | `org.testcontainers.kafka.KafkaContainer` | `org.testcontainers.kafka.KafkaContainer` |

`org.testcontainers.kafka.KafkaContainer`는 생성자에서 이미지 호환성을 검사하므로 `confluentinc/cp-kafka` 이미지를 넘기면 "compatible substitute" 예외가 납니다. Confluent 이미지를 쓰려면 `ConfluentKafkaContainer`를 써야 합니다.

더 조용한 함정도 있습니다. Boot 4의 Kafka 연결 정보 팩토리는 `org.testcontainers.kafka.KafkaContainer`, `ConfluentKafkaContainer`, `RedpandaContainer`만 인식합니다. 3.5에는 deprecated 클래스용 팩토리도 있었지만 4.x에서는 빠졌습니다. 구 `org.testcontainers.containers.KafkaContainer`에 `@ServiceConnection`을 붙이면 컴파일은 되고 컨테이너도 뜨는데, bootstrap servers가 주입되지 않아 기본값 `localhost:9092`로 붙으려다 실패합니다. 원인을 찾기 어려운 종류의 실패입니다.

이 글의 본문 코드는 Spring Boot 3.5 / Testcontainers 1.21 기준으로 쓰고, Boot 4에서 달라지는 부분은 해당 절에서 따로 표시합니다. 아직 운영 시스템은 3.5 조합이 많고, 1.x 코드가 2.x를 이해하는 기준점이 되기 때문입니다.

## 의존성

`spring-boot-starter-test`에는 Testcontainers가 들어 있지 않습니다. 세 가지를 따로 추가합니다. `spring-boot-testcontainers`는 `@ServiceConnection`을 처리하는 모듈이고, `junit-jupiter`는 `@Testcontainers`·`@Container`를 쓰기 위한 것이며, 나머지는 기술별 모듈입니다.

```xml
<dependency>
  <groupId>org.springframework.boot</groupId>
  <artifactId>spring-boot-testcontainers</artifactId>
  <scope>test</scope>
</dependency>
<dependency>
  <groupId>org.testcontainers</groupId>
  <artifactId>junit-jupiter</artifactId>
  <scope>test</scope>
</dependency>
<dependency>
  <groupId>org.testcontainers</groupId>
  <artifactId>postgresql</artifactId>
  <scope>test</scope>
</dependency>
<dependency>
  <groupId>org.testcontainers</groupId>
  <artifactId>kafka</artifactId>
  <scope>test</scope>
</dependency>
<dependency>
  <groupId>com.redis</groupId>
  <artifactId>testcontainers-redis</artifactId>
  <scope>test</scope>
</dependency>
```

Gradle에서는 같은 목록을 `testImplementation`으로 적습니다.

```groovy
testImplementation "org.springframework.boot:spring-boot-testcontainers"
testImplementation "org.testcontainers:junit-jupiter"
testImplementation "org.testcontainers:postgresql"
testImplementation "org.testcontainers:kafka"
testImplementation "com.redis:testcontainers-redis"
```

버전은 Spring Boot BOM이 관리하므로 적지 않습니다. Redis는 공식 Testcontainers 모듈이 없어서 서드파티인 `com.redis:testcontainers-redis`를 쓰거나, `GenericContainer`에 `@ServiceConnection(name = "redis")` 힌트를 붙입니다. Boot 4에서는 앞의 두 아티팩트가 `testcontainers-junit-jupiter`, `testcontainers-postgresql`로 바뀝니다.

## `@ServiceConnection`이 지우는 것, `@DynamicPropertySource`가 남는 자리

3.1 이전에는 컨테이너가 뜬 뒤 그 주소를 Spring 환경에 넣는 코드를 직접 썼습니다.

```java
@SpringBootTest
@Testcontainers
class OrderRepositoryTests {

    @Container
    static PostgreSQLContainer<?> postgres =
            new PostgreSQLContainer<>("postgres:17-alpine");

    @DynamicPropertySource
    static void datasourceProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
    }

    @Test
    void findsPaidOrders() {
        // ...
    }
}
```

`@ServiceConnection`를 붙이면 아래 세 줄이 사라집니다.

```java
@SpringBootTest
@Testcontainers
class OrderRepositoryTests {

    @Container
    @ServiceConnection
    static PostgreSQLContainer<?> postgres =
            new PostgreSQLContainer<>("postgres:17-alpine");

    @Test
    void findsPaidOrders() {
        // ...
    }
}
```

동작 원리는 이렇습니다. `@ServiceConnection`이 붙은 컨테이너를 보고 `ContainerConnectionDetailsFactory`가 `ConnectionDetails` 빈을 만듭니다. PostgreSQL 컨테이너라면 `JdbcConnectionDetails`가 만들어지고, 데이터소스 자동 구성이 그것을 소비합니다. 연결 정보는 프로퍼티보다 우선합니다. 즉 `application-test.yml`에 남아 있는 `spring.datasource.url`이 컨테이너 주소를 덮어쓰지 않습니다.

같은 컨테이너에서 만들어지는 빈이 하나가 아닙니다. `PostgreSQLContainer`는 `JdbcConnectionDetails`와 `R2dbcConnectionDetails`를 함께 만들고, JDBC 컨테이너에는 `FlywayConnectionDetails`와 `LiquibaseConnectionDetails`도 붙습니다. 덕분에 `spring.flyway.url`을 따로 넣지 않아도 마이그레이션이 컨테이너를 향합니다. 반대로 필요 없는 빈이 생기는 것이 싫으면 `@ServiceConnection(type = JdbcConnectionDetails.class)`처럼 타입을 제한합니다.

이 교체가 주는 이득은 타이핑 감소가 아니라 결합 제거입니다. 문자열 프로퍼티 이름과 테스트 코드의 결합이 사라지고, 프로퍼티 이름을 외우지 않아도 되고, 오타가 나면 컴파일 단계에서 잡히는 타입으로 바뀝니다.

그런데 `@DynamicPropertySource`가 여전히 필요한 경우가 있습니다.

- 연결 정보 팩토리가 없는 기술입니다. 예를 들어 스키마 레지스트리(Apicurio 등)를 컨테이너로 띄워 `spring.kafka.consumer.properties.schema.registry.url`을 넣어야 하는 경우, `KafkaConnectionDetails`는 bootstrap servers만 줍니다.
- 컨테이너에서 계산해야 하는 비표준 값입니다. 커스텀 Hikari 설정, 다중 테넌트 스키마 이름, 컨테이너 기동 후에 발급되는 토큰 같은 것들입니다.
- 같은 타입 컨테이너 두 개를 서로 다른 이름의 `DataSource`로 묶을 때입니다. `@ServiceConnection`은 기본적으로 하나의 연결 정보를 만들기 때문에, 보조 데이터소스는 `@DynamicPropertySource`로 프로퍼티를 넣고 `DataSource` 빈을 직접 정의하는 편이 명확합니다.
- 이미지 이름으로 타입을 추론할 수 없는 커스텀 컨테이너입니다. `@ServiceConnection(name = "redis")` 힌트로 대부분 해결되지만, 그 힌트로도 매칭되는 팩토리가 없으면 남는 선택지는 `@DynamicPropertySource`입니다.

한 가지 동작 차이도 알아 두면 좋습니다. `@Container`가 붙은 정적 필드는 Boot가 인스턴스를 직접 볼 수 있어 이미지 이름으로 타입을 추론합니다. 반면 `@Bean` 메서드에 붙이면 Boot는 그 메서드를 호출하지 않습니다. 빈 생성 시점의 순환을 피하려는 설계입니다. 그래서 `@Bean`에서는 반환 타입으로 추론하므로 `GenericContainer`처럼 타입이 뭉뚱그려진 경우 `name` 속성이 반드시 필요합니다.

## 예제 1: PostgreSQL과 JPA 통합 테스트

컨테이너는 테스트 클래스마다 선언하기보다 설정 클래스 하나에 모으는 편이 좋습니다. 다음은 PostgreSQL, Kafka, Redis를 한 번에 띄우는 설정입니다.

```java
@TestConfiguration(proxyBeanMethods = false)
public class TestcontainersConfiguration {

    @Bean
    @ServiceConnection
    PostgreSQLContainer<?> postgresContainer() {
        return new PostgreSQLContainer<>("postgres:17-alpine")
                .withDatabaseName("orders")
                .withUsername("app")
                .withPassword("app");
    }

    @Bean
    @ServiceConnection
    ConfluentKafkaContainer kafkaContainer() {
        return new ConfluentKafkaContainer("confluentinc/cp-kafka:7.8.0");
    }

    @Bean
    @ServiceConnection(name = "redis")
    GenericContainer<?> redisContainer() {
        return new GenericContainer<>("redis:7-alpine").withExposedPorts(6379);
    }
}
```

`@ServiceConnection`이 붙은 빈은 다른 빈보다 먼저 생성·기동되고, 다른 빈이 모두 소멸된 뒤에 정지합니다. 애플리케이션 빈이 종료 콜백에서 커넥션을 정리할 때 컨테이너가 살아 있다는 뜻이라, 이 순서는 실무에서 꽤 중요합니다.

이제 PostgreSQL에서만 통과하는 쿼리를 테스트해 봅니다. 아래는 외부 주문 ID를 기준으로 upsert하고, JSONB 필드로 조회하는 리포지토리입니다.

```java
public interface OrderRepository extends JpaRepository<Order, Long> {

    @Modifying
    @Query(value = """
            INSERT INTO orders (external_id, status, amount, payload, created_at)
            VALUES (:externalId, :status, :amount, CAST(:payload AS jsonb), now())
            ON CONFLICT (external_id)
            DO UPDATE SET status = EXCLUDED.status,
                          amount = EXCLUDED.amount,
                          payload = EXCLUDED.payload
            """, nativeQuery = true)
    void upsert(@Param("externalId") String externalId,
                @Param("status") String status,
                @Param("amount") long amount,
                @Param("payload") String payload);

    @Query(value = """
            SELECT * FROM orders
            WHERE payload ->> 'channel' = :channel
              AND status <> 'CANCELED'
            """, nativeQuery = true)
    List<Order> findActiveByChannel(@Param("channel") String channel);
}
```

테스트는 이렇게 됩니다.

```java
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class OrderRepositoryIntegrationTests {

    @Autowired
    private OrderRepository orders;

    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void upsertUpdatesExistingRow() {
        orders.upsert("ORD-1", "PAID", 12_000, "{\"channel\":\"web\"}");
        orders.upsert("ORD-1", "PAID", 15_000, "{\"channel\":\"web\"}");

        Integer count = jdbc.queryForObject(
                "SELECT count(*) FROM orders WHERE external_id = 'ORD-1'", Integer.class);
        assertThat(count).isEqualTo(1);
        assertThat(orders.findActiveByChannel("web")).hasSize(1);
        assertThat(orders.findActiveByChannel("web").get(0).getAmount()).isEqualTo(15_000);
    }
}
```

이 테스트가 검증하는 것은 리포지토리 메서드 하나가 아닙니다. `ON CONFLICT` 문법, 유니크 제약, `jsonb` 캐스팅, `->>` 연산자, 그리고 Flyway 마이그레이션이 만든 스키마까지 한 번에 확인됩니다. H2에서는 첫 줄에서 실패합니다.

여기서 한 가지를 짚어야 합니다. 위 `upsert`는 `@Modifying`이 붙은 네이티브 쿼리이므로 영속성 컨텍스트와 무관하게 DB에 직접 반영됩니다. 같은 트랜잭션에서 엔티티를 다시 읽으면 1차 캐시의 옛 값이 나올 수 있으니, 검증은 `JdbcTemplate`으로 하거나 `em.clear()` 후에 하는 편이 안전합니다.

## 예제 2: Kafka 이벤트 발행과 소비

Kafka는 목으로 검증하기 가장 어려운 영역입니다. `MockProducer`는 브로커가 하지 않는 일을 하지 않습니다. 토픽을 만들지 않고, 파티션을 배정하지 않고, 컨슈머 그룹을 관리하지 않습니다. 실물 컨테이너는 이 세 가지를 그대로 재현합니다.

```java
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class OrderEventIntegrationTests {

    @Autowired
    private KafkaTemplate<String, OrderEvent> kafkaTemplate;

    @Autowired
    private RecordingOrderEventListener listener;

    @Test
    void publishesAndConsumesOrderPaidEvent() throws Exception {
        OrderEvent event = new OrderEvent("ORD-1", OrderStatus.PAID, 12_000);

        kafkaTemplate.send("orders.v1", "ORD-1", event).get(10, TimeUnit.SECONDS);

        OrderEvent received = listener.events().poll(20, TimeUnit.SECONDS);
        assertThat(received).isNotNull();
        assertThat(received.orderId()).isEqualTo("ORD-1");
        assertThat(received.status()).isEqualTo(OrderStatus.PAID);
    }
}
```

리스너는 큐에 적재하는 역할만 합니다. 별도 스레드에서 폴링하므로 `poll`에 타임아웃을 주면 플레이키함을 줄일 수 있습니다.

```java
@Component
class RecordingOrderEventListener {

    private final BlockingQueue<OrderEvent> events = new LinkedBlockingQueue<>();

    @KafkaListener(topics = "orders.v1", groupId = "order-event-test")
    void on(OrderEvent event) {
        events.add(event);
    }

    BlockingQueue<OrderEvent> events() {
        return events;
    }
}
```

`ConfluentKafkaContainer`에 `@ServiceConnection`을 붙였으므로 `spring.kafka.bootstrap-servers`는 주입됩니다. 프로듀서와 컨슈머 팩토리 양쪽이 같은 연결 정보를 소비합니다. 여기서 확인할 수 있는 것은 직렬화·역직렬화, 키 기반 파티셔닝, 토픽 자동 생성, 컨슈머 그룹 배정까지입니다.

확인할 수 없는 것도 분명히 해 둡니다. 정확히 한 번 처리(`read_committed` 트랜잭션 프로듀서와 컨슈머 격리 수준의 조합), 브로커 재시작 중 발행 실패, 파티션 리더 선출, 리밸런스 중 중복 소비는 단일 브로커 컨테이너로 재현되지 않습니다. 이 영역은 통합 테스트의 대상이 아니라 설계와 관측의 대상입니다. 최소한 멱등 키와 소비 로그는 남겨야 합니다.

## 예제 3: 슬라이스 테스트에서 실제 DB 쓰기

`@DataJpaTest`는 기본적으로 데이터소스를 임베디드 DB로 교체합니다. 컨테이너를 띄워 놓아도 이 기본 동작을 끄지 않으면 H2로 테스트하게 됩니다. 조용히 지나가는 실수라서, 컨테이너가 떴는지 확인하지 않으면 알아채기 어렵습니다.

```java
@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import(OrderJpaTestcontainers.class)
class OrderQueryTests {

    @Autowired
    private OrderRepository orders;

    @Test
    void findsActiveOrdersByChannel() {
        // ...
    }
}
```

`@Import`에는 PostgreSQL만 담은 설정을 따로 두는 편이 좋습니다. 위의 `TestcontainersConfiguration`을 그대로 가져오면 JPA 슬라이스에 Kafka와 Redis 컨테이너까지 딸려 와서, 테스트 하나에 필요 없는 기동 시간을 씁니다.

슬라이스에는 두 가지 성질이 있습니다. 먼저 `@Transactional`이라 각 테스트가 롤백됩니다. 격리는 좋지만 커밋 이후에 벌어지는 일은 볼 수 없습니다. 유니크 제약 위반이 커밋 시점에 터지는지, `@Version`이 증가하는지, 아웃박스 테이블에 행이 남는지는 `@SpringBootTest`에 `TransactionTemplate`을 섞거나 `@Commit`을 붙여 확인해야 합니다. 다음으로, 슬라이스는 컨텍스트 캐시 키가 `@SpringBootTest`와 다릅니다. 같은 설정 클래스를 공유하더라도 컨텍스트가 하나 더 뜰 수 있으니, 슬라이스용 설정을 분리하면 이 비용도 같이 줄어듭니다.

Boot 4에서는 두 애노테이션의 패키지가 바뀝니다. `org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest`와 `org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase`입니다. 3.x의 `org.springframework.boot.test.autoconfigure.*` 경로는 없어집니다.

## 속도: 컨테이너를 몇 번 띄우는가가 전부입니다

컨테이너 테스트가 느린 이유는 대개 코드가 아니라 기동 횟수입니다. 방식별로 몇 번 뜨는지 정리하면 이렇습니다.

| 방식 | 컨테이너 기동 횟수 | 컨텍스트 캐시와의 관계 | 비고 |
| --- | --- | --- | --- |
| `@Container` 인스턴스 필드 | 테스트 메서드마다 | 무관 | 가장 느리지만 상태 오염이 없음 |
| `@Container` 정적 필드 | 테스트 클래스마다 | 캐시된 컨텍스트보다 먼저 정지될 수 있음 | Boot 문서가 경고하는 조합 |
| `@TestConfiguration` + `@Bean` | 캐시된 컨텍스트당 한 번 | 생명주기가 캐시와 일치 | 권장 |
| `@ImportTestcontainers` 인터페이스 | 위와 같음 | 여러 테스트 클래스가 같은 설정 공유 | 선언 중복 제거 |
| 싱글톤(수동 `start()`) | JVM당 한 번 | 종료 순서 보장 없음 | 빠르지만 정리 책임이 생김 |
| reuse | JVM을 넘어 재사용 | 실험적, CI 부적합 | 개발용 |

정적 필드의 함정은 Spring의 컨텍스트 캐시와 Testcontainers의 생명주기가 서로 다른 주기로 움직인다는 점입니다. JUnit은 테스트 클래스가 끝나면 정적 컨테이너를 정지시키지만, Spring은 같은 설정의 `ApplicationContext`를 다음 테스트 클래스에서도 재사용합니다. 그러면 이미 죽은 컨테이너를 가리키는 커넥션 풀이 남고, 다음 테스트나 빈 소멸 콜백에서 "connection refused"가 납니다. Boot 문서가 컨테이너를 빈으로 관리하거나 `@ImportTestcontainers`로 가져오라고 권하는 이유입니다.

여러 테스트 클래스가 같은 컨테이너 선언을 공유하려면 인터페이스에 두고 가져옵니다.

```java
interface SharedContainers {

    @Container
    PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:17-alpine");
}

@TestConfiguration(proxyBeanMethods = false)
@ImportTestcontainers(SharedContainers.class)
class IntegrationTestConfiguration {
}
```

예전에 많이 쓰던 싱글톤 패턴은 이렇게 생겼습니다. 추상 클래스에 정적 컨테이너를 두고 `static` 블록에서 직접 시작합니다.

```java
public abstract class AbstractIntegrationTest {

    static final PostgreSQLContainer<?> POSTGRES =
            new PostgreSQLContainer<>("postgres:17-alpine");

    static {
        POSTGRES.start();
    }

    @DynamicPropertySource
    static void datasource(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
    }
}
```

JVM 하나에서 여러 테스트 클래스가 돌 때 가장 빠른 방식입니다. 대신 컨테이너가 언제 정지되는지, 누가 정리하는지가 코드 밖으로 밀려납니다. CI에서 JVM이 강제 종료되면 컨테이너가 남고, 병렬 실행에서는 데이터가 섞입니다. 요즘은 빈 방식으로 같은 효과를 얻을 수 있으므로, 새로 만드는 테스트에는 권하지 않습니다.

기동 자체를 줄이는 세 가지 방법도 있습니다.

첫째, 컨테이너 여러 개를 병렬로 시작합니다. `spring.testcontainers.beans.startup=parallel`은 3.2부터 있는 설정이고, 기본값은 `sequential`입니다. 컨테이너 세 개를 순서대로 띄우면 그만큼 시간이 더해지므로, 독립적인 컨테이너라면 병렬이 낫습니다. JUnit의 `@Testcontainers(parallel = true)`도 같은 역할이지만, 공식 문서는 JUnit 확장이 순차 실행만 검증되었다고 밝히고 있습니다.

둘째, 컨텍스트 캐시를 깨지 않습니다. 컨테이너 기동보다 비싼 것이 컨텍스트 재생성입니다. 테스트 클래스마다 `@MockitoBean` 조합이나 `@TestPropertySource` 값이 다르면 캐시 키가 달라져 새 컨텍스트가 뜨고, 컨테이너 빈도 다시 만들어집니다. `@DirtiesContext`는 정말 필요할 때만 씁니다.

셋째, reuse입니다. 이미지를 다시 받지 않고 컨테이너를 그대로 재사용합니다. 활성화는 환경 변수 `TESTCONTAINERS_REUSE_ENABLE=true` 또는 홈 디렉터리의 `~/.testcontainers.properties`에 아래 한 줄을 넣고, 컨테이너에 `.withReuse(true)`를 붙입니다.

```properties
testcontainers.reuse.enable=true
```

조건이 까다롭습니다. 컨테이너를 직접 `start()`하고 `stop()`하지 않아야 하므로, JUnit 확장이 정지시키는 `@Container`와는 함께 쓰기 어렵습니다. 공식 문서도 이 기능을 실험적으로 표시하고 CI에는 적합하지 않다고 적고 있습니다. 개발자 노트북에서 반복 실행할 때 쓰고, CI에서는 쓰지 않는 편이 안전합니다.

## CI와 운영 사이에서 만나는 함정

**이미지 태그를 고정합니다.** `latest`를 쓰면 어느 날 테스트가 갑자기 깨지고, 원인은 내 코드가 아닙니다. `postgres:17-alpine`처럼 메이저·태그를 명시하고, 가능하면 digest까지 고정합니다. 사내 레지스트리 미러를 쓰는 조직이라면 이미지 이름 치환을 Testcontainers 설정으로 처리합니다. 이미지 태그 변경과 코드 변경을 같은 커밋에 넣지 않는 것도 원인 추적에 도움이 됩니다.

**Ryuk을 이해합니다.** Testcontainers는 Ryuk이라는 리소스 정리 컨테이너를 띄워 JVM이 죽어도 컨테이너를 회수합니다. Ryuk은 Docker 소켓에 접근해야 하고 privileged 컨테이너로 뜹니다. 이걸 허용하지 않는 환경(일부 쿠버네티스, 제한된 CI)에서는 `TESTCONTAINERS_RYUK_DISABLED=true`로 끄고 직접 정리해야 합니다. 끄면 JVM을 `kill -9`로 죽였을 때 컨테이너가 그대로 남습니다. 러너를 재사용하는 CI라면 디스크가 서서히 차는 형태로 나타납니다.

**Docker 소켓과 네트워크를 확인합니다.** 원격 Docker를 쓰면 `DOCKER_HOST`가 필요하고, Ryuk과 Compose가 봐야 하는 소켓 경로는 `TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE`로 따로 지정합니다. 컨테이너가 노출한 포트에 접근할 호스트 이름은 `TESTCONTAINERS_HOST_OVERRIDE`로 바꿉니다. 테스트를 컨테이너 안에서 돌리는 DinD 구성이라면 소켓을 마운트하거나 dind 서비스를 띄우고 TLS 설정을 맞춰야 합니다. rootless Docker는 privileged 컨테이너와 포트 매핑 제약 때문에 Ryuk이 실패하는 사례가 흔합니다. 이때는 Ryuk을 끄고 소켓 경로를 명시하는 조합이 현실적인 해법입니다.

**포트 충돌은 대개 고정 포트에서 생깁니다.** Testcontainers는 기본적으로 호스트의 빈 포트를 랜덤하게 매핑합니다. 그래서 같은 테스트를 병렬로 돌려도 충돌하지 않습니다. 충돌이 난다면 직접 포트를 고정했거나, 이전 실행의 컨테이너가 남아 있거나, reuse로 띄운 컨테이너가 포트를 잡고 있는 경우입니다. `docker ps`로 잔여 컨테이너를 확인하는 습관이 빠른 진단이 됩니다.

**타임아웃은 늘리기 전에 로그를 봅니다.** 대기 전략의 기본 타임아웃은 60초이고, 이미지 pull은 `pull.timeout`이 120초, 정체 판정은 `pull.pause.timeout`이 30초입니다. 느린 CI에서 이미지가 크면 `.withStartupTimeout(Duration.ofMinutes(3))`으로 늘리거나, 로그 기반 대기로 바꿉니다.

```java
new PostgreSQLContainer<>("postgres:17-alpine")
        .waitingFor(Wait.forLogMessage(".*database system is ready to accept connections.*", 1))
        .withStartupTimeout(Duration.ofMinutes(3));
```

다만 타임아웃 초과 로그에는 대개 컨테이너 로그가 함께 남습니다. 그걸 읽지 않고 시간만 늘리면 실패가 늦어질 뿐입니다. 흔한 원인은 메모리 부족으로 인한 기동 실패, 잘못된 환경 변수, 이미지 아키텍처 불일치(Apple Silicon에서 amd64 전용 이미지)입니다.

**Flyway·Liquibase와 결합할 때를 따로 봅니다.** `@ServiceConnection`이 `FlywayConnectionDetails`까지 만들어 주므로 URL을 중복 지정할 필요가 없습니다. 대신 매 테스트 컨텍스트마다 빈 DB에 마이그레이션 전체가 실행됩니다. 마이그레이션이 검증된다는 장점과 기동 시간이라는 비용이 같이 오므로, 마이그레이션이 수백 개라면 테스트 프로파일에서 baseline을 조정하거나 스키마 덤프를 쓰는 선택을 검토하게 됩니다. reuse를 쓰면 스키마가 남아 있어 두 번째 실행에서 "table already exists"가 납니다. 이때는 `spring.flyway.clean-disabled=false`와 clean을 테스트 프로파일에서만 허용하고, 절대 운영 프로파일에 두지 않아야 합니다.

**Docker가 없는 환경을 조용히 넘기지 않습니다.** `@Testcontainers(disabledWithoutDocker = true)`는 Docker가 없으면 테스트를 실패가 아니라 건너뜀으로 처리합니다. 로컬에서는 편하지만, CI에서 이 옵션이 켜져 있으면 통합 테스트가 한 번도 실행되지 않은 채 초록불이 됩니다. CI에서는 끄고 실패하게 두는 편이 낫습니다.

## 체크리스트

- [ ] 이 테스트가 검증하려는 것이 DB 방언·직렬화·브로커 동작인가. 순수 로직이라면 단위 테스트로 내렸는가.
- [ ] `spring-boot-testcontainers`가 test 스코프에 있는가(`@ServiceConnection`에 필요).
- [ ] Boot 4라면 아티팩트와 패키지가 `testcontainers-` 접두사·기술별 패키지로 바뀌었는가.
- [ ] Kafka 컨테이너가 이미지와 클래스 짝을 지켰는가(`confluentinc`면 `ConfluentKafkaContainer`).
- [ ] `@DataJpaTest`에서 `@AutoConfigureTestDatabase(replace = NONE)`을 잊지 않았는가.
- [ ] 컨테이너를 `@Container` 정적 필드가 아니라 빈으로 관리하고 있는가(컨텍스트 캐시와 생명주기 일치).
- [ ] 슬라이스 테스트에 필요 없는 컨테이너까지 끌고 오지 않았는가.
- [ ] 이미지 태그를 고정했는가. `latest`가 남아 있지 않은가.
- [ ] Ryuk을 끈 환경이라면 잔여 컨테이너 정리 절차가 있는가.
- [ ] CI에 Docker가 없을 때 통합 테스트가 조용히 건너뛰어지지 않는가.
- [ ] Flyway clean이 테스트 프로파일에만 있는가.
- [ ] 컨텍스트 캐시를 깨는 애노테이션 조합이 테스트 클래스마다 다른가.

## 참고 자료

- Spring Boot 레퍼런스(Testcontainers): https://docs.spring.io/spring-boot/reference/testing/testcontainers.html
- Spring Boot 레퍼런스(개발 시점 서비스): https://docs.spring.io/spring-boot/reference/features/dev-services.html
- Spring Boot 3.5 레퍼런스(Testcontainers): https://docs.spring.io/spring-boot/3.5/reference/testing/testcontainers.html
- Spring Boot 3.1의 개선된 Testcontainers 지원: https://spring.io/blog/2023/06/23/improved-testcontainers-support-in-spring-boot-3-1/
- Testcontainers for Java — JUnit 5: https://java.testcontainers.org/test_framework_integration/junit_5/
- Testcontainers for Java — 설정: https://java.testcontainers.org/features/configuration/
- Testcontainers for Java — 재사용 컨테이너(실험적): https://java.testcontainers.org/features/reuse/
- Testcontainers for Java — Kafka 모듈: https://java.testcontainers.org/modules/kafka/
- Testcontainers 2.0.0 릴리스 노트: https://github.com/testcontainers/testcontainers-java/releases/tag/2.0.0
- Spring Boot 관리 의존성 좌표: https://docs.spring.io/spring-boot/appendix/dependency-versions/coordinates.html
