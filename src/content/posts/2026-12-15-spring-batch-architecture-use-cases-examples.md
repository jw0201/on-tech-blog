---
title: "Spring Batch가 무엇이고 언제 쓰는가: Job·Step 구조부터 5.2 실전 코드와 6.x 함정까지"
description: "@Scheduled 루프와 무엇이 다른지부터 JobInstance·JobRepository 메타데이터, Tasklet과 Chunk 모델, Spring Boot 3.5·Batch 5.2 기준 정산 잡 전체 코드(페이징 리더·프로세서·배치 라이터·skip/retry)를 정리합니다. 재시작·멱등성 설계와 Spring Boot 4·Batch 6.x에서 달라진 점도 함께 다룹니다."
pubDate: 2026-12-15
tags: ["Spring Batch", "Spring Boot", "Java", "Batch Processing", "Spring Batch 5"]
series: "spring-batch"
draft: false
---

정산 마감, 일별 통계, 휴면 계정 정리, 리포트 파일 생성. 이런 작업은 요청–응답 API로 만들기 어렵습니다. 응답을 기다리는 사람이 없고, 처리량이 수십만~수천만 건이며, 중간에 죽으면 어디서부터 다시 해야 하는지가 곧 운영 이슈가 됩니다. 그래서 대개 `@Scheduled`를 붙인 메서드 하나와 `for` 루프로 시작합니다.

그렇게 시작한 코드가 문제를 드러내는 지점은 정해져 있습니다. **루프 중간에 예외가 나면 그때까지 처리한 것과 아닌 것이 뒤섞이고**, **다시 실행하면 이미 처리한 건이 두 번 반영되고**, **"어제 그 잡이 몇 건 처리하고 실패했는지"를 아무도 답할 수 없습니다**. Spring Batch는 이 세 가지를 프레임워크 수준에서 해결하려고 만든 도구입니다. 이 글은 그 구조를 먼저 설명하고, Spring Boot 3.5 / Spring Batch 5.2 기준으로 실제 동작하는 코드를 붙인 뒤, 2026년 12월 현재의 버전 지형과 6.x에서 바뀐 함정까지 정리합니다.

## 2026년 12월의 버전 지도

먼저 기준을 맞춥니다. 이 표를 모르고 예제를 검색하면 4.x 문법과 5.x 문법이 섞여서 컴파일조차 되지 않는 코드를 만나게 됩니다.

| Spring Boot | Spring Batch | 상태(2026-12 기준) |
| --- | --- | --- |
| 3.5.x (3.5.16) | 5.2.x (5.2.6) | OSS 지원 2026-06-30 종료. 상용 지원은 계속. 현장에 가장 많이 남아 있는 조합 |
| 4.0.x (4.0.10) | 6.0.x (6.0.6) | OSS 지원 2026-12-31 종료 예정 |
| 4.1.x (4.1.3) | 6.0.x (6.0.6) | OSS 지원 2027-07-31 |
| 4.2.x (4.2.0) | 6.1.0 | 현재 OSS 기본선. Spring Framework 7.1 기반 |

정리하면 이렇습니다. **5.2.6이 5.2 계열의 마지막 패치**이고, 6.0 계열은 6.0.6, 현재 최신은 6.1.0(2025-11-19에 6.0 GA, 2026-11-19에 6.1.0 GA)입니다. Spring Batch 6은 Java 17 이상을 그대로 요구하지만 Spring Framework 7·Jackson 3로 올라가면서 패키지와 동작이 꽤 많이 바뀌었습니다.

이 글의 본문 코드는 **Spring Boot 3.5 / Spring Batch 5.2** 기준입니다. 아직 대부분의 운영 시스템이 이 조합에 있고, 5.2 API가 6.x를 이해하는 기준점이 되기 때문입니다. 6.x 차이는 마지막 절에 모아 따로 적었습니다.

## `@Scheduled`와 무엇이 다른가

Spring Batch를 "스케줄러"로 오해하면 선택을 잘못합니다. 스케줄링은 Spring Batch의 일이 아닙니다. Spring Batch가 제공하는 것은 **한 번의 실행을 안전하게 끝내고, 실패하면 이어서 다시 할 수 있게 만드는 실행 단위**입니다.

| 요구 | `@Scheduled` + 루프 | Spring Batch |
| --- | --- | --- |
| 트랜잭션 경계 | 직접 잡아야 함. 보통 전체를 한 트랜잭션으로 묶어 대형 롤백을 만듦 | 청크(기본 커밋 단위)마다 커밋. 실패 지점까지만 롤백 |
| 재시작 | 어디까지 했는지 저장하는 코드를 직접 작성 | `JobRepository`에 실행 이력과 `ExecutionContext`를 저장하고, 실패한 `Step`부터 재개 |
| 스킵·재시도 | try/catch를 중첩 | 예외 타입 단위로 `skipLimit`·`retryLimit`·`backOffPolicy` 선언 |
| 실행 이력 | 로그를 뒤져야 함 | `BATCH_JOB_EXECUTION`, `BATCH_STEP_EXECUTION`에 상태·건수·소요시간 |
| 운영 조작 | 프로세스를 죽이는 것이 전부 | `JobOperator`로 중지·재시작, `JobExplorer`로 조회 |
| 동시 실행 방지 | 락을 직접 구현 | 같은 `JobInstance`는 동시에 실행되지 않음(`JobExecutionAlreadyRunningException`) |
| 대량 병렬 처리 | 직접 스레드 풀 관리 | 멀티스레드 스텝, 파티셔닝, 원격 청킹 |

반대로 Spring Batch가 과한 경우도 분명합니다.

