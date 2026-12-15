---
title: "Vercel은 Next.js 전용이 아니다: 2026년 12월 기준 기능 총정리와 실무 선택 기준"
description: "\"Vercel은 Next.js 전용인가?\"라는 질문에서 시작해 공식 문서를 직접 확인했습니다. Astro·SvelteKit·Nuxt·Remix·Angular부터 FastAPI·Go·Ruby·Rust·OCI 컨테이너까지의 지원 범위, Preview 배포와 Instant Rollback·Rolling Releases, Fluid Compute의 과금 모델, Cron Jobs가 Schedules로 바뀐 현재 상태, Beta인 Queues·Daemons, 스토리지 재편(Vercel KV·Postgres 종료와 Marketplace), AI SDK·AI Gateway·v0, Observability·Firewall까지 명칭과 제약을 2026년 12월 16일 기준 공식 문서로 검증해 정리합니다. 마지막에는 벤더 락인·장기 실행·비용·콜드 스타트를 기준으로 언제 Vercel이 맞고 언제 아닌지 판단표를 붙였습니다."
pubDate: 2026-12-16
tags: ["Vercel", "Next.js", "Serverless", "Deployment", "Astro", "DevOps"]
draft: false
---

"Vercel은 Next.js 하려고 쓰는 거죠?" 이 질문은 절반만 맞습니다. Next.js를 만든 회사가 운영하는 플랫폼이고, Next.js를 쓰면 가장 매끄럽게 동작하는 것도 사실입니다. 하지만 2026년 12월 현재 Vercel의 공식 문서 첫 화면은 Next.js가 아니라 <strong>다섯 개의 서로 다른 프레임워크 예제</strong>로 시작합니다. Next.js, SvelteKit, Nuxt, Hono, FastAPI입니다. 같은 <strong><code>/api/hello</code></strong> 엔드포인트를 각 프레임워크의 관례대로 작성한 파일이 나란히 놓여 있고, 문서는 "이 파일들에는 Vercel 전용 코드가 없다"고 명시합니다. 프레임워크를 감지해서 빌드를 알아서 구성한다는 것이 요점입니다.

이 글은 그 지점에서 출발해 Vercel이 실제로 무엇을 제공하는지 카테고리별로 정리합니다. 방법은 단순합니다. 2026년 12월 16일 기준 <strong><code>vercel.com/docs</code></strong>의 각 제품 문서를 직접 열어 명칭·제약·과금 조건을 확인했고, 확인되지 않은 것은 쓰지 않았습니다. 그 과정에서 브랜드가 바뀐 것들이 꽤 나왔습니다. <strong>Edge Config는 Global Config로</strong> 이름이 바뀌었고, <strong>Attack Challenge Mode는 Attack Mode로</strong> 정리되었고, <strong>Cron Jobs는 "legacy"로 표시되며 Schedules로 이전</strong>되는 중입니다. 오래된 블로그 글을 보고 판단하면 틀리는 지점들입니다.

한 가지 먼저 밝혀 둡니다. 이 글은 기능 목록이지 벤치마크가 아닙니다. 같은 워크로드를 Vercel·AWS·Cloudflare에 올려 비교한 수치가 아니라, 공식 문서에 적힌 한도와 동작을 읽고 실무 판단 기준으로 재구성한 것입니다. 숫자는 전부 문서에 있는 값이고, "그래서 언제 쓰면 되는가"는 제 판단입니다.

## 먼저 결론: Vercel은 Next.js 전용이 아닙니다

짧게 정리하면 이렇습니다.

- <strong>프레임워크</strong>: Next.js, SvelteKit, Nuxt, TanStack Start, Astro, Remix, React Router, Vite, Angular, Vue, SolidStart, Gatsby, Hugo, Eleventy, Jekyll, Express, Fastify, NestJS, Hono, Elysia, FastAPI, Flask, Django, FastHTML, Go, Container 등 수십 개의 프리셋이 있습니다.
- <strong>런타임</strong>: Node.js, Bun, Python(ASGI/WSGI), Rust, Go, Ruby, Wasm, Edge, 그리고 OCI 컨테이너까지 공식 지원합니다.
- <strong>프리셋이 없는 프레임워크</strong>도 "Other" 프리셋으로 빌드 명령과 출력 디렉터리만 지정하면 배포됩니다. 더 나아가 <strong><code>.vercel/output</code></strong> 디렉터리를 직접 만드는 <strong>Build Output API</strong>로 플랫폼 기능(Functions·Routing·Caching)을 전부 쓸 수 있습니다. 프레임워크 제작자를 위한 공식 경로입니다.

즉 "Next.js 전용"이 아니라, <strong>Next.js에 가장 많은 최적화가 들어가 있고 나머지도 1급으로 지원하는</strong> 구조입니다. 이 차이는 실무에서 꽤 중요합니다. 지원은 하지만 최적화의 정도가 다르고, 그 차이가 번들 크기·콜드 스타트·기능 지원 매트릭스로 나타납니다.

## 1. 지원 범위 — 프레임워크, 런타임, 그리고 '프리셋이 없을 때'

### 프론트엔드·풀스택 프레임워크

문서의 지원 매트릭스는 대표 8종(Next.js, SvelteKit, Nuxt, TanStack, Astro, Remix, Vite, CRA)에 대해 인프라 기능별 지원 여부를 표로 제공합니다. 전체 프리셋 목록은 그보다 훨씬 넓습니다.

| 계열 | 프리셋 예 |
| --- | --- |
| React 계열 | Next.js, React Router, Remix, Gatsby, CRA, Docusaurus, Storybook, UmiJS, Preact |
| Vue 계열 | Nuxt, Vue.js, VitePress, VuePress, Gridsome, Saber |
| 그 외 SPA·SSG | SvelteKit, Astro, SolidStart, Angular, Ember.js, Hugo, Eleventy, Jekyll, Zola, Hexo, Middleman, Scully, Stencil |
| 백엔드·API | Express, Fastify, Koa, NestJS, Hono, Elysia, Nitro, H3, FastAPI, Flask, Django, FastHTML, Go, Python |
| AI·에이전트 | Mastra, eve, xmcp, Sanity |
| 그 외 | Container(Dockerfile), Services, Factory(Eve) |

프리셋의 역할은 단순합니다. 빌드 명령과 출력 디렉터리를 고르는 것입니다. 그래서 프리셋이 없어도 "Other"를 선택하고 두 값만 넣으면 배포가 됩니다. 이 구조를 이해하면 "우리 스택도 되나"라는 질문의 답은 대부분 "된다, 빌드 산출물만 맞추면"이 됩니다.

### 함수 런타임

Vercel Functions가 공식 지원하는 런타임은 다음과 같습니다.

| 런타임 | 설명 |
| --- | --- |
| Node.js | 엔트리포인트의 의존성을 번들링해 함수로 만듭니다 |
| Bun | Bun 엔트리포인트를 동일하게 번들링합니다 |
| Python | ASGI·WSGI 애플리케이션(FastAPI, Flask, Django)을 함수로 실행합니다 |
| Rust | <strong><code>vercel_runtime</code></strong> 크레이트를 사용하는 엔트리포인트를 컴파일합니다 |
| Go | 단일 HTTP 핸들러를 정의한 Go 프로그램을 함수로 만듭니다 |
| Ruby | 단일 HTTP 핸들러를 정의한 Ruby 프로그램을 지원합니다 |
| Wasm | 미리 컴파일된 WebAssembly 프로그램을 실행합니다 |
| Edge | V8 기반. 컨테이너나 VM 없이 격리된 실행 환경에서 동작합니다 |
| Container | Dockerfile·Containerfile로 만든 OCI 이미지를 그대로 실행합니다 |

프레임워크가 없는 프로젝트에서 루트에 Dockerfile만 있으면 Container 런타임으로 인식됩니다. 즉 "Vercel은 프론트엔드 CDN"이라는 인식과 달리, <strong>임의의 언어로 된 HTTP 서버를 컨테이너로 올릴 수 있는 경로가 공식적으로 열려 있습니다</strong>.

### 모노레포

모노레포는 디렉터리마다 Vercel 프로젝트를 하나씩 만들어 루트 디렉터리를 지정하는 방식입니다. 여기에 세 가지가 더 붙습니다.