- **초당 수십~수백 건의 실시간 처리**가 필요하면 배치가 아니라 큐·스트림입니다. 배치는 "모아서 한 번에"가 전제입니다.
- **쿼리 한두 개로 끝나는 짧은 주기 작업**(캐시 갱신, 헬스 체크)에 Job·Step·메타데이터 테이블을 붙이는 것은 유지비만 늘립니다.
- **실행 이력이 필요 없는 1회성 마이그레이션**이라면 스크립트가 낫습니다. 다만 데이터가 크고 중간 실패 가능성이 있다면 다시 배치가 유리해집니다.

판단 기준은 하나로 줄일 수 있습니다. **"이 작업이 중간에 죽었을 때, 어디까지 했는지 사람이 아니라 시스템이 알아야 하는가."** 그렇다면 Spring Batch입니다.

## 구조: JobLauncher → Job → Step → JobRepository

Spring Batch의 도메인은 네 층입니다.

- <strong><code>JobLauncher</code></strong> — `Job`을 실행하는 진입점. Spring Boot에서는 기동 시 `JobLauncherApplicationRunner`가 잡을 실행합니다.
- <strong><code>Job</code></strong> — 하나 이상의 `Step`으로 이루어진 흐름. 순차 실행, 조건 분기(`on("FAILED")`), 병렬 분기(`split`)를 표현합니다.
- <strong><code>Step</code></strong> — 실제 처리 단위. `Tasklet` 하나이거나, 청크 지향 처리(`ItemReader` → `ItemProcessor` → `ItemWriter`)입니다.
- <strong><code>JobRepository</code></strong> — 위 객체들의 상태와 이력을 DB(또는 MongoDB)에 기록. 재시작과 동시 실행 방지의 근거가 여기에 있습니다.

여기서 꼭 구분해야 하는 세 가지가 있습니다. 이름이 비슷해서 실무에서 가장 많이 섞입니다.

| 개념 | 의미 |
| --- | --- |
| `JobInstance` | "2026-12-14 정산"이라는 **논리적 실행 한 건**. 잡 이름 + 식별 파라미터로 유일성이 결정됨 |
| `JobExecution` | 그 인스턴스의 **시도 한 번**. 실패 후 재시작하면 같은 인스턴스에 두 번째 실행이 붙음 |
| `StepExecution` | 각 스텝의 시도. 읽기·쓰기·커밋·스킵 건수가 여기에 남음 |

그래서 **식별 파라미터가 곧 멱등 키**입니다. 업무 날짜(`targetDate`)를 식별 파라미터로 넣으면, 같은 날짜로 두 번 실행했을 때 두 번째는 새 인스턴스가 아니라 첫 인스턴스의 재시작이 됩니다. 이미 성공한 인스턴스라면 `JobInstanceAlreadyCompleteException`이 나고, 데이터는 두 번 반영되지 않습니다. 이 동작이 부담스러운 경우(수동 재실행이 잦은 잡)에는 `run.id` 같은 증가 파라미터를 식별 파라미터에 더합니다.

### 메타데이터 테이블

`JobRepository`가 쓰는 테이블은 여섯 개입니다. 장애 대응은 결국 이 테이블 조회로 시작합니다.

| 테이블 | 내용 |
| --- | --- |
| `<strong><code>BATCH_JOB_INSTANCE</code></strong>` | 잡 이름(`JOB_NAME`)과 파라미터 해시(`JOB_KEY`) |
| `<strong><code>BATCH_JOB_EXECUTION</code></strong>` | 실행 시도별 `STATUS`, `EXIT_CODE`, 시작·종료 시각 |
| `<strong><code>BATCH_JOB_EXECUTION_PARAMS</code></strong>` | 실행에 쓰인 파라미터와 식별 여부(`IDENTIFYING`) |
| `<strong><code>BATCH_STEP_EXECUTION</code></strong>` | 스텝별 `READ_COUNT`, `WRITE_COUNT`, `COMMIT_COUNT`, `ROLLBACK_COUNT`, `FILTER_COUNT`, `*_SKIP_COUNT` |
| `<strong><code>BATCH_JOB_EXECUTION_CONTEXT</code></strong> / `<strong><code>BATCH_STEP_EXECUTION_CONTEXT</code></strong>` | 재시작용 직렬화 상태(어디까지 읽었는지 등) |

운영에서 자주 쓰는 조회는 대략 이렇습니다.

```sql
-- 최근 실행 상태
select e.JOB_EXECUTION_ID, e.STATUS, e.EXIT_CODE, e.START_TIME, e.END_TIME
from BATCH_JOB_EXECUTION e
join BATCH_JOB_INSTANCE i on i.JOB_INSTANCE_ID = e.JOB_INSTANCE_ID
where i.JOB_NAME = 'settlementJob'
order by e.JOB_EXECUTION_ID desc
fetch first 20 rows only;

-- 스텝별 처리 건수 (재처리 규모 판단)
select s.STEP_NAME, s.STATUS, s.READ_COUNT, s.WRITE_COUNT,
       s.READ_SKIP_COUNT, s.PROCESS_SKIP_COUNT, s.WRITE_SKIP_COUNT