- <strong>영향받지 않은 프로젝트 건너뛰기</strong>: 커밋이 바꾼 프로젝트만 빌드합니다. GitHub 연결 프로젝트에 한정되고, npm·yarn·pnpm·Bun 워크스페이스 규약을 따라야 합니다. 이 방식은 동시 빌드 슬롯을 점유하지 않아 빌드 큐 대기가 줄어듭니다.
- <strong>Ignored Build Step</strong>: 위 요건을 못 맞추는 모노레포(예: 다국어 혼합)에서 직접 판단 스크립트를 돌립니다. 다만 이 방식으로 취소된 빌드는 배포·동시 빌드 한도에 계산됩니다.
- <strong>Related Projects</strong>: 프론트엔드 프리뷰 배포가 같은 커밋의 백엔드 프리뷰 배포를 자동으로 참조하게 합니다. 최대 3개 프로젝트, 같은 저장소, CLI 배포 미지원이라는 제약이 있습니다.

Turborepo는 별도 오픈소스 도구이고, Vercel에서는 원격 캐시(Remote Cache)를 Pro 기능으로 제공합니다. 즉 "Vercel이 Turborepo를 소유한다"와 "모노레포 빌드가 자동으로 최적화된다"는 다른 이야기입니다.

## 2. 배포와 개발 워크플로우

### Git 연동

지원 Git 공급자는 GitHub(Free·Team·Enterprise Cloud), GitLab(Free·Premium·Ultimate·Enterprise), Bitbucket(Free·Standard·Premium), Origin(public beta), Azure Pipelines입니다. 셀프 호스팅판(GitHub Enterprise Server, Self-Managed GitLab, Bitbucket Data Center) 예시도 문서에 있습니다. 목록에 없는 공급자라면 CLI로 배포하면 됩니다.

실무에서 자주 걸리는 규칙이 하나 있습니다. <strong>비공개 저장소의 커밋은 커밋 작성자가 해당 Vercel 팀의 멤버여야 배포됩니다</strong>. 외부 기여자가 보낸 PR을 프리뷰로 보고 싶다면 이 조건을 먼저 확인해야 합니다. Pro·Enterprise 팀은 Auto Approval과 Manual Approval 중에서 이 동작을 고를 수 있고, Auto Approval은 해당 작성자를 Developer 역할의 유료 시트로 팀에 추가합니다.

### Preview 배포

기본 동작은 세 줄로 요약됩니다.

1. 프로덕션 브랜치가 아닌 브랜치에 푸시하면 프리뷰 배포가 생깁니다.
2. PR을 만들면 프리뷰 URL이 PR 코멘트에 붙습니다.
3. <strong><code>vercel</code></strong>를 <strong><code>--prod</code></strong> 없이 실행해도 프리뷰입니다.

주의할 점은 <strong>새 프로젝트의 첫 배포는 항상 프로덕션</strong>이라는 것입니다. 브랜치나 플래그와 무관하게, 그리고 그 첫 배포가 실패해도 마찬가지입니다. 그래서 "프리뷰만 만들려고 했는데 프로덕션 도메인이 붙었다"는 상황이 생깁니다.

프리뷰 URL은 두 종류입니다. 브랜치별 URL은 그 브랜치의 최신 배포를 가리키고, 커밋별 URL은 그 커밋의 특정 배포를 가리킵니다. 스테이징이 필요하면 세 가지 선택지가 있습니다.

| 방식 | 언제 쓰나 | 플랜 |
| --- | --- | --- |
| 커스텀 환경(<strong><code>staging</code></strong>) | 이름 있는 환경에 브랜치 추적·도메인·변수 세트가 필요할 때 | Pro·Enterprise |
| 스테이징 프리뷰 브랜치 | 도메인과 브랜치별 변수만 있으면 될 때 | 모든 플랜 |
| 스테이징된 프로덕션 배포 | 프로덕션 변수로 빌드한 결과를 도메인 할당 전에 검증할 때 | 모든 플랜 |

세 번째 방식은 프로덕션 환경변수를 쓰기 때문에 <strong>프로덕션 데이터에 접근할 수 있습니다</strong>. 테스트 격리가 목적이라면 첫 번째나 두 번째를 골라야 합니다. 이 구분을 놓치면 스테이징 검증이 프로덕션 DB를 건드립니다.

### Instant Rollback

프로덕션 배포 타일에서 <strong>Instant Rollback</strong>을 누르면 이전 프로덕션 배포로 도메인이 즉시 되돌아갑니다. 중요한 동작이 몇 가지 있습니다.

- Pro·Enterprise는 <strong>과거에 프로덕션 도메인에 연결된 적이 있는 모든 배포</strong>로 되돌릴 수 있습니다. Hobby는 바로 이전 배포만 가능합니다.
- 롤백 후 <strong>프로덕션 도메인 자동 할당이 꺼집니다</strong>. 프로덕션 브랜치에 새 커밋을 푸시해도 자동으로 반영되지 않습니다. 정상화하려면 다른 배포를 promote해서 롤백 상태를 풀어야 합니다.
- 환경변수는 프로젝트 설정에서 바꿔도 롤백되지 않습니다. <strong>빌드 시점 값이 그대로</strong>입니다.
- Cron Jobs를 쓰고 있었다면 대상 배포의 크론 정의가 복원됩니다. 다만 "Cron Jobs 사용 안 함" 설정은 롤백과 promote를 넘어 유지됩니다.

마지막 항목은 실무에서 사고를 만듭니다. 롤백했더니 크론 정의는 돌아왔는데 전역 비활성화 스위치가 켜져 있어서 아무 것도 안 돌거나, 반대로 꺼진 줄 알았던 잡이 되살아나는 경우입니다.

### Rolling Releases

카나리 배포입니다. Pro·Enterprise에서 쓸 수 있고, Pro는 프로젝트 1개까지입니다. 단계(stage)별 트래픽 비율을 정하고, 새 배포에 일부 비율만 보낸 뒤 지표를 보고 다음 단계로 넘깁니다. 마지막 단계는 반드시 100%여야 합니다.

구현 방식은 쿠키 기반 버킷입니다. 사용자를 클라이언트 식별 정보(IP 등)로 버킷에 배정하고 쿠키에 저장합니다. 그래서 같은 기기는 시크릿 모드에서도 같은 배포를 봅니다. 진행 중인 롤링 릴리스를 끝내거나 중단하지 않고 다른 배포를 promote하면 프로젝트 상태는 바뀌지 않습니다. React 같은 라이브러리에서 흔한 실수입니다.

한 가지 더. Rolling Releases는 <strong>배포 전체</strong>에 적용됩니다. 기능 하나만 따로 단계적으로 열고 싶다면 Vercel Flags로 플래그를 만들고 점진적 롤아웃을 설정하는 쪽이 맞습니다. Vercel Flags는 플랫폼 내장 기능 플래그로, Flags SDK·OpenFeature·코어 라이브러리 세 가지 SDK 경로를 제공합니다.

### Skew Protection

버전 스큐는 클라이언트와 서버가 다른 버전을 실행할 때 생기는 오류입니다. 예를 들어 새 배포가 프로필 스키마에 필수 필드를 추가했는데, 이전 페이지를 열어 둔 브라우저가 그 필드 없이 제출하면 깨집니다.

Skew Protection은 프레임워크가 보내는 요청에 배포 ID를 실어 보내고, Vercel이 그 요청을 <strong>처음 페이지를 서빙한 배포</strong>로 라우팅합니다. 배포 ID가 실리는 방식이 프레임워크마다 다릅니다.

| 프레임워크 | 배포 ID 전달 방식 | 고정되는 요청 |
| --- | --- | --- |
| Next.js, Astro | <strong><code>?dpl=</code></strong> 쿼리 또는 <strong><code>x-deployment-id</code></strong> 헤더 | 프레임워크가 만드는 요청 |
| SvelteKit, Nuxt, Qwik, React Router | <strong><code>__vdpl</code></strong> 쿠키 | 프레임워크 요청과 직접 작성한 fetch |