from BATCH_STEP_EXECUTION s
join BATCH_JOB_EXECUTION e on e.JOB_EXECUTION_ID = s.JOB_EXECUTION_ID
where e.JOB_EXECUTION_ID = :executionId;
```

스키마 스크립트는 `spring-batch-core` jar 안 `org/springframework/batch/core/schema-*.sql`에 DB별로 들어 있습니다. 개발 환경에서는 Spring Boot가 자동 생성해 주지만(`spring.batch.jdbc.initialize-schema=embedded`가 기본, 임베디드 DB가 아니면 `always`로 지정), **운영에서는 자동 생성을 끄고** Flyway·Liquibase 같은 마이그레이션에 이 스크립트를 복사해 넣는 편이 안전합니다. 여러 애플리케이션이 같은 메타데이터 테이블을 공유할 때 컬럼이 어긋나는 사고를 막을 수 있습니다.

## Tasklet이냐 Chunk냐

Step을 만드는 방법은 두 가지입니다.

**Tasklet**은 "한 번 실행되는 코드 블록"입니다. 정리·삭제·외부 호출처럼 건별 처리가 의미 없을 때 씁니다. 반환값은 `RepeatStatus.FINISHED`(끝) 또는 `CONTINUABLE`(계속)입니다.

```java
@Bean
public Step purgeExpiredTokensStep(JobRepository jobRepository,
                                   PlatformTransactionManager transactionManager,
                                   JdbcTemplate jdbcTemplate) {
    return new StepBuilder("purgeExpiredTokensStep", jobRepository)
            .tasklet((contribution, chunkContext) -> {
                int deleted = jdbcTemplate.update("""
                        delete from refresh_token
                        where expires_at < now() - interval '30 days'
                        """);
                // 실행 이력에 남겨 두면 운영에서 "몇 건 지웠는지" 바로 답할 수 있습니다.
                contribution.getStepExecution().getExecutionContext()
                        .putInt("purgedCount", deleted);
                return RepeatStatus.FINISHED;
            }, transactionManager)
            .build();
}
```

`Tasklet`은 편하지만 대량 데이터에는 위험합니다. `delete` 수십만 건을 한 트랜잭션으로 돌리면 락과 UNDO가 커지고, 실패하면 전부 되돌아갑니다. 이럴 때는 청크 모델로 PK를 페이징해 조금씩 지웁니다.

**Chunk 지향 처리**가 Spring Batch의 본체입니다. 읽기 → 처리 → 쓰기를 청크 단위로 묶고, **청크 크기가 곧 커밋 단위**입니다.

```text
chunk(500)인 경우
read 500건 → process 500건 → write(500건) → commit
read 500건 → process 500건 → write(500건) → commit
...
```

여기서 실무적으로 중요한 성질이 몇 가지 있습니다.

- <strong><code>ItemProcessor</code>가 <code>null</code>을 반환하면 그 항목은 쓰이지 않습니다.</strong> 필터링을 별도 분기 없이 표현할 수 있고, 건수는 `FILTER_COUNT`로 남습니다.
- **읽기·처리 실패는 항목 단위로 다룰 수 있지만, 쓰기 실패는 청크 전체가 대상입니다.** `ItemWriter`는 청크를 통째로 받으므로 어떤 항목이 원인인지 프레임워크가 알 수 없습니다. 스킵 대상 예외로 쓰기가 실패하면 트랜잭션을 롤백하고, 그 청크를 **한 건씩 다시 시도(청크 스캐닝)** 해서 문제 항목만 스킵합니다. 그래서 청크가 크면 쓰기 실패 복구 비용도 커집니다.
- <strong>페이징 리더는 <code>sortKey</code>에 유니크 제약이 있어야 합니다.</strong> 없으면 재시작 시 경계에서 데이터가 누락되거나 중복됩니다.

## 5.2 기준 실전 예제: 일일 정산 잡

전체 형태를 보기 위해, 승인된 결제를 날짜 구간으로 읽어 수수료를 계산하고 정산 테이블에 반영한 뒤 CSV 리포트를 만드는 잡을 작성해 보겠습니다.

### 의존성과 설정

```xml
<dependency>
  <groupId>org.springframework.boot</groupId>
  <artifactId>spring-boot-starter-batch</artifactId>
</dependency>
<dependency>
  <groupId>org.springframework.boot</groupId>
  <artifactId>spring-boot-starter-jdbc</artifactId>
</dependency>
```

```yaml
spring:
  batch:
    jdbc:
      initialize-schema: never      # 운영: Flyway로 관리. 로컬은 always
    job:
      enabled: false                # 외부 스케줄러가 트리거 (기동 시 자동 실행 끔)
      name: settlementJob           # Job 빈이 여러 개일 때 실행할 잡 지정
```

`spring.batch.job.enabled=false`는 실무에서 거의 기본값으로 둡니다. 켜 두면 애플리케이션이 뜰 때마다 잡이 실행되어, 오토스케일링이나 재배포 때 의도치 않은 배치가 돌아갑니다.

### Job과 Step 구성

5.x에서는 `JobBuilderFactory`·`StepBuilderFactory`가 없습니다(5.0에서 deprecated, **5.2에서 완전히 제거**). `JobBuilder`·`StepBuilder`에 `JobRepository`를 직접 넘기고, 청크 스텝에는 `PlatformTransactionManager`도 명시합니다. Spring Boot를 쓴다면 `@EnableBatchProcessing`은 **붙이지 않습니다**. 붙이는 순간 배치 자동 구성(스키마 초기화, 기동 시 실행 포함)이 꺼집니다.

```java
@Configuration
public class SettlementJobConfig {

    @Bean
    public Job settlementJob(JobRepository jobRepository,
                            Step settleStep,
                            Step settlementReportStep,
                            JobParametersValidator settlementParametersValidator) {
        return new JobBuilder("settlementJob", jobRepository)
                .validator(settlementParametersValidator)
                .start(settleStep)
                .next(settlementReportStep)
                .build();
    }

    @Bean
    public JobParametersValidator settlementParametersValidator() {
        DefaultJobParametersValidator validator = new DefaultJobParametersValidator();
        validator.setRequiredKeys(new String[]{"targetDate"});   // 2026-12-14
        return validator;
    }