중요한 제약이 있습니다. <strong>최상위 문서 내비게이션은 고정되지 않습니다</strong>. 새로고침, 주소창 입력, 새 탭 열기는 최신 배포로 갑니다. 대부분의 앱에는 이게 맞는 동작이지만, 세션이 아주 긴 앱은 별도 설정이 필요합니다. 그리고 2024년 11월 19일 이후 만들어진 프로젝트는 지원 프레임워크에서 기본 활성화되어 있습니다.

최대 보존 기간은 Pro 기본 12시간, Enterprise 1일입니다. 이 값은 배포 주기보다 길게 잡아야 합니다. 그렇지 않으면 고정된 배포가 창을 벗어나 요청이 최신 배포로 흘러갑니다.

## 3. 컴퓨팅과 런타임 — Fluid Compute 이후의 서버리스

### Vercel Functions의 기본값

Fluid Compute가 켜진 상태(2025년 4월 23일 이후 새 프로젝트는 기본)에서의 한도는 다음과 같습니다.

| 항목 | 한도 |
| --- | --- |
| 최대 메모리 | Hobby 2 GB, Pro·Enterprise 4 GB |
| 최대 실행 시간 | Hobby 300초(기본=최대), Pro·Enterprise 기본 300초·최대 800초, 확장 최대 1800초(Beta) |
| 번들 크기(비압축) | 250 MB, Python 500 MB, Large Functions Beta 최대 5 GB |
| 파일 시스템 | 읽기 전용 + <strong><code>/tmp</code></strong> 최대 500 MB |
| 파일 디스크립터 | 동시 실행 전체 합계 1,024 |
| 리전 | 기본 단일 리전(<strong><code>iad1</code></strong>), Pro는 최대 3개, Enterprise는 전체 |

여기서 실무적으로 가장 중요한 두 줄은 <strong>번들 250 MB</strong>와 <strong><code>/tmp</code></strong>입니다. 250 MB는 Puppeteer의 번들 Chromium(약 280 MB)만으로도 넘습니다. 문서는 <strong><code>puppeteer-core</code></strong> + <strong><code>@sparticuz/chromium</code></strong> 조합을 권하고, 그래도 넘으면 Large Functions를 쓰라고 안내합니다. 그리고 <strong><code>/tmp</code></strong>는 인스턴스 하나에 속하고 인스턴스가 멈추면 사라지므로, SQLite 같은 파일 기반 DB를 영속 저장소로 쓸 수 없습니다.

또 하나. Next.js·SvelteKit은 동적 코드를 최대한 적은 수의 함수로 묶어 주지만, 그 외 프레임워크나 프레임워크 없이 <strong><code>api/</code></strong> 디렉터리를 쓰면 파일 하나가 함수 하나가 됩니다. <strong>Hobby에서는 이 방식으로 배포당 12개</strong>가 한도입니다. 작은 API 여러 개를 Hobby에 올리다 부딪히는 지점입니다.

### Fluid Compute가 바꾼 것

Fluid Compute의 핵심은 세 가지입니다.

- <strong>최적화된 동시성</strong>: 하나의 함수 인스턴스가 여러 요청을 동시에 처리합니다. Node.js와 Python에서 지원됩니다. AI 애플리케이션처럼 I/O 대기가 대부분인 워크로드에서 인스턴스를 여러 개 띄우지 않아도 됩니다.
- <strong>에러 격리</strong>: 처리되지 않은 예외나 rejection이 나도 다른 동시 요청을 죽이지 않고, 현재 요청을 마친 뒤 프로세스를 정리합니다.
- <strong>콜드 스타트 완화</strong>: Node.js 20 이상에서 바이트코드 캐싱(프로덕션 환경만 해당)과 프로덕션 배포의 함수 예열을 적용합니다.

동시성이 만능은 아닙니다. 인스턴스에 전역 상태가 공유된다는 뜻이므로, 모듈 스코프에 캐시나 커넥션을 두는 패턴은 동시성 아래에서 다시 검토해야 합니다. 요청 간 상태가 섞이지 않는지, 커넥션 풀 크기가 동시 요청 수와 맞는지가 그 지점입니다.

가용성 쪽 동작도 있습니다. 같은 리전 안에서 가용 영역(AZ) 장애가 나면 다른 AZ로 먼저 넘어가고, 그 리전 전체가 불가하면 가장 가까운 리전으로 우회합니다. Node.js 런타임은 <strong><code>functionFailoverRegions</code></strong>로 우회 리전을 지정할 수 있습니다.

### 과금 모델: Active CPU

Fluid Compute의 과금은 세 축입니다.

- <strong>Active CPU</strong>: 코드가 실제로 CPU를 쓰는 시간만. 외부 API·DB·모델 호출을 기다리는 시간은 과금되지 않습니다.
- <strong>Provisioned Memory</strong>: 인스턴스에 할당된 메모리 × 인스턴스 생존 시간. I/O 대기 중에도 계속 과금됩니다.
- <strong>Invocations</strong>: 요청 수. 성공·실패와 무관하게 계산됩니다.

이 구조가 의미하는 바는 명확합니다. <strong>I/O 위주 워크로드는 싸지고, CPU 위주 워크로드는 비싸집니다</strong>. 이미지 처리나 압축처럼 CPU를 오래 쓰는 작업은 Active CPU가 그대로 쌓입니다. 반대로 LLM 응답을 스트리밍하며 기다리는 시간이 대부분인 앱은 CPU 과금이 거의 없습니다.

리전별 단가가 다릅니다. 한국에서 운영한다면 <strong><code>icn1</code></strong>(서울)이 기준이 됩니다.

| 리전 | Active CPU(시간당) | Provisioned Memory(GB-시간당) |
| --- | --- | --- |
| 서울(<strong><code>icn1</code></strong>) | $0.169 | $0.0140 |
| 도쿄(<strong><code>hnd1</code></strong>)·오사카(<strong><code>kix1</code></strong>) | $0.202 | $0.0167 |
| 싱가포르(<strong><code>sin1</code></strong>) | $0.160 | $0.0133 |
| 워싱턴 D.C.(<strong><code>iad1</code></strong>) | $0.128 | $0.0106 |
| 상파울루(<strong><code>gru1</code></strong>) | $0.221 | $0.0183 |

문서의 예시를 그대로 옮기면, 상파울루에서 4 GB 함수가 활성 CPU 4초·인스턴스 생존 10초를 쓸 때 한 번 호출 비용은 CPU $0.0002456 + 메모리 $0.0002033 = 약 $0.00045입니다. 호출 수가 많아지면 이 단가가 그대로 곱해지므로, "리전을 데이터 가까이 두는 것"이 지연뿐 아니라 <strong>단가</strong>에도 영향을 줍니다.

### Routing Middleware

미들웨어는 요청이 처리되기 전에 실행되고, 캐시보다 앞에서 돌기 때문에 정적 페이지에 개인화를 넣는 데 쓰입니다. 2026년 12월 기준 이름과 구성 방식이 바뀌었습니다.