    @Bean
    public Step settleStep(JobRepository jobRepository,
                           PlatformTransactionManager transactionManager,
                           ItemReader<PaymentRow> settlementReader,
                           ItemProcessor<PaymentRow, SettlementLine> settlementProcessor,
                           ItemWriter<SettlementLine> settlementWriter) {
        return new StepBuilder("settleStep", jobRepository)
                .<PaymentRow, SettlementLine>chunk(500, transactionManager)
                .reader(settlementReader)
                .processor(settlementProcessor)
                .writer(settlementWriter)
                .faultTolerant()
                .retry(DeadlockLoserDataAccessException.class)   // 일시적 락 경합
                .retryLimit(3)                                   // 5.x: 총 시도 3회(재시도 2회)
                .skip(InvalidPaymentException.class)             // 데이터 자체가 잘못된 건
                .skipLimit(100)                                  // 101번째 스킵에서 스텝 실패
                .listener(new SettlementSkipListener())          // 스킵된 건은 반드시 따로 남김
                .build();
    }
}
```

`retry`와 `skip`을 함께 걸면 **재시도가 먼저** 일어나고, 재시도를 모두 소진한 뒤에도 같은 예외가 스킵 가능하면 그때 스킵됩니다. 즉 "일시적 오류는 재시도로 넘기고, 계속 실패하는 건은 스킵으로 격리"가 기본 순서입니다. 돈이 걸린 데이터는 `skip`을 아예 걸지 않는 것이 맞습니다. 스킵은 **원인을 알고 격리할 수 있는 데이터**에만 씁니다.

### 리더: 날짜 파라미터를 받는 페이징 리더

```java
@Configuration
public class SettlementReaderConfig {

    @Bean
    @StepScope   // jobParameters를 주입하려면 step 범위여야 합니다.
    public ItemReader<PaymentRow> settlementReader(
            DataSource dataSource,
            @Value("#{jobParameters['targetDate']}") String targetDate) throws Exception {

        LocalDate date = LocalDate.parse(targetDate);
        Map<String, Object> params = new HashMap<>();
        params.put("from", date.atStartOfDay());
        params.put("to", date.plusDays(1).atStartOfDay());

        SqlPagingQueryProviderFactoryBean provider = new SqlPagingQueryProviderFactoryBean();
        provider.setDataSource(dataSource);
        provider.setSelectClause("select id, merchant_id, amount, approved_at");
        provider.setFromClause("from payment");
        provider.setWhereClause("where status = 'APPROVED' and approved_at >= :from and approved_at < :to");
        provider.setSortKey("id");          // 유니크해야 재시작 시 누락이 없습니다.
        provider.afterPropertiesSet();

        return new JdbcPagingItemReaderBuilder<PaymentRow>()
                .name("settlementReader")
                .dataSource(dataSource)
                .queryProvider(provider.getObject())
                .parameterValues(params)
                .pageSize(500)              // 청크 크기와 맞추면 커밋당 쿼리 1회
                .rowMapper((rs, rowNum) -> new PaymentRow(
                        rs.getLong("id"),
                        rs.getLong("merchant_id"),
                        rs.getBigDecimal("amount"),
                        rs.getTimestamp("approved_at").toLocalDateTime()))
                .build();
    }
}
```

`JdbcPagingItemReader`는 `open()` 호출 사이에서는 스레드 안전하지만, 상태를 저장하기 때문에 <strong>멀티스레드 스텝에서 쓰려면 <code>saveState=false</code></strong> 로 두어야 합니다(그 대신 재시작은 포기합니다). 커서 기반 `JdbcCursorItemReader`는 `ResultSet`과 커넥션을 들고 있으므로 스레드 공유가 더 위험합니다. JPA 엔티티를 그대로 읽어야 하면 `JpaPagingItemReader`를 쓰는데, 페이지를 읽을 때마다 영속성 컨텍스트를 flush·clear하므로 엔티티는 준영속 상태가 됩니다. 변경을 저장하려면 `merge`를 명시해야 합니다.

### 입력이 파일일 때

외부에서 받은 CSV를 적재하는 잡이라면 `FlatFileItemReader`를 앞에 둡니다. 이때 파싱 실패는 **원본 데이터의 문제**이므로 재시도가 아니라 스킵 대상입니다.

```java
@Bean
@StepScope
public FlatFileItemReader<PaymentRow> paymentCsvReader(
        @Value("#{jobParameters['sourceFile']}") String sourceFile) {

    DelimitedLineTokenizer tokenizer = new DelimitedLineTokenizer();
    tokenizer.setNames("id", "merchant_id", "amount", "approved_at");

    return new FlatFileItemReaderBuilder<PaymentRow>()
            .name("paymentCsvReader")
            .resource(new FileSystemResource(sourceFile))
            .encoding("UTF-8")
            .linesToSkip(1)                       // 헤더
            .lineTokenizer(tokenizer)
            // 레코드처럼 setter가 없는 타입은 BeanWrapperFieldSetMapper 대신 람다로 직접 맵핑합니다.
            .fieldSetMapper(fieldSet -> new PaymentRow(
                    Long.parseLong(fieldSet.readString("id")),
                    Long.parseLong(fieldSet.readString("merchant_id")),
                    new BigDecimal(fieldSet.readString("amount")),
                    LocalDateTime.parse(fieldSet.readString("approved_at"))))
            .build();
}