- <strong><code>vercel.json</code></strong>의 <strong><code>proxy</code></strong> 속성이 엔트리포인트를 가리킵니다.
- TypeScript/JavaScript는 Node.js 또는 Bun에서, Python은 Python 런타임에서 돕니다.
- 앱과 <strong>같은 런타임</strong>을 써야 합니다. 다르면 <strong><code>proxy_runtime_mismatch</code></strong>로 빌드가 실패합니다.
- Next.js·Astro처럼 자체 라우팅 미들웨어를 만드는 프레임워크와는 함께 쓸 수 없습니다.

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "proxy": {
    "entrypoint": "proxy.ts",
    "matcher": ["/about/:path*", "/dashboard/:path*"]
  }
}
```

<strong><code>matcher</code></strong>를 지정하지 않으면 정적 파일 요청까지 전부 미들웨어를 통과합니다. 지연과 비용이 요청마다 붙으므로, 실무에서는 matcher를 반드시 명시하는 편이 낫습니다. 요청 한도는 URL 14 KB, 본문 4 MB, 헤더 64개, 헤더 길이 32 KB입니다.

그리고 문서가 먼저 권하는 것이 있습니다. <strong>로직이 필요 없는 라우팅은 정적 설정을 쓰라</strong>는 것입니다. 리다이렉트, 리라이트, 헤더 추가, 헤더·쿠키·쿼리 기반 분기는 <strong><code>vercel.json</code></strong>의 정적 규칙으로 CDN에서 바로 처리됩니다. 세션 토큰 검증이나 A/B 배정처럼 코드가 필요할 때만 미들웨어를 씁니다.

### Vercel Sandbox

"Vercel Sandbox가 실제로 있나"를 확인했습니다. 있습니다. 신뢰할 수 없는 코드나 에이전트가 생성한 코드를 <strong>Firecracker microVM</strong>에서 격리 실행합니다. 스펙은 다음과 같습니다.

- 기본 이미지 <strong><code>vercel/sandbox/universal</code></strong>: 최신 Node.js LTS, Python 3.14, 코딩 에이전트와 기본 유틸리티 포함.
- Ubuntu·Arch 등 원하는 리눅스 이미지, 또는 Vercel Container Registry에 올린 자체 OCI 이미지 사용 가능.
- Docker·VPN 클라이언트·FUSE 같은 시스템 권한이 필요한 워크로드 실행 지원.
- 스냅샷, Drives(영속 파일시스템), 영속 샌드박스, 수명주기 웹훅, 태그, 다중 에이전트용 리눅스 사용자 분리.
- 인증은 Vercel OIDC 토큰(권장) 또는 액세스 토큰.
- 과금은 Active CPU + Provisioned Memory. 대기 시간에는 CPU 과금이 없습니다.

문서의 예시가 감을 잡게 합니다. <strong><code>iad1</code></strong>에서 1 vCPU·2 GB 샌드박스를 하루 돌릴 때, CPU 사용률 1%로 유휴 상태면 하루 $1.05(30일 $31.45), 종일 바쁘면 하루 $4.09(30일 $122.69), 정지하면 $0입니다. "샌드박스를 켜 두는 것"과 "일하는 샌드박스"의 비용 차이가 이 정도라는 뜻입니다.

### Daemons — 상시 워커

2026년 12월 기준 <strong>Vercel Daemons</strong>가 Beta로 있습니다. Celery·BullMQ·Sidekiq 같은 워커를 컨테이너로 패키징해 애플리케이션 옆에서 계속 돌리는 기능입니다.

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "daemons": {
    "worker": {
      "root": "worker/",
      "entrypoint": "Dockerfile",
      "instances": { "iad1": 2 }
    }
  }
}
```

기존 브로커(Redis, RabbitMQ, Kafka, SQS)를 그대로 두고 워커 프로세스만 Vercel이 관리하는 모델입니다. 인스턴스가 죽으면 재시작하고, 출력은 런타임 로그로 보냅니다. 배포·종료 시 <strong><code>SIGTERM</code></strong>을 처리해 진행 중인 작업을 마무리해야 하고, 로컬 스토리지는 임시이므로 내구 상태는 큐·DB·오브젝트 스토리지에 둬야 합니다.

이 기능이 중요한 이유는 "Vercel에서는 상시 프로세스를 못 돌린다"는 오래된 전제를 깨기 때문입니다. 다만 Beta이고, 인스턴스 수를 수동으로 정하고, 배포 중 재시작이 있을 수 있다는 조건을 감안해야 합니다.

### Services와 Container

한 프로젝트에 여러 애플리케이션(예: Next.js 프론트엔드 + Python API)을 두는 <strong>Services</strong>와, Dockerfile 기반 <strong>Container</strong> 런타임도 프리셋으로 제공됩니다. 즉 "프론트는 Vercel, 백엔드는 다른 곳"으로 나눌 필요가 없는 구성이 가능합니다.

## 4. 스케줄링과 비동기 작업 — Cron Jobs에서 Schedules·Queues·Workflows로

이 영역이 2026년에 가장 많이 바뀌었습니다. 결론부터 쓰면 이렇습니다.

- <strong>Cron Jobs</strong>: 문서에 "legacy"로 표시되어 있고, 앞으로 <strong>Schedules</strong>로 이전됩니다.
- <strong>Schedules</strong>: Beta. 전 플랜 사용 가능. 타임존, 1회 실행, 런타임 생성 지원.
- <strong>Queues</strong>: Beta. 전 플랜 사용 가능. 내구성 있는 메시지 로그.
- <strong>Workflows</strong>: 베타 표기 없이 제공. Workflow SDK 기반. Queues를 하위 프리미티브로 사용.

### Cron Jobs의 현재 제약

기존 Cron은 <strong><code>vercel.json</code></strong>의 <strong><code>crons</code></strong>에 경로를 적고, Vercel이 프로덕션 배포 URL로 HTTP GET을 보내는 방식입니다. 요청에는 <strong><code>vercel-cron/1.0</code></strong> 유저 에이전트와 <strong><code>x-vercel-cron-schedule</code></strong> 헤더가 붙습니다.

제약이 명확합니다.

- <strong>타임존은 항상 UTC</strong>입니다.
- <strong><code>MON</code></strong>·<strong><code>JAN</code></strong> 같은 이름 표현을 지원하지 않습니다.
- 요일과 일자를 <strong>동시에 지정할 수 없습니다</strong>. 하나에 값이 있으면 다른 하나는 <strong><code>*</code></strong>여야 합니다.
- 실행 시각이 정확하지 않습니다. Pro·Enterprise는 예정된 분에, Hobby는 <strong>예정된 시간대 안에서 하루 한 번</strong> 실행됩니다.
- 프로덕션 환경에서만 동작합니다.

WAF 커스텀 규칙이 크론 요청과 매칭되면 <strong>함수에 도달하기 전에 차단</strong>됩니다. deny·challenge 규칙을 만들 때 크론 경로를 제외해야 하는 이유입니다.

### Schedules

Schedules는 Cron의 상위 호환입니다. 정적(설정 파일)과 동적(런타임 생성) 두 가지가 있습니다.

| 항목 | 정적 | 동적 |
| --- | --- | --- |
| 정의 위치 | <strong><code>vercel.json</code></strong> 또는 Build Output API | SDK 또는 <strong><code>vercel schedules</code></strong> CLI |
| 반영 시점 | 배포할 때 | 즉시 |
| 대상 | 경로, 함수, 큐 토픽, Python 모듈, 커맨드 | 큐 토픽만 |
| 1회 실행 | 미지원 | 지원 |
| 페이로드 | 미지원 | JSON 선택 가능 |
| 네임스페이스 | 항상 <strong><code>default</code></strong> | 임의 지정 |

동적 스케줄은 "사용자마다 리마인더를 하나씩" 같은 요구를 위한 것입니다.

```ts
import { Schedules } from '@vercel/schedules';

await Schedules.create({
  name: 'send-reminder',
  namespace: 'tenant_abc123',
  target: { topic: 'reminders' },
  expression: { type: 'single', at: '2027-11-01T09:00' },
  timezone: 'America/New_York',
  payload: { userId: 'user_123' },
});
```

플랜별 한도는 다음과 같습니다.

| 항목 | Hobby | Pro | Enterprise |
| --- | --- | --- | --- |
| 팀당 스케줄 수 | 1,000 | 10,000 | 100,000 |
| 지터 창 | 항상 15분 | 1–15분(기본 1분) | 1–15분(기본 1분) |
| 최소 주기 | 15분에 1회 | 1분에 1회 | 1분에 1회 |
| 페이로드 | 16 KB | 16 KB | 16 KB |

Hobby에는 추가 제약이 있습니다. 배포당 정적 스케줄 100개, 과금 기간당 동적 스케줄 500개 생성과 5,000회 실행까지입니다. 한도를 넘으면 다음 기간까지 생성·활성화·수동 실행·예약 실행이 차단됩니다.

한 가지 함정. <strong>Pro에서 Hobby로 내려가면</strong> 15분보다 자주 도는 스케줄과 지터가 15 미만인 스케줄은 <strong>삭제</strong>됩니다. 그리고 삭제된 스케줄은 다시 올려도 돌아오지 않습니다. 다운그레이드 전에 주기를 고쳐 두어야 합니다.

### Vercel Queues

Queues는 토픽마다 내구성 있는 append-only 로그를 두고, 컨슈머 그룹이 구독하는 구조입니다. 새 컨슈머 그룹은 만료되지 않은 과거 메시지를 다시 읽을 수 있습니다. 즉 팬아웃과 리플레이가 기본입니다.

```ts
import { send } from '@vercel/queue';

const { messageId } = await send('orders', {
  orderId: 'order_123',
  status: 'ready',
});
```

한도는 실무 판단에 직결됩니다.

| 항목 | 값 |
| --- | --- |
| 메시지 보존(TTL) | 60초–7일, 기본 24시간 |
| 표시 지연 | 0초–7일(TTL 이내) |
| 가시성 타임아웃 | 0초–60분, 기본 60초 |
| 1회 수신 메시지 수 | 1–10, 기본 1 |
| 최대 메시지 크기 | 100 MB |
| 토픽·컨슈머 그룹 수 | 제한 없음 |

전달 보장은 <strong>최소 한 번(at-least-once)</strong>입니다. 그래서 외부 부수효과가 있는 컨슈머는 멱등키(<strong><code>run_id + step</code></strong> 같은)나 저장된 결과 확인이 필수입니다. 멱등키를 붙인 발행은 보존 기간 내 중복 발행을 걸러 줍니다.

과금은 API 오퍼레이션 단위입니다. Send·Receive·Delete·Visibility change·Notify 다섯 가지이고, 메시지는 4 KiB 청크로 계산합니다(12 KiB 메시지는 3 오퍼레이션). 멱등키 발행과 최대 동시성 push 전달은 해당 오퍼레이션에 2배가 붙습니다. Hobby는 첫 100만 오퍼레이션까지 포함입니다.

### Workflows

Workflows는 다단계 로직을 "멈췄다 이어지는 코드"로 씁니다. Workflow SDK의 <strong><code>'use workflow'</code></strong>·<strong><code>'use step'</code></strong> 지시자를 쓰고, Vercel이 실행 인프라(함수 실행, Queues 디스패치, 상태 저장)를 맡습니다.

```ts
export async function aiContentWorkflow(topic: string) {
  'use workflow';

  const draft = await generateDraft(topic);
  const summary = await summarizeDraft(draft);

  return { draft, summary };
}
```

핵심 성질은 이렇습니다.

- <strong>재개 가능</strong>: 수 분에서 수개월 멈췄다가 정확한 지점에서 이어집니다. 멈춰 있는 동안 함수를 호출하지 않으므로 <strong>대기 시간에 컴퓨트 비용이 없습니다</strong>.
- <strong>내구성</strong>: 배포와 크래시를 넘겨 결정론적 리플레이로 복원합니다.
- <strong>관측성</strong>: 모든 스텝·입출력·sleep·에러가 자동 기록됩니다.
- <strong>멀티 리전</strong>: 실행을 시작한 함수의 리전에 런을 고정합니다. <strong><code>workflow</code></strong> 5.0.0-beta.33 이상이 필요하고, 4.x로 만든 런은 항상 <strong><code>iad1</code></strong>에 남습니다.

한도에서 봐야 할 것은 <strong>런당 이벤트 수</strong>입니다. 기본 Node.js 런타임은 <strong>25,000 이벤트</strong>가 상한이고, QuickJS 런타임은 스냅샷 기반이라 사실상 무제한입니다. 그리고 런당 초당 이벤트 생성 200건, 훅 생성 초당 200건, 최대 페이로드 50 MB, 런당 총 엔터티 저장 2 GB, 최대 리플레이 240초라는 제약이 있습니다. 실행 시간 자체에는 상한이 없고 sleep에도 상한이 없습니다.

이벤트 수가 곧 비용입니다. 과금은 이벤트(Hobby 50,000 포함, 이후 1,000건당 $0.02), 기록량($0.50/GB), 보존량($0.50/GB-월)입니다. 스텝이 성공하면 3개, 재시도마다 1개 이상, sleep마다 2개, 훅마다 2개 이상이 붙습니다. 런이 2,000 이벤트를 넘거나 1 GB를 넘으면 리플레이가 느려질 수 있어, 독립 작업은 자식 워크플로로 쪼개거나 스텝에 여러 항목을 묶으라고 문서가 권합니다.

### 배경 작업 선택표

문서가 제공하는 선택표를 실무 언어로 옮기면 이렇습니다.

| 하려는 일 | 쓸 것 |
| --- | --- |
| 응답을 보낸 뒤 짧은 작업(로깅·캐시 갱신) | <strong><code>waitUntil</code></strong>, Next.js는 <strong><code>after()</code></strong> |
| 이벤트 기반 작업, 재시도 필요 | Vercel Queues |
| 여러 단계, 체크포인트, 사람 승인 대기 | Vercel Workflows |
| 주기적 실행 | Schedules(또는 legacy Cron Jobs) |
| 계속 돌며 큐를 당기는 워커 | Vercel Daemons |
| 신뢰할 수 없는 코드 격리 실행 | Vercel Sandbox |

이 표가 유용한 이유는 "Vercel에서 배치는 못 돌린다"는 말이 더 이상 맞지 않기 때문입니다. 다만 각 수단의 한도가 다르므로, 위 표의 왼쪽 칸을 잘못 고르면 300초·800초 벽에 부딪힙니다.

## 5. 스토리지와 데이터 — Native와 Marketplace의 경계

2026년 기준 Vercel의 스토리지는 두 갈래입니다. <strong>자체 제공(Native)</strong>과 <strong>Marketplace 통합</strong>입니다. 이 구분이 중요한 이유는 <strong>Vercel KV와 Vercel Postgres가 더 이상 존재하지 않기 때문</strong>입니다.

- Vercel Postgres는 2024년 12월에 기존 DB가 Neon으로 자동 이전되었고, 신규 제공이 종료되었습니다.
- Vercel KV는 같은 시기에 Upstash Redis로 이전되었습니다.
- <strong><code>@vercel/postgres</code></strong>·<strong><code>@vercel/kv</code></strong> 패키지는 deprecated이며, 공식 저장소는 아카이브 브랜치에만 소스를 보존합니다.

그래서 "Vercel에 DB를 붙인다"는 지금은 <strong>Marketplace 통합을 설치한다</strong>는 뜻입니다. 문서의 스토리지 개요는 네 갈래를 제시합니다.

| 제품 | 읽기 | 쓰기 | 용도 | 플랜 |
| --- | --- | --- | --- | --- |
| Blob | 빠름 | 밀리초 | 큰 파일(이미지·영상·문서) | Hobby·Pro |
| Global Config | 극도로 빠름 | 초 | 런타임 설정·기능 플래그·차단 IP | 모든 플랜 |
| Runtime Cache | 리전 내 | 리전 내 | 함수 간 임시 캐시(TTL·태그) | 모든 플랜 |
| Marketplace | 제공자에 따름 | 제공자에 따름 | 관계형·KV·NoSQL·벡터 | 제공자별 |

### Vercel Blob

오브젝트 스토리지입니다. 파일 하나 최대 5 TB, 19개 리전 중 하나에 저장하고 CDN으로 캐시합니다. 스토어는 <strong>private 또는 public</strong>으로 만들고, <strong>생성 후에는 변경할 수 없습니다</strong>. 이건 설계 단계에서 결정해야 하는 값입니다. 민감 문서·사용자 콘텐츠는 private(토큰 인증, 함수 경유 전달), 대용량 미디어·공개 자산은 public(직접 URL)입니다.

인증은 기본이 OIDC입니다. 연결된 프로젝트에 <strong><code>BLOB_STORE_ID</code></strong>와 자동 갱신되는 <strong><code>VERCEL_OIDC_TOKEN</code></strong>이 주입되고, SDK가 알아서 씁니다. 장기 정적 토큰(<strong><code>BLOB_READ_WRITE_TOKEN</code></strong>)은 Vercel 밖(CI·다른 호스트)에서 실행하거나 브라우저 업로드용 클라이언트 토큰을 만들 때만 씁니다. 이 구분을 지키면 코드베이스에 영구 비밀이 남지 않습니다.

```ts
import { put } from '@vercel/blob';

const blob = await put('notes/q3.txt', 'Q3 notes', {
  access: 'private',
});
```

### Global Config — 이름이 바뀐 Edge Config