// 스텝 쪽에서는 FlatFileParseException을 스킵 대상으로 지정합니다.
// .faultTolerant().skip(FlatFileParseException.class).skipLimit(50)
```

`FlatFileItemReader`는 `saveState`가 켜져 있으면 재시작 시 마지막으로 읽은 줄부터 이어 읽습니다. 원본 파일이 교체되었는데 같은 인스턴스를 재시작하면 엉뚱한 줄부터 읽게 되므로, **파일 파라미터는 식별 파라미터로 두고 파일 내용의 변경을 감지(체크섬·행 수)하는 검증 스텝**을 앞에 두는 편이 안전합니다.

### `@StepScope`와 `@JobScope`

`@StepScope` 빈은 스텝이 시작될 때 생성되므로 `jobParameters`, `stepExecutionContext`를 주입할 수 있습니다. 리더·라이터·프로세서 중 상태를 가진 컴포넌트는 이 범위로 두는 것이 기본입니다.

`@JobScope`는 잡 실행 단위로 한 번 생성됩니다. 스텝 정의 자체를 잡 범위로 두면 **청크 크기처럼 잡 파라미터로 바뀌는 스텝 설정**을 표현할 수 있습니다.

```java
@Bean
@JobScope
public Step settleStep(JobRepository jobRepository,
                       PlatformTransactionManager transactionManager,
                       @Value("#{jobParameters['chunkSize']}") int chunkSize,
                       ItemReader<PaymentRow> settlementReader,
                       ItemWriter<SettlementLine> settlementWriter) {
    return new StepBuilder("settleStep", jobRepository)
            .<PaymentRow, SettlementLine>chunk(chunkSize, transactionManager)
            .reader(settlementReader)
            .writer(settlementWriter)
            .build();
}
```

주의할 점은 잡 범위 프록시를 다른 일반 빈에 주입하면 프록시가 그대로 전달된다는 것입니다. 스텝을 잡 범위로 쓸 때는 스텝을 직접 참조하는 잡 빈에서만 쓰고, 스텝 내부 컴포넌트는 다시 `@StepScope`로 두는 구성을 권합니다.

### 프로세서와 라이터

```java
@Component
public class SettlementProcessor implements ItemProcessor<PaymentRow, SettlementLine> {

    private static final BigDecimal FEE_RATE = new BigDecimal("0.023");

    @Override
    public SettlementLine process(PaymentRow row) {
        if (row.amount().signum() <= 0) {
            throw new InvalidPaymentException(row.id());   // skip 대상
        }
        BigDecimal fee = row.amount().multiply(FEE_RATE).setScale(0, RoundingMode.DOWN);
        return new SettlementLine(row.id(), row.merchantId(), row.amount(), fee, row.approvedAt());
    }
}
```

```java
@Bean
public ItemWriter<SettlementLine> settlementWriter(DataSource dataSource) {
    return new JdbcBatchItemWriterBuilder<SettlementLine>()
            .dataSource(dataSource)
            .sql("""
                 insert into settlement_line
                     (payment_id, merchant_id, amount, fee, settled_at)
                 values (?, ?, ?, ?, ?)
                 on conflict (payment_id) do update
                     set amount = excluded.amount,
                         fee = excluded.fee,
                         settled_at = excluded.settled_at
                 """)
            .itemPreparedStatementSetter((item, ps) -> {
                ps.setLong(1, item.paymentId());
                ps.setLong(2, item.merchantId());
                ps.setBigDecimal(3, item.amount());
                ps.setBigDecimal(4, item.fee());
                ps.setTimestamp(5, Timestamp.valueOf(item.settledAt()));
            })
            .assertUpdates(false)
            .build();
}
```

여기서 `on conflict ... do update`(PostgreSQL 기준)가 **멱등성의 절반**입니다. 잡이 청크 3개를 커밋한 뒤 죽어서 재시작하면 앞의 청크를 다시 읽습니다. 쓰기가 upsert가 아니면 그 구간이 두 번 들어갑니다. MySQL이면 `on duplicate key update`, Oracle이면 `merge`를 씁니다.

### 리포트 스텝

```java
@Bean
@StepScope
public FlatFileItemWriter<SettlementLine> settlementCsvWriter(
        @Value("#{jobParameters['targetDate']}") String targetDate) {

    // 레코드는 getter가 없으므로 필드 추출기를 람다로 지정합니다.
    FieldExtractor<SettlementLine> extractor = item -> new Object[]{
            item.paymentId(), item.merchantId(), item.amount(), item.fee(), item.settledAt()};

    DelimitedLineAggregator<SettlementLine> aggregator = new DelimitedLineAggregator<>();
    aggregator.setDelimiter(",");
    aggregator.setFieldExtractor(extractor);

    return new FlatFileItemWriterBuilder<SettlementLine>()
            .name("settlementCsvWriter")
            .resource(new FileSystemResource("out/settlement-" + targetDate + ".csv"))
            .encoding("UTF-8")
            .shouldDeleteIfExists(true)
            .headerCallback(w -> w.write("payment_id,merchant_id,amount,fee,settled_at"))
            .lineAggregator(aggregator)
            .build();
}
```

파일 쓰기는 DB와 달리 "커밋"이 없습니다. 그래서 리포트는 **임시 파일에 쓰고 잡이 성공한 뒤 최종 경로로 옮기는** 방식이 안전합니다. 부분 파일이 다운스트림으로 배포되는 사고를 막습니다. `FlatFileItemWriter`는 상태를 가지므로(재시작 위치 기억) 멀티스레드에서 공유하면 안 되고, 스텝 범위 빈으로 두는 것이 기본입니다.

## 재시작·멱등성·파라미터 설계

배치 운영에서 사고의 대부분은 코드가 아니라 이 설계에서 나옵니다.

**1) 무엇이 식별 파라미터인지 정합니다.** `targetDate`처럼 "업무적으로 다른 실행"을 가르는 값만 식별로 둡니다. `requestedBy`, `dryRun` 같은 값은 `JobParametersBuilder.addString("dryRun", "true", false)`처럼 비식별로 넣어야 재시작 시 같은 인스턴스로 이어집니다.

**2) 재시작은 같은 파라미터로 다시 실행하는 것입니다.** 실패한 인스턴스에 새 실행이 붙고, 기본 동작은 **실패한 스텝부터** 이어집니다. 이미 성공한 스텝을 다시 돌리고 싶으면 그 스텝에 `allowStartIfComplete(true)`를 줍니다. 반대로 재시작을 아예 막고 싶으면 `JobBuilder...#preventRestart()`를 쓰고, 이때 재시작 시도는 `JobRestartException`이 됩니다.

**3) 같은 식별 파라미터로 성공한 잡을 다시 돌리면 실패합니다.** `JobInstanceAlreadyCompleteException`입니다. 의도된 동작이고, 데이터를 두 번 반영하지 않는 안전장치입니다. 수동 재처리가 필요하면 `RunIdIncrementer`(5.2에서 사용 가능, `run.id`를 1부터 증가) 같은 `JobParametersIncrementer`를 붙여 새 인스턴스를 만듭니다.

```java
@Bean
public Job settlementJob(JobRepository jobRepository, Step settleStep) {
    return new JobBuilder("settlementJob", jobRepository)
            .incrementer(new RunIdIncrementer())   // run.id가 식별 파라미터에 추가됨
            .start(settleStep)
            .build();
}
```

주의할 점은, 인크리멘터를 붙이면 **재시작도 새 인스턴스로 시작**된다는 것입니다. 실패 후 "이어서" 돌리고 싶은 잡에는 붙이지 않는 것이 맞습니다.

**4) 재시작 시 중복을 막는 책임은 결국 쓰기에 있습니다.** Spring Batch가 보장하는 것은 "커밋된 청크는 다시 읽지 않는다"까지입니다. 그 사이에 외부 API 호출, 파일 append, 알림 발송이 끼면 중복은 프레임워크가 막아 주지 않습니다. 처리 로그 테이블에 멱등 키(`payment_id` 등)를 두고 upsert하거나, 발송 로그를 먼저 남기고 발송하는 순서로 설계해야 합니다.

**5) <code>ExecutionContext</code>는 만능이 아닙니다.** 리더의 위치처럼 프레임워크가 쓰는 값은 자동으로 저장되지만, 업무 상태를 여기에 넣으면 스텝 재시작 시 덮어쓰기·누적 규칙을 직접 관리해야 합니다. 업무 진행 상태는 별도 테이블이 낫습니다.

## 실무 활용 사례

| 시나리오 | 구성 | 설계 포인트 |
| --- | --- | --- |
| 일일 정산·대량 결제 마감 | 페이징 리더(날짜 구간) → 계산 프로세서 → upsert 라이터 | 금액 데이터는 skip 금지. 식별 파라미터는 업무 날짜. 쓰기는 반드시 멱등 |
| 일/월 통계·로그 집계 | 구간 리더 → 집계 프로세서 → 집계 테이블 upsert, 또는 Tasklet + `insert into ... select` | 재집계를 전제로 "삭제 후 삽입" 또는 upsert. 파티셔닝으로 날짜·샤드 분할 |
| 휴면·만료 데이터 정리 | PK 페이징 리더 → 삭제 라이터, 또는 작은 배치의 Tasklet 반복 | 대량 `delete` 한 방은 락·UNDO 폭증. 삭제 전 아카이빙 스텝을 앞에 둠 |
| 대량 리포트 파일(CSV) | DB 리더 → 라이터, `FlatFileItemWriter` | 임시 파일 → 최종 경로 이동. 인코딩·헤더·구분자 계약을 테스트로 고정 |
| 대량 알림·메일 발송 | 리더 → 프로세서(수신자 검증·템플릿) → 발송 라이터 | 발송 로그 선기록, 잘못된 주소는 skip, 재시작 중복 발송 차단 |
| 외부 시스템 동기화 | 리더(대상 목록) → 프로세서(API 호출) → 라이터(결과 기록) | 청크 작게, `backOffPolicy`로 재시도 간격, 레이트리밋은 동시성으로 제어 |

공통점은 **읽기 쪽에서 재시작 지점을 만들 수 있는 키(PK·날짜)가 있어야 한다**는 것입니다. 그 키가 없으면 어떤 프레임워크를 써도 재시작은 "처음부터 다시"가 됩니다.

## 스케줄링과 실행 위치

Spring Batch에는 스케줄러가 없습니다. 실무에서는 셋 중 하나를 씁니다.

- **쿠버네티스 CronJob**: 잡마다 파드를 띄워 `java -jar app.jar targetDate=2026-12-14`로 실행. 가장 흔하고, 실패 시 파드 로그와 종료 코드가 남습니다. `spring.batch.job.enabled=false`로 두고 잡 이름은 `spring.batch.job.name`으로 고정합니다.
- **Jenkins·Airflow·사내 스케줄러**: 프로세스를 띄우는 방식은 같고, 의존 잡 순서를 스케줄러가 관리합니다.
- <strong>애플리케이션 내부 <code>@Scheduled</code></strong>: 상시 구동 서비스에 배치를 붙이는 형태. 편하지만 인스턴스가 여러 개면 동시 실행 문제가 생깁니다. 이때는 같은 `JobInstance`가 이미 실행 중이면 `JobExecutionAlreadyRunningException`으로 막히므로 이중 실행은 방지되지만, **파드마다 잡을 시도하는 구조 자체**가 지저분해집니다.

명령줄 인자에 관한 함정이 하나 있습니다. Spring Boot는 `--`로 시작하는 인자를 애플리케이션 설정으로 먹습니다. 배치 파라미터는 `--targetDate=...`가 아니라 <strong><code>targetDate=2026-12-14</code></strong> 형태로 넘겨야 잡에 도달합니다. 그리고 실패한 잡을 재시작할 때는 **식별·비식별 파라미터를 모두 다시 지정**해야 합니다. 비식별 파라미터는 이전 실행에서 복사되지 않습니다.

운영 조작은 `JobOperator`로 합니다.