<strong>Edge Config가 Global Config로 개명</strong>되었습니다. 스토어 자체는 그대로이고 기존 프로젝트는 조치가 필요 없습니다. 다만 SDK 패키지가 <strong><code>@vercel/global-config</code></strong>로 바뀌었고, 환경변수는 <strong><code>GLOBAL_CONFIG</code></strong>입니다. 예전 글의 <strong><code>@vercel/edge-config</code></strong> 예제를 그대로 쓰면 맞지 않습니다.

성능 특성은 그대로입니다. Vercel이 데이터를 함수 코드 옆에 복제해 두고, 요청 헤더에 설정 버전을 실어 보내 로컬 값이 최신인지 즉시 판단합니다. 문서 사이트가 실제로 이 기능을 쓰고 관측한 값이 p50 0.34 ms, p99 1.50 ms입니다. 기능 플래그, 긴급 리다이렉트, 악성 IP 차단 목록처럼 <strong>읽기는 잦고 쓰기는 드문</strong> 데이터에 맞습니다.

읽기 최적화는 Edge·Node.js 런타임에만 적용되고, Python·Go·Ruby 등은 요청 시 활성화할 수 있습니다. Hobby 한도는 읽기 5만 회, 쓰기 250회입니다. 쓰기가 250회라는 점을 놓치면 운영 중에 한도가 먼저 닿습니다.

### Runtime Cache

함수·미들웨어·빌드 실행 사이에서 리전 내 임시 캐시를 공유합니다. TTL과 태그로 무효화를 제어합니다. 느리거나 레이트 리밋이 걸린 업스트림 API 응답을 재사용하거나, 자주 읽는 DB 쿼리 결과를 함수 가까이에 두는 용도입니다. 영속 저장소가 아니라 캐시라는 점을 전제로 설계해야 합니다.

### Marketplace

<strong><code>vercel install</code></strong> 한 줄로 통합을 설치하고, 리소스를 프로비저닝하고, 연결하고, 자격 증명을 <strong><code>.env.local</code></strong>로 당겨옵니다.

```bash
vercel install neon
vercel install upstash
vercel install supabase
```

문서에 나열된 스토리지 통합은 Neon, Prisma Postgres, Supabase, AWS Aurora Postgres, Redis(Redis Cloud), Upstash, MongoDB Atlas, Turso, Convex, MotherDuck, Nile, AWS, Mixedbread입니다. 결제는 Vercel 계정으로 통합되고, 가격과 한도는 제공자 정책을 따릅니다. 즉 <strong>Vercel 청구서 한 장으로 관리되지만, 한도와 동작은 제공자 문서를 봐야 합니다</strong>. 이 차이를 놓치면 "Vercel 콘솔에서 안 보이는 문제"를 만납니다.

## 6. AI 개발 생태계 — AI SDK, AI Gateway, v0

이 영역이 Vercel이 최근 가장 공을 들이는 부분입니다. 네 가지로 나눠 보겠습니다.

### AI SDK

<strong><code>ai</code></strong> 패키지 하나로 여러 제공자의 모델을 같은 API로 호출합니다. 모델 문자열만 바꾸면 제공자가 바뀝니다.

```ts
import { generateText } from 'ai';

const { text } = await generateText({
  model: 'openai/gpt-6-astra',
  prompt: 'Explain quantum entanglement in one paragraph.',
});
```

주요 기능은 통합 제공자 API, 구조화 출력(<strong><code>generateObject</code></strong>·<strong><code>streamObject</code></strong>), 도구 호출, 스트리밍 우선 설계, 그리고 React·Next.js·Vue·Svelte·Node.js 지원입니다. 에이전트 루프는 <strong><code>ToolLoopAgent</code></strong>, 내구 실행이 필요하면 <strong><code>WorkflowAgent</code></strong>, 세션·채널까지 필요하면 <strong>eve</strong>를 쓰는 식으로 층이 나뉩니다. Python에서도 같은 개념의 AI SDK가 제공됩니다.

주의할 점 하나. AI SDK는 <strong>Vercel에 배포하지 않아도 됩니다</strong>. 프레임워크에 무관한 TypeScript 툴킷이라는 게 원래 성격입니다. "Vercel 기능"이라기보다 "Vercel이 관리하는 오픈소스"에 가깝습니다.

### AI Gateway

모델 호출을 한 게이트웨이로 모으는 관리형 서비스입니다. 엔드포인트는 <strong><code>https://ai-gateway.vercel.sh</code></strong>이고, Vercel 프로젝트가 없어도 API 키만 있으면 어디서든 호출됩니다. Vercel 배포에서는 키 대신 OIDC를 쓸 수 있습니다.

기능은 다음과 같습니다.

- <strong>라우팅·폴백</strong>: 모델을 여러 제공자에 걸쳐 라우팅하고, 제공자·모델 순서를 지정해 폴백합니다.
- <strong>관측·비용</strong>: 요청별 상태·제공자·지연·토큰·비용과 모든 라우팅 시도를 기록합니다.
- <strong>예산</strong>: 팀·프로젝트·API 키·팀 멤버 단위로 예산을 걸고, 초과 시 요청을 거부합니다(HTTP 402).
- <strong>캐싱</strong>: <strong><code>caching: 'auto'</code></strong>로 제공자 프롬프트 캐싱을 씁니다.
- <strong>BYOK</strong>: 자체 제공자 계정을 연결하고, 실패 시 Vercel 키로 폴백할 수 있습니다.

가격 정책에서 중요한 한 줄. <strong>AI Gateway는 제공자 토큰 가격에 마크업을 붙이지 않습니다</strong>(BYOK 포함). 즉 게이트웨이 운영 비용을 별도로 내는 구조가 아니라, 제공자 가격 그대로에 관리 기능을 얹는 모델입니다. 예산 초과 시 BYOK 요청도 거부된다는 점은 엄격한 제공자 계정 분리가 필요한 조직에서 확인해야 할 동작입니다.

### v0

프롬프트로 UI와 애플리케이션을 만들고, 원클릭으로 Vercel에 배포하거나 PR로 리뷰를 받는 도구입니다. Figma·스크린샷에서 시작하기, 백엔드 연결, 오류 자동 수정, 실시간 프리뷰를 지원합니다. Next.js·Tailwind·shadcn/ui 스택을 전제로 하는 부분이 많습니다. Pro에서는 <strong>유료 애드온</strong>입니다.

### eve와 에이전트 프레임워크

<strong>eve</strong>는 "Vercel에서 내구성 있는 백엔드 에이전트를 위한 filesystem-first 프레임워크"로 소개됩니다. 세션·채널·승인 기능을 내장하고, 내부적으로 Workflows를 씁니다. Mastra, xmcp 같은 서드파티 에이전트 프레임워크도 프리셋으로 지원됩니다.

정리하면 Vercel의 AI 스택은 <strong>SDK(코드) → Gateway(라우팅·과금) → Workflows(내구 실행) → Sandbox(격리 실행) → v0(생성)</strong>의 층으로 겹칩니다. 각 층을 따로 쓸 수 있고, 다른 클라우드에 있어도 Gateway만 가져다 쓰는 조합이 가능합니다.

## 7. 관측성·보안·성능

### Web Analytics

전 플랜 제공. 쿠키를 쓰지 않고, 요청에서 만든 해시로 방문자를 식별합니다. 해시는 <strong>하루 단위로 리셋</strong>되므로 방문자를 날짜 간·사이트 간에 추적할 수 없습니다. 페이지뷰, 상위 페이지·리퍼러, 국가·OS·브라우저, 커스텀 이벤트, 기능 플래그 사용량을 봅니다. 봇 트래픽은 User Agent 기준으로 집계에서 제외합니다.

Hobby 한도는 월 5만 이벤트이고 데이터 보존은 1개월입니다. 패널에서 CSV로 최대 250개 항목을 내보낼 수 있습니다.

### Speed Insights

Core Web Vitals 기반 성능 지표입니다. 모든 플랜에서 무료이고 <strong>Real Experience Score(RES)</strong>가 포함됩니다. 개별 Core Web Vitals, 라우트별 칸반 보드, 국가별 지도, 소프트 내비게이션 필터는 <strong>Speed Insights Plus</strong>가 필요합니다. Hobby는 최근 30일간 1만 이벤트(팀 공유)입니다.

### Observability

전 플랜에서 로그·트레이스·메트릭·쿼리를 제공합니다. CLI로도 조회할 수 있습니다.