```java
// 실행 중인 인스턴스 확인 후 중지 — 다음 커밋 경계에서 STOPPED로 멈춥니다.
jobOperator.stop(executionId);

// 실패/중지된 실행 재시작 (5.2는 실행 ID를 받습니다. 6.x는 JobExecution을 받는 오버로드도 있습니다)
long restartedId = jobOperator.restart(executionId);

// 특정 잡의 실행 이력 조회
List<JobExecution> executions = jobExplorer.getJobExecutions(jobInstance);
Set<JobExecution> running = jobExplorer.findRunningJobExecutions("settlementJob");
```

## 병렬 처리: 멀티스레드보다 파티셔닝이 먼저

5.x에서 병렬 처리는 두 가지로 시작합니다.

**멀티스레드 스텝**은 `taskExecutor`를 붙입니다. 5.x에서는 **스레드마다 청크를 읽고·처리하고·쓰기** 때문에 리더와 라이터가 스레드 안전해야 합니다. 대부분의 기본 리더·라이터는 그렇지 않으므로 `SynchronizedItemStreamReader`로 감싸거나, 페이징 리더에 `saveState=false`를 주고 스레드별로 상태를 분리해야 합니다. 그리고 `throttleLimit`은 5.0에서 deprecated입니다(기본 4). 스레드 수는 `TaskExecutor` 쪽에서 제한합니다.

```java
@Bean
public Step settleStepParallel(JobRepository jobRepository,
                               PlatformTransactionManager transactionManager,
                               TaskExecutor batchTaskExecutor) {
    return new StepBuilder("settleStep", jobRepository)
            .<PaymentRow, SettlementLine>chunk(500, transactionManager)
            .reader(settlementReader())      // JdbcPagingItemReader + saveState=false
            .processor(settlementProcessor())
            .writer(settlementWriter())
            .taskExecutor(batchTaskExecutor)
            .build();
}
```

**파티셔닝**은 데이터를 논리적으로 쪼개 각 파티션이 독립된 스텝 실행을 갖게 합니다. 스레드 안전 문제가 사라지고, 파티션별 실패를 따로 볼 수 있어 대량 잡에서는 이쪽이 기본 선택입니다. 관리 스텝이 `Partitioner`로 파티션 컨텍스트를 만들고, 워커 스텝이 `#{stepExecutionContext['fromId']}` 같은 값으로 자기 구간만 읽습니다.

```java
@Bean
public Step settleManagerStep(JobRepository jobRepository, Step settleWorkerStep,
                             TaskExecutor batchTaskExecutor) {
    return new StepBuilder("settleManagerStep", jobRepository)
            .partitioner("settleWorkerStep", new SettlementPartitioner(dataSource))
            .step(settleWorkerStep)
            .gridSize(8)
            .taskExecutor(batchTaskExecutor)
            .build();
}
```

정리하면 판단 순서는 **단일 스레드로 충분한지 측정 → 부족하면 파티셔닝 → 스레드 안전이 확보된 컴포넌트에서만 멀티스레드**입니다. 공식 문서도 "수백 MB 파일은 표준 하드웨어에서 1분 이내에 처리된다"며 먼저 단순 구현을 측정하라고 권합니다.

## 관측성

Spring Batch 5.2는 별도 설정 없이 Micrometer 지표를 전역 레지스트리에 등록합니다. 접두사는 `spring.batch`입니다.

| 지표 | 내용 |
| --- | --- |
| `spring.batch.job` | 잡 실행 시간(`name`, `status`) |
| `spring.batch.step` | 스텝 실행 시간(`name`, `job.name`, `status`) |
| `spring.batch.item.read` / `.process` / `.chunk.write` | 단계별 소요 시간 |
| `spring.batch.job.active` / `spring.batch.step.active` | 현재 실행 중인 잡·스텝 |

알람은 지표보다 테이블이 빠를 때가 많습니다. "어젯밤 정산 잡이 `COMPLETED`가 아니다"를 `BATCH_JOB_EXECUTION`에서 확인하는 배치 모니터링 쿼리 하나가, 대시보드 여러 장보다 장애 대응에 직접적입니다.

## 6.x(Spring Boot 4)에서 달라진 것

마이그레이션을 검토한다면 아래 항목을 먼저 확인해야 합니다. 6.x는 단순 버전업이 아니라 **기본값과 실패 의미가 바뀐** 릴리스입니다.

| 항목 | 5.2 (Boot 3.5) | 6.x (Boot 4.x) |
| --- | --- | --- |
| 인프라 기본값 | JDBC `JobRepository`(DataSource 필요) | 기본이 **resourceless**(메타데이터 저장 안 함). JDBC를 쓰려면 `spring-boot-starter-batch-jdbc` 또는 `@EnableJdbcJobRepository` |
| 인프라 애노테이션 | `@EnableBatchProcessing`이 JDBC 기준 | `@EnableBatchProcessing` + `@EnableJdbcJobRepository` / `@EnableMongoJobRepository`로 분리 |
| 편의 인터페이스 | `JobRepository`와 `JobExplorer`, `JobLauncher`와 `JobOperator`가 별개 | `JobRepository`가 `JobExplorer`를, `JobOperator`가 `JobLauncher`를 상속(구 인터페이스는 deprecated) |
| 청크 스텝 빌더 | `chunk(500, transactionManager)` | `chunk(500).transactionManager(tx)`. 구 호출은 deprecated지만 5.x 동작 유지 |
| 재시도 한도 의미 | `retryLimit(3)` = **총 시도 3회** | 새 구현에서 `retryLimit(3)` = **재시도 3회(총 4회)**. 기존과 같게 하려면 2 |
| 쓰기 재시도 방식 | 청크 트랜잭션 롤백 후 재생(stateful) | 같은 트랜잭션 안에서 재호출(stateless). 부작용이 남는 쓰기는 재시도하면 안 됨 |
| 리스너 예외 | 스킵·재시도 대상이 될 수 있었음 | **치명적 실패**로 처리(`FatalStepExecutionException`). 스킵되지 않음 |
| `ChunkListener` 시점 | `afterChunk`는 커밋 이후 | 세 콜백 모두 청크 트랜잭션 안 |
| 지표 | 전역 레지스트리에 자동 등록 | `ObservationRegistry` 빈을 직접 정의해야 수집 |
| 패키지 | `org.springframework.batch.item.*` | `org.springframework.batch.infrastructure.item.*` 로 이동 |
| 메타데이터 시퀀스 | `BATCH_JOB_SEQ` | `BATCH_JOB_INSTANCE_SEQ` |
| 기존 실패 인스턴스 | — | 5.x에서 실패한 인스턴스는 6.x에서 **재시작 불가**(파라미터 직렬화 형식 변경) |

특히 위험한 두 가지를 강조하면 이렇습니다.

**첫째, Boot 4로 올리면서 JDBC 저장소를 잊는 경우입니다.** 기본이 resourceless이므로 잡은 잘 돌지만 실행 이력이 남지 않고 재시작도 되지 않습니다. 운영에서 "왜 재시작이 안 되지"를 만나기 전에, `JobRepository` 빈이 `JdbcJobRepository`인지 확인해야 합니다.

**둘째, 재시도 의미 변경입니다.** 5.x에서 `retryLimit(3)`이던 코드를 그대로 두면 6.x 새 구현에서는 시도가 한 번 더 늘어납니다. 또한 6.x는 청크 트랜잭션을 롤백하지 않고 같은 트랜잭션에서 재호출하므로, `JPA flush` 실패나 PostgreSQL처럼 트랜잭션이 abort되는 오류는 재시도로 복구되지 않습니다. 이 경우는 재시도가 아니라 **스킵**으로 분류해야 합니다. 5.x 동작을 유지하려면 deprecated된 `chunk(size, transactionManager)`를 쓰면 되지만, 그 구현은 6 세대 내에 유지보수 대상에서 빠집니다.

6.x 코드는 형태만 보면 이렇게 달라집니다.

```java
// Spring Boot 4 / Spring Batch 6
@Configuration
@EnableBatchProcessing
@EnableJdbcJobRepository(dataSourceRef = "batchDataSource")
public class SettlementJobConfig {

    @Bean
    public Step settleStep(JobRepository jobRepository,
                           PlatformTransactionManager transactionManager) {
        return new StepBuilder("settleStep", jobRepository)
                .<PaymentRow, SettlementLine>chunk(500)      // 새 ChunkOrientedStep 구현
                .transactionManager(transactionManager)
                .reader(settlementReader())
                .processor(settlementProcessor())
                .writer(settlementWriter())
                .faultTolerant()
                .retry(DeadlockLoserDataAccessException.class)
                .retryLimit(2)                               // 5.x의 3회 시도와 동일
                .skip(InvalidPaymentException.class)
                .skipLimit(100)
                .build();
    }
}
```

## 체크리스트

- [ ] 이 작업이 정말 배치인가. 실시간 처리·단순 주기 작업을 배치로 만들고 있지는 않은가.
- [ ] 식별 파라미터가 업무의 "다른 실행" 기준과 일치하는가. `dryRun`·`requestedBy`는 비식별인가.
- [ ] 같은 파라미터로 성공한 잡을 다시 돌렸을 때 `JobInstanceAlreadyCompleteException`이 나는 것을 의도한 동작으로 받아들이는가.
- [ ] 재시작을 전제로 쓰기가 멱등한가(upsert, 멱등 키, 발송 로그 선기록).
- [ ] 청크 크기가 트랜잭션 크기라는 것을 인지하고 있는가. 리더 `pageSize`와 맞췄는가.
- [ ] 페이징 리더의 `sortKey`에 유니크 제약이 있는가.
- [ ] `skip`을 건 대상이 "격리해도 되는 데이터"인가. 금액·정산 데이터에 skip을 걸지 않았는가.
- [ ] 스킵된 항목을 `SkipListener`로 별도 저장·알림하고 있는가.
- [ ] `@EnableBatchProcessing`을 Boot에서 습관적으로 붙이지 않았는가(자동 구성이 꺼짐).
- [ ] 운영 DB의 배치 스키마를 자동 생성에 맡기지 않고 마이그레이션으로 관리하는가.
- [ ] 멀티스레드 스텝의 리더·라이터가 스레드 안전한가. 아니라면 파티셔닝으로 바꿀 수 있는가.
- [ ] `spring.batch.job.enabled`와 잡 이름을 의도대로 설정했는가(재배포 시 의도치 않은 실행 방지).
- [ ] Boot 4 마이그레이션 시 JDBC `JobRepository` 구성과 `retryLimit` 의미 변화를 확인했는가.

## 참고 자료

- Spring Batch 5.2 레퍼런스(청크 처리): https://docs.spring.io/spring-batch/reference/5.2/step/chunk-oriented-processing.html
- Spring Batch 5.2 레퍼런스(확장과 병렬 처리): https://docs.spring.io/spring-batch/reference/5.2/scalability.html
- Spring Batch 5.2 레퍼런스(메타데이터 스키마): https://docs.spring.io/spring-batch/reference/5.2/schema-appendix.html
- Spring Batch 5.0 마이그레이션 가이드: https://github.com/spring-projects/spring-batch/wiki/Spring-Batch-5.0-Migration-Guide
- Spring Batch 6.0 마이그레이션 가이드: https://github.com/spring-projects/spring-batch/wiki/Spring-Batch-6.0-Migration-Guide
- Spring Batch 6.0 GA 발표: https://spring.io/blog/2025/11/19/spring-batch-6-0-0-ga/
- Spring Boot — Batch Applications(how-to): https://docs.spring.io/spring-boot/how-to/batch.html