```bash
vercel logs requests --environment production --query 'httpStatus:500' --json
vercel curl --trace --json /api/hello
```

Observability Plus는 Pro·Enterprise에서 이벤트당 $1.20/100만 건으로 과금되고, 보존 기간이 30일로 늘어납니다. 무료 등급의 보존은 Hobby 12시간, Pro 1일, Enterprise 3일입니다. <strong>런타임 로그 보존도 Hobby 1시간, Pro 1일</strong>이라, 장애를 하루 뒤에 조사하는 팀은 Plus 없이는 데이터가 없습니다.

2026년 4월 3일 이후 Pro로 생성·업그레이드된 팀은 Observability Plus가 <strong>기본 활성화</strong>됩니다. 요금이 붙는 옵션이 기본으로 켜져 있다는 뜻이므로, 청구서를 보고 놀라지 않으려면 이 날짜 기준을 기억해 두는 편이 좋습니다.

### Drains

관측 데이터를 외부로 내보냅니다. 데이터 타입은 로그, 트레이스(OpenTelemetry), Speed Insights, Web Analytics, AI Gateway 트레이스, Connect 이벤트, Audit Logs입니다. 목적지는 커스텀 HTTP 엔드포인트, Amazon S3, 그리고 Dash0·Braintrust 같은 네이티브 통합, Splunk·Datadog·Panther(Audit Log)입니다.

과금은 <strong>비압축 JSON 직렬화 기준 GB당 $0.50</strong>입니다. 목적지가 protobuf나 압축으로 받은 바이트 수와 다를 수 있고, 이건 정상입니다. SIEM으로 로그를 보내는 조직이라면 이 계산 차이를 미리 알아야 예산이 맞습니다.

### Vercel Firewall

두 층입니다.

1. <strong>플랫폼 전역 방화벽</strong>: DDoS 완화. 전 플랜 무료, 설정 불필요.
2. <strong>WAF</strong>: 커스텀 규칙, IP 차단, 관리형 룰셋, Attack Mode.

| 항목 | Hobby | Pro | Enterprise |
| --- | --- | --- | --- |
| 커스텀 규칙 | 최대 3 | 최대 40 | 최대 250 |
| IP 차단 | 최대 10 | 최대 40 | 최대 250 |
| 시스템 바이패스 규칙 | – | 최대 10 | 최대 75 |
| 레이트 리밋 허용 요청 | 월 100만 | 100만부터 $0.50/100만 | 커스텀 |

Hobby의 커스텀 규칙 3개는 금방 닳습니다. 실제 운영에서는 Pro가 사실상의 시작점입니다.

### Attack Mode

<strong>옛 이름이 Attack Challenge Mode</strong>입니다. DDoS 상황에서 방문자에게 보안 챌린지를 요구하고, 알려진 봇(검색엔진·웹훅 제공자)은 자동 통과시킵니다. 1시간·6시간·24시간 중에 골라 켜고, 시간이 지나면 자동 해제됩니다. 전 플랜 무료이고, 차단된 요청은 사용량에 계산되지 않습니다.

주의할 점이 있습니다. 브라우저가 시작한 트래픽은 대부분 통과하지만, <strong>독립 API·비브라우저 자동화·인식되지 않은 서비스는 챌린지를 통과하지 못해 차단될 수 있습니다</strong>. 외부 파트너가 우리 API를 호출하는 구조라면 Attack Mode를 켜기 전에 WAF 커스텀 규칙으로 예외를 설계해야 합니다.

### Bot Management

세 가지가 있습니다.

- <strong>Bot protection 관리형 룰셋</strong>: 브라우저처럼 행동하지 않는 클라이언트에 JS 챌린지를 줍니다. <strong>curl이 Chrome이라고 주장하는 요청</strong>을 걸러내고, 검증된 봇은 평가에서 제외합니다. 기본은 Off입니다.
- <strong>AI bots 관리형 룰셋</strong>: 알려진 AI 크롤러를 log 또는 deny로 처리합니다. 목록은 Vercel이 자동 갱신하고, 새 AI 봇이 나타나면 기존 설정대로 처리됩니다. 기본은 Allow입니다.
- <strong>BotID</strong>: Hobby는 기본 검사 포함, Pro는 Deep Analysis 1,000회당 $1.

그리고 중요한 경고가 문서에 있습니다. <strong>Cloudflare 같은 리버스 프록시를 Vercel 앞에 두면 Bot Protection이 제대로 동작하지 않습니다</strong>. 탐지 신호가 가려져 정상 사용자가 챌린지를 받고, 프록시가 출구 IP를 자주 바꾸면 매번 재챌린지가 발생합니다. "Cloudflare + Vercel" 조합을 검토 중이라면 이 항목을 먼저 확인해야 합니다.

### CDN과 리전

126개 이상의 PoP, 51개국, 19개 Vercel 리전입니다. 프레임워크를 인식하는 CDN이라, 라우팅·캐싱·렌더링 설정을 빌드 산출물에서 읽어 캐시 정책을 자동으로 잡습니다. CDN 자체도 등급이 나뉩니다.

| 등급 | 성격 |
| --- | --- |
| On-demand CDN | 사용량 기반. 미션 크리티컬·변동 큰 트래픽 |
| Flat Rate CDN | Pro 기능. 월 고정가, 단기 스파이크가 청구서를 바꾸지 않음(공정 사용 정책 적용) |
| Flex CDN | Flat Rate 팀 전용. 최선 노력(best-effort), 지연·가용성 보장 없음 |

## 8. 플랜과 과금 — 숫자로 보는 경계

무료로 시작하고 Pro가 월 $20인 구조는 그대로입니다. 다만 Pro의 성격이 <strong>"사용량 크레딧 포함 요금제"</strong>로 바뀌었습니다. 월 $20에 <strong>$20 상당의 사용량 크레딧</strong>이 포함됩니다.

| 항목 | Hobby | Pro |
| --- | --- | --- |
| 월 요금 | $0 | $20 (사용량 크레딧 $20 포함) |
| 프로젝트 | 200 | 무제한 |
| 배포/일 | 100 | 6,000 |
| 함수 최대 실행 | 300초 | 기본 300초, 최대 800초(확장 1,800초 Beta) |
| 빌드 vCPU·메모리 | 2 · 8 GB | 4(최대 30) · 8 GB(최대 60 GB) |
| 도메인/프로젝트 | 50 | 무제한 |
| 팀 협업·RBAC | – | 지원 |
| Drains | – | 지원(체험판 제외) |
| Spend Management | – | 지원 |
| 런타임 로그 보존 | 1시간 | 1일 |
| 커스텀 환경 | – | 1개 |
| Rolling Releases | – | 프로젝트 1개 |

무료 등급의 포함량은 다음과 같습니다.

| 리소스 | Hobby 포함 |
| --- | --- |
| CDN 요청 | 100만/월 |
| Fast Data Transfer | 100 GB/월 |
| Fast Origin Transfer | 10 GB/월 |
| Active CPU | 4 CPU-시간 |
| Provisioned Memory | 360 GB-시간 |
| 함수 호출 | 100만/월 |
| 이미지 변환 | 5,000/월 |
| Global Config 읽기·쓰기 | 5만 · 250/월 |
| Workflow 이벤트 | 5만/월 |
| Workflow 기록량 | 1 GB |
| Web Analytics | 5만 이벤트/월 |
| Speed Insights | 30일간 1만 이벤트 |
| Blob | 1 GB 저장, 단순 1만·고급 2,000 오퍼레이션, 전송 10 GB |

한도 초과 시 동작이 플랜마다 다릅니다. <strong>Hobby는 한도를 넘으면 배포가 일시정지</strong>되고 방문자는 <strong><code>503 DEPLOYMENT_PAUSED</code></strong>를 봅니다. 대부분의 경우 30일이 지나야 다시 쓸 수 있고, 정지된 Hobby 팀은 스스로 풀리지 않습니다. Pro는 자동으로 멈추지 않고 초과분이 과금되며, Spend Management로 상한을 걸어 배포 정지·웹훅·SMS 알림을 설정할 수 있습니다.

이 차이가 실무에서 결정적입니다. <strong>무료로 운영하다 트래픽이 터지면 "과금"이 아니라 "정지"</strong>가 됩니다. 사이드 프로젝트를 Hobby에 두고 링크가 퍼졌을 때 503을 보는 전형적인 경로입니다.

## 9. 언제 Vercel이 맞고, 언제 아닌가

여기서부터는 문서에 적힌 사실을 근거로 한 판단입니다. 정답이 아니라 판단 기준으로 읽어 주시면 좋겠습니다.

### Vercel이 잘 맞는 경우

- <strong>프리뷰 배포가 개발 속도를 바꾸는 팀</strong>: PR마다 실제 URL이 생기고, 디자이너·기획자가 링크로 확인합니다. 이 가치가 크면 다른 비용을 상쇄합니다.
- <strong>프레임워크가 이미 Next.js·SvelteKit·Nuxt·Astro인 경우</strong>: 빌드·캐싱·ISR이 설정 없이 동작합니다. 다른 플랫폼으로 옮기면 직접 맞춰야 하는 부분입니다.
- <strong>I/O 대기 비중이 큰 워크로드</strong>: LLM 스트리밍, 외부 API 프록시, BFF. Active CPU 과금이라 대기 시간에 CPU 비용이 없습니다.
- <strong>에이전트·AI 백엔드</strong>: Gateway의 라우팅·폴백·예산, Workflows의 장기 대기, Sandbox의 격리 실행이 한 플랫폼에 있습니다.
- <strong>소규모 팀이 인프라 인력을 쓰고 싶지 않을 때</strong>: CDN·WAF·DDoS·인증서·관측이 기본 포함입니다.

### Vercel이 맞지 않는 경우

- <strong>CPU를 오래 쓰는 배치</strong>: 인코딩, 대량 크롤링, 무거운 연산. 함수 최대 800초(확장 1,800초 Beta) 벽과 Active CPU 단가가 맞물립니다. 이 경우 Daemons·Sandbox·Workflows로 우회하거나 다른 플랫폼이 맞습니다.
- <strong>상시 대용량 트래픽에서 단가가 결정적인 경우</strong>: CDN 요청·데이터 전송·호출 수가 모두 과금 축입니다. Flat Rate CDN이 완충하지만, 트래픽 프로파일이 특이하면 직접 비교가 필요합니다.
- <strong>스토리지가 플랫폼에 강하게 결합돼야 하는 경우</strong>: Vercel KV·Postgres가 없어졌으므로 Neon·Upstash 등 외부 제공자와 계약합니다. 이때 "Vercel이 관리해 준다"는 이점은 청구 통합 수준입니다.
- <strong>규제·데이터 주권 요구가 강한 경우</strong>: 리전 선택은 되지만(19개), BYOC·전용 인프라는 Enterprise 협의 영역입니다.

### 락인을 어떻게 볼 것인가

Vercel의 락인은 세 층으로 나뉩니다. 층마다 이전 비용이 다릅니다.

| 층 | 이전 난이도 | 이유 |
| --- | --- | --- |
| 프레임워크 코드 | 낮음 | Next.js·Astro·SvelteKit는 자체 어댑터로 다른 플랫폼에서도 돕니다 |
| 플랫폼 기능(Fluid·Schedules·Queues·Blob) | 중간 | 각 기능을 다른 서비스로 치환해야 합니다 |
| AI 스택(AI SDK·Gateway) | 낮음 | Gateway는 <strong>Vercel 밖에서도</strong> API 키로 호출됩니다 |

그래서 실무 전략은 이렇게 잡는 편이 낫습니다. <strong>가장 바꾸기 어려운 층(플랫폼 기능)을 얇게 유지하고, 앱 코드와 AI 호출부는 이식 가능하게 두는 것</strong>입니다. 예를 들어 Blob 접근을 얇은 스토리지 인터페이스 뒤에 두고, Workflows를 쓰더라도 스텝 함수는 순수 함수로 유지하면 다른 오케스트레이터로 옮기기 쉽습니다.

### 콜드 스타트에 대해

문서에 있는 사실만 정리하면 이렇습니다. 인스턴스는 요청이 없으면 0으로 줄고, 호출되지 않은 함수는 <strong>프로덕션 2주·프리뷰 3일</strong> 뒤 아카이브되며, 아카이브 해제 시 콜드 스타트가 최소 1초 더 걸립니다. Fluid Compute는 바이트코드 캐싱(프로덕션만)과 예열로 이를 완화합니다.

즉 "항상 뜨거운" 상태를 보장하지 않습니다. 지연에 민감한 API라면 <strong>동시성 최적화 + 예열 + 리전 배치</strong>를 함께 봐야 하고, 그 조합으로도 부족하면 상시 프로세스가 필요한 워크로드입니다.

## 정리: 도입 전에 확인할 10가지

1. <strong>우리 스택이 프리셋에 있는가</strong>. 없으면 "Other" + 빌드 명령·출력 디렉터리, 또는 Build Output API.
2. <strong>함수 번들이 250 MB(Python 500 MB) 안에 들어오는가</strong>. Chromium·ML 라이브러리가 들어가면 Large Functions를 검토합니다.
3. <strong>파일 영속성이 필요한가</strong>. <strong><code>/tmp</code></strong>는 인스턴스와 함께 사라집니다. Blob이나 외부 DB로 가야 합니다.
4. <strong>가장 긴 요청이 몇 초인가</strong>. 300초(Hobby)·800초(Pro) 벽을 넘으면 Workflows·Queues·Daemons로 구조를 바꿉니다.
5. <strong>스케줄의 타임존과 지터를 견딜 수 있는가</strong>. Cron은 UTC 고정이고, Schedules는 Hobby에서 15분 지터·최소 15분 주기입니다.
6. <strong>주기적 작업이 15분보다 잦은가</strong>. 그렇다면 Pro가 필요합니다. 다운그레이드하면 그 스케줄은 삭제되고 돌아오지 않습니다.
7. <strong>비동기 작업의 멱등성이 보장되는가</strong>. Queues는 최소 한 번 전달입니다.
8. <strong>관측 데이터를 며칠 보관해야 하는가</strong>. 무료는 Hobby 12시간·Pro 1일입니다. SIEM으로 보낼 계획이면 Drains 비용(GB당 $0.50, 비압축 기준)을 계산합니다.
9. <strong>DB를 어디에 둘 것인가</strong>. Vercel KV·Postgres는 없습니다. Marketplace(Neon·Upstash 등)를 쓰고, 가격·한도는 제공자 문서를 봅니다.
10. <strong>Hobby로 운영할 계획인가</strong>. 한도 초과는 과금이 아니라 <strong>503 정지</strong>입니다.

Vercel을 "Next.js 호스팅"으로만 보면 이 플랫폼의 절반을 놓칩니다. 반대로 "무엇이든 되는 만능 서버"로 보면 함수 실행 시간·번들 크기·과금 축에서 발목을 잡힙니다. 정확한 자리는 그 사이입니다. <strong>프레임워크 인식 CDN + 짧은 요청 처리 + 내구성 있는 오케스트레이션 + 격리 실행</strong>을 한 제품으로 묶은 플랫폼이고, 그 경계 안에 있는 워크로드에서는 설정량 대비 얻는 것이 큽니다. 이 글의 표에 있는 숫자가 그 경계를 판단하는 재료가 되면 좋겠습니다.

---

### 확인 기준

이 글의 명칭·한도·과금 값은 2026년 12월 16일 <strong><code>vercel.com/docs</code></strong>의 각 제품 문서(프레임워크, 함수·런타임·한도, Fluid Compute, Routing Middleware, Sandbox, Daemons, Cron Jobs, Schedules, Queues, Workflows, Storage·Blob·Global Config, Marketplace, AI SDK, AI Gateway, v0, Flags, Analytics, Speed Insights, Observability, Drains, Firewall·WAF·Attack Mode, Bot Management, CDN, Monorepo, Git, Environments, Rolling Releases, Skew Protection, Instant Rollback, 플랜별 한도와 가격표)를 직접 열어 확인했습니다. Beta로 표시된 기능(Queues, Schedules, Daemons, Large Functions, 확장 최대 실행 시간)은 정식 출시 전에 명칭과 한도가 바뀔 수 있으므로, 실제 설계 전에 해당 문서의 최신 상태를 다시 확인하시길 권합니다.
