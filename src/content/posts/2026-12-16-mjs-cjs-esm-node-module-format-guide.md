---
title: ".mjs는 왜 생겼나: Node.js 모듈 형식 판별부터 require(esm)·import.meta·전환 함정까지"
description: ".js·.mjs·.cjs가 각각 무엇을 뜻하고 Node.js가 모듈 형식을 어떻게 판별하는지(package.json의 type, 문법 감지)부터, ESM과 CommonJS의 로딩 모델 차이(정적 로딩·Top-level await·live binding vs 값 복사), Node 22 이후의 require(esm) 타임라인과 module.exports 상호운용, 그리고 .mjs로 바꿀 때 실제로 터지는 __dirname·확장자·JSON import·dual package hazard·TypeScript 설정까지 공식 문서와 로컬 실행으로 확인해 정리합니다."
pubDate: 2026-12-16
tags: ["Node.js", "ESM", "CommonJS", "JavaScript", "TypeScript", "Backend"]
draft: false
---

`.mjs` 확장자를 만나면 대개 세 가지 중 하나가 일어납니다. `node script.mjs`는 잘 도는데 같은 내용의 `script.js`는 `Cannot use import statement outside a module`로 죽거나, 반대로 `require()`를 넣었더니 `require is not defined in ES module scope`가 나거나, 아니면 아무 문제 없이 잘 돌다가 배포 후에만 `__dirname is not defined`가 터집니다. 셋 다 원인이 같습니다. <strong>Node.js가 그 파일을 어떤 모듈 시스템으로 해석할지</strong>를 모르고 넘어간 것입니다.

이 글은 `.mjs`를 "ESM 쓰는 파일" 정도로 외우는 대신, Node.js가 모듈 형식을 판별하는 규칙에서 출발해 ESM과 CommonJS가 실제로 무엇이 다른지, 그리고 전환할 때 어디서 터지는지를 정리합니다. 사실 확인은 2026년 12월 16일 기준 <strong><code>nodejs.org</code></strong> 공식 문서(v26.15.0 문서 트리)와 TypeScript 핸드북을 직접 열어 했고, 버전 표기는 문서의 "Added in" 기록을 그대로 따랐습니다. 문서만으로 애매한 동작은 <strong>Node 22.24.0에서 직접 실행해</strong> 확인했고, 본문에서 그 결과를 구분해 표시했습니다.

## 한눈에 정리

- <strong><code>.mjs</code></strong>는 언제나 ES 모듈, <strong><code>.cjs</code></strong>는 언제나 CommonJS입니다. 가장 가까운 `package.json`이 무엇을 말하든 확장자가 이깁니다.
- <strong><code>.js</code></strong>는 가장 가까운 `package.json`의 `"type"` 값으로 결정됩니다. `"module"`이면 ESM, `"commonjs"`면 CJS, <strong><code>type</code>이 아예 없으면</strong> 일단 CJS로 시도하고 실패하면 ESM으로 재해석합니다(문법 감지).
- `.mjs`는 문법 설탕이 아닙니다. <strong>로딩 시점과 방식</strong>이 다릅니다. ESM은 평가 전에 그래프 전체를 정적으로 연결하고, CommonJS는 실행 중에 `require()`를 호출해 그때그때 읽습니다.
- Node 22.12부터 <strong><code>require()</code>가 동기 ESM을 읽습니다</strong>. 단 그래프에 Top-level `await`가 있으면 <strong><code>ERR_REQUIRE_ASYNC_MODULE</code></strong>입니다.
- `.mjs`로 바꾸면 <strong><code>__dirname</code>·<code>__filename</code>·<code>require</code>·<code>module</code>이 사라집니다.</strong> 대체재는 `import.meta.dirname`·`import.meta.filename`(Node 20.11/21.2 추가, 22.16/24.0에서 정식)과 `createRequire`입니다.
- 상대 경로 import에는 <strong>확장자가 필수</strong>입니다. `exports` 맵을 쓰는 패키지는 <strong>맵에 없는 경로가 전부 차단</strong>됩니다.

## 0. 먼저 버전 상황부터

모듈 형식 이야기는 Node 버전에 민감합니다. 2026년 12월 16일 기준 릴리스 상태는 이렇습니다.

| 버전 | 코드네임 | 상태 | 최종 갱신 |
| --- | --- | --- | --- |
| v27 | – | Alpha (2026-10-29 시작) | 2026-12-09 |
| v26 | Lithium | LTS | 2026-12-07 |
| v25 | – | EOL (2026-03-31) | 2026-03-31 |
| v24 | Krypton | LTS | 2026-12-07 |
| v22 | Jod | LTS | 2026-12-07 |
| v20 | Iron | EOL (2026-03-24) | 2026-03-24 |

주의할 점이 하나 있습니다. 이 글에서 인용하는 `require(esm)` 관련 다수가 <strong>Node 20.19.0에 백포트</strong>되어 있는데, <strong>Node 20은 이미 EOL</strong>입니다. "20에서도 된다"는 사실은 맞지만, 지금 신규로 잡을 기준은 22 이상입니다. 그리고 <strong>Node 27부터는 릴리스 주기가 연 1회로 바뀌고 모든 메이저가 LTS로 갑니다</strong>는 예고가 릴리스 페이지에 붙어 있습니다. 홀수 버전이 6개월 만에 죽는 규칙도 26까지의 이야기입니다.

## 1. Node.js는 모듈 형식을 어떻게 판별하는가

### 확장자와 `type` 필드

공식 문서(`Modules: Packages`)의 판별 표를 그대로 옮기면 이렇습니다.

| 파일 | 가장 가까운 `package.json` | 판정 |
| --- | --- | --- |
| `x.mjs` | 무엇이든 | <strong>ESM</strong> |
| `x.cjs` | 무엇이든 | <strong>CommonJS</strong> |
| `x.js` | `"type": "module"` | <strong>ESM</strong> |
| `x.js` | `"type": "commonjs"` | <strong>CommonJS</strong> |
| `x.js` | `type` 없음 또는 `package.json` 없음 | CJS로 시도 → 실패하면 ESM |
| `x.ts` | `x.js`와 동일 규칙 | 위와 같음 |
| `x.mts` | 무엇이든 | <strong>ESM</strong> |
| `x.cts` | 무엇이든 | <strong>CommonJS</strong> |

여기서 실무적으로 중요한 성질이 세 개 나옵니다.

첫째, <strong>`type`은 "그 폴더"가 아니라 "가장 가까운 `package.json`" 기준</strong>입니다. `node_modules` 아래 남의 패키지는 자기 `package.json`을 따르므로, 내 프로젝트가 `"type": "module"`이어도 `import 'commonjs-package'`는 CommonJS로 로드됩니다. 내 설정이 남의 패키지 해석을 바꾸지 않습니다.

둘째, <strong>같은 패키지 안에서 형식을 섞는 유일하게 확실한 방법이 `.mjs`/`.cjs`</strong>입니다. `"type": "module"` 패키지에서 CommonJS가 필요한 파일은 `.cjs`로, `"type": "commonjs"` 패키지에서 ESM이 필요한 파일은 `.mjs`로 이름을 붙입니다. 문서도 이 용도를 명시합니다. 그러니 "우리는 ESM으로 간다"며 `.mjs`를 전부 붙이는 것은 취향이고, <strong>`.mjs`의 본래 값은 경계 파일</strong>에 있습니다.

셋째, 확장자가 `type`을 이깁니다. 그래서 `"type": "module"`인데 `webpack.config.js`가 `module.exports = {}`로 되어 있으면 그냥 깨집니다. 이런 도구 설정 파일을 만나면 <strong>파일명을 `.cjs`로 바꾸는 것</strong>이 가장 빠른 해결입니다. 반대로 `"type": "commonjs"`인 레거시 저장소에 ESM 파일 하나를 얹을 때는 `.mjs`를 씁니다.

### `type`이 없을 때: 문법 감지(syntax detection)

문서가 "ambiguous"라고 부르는 상태입니다. `type` 필드가 없는 `.js` 파일은 <strong>먼저 CommonJS로 평가해 보고, 파서가 ES 모듈 문법을 발견하면 ESM으로 다시 평가</strong>합니다. 감지 대상 문법은 `import`/`export` 구문, `import.meta` 참조, 최상위 `await`, 그리고 `require`·`module`·`exports`·`__dirname`·`__filename`을 어휘적으로 재선언하는 경우입니다. 동적 `import()`는 CommonJS에서도 유효하므로 감지 신호가 아닙니다.

버전 이력은 이렇습니다.

- v20.10.0, v21.1.0: 문법 감지 도입
- <strong>v20.19.0, v22.7.0: 기본 활성화</strong> (그전에는 `--experimental-detect-module` 플래그 필요)

`--experimental-detect-module` 플래그는 지금도 인자로 받아들여집니다(22.24.0에서 확인). 이미 기본값이라 결과는 같습니다. 예전 블로그 글을 보고 "플래그를 켜야 한다"고 판단하면 틀리는 지점입니다.

여기에 문서가 붙인 경고가 실무적으로 유효합니다. <strong>ambiguous 파일에 ES 모듈 문법을 쓰면 성능 비용이 발생</strong>하고, 패키지 저자는 <strong>전부 CommonJS인 패키지라도 `type` 필드를 반드시 명시</strong>하라고 권고합니다. 감지 로직이 파일마다 두 번 파싱하는 구조이기 때문입니다. `type` 한 줄이 그 비용과 모호함을 동시에 지웁니다.

### 정리: 그래서 `.mjs`는 언제 쓰는가

- 저장소 전체를 ESM으로 갈 때: `package.json`에 `"type": "module"`을 넣고 파일은 `.js`로 두는 편이 깔끔합니다. `.mjs`를 전부 붙이는 방식은 파일명만 길어집니다.
- <strong>CommonJS 저장소에 ESM 파일 하나를 넣을 때</strong>: `.mjs`.
- <strong>ESM 저장소에 CommonJS 파일 하나를 넣을 때</strong>: `.cjs`.
- <strong>배포 산출물의 진입점</strong>: `exports` 맵에서 `import`/`require` 조건으로 갈라 줄 때 `.mjs`/`.cjs`가 자연스럽습니다(3장).

## 2. ESM과 CommonJS: 문법이 아니라 로딩 모델이 다르다

`import`를 `require`로 바꾸는 변환이 아닙니다. 이 차이를 모르면 순환 참조, 초기화 순서, `undefined`가 나오는 시점에서 계속 발목을 잡힙니다.

### 정적 로딩 vs 동적 로딩

ESM은 <strong>평가 전에</strong> import 문을 먼저 스캔해 의존성 그래프를 만들고, 모든 모듈을 연결(link)한 뒤에 평가합니다. 그래서 다음이 성립합니다.

- import 경로는 문자열 리터럴이어야 하고, 조건부로 바꿀 수 없습니다(바꾸려면 `import()`).
- 순환 참조가 있어도 <strong>연결은 항상 성공</strong>하고, 평가 순서만 달라집니다. 대신 아직 평가되지 않은 모듈의 바인딩을 읽으면 <strong><code>ReferenceError</code></strong>(TDZ)가 납니다.
- 모듈 최상위 코드가 <strong>호이스팅된 것처럼</strong> 먼저 돌아야 하는 라이브러리(전역 패치, 폴리필)는 import 순서에 의존하게 됩니다.

CommonJS는 반대로 실행 중에 `require()`를 호출한 그 자리에서 파일을 읽고, 그 자리에서 `module.exports`를 받습니다. 조건문 안에서 require할 수 있고, 순환 참조에서는 <strong>아직 완성되지 않은 `module.exports`(빈 객체)를 받습니다</strong>. 이 동작 차이가 "ESM으로 바꿨더니 초기화 순서가 달라졌다"의 정체입니다.

### Top-level `await`

`.mjs`에서는 모듈 최상위에서 `await`를 쓸 수 있습니다(v14.8.0에서 플래그 해제).

```js
// config.mjs
export const config = await fetch('https://example.com/config.json').then(r => r.json());
```

이게 진짜 편한 이유는 <strong>소비자 쪽이 기다리지 않아도 된다</strong>는 점입니다.

```js
// app.mjs
import { config } from './config.mjs'; // config가 준비될 때까지 이 모듈 평가가 보류됩니다
console.log(config.timeout);
```

문서에 있는 대로, 최상위 `await`가 영원히 해결되지 않으면 <strong>프로세스는 상태 코드 13으로 종료</strong>됩니다. 무한 대기를 감지하는 신호로 쓸 수 있습니다.

부작용도 분명합니다. <strong>Top-level `await`가 있는 그래프는 `require()`로 읽을 수 없습니다</strong>(3장). 라이브러리를 배포하면서 `require` 소비자도 지원하려면, 패키지 진입점에는 Top-level `await`를 두지 않는 것이 안전합니다.

### 최상위 `this`

- CommonJS: `this === module.exports` (<strong>빈 객체</strong>)
- ESM: 최상위 `this`는 <strong><code>undefined</code></strong>

22.24.0에서 직접 확인한 결과입니다.

```
this is: undefined undefined          # ESM
this === module.exports: true object  # CJS
```

그래서 `typeof this !== 'undefined'` 같은 환경 감지 코드는 번들러에서 예상과 다르게 동작합니다. ESM 파일은 strict mode가 기본이라 이 차이와 별개로 `this`가 함수 호출 문맥에서 `undefined`가 되는 동작도 함께 옵니다.

### live binding vs 값 복사

이게 가장 많이 오해되는 부분입니다.

ESM의 export는 <strong>값이 아니라 바인딩</strong>입니다. 내보낸 변수를 모듈 안에서 바꾸면, import한 쪽이 보는 값도 바뀝니다(읽기 전용).

```js
// live.mjs
export let count = 0;
export function inc() { count += 1; }
```

```js
// use.mjs
import { count, inc } from './live.mjs';
console.log(count); // 0
inc();
console.log(count); // 1  ← 값이 아니라 바인딩이기 때문
```

CommonJS에서 같은 이름으로 import하면 결과가 다릅니다. 22.24.0에서 확인한 실행 결과입니다.

```
before 0
after (binding in cjs ns is NOT live): 0
ns.count via namespace: 1
```

`exports.count = 0`처럼 정적 분석이 가능한 형태로 내보내면 namespace에 `count`가 생기지만, <strong>그 값은 import 시점의 스냅샷</strong>입니다. 실제 값은 `module.exports.count`에 들어 있습니다. 문서도 "Live binding updates or new exports added to `module.exports` are not detected for these named exports"라고 명시합니다.

여기서 실무 함정이 하나 더 나옵니다. <strong>`module.exports = { ... }` 형태로 내보낸 CommonJS는 named import가 아예 실패할 수 있습니다.</strong> 22.24.0에서 확인한 실제 오류입니다.

```
SyntaxError: Named export 'count' not found. The requested module './lame.cjs' is a CommonJS module,
which may not support all module.exports as named exports.
CommonJS modules can always be imported via the default export, for example using:

import pkg from './lame.cjs';
const { count, inc } = pkg;
```

Node는 CommonJS 소스 텍스트를 정적 분석해 named export 후보를 뽑습니다(내부적으로 `merve`). 이 분석은 흔한 패턴을 커버하지만 <strong>모든 `module.exports` 형태를 보장하지는 않습니다</strong>. 문서도 이 한계를 인정합니다. 그래서 <strong>ESM에서 CommonJS를 가져올 때는 default import가 안전한 기본값</strong>입니다.

```js
import pkg from './legacy.cjs';
const { count, inc } = pkg; // 스냅샷이라는 점은 그대로
```

## 3. 상호운용: `.mjs`에서 CJS, CJS에서 ESM

### `.mjs`에서 CommonJS 가져오기 — 그냥 됩니다

`import` 문은 ESM과 CommonJS를 모두 참조할 수 있습니다. CommonJS를 가져오면 <strong>`module.exports`가 default export</strong>가 되고, 여기에 named export 후보가 덧붙습니다. `import * as m`으로 보면 네임스페이스에 `default`와 감지된 이름들이 함께 보이고, <strong><code>'module.exports'</code>라는 이름도 v23.0.0부터 추가</strong>되어 원본 값이 무엇인지 모호하지 않게 표시됩니다.

`node:` 접두사도 그대로 씁니다. 내장 모듈은 named export와 default export를 모두 제공합니다.

```js
import { readFile } from 'node:fs/promises';
import path from 'node:path';
```

### `createRequire` — `.mjs` 안에서 `require`가 필요할 때

`require`가 없는 게 문제가 되는 경우가 있습니다. <strong>네이티브 애드온(`.node`) 로딩</strong>, `require.resolve` 기반 경로 계산, `require.cache` 조작, 그리고 애초에 CommonJS 전용으로 만들어진 라이브러리입니다. 이때 쓰는 것이 `createRequire`입니다.

```js
// jobs/daily.mjs
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const legacy = require('./legacy-report.cjs');
const addon = require('./build/parser.node');

console.log(legacy.run(), addon.version);
```

문서가 정리한 대체재 표를 그대로 옮기면 이렇습니다.

| CommonJS | ESM 대체 |
| --- | --- |
| `__filename` | `import.meta.filename` |
| `__dirname` | `import.meta.dirname` |
| `require.resolve('./x')` | `import.meta.resolve('./x')` 또는 `new URL('./x', import.meta.url)` |
| `require.main === module` | `import.meta.main` |
| `require()` | `createRequire(import.meta.url)` |
| `require.cache` | 없음(ESM 로더는 별도 캐시) |
| `NODE_PATH` | 없음(심볼릭 링크로 대체) |

`require.main`은 ESM 진입점일 때 <strong>`undefined`</strong>이므로, "직접 실행됐을 때만 main을 돌리는" 패턴(`if (import.meta.main)`)이 필요합니다. `import.meta.main`은 <strong>v22.18.0, v24.2.0에 추가</strong>되어 22.24.0에서 정상 동작을 확인했지만, 문서상 안정성 지수는 <strong>1.0 Early development</strong>입니다. 구버전도 지원해야 한다면 `process.argv[1]`과 `import.meta.filename`을 비교하는 방식이 여전히 유효합니다.

### `require(esm)` — CJS에서 ESM 읽기, 버전 타임라인

여기가 2024년 이전 글과 지금이 가장 크게 갈리는 지점입니다.

| 버전 | 변화 |
| --- | --- |
| v20.17.0, v22.0.0 | `require(esm)` 추가(플래그 필요) |
| v20.19.0, v22.12.0, v23.0.0 | <strong>`--experimental-require-module` 없이 동작</strong> |
| v20.19.0, v22.13.0, v23.5.0 | 기본적으로 경고 출력 중단(`--trace-require-module`로 확인 가능) |
| v22.12.0, v23.0.0 | `'module.exports'` 상호운용 export 지원 |
| <strong>v25.4.0</strong> | <strong>더 이상 experimental 아님</strong> |

즉 Node 22.12 이상, 24, 26에서는 <strong>플래그 없이 `require()`가 동기 ESM을 읽습니다</strong>. 26에서는 정식 기능이고, 22/24에서는 경고 없이 동작하되 문서상 experimental 딱지가 남아 있는 상태입니다.

조건은 명확합니다.

1. 그래프가 <strong>완전히 동기</strong>여야 합니다(Top-level `await` 없음).
2. 파일이 `.mjs`이거나, `.js`이면서 가까운 `package.json`이 `"type": "module"`이거나, `"type": "commonjs"`가 아니면서 ES 모듈 문법을 포함해야 합니다.

22.24.0에서 확인한 결과입니다.

```js
// n.mjs
export const a = 1; export const b = 2;
```

```js
// u.cjs
const m = require('./n.mjs');
console.log(Object.keys(m), m.a); // [ 'a', 'b' ] 1
```

반환값은 `import()`와 같은 <strong>모듈 네임스페이스 객체</strong>이고, default export가 있으면 `__esModule: true`가 함께 붙습니다(도구 호환용, 실험적 표기). default만 있는 모듈을 require하면 키가 `[ '__esModule', 'default' ]`로 나오는 것도 확인했습니다.

Top-level `await`가 섞이면 이렇게 됩니다.

```
ERR_REQUIRE_ASYNC_MODULE | require() cannot be used on an ESM graph with top-level await.
Use import() instead. To see where the top-level await comes from, use --experimental-print-required-tla.
```

이 경우 답은 <strong>동적 `import()`</strong>입니다. `import()`는 CommonJS에서도 쓸 수 있습니다.

```js
// boot.cjs
(async () => {
  const { start } = await import('./server.mjs');
  await start();
})();
```

운영에서 유용한 스위치도 있습니다. `--no-require-module`로 기능을 끄고, `--trace-require-module`로 어디서 쓰이는지 추적하고, `process.features.require_module`로 런타임 감지합니다. 사내 라이브러리가 "동기여야만 require 가능"을 지키고 있는지 CI에서 검사할 때 쓰는 값입니다.

### `exports` 맵의 조건: `module-sync`

패키지를 배포하는 입장이면 `require`와 `import`를 갈라 줄 수 있습니다.

```json
{
  "name": "my-lib",
  "type": "module",
  "exports": {
    ".": {
      "types": "./dist/index.d.mts",
      "import": "./dist/index.mjs",
      "require": "./dist/index.cjs"
    }
  }
}
```

Node가 인식하는 조건은 문서 기준으로 `node-addons`, `node`, `import`, `require`, <strong>`module-sync`</strong>, `worker`, `default`이고, <strong>키 순서가 곧 우선순위</strong>입니다(구체 → 일반). `default`는 반드시 마지막입니다.

`module-sync`는 `require(esm)` 시대에 추가된 조건으로, <strong>`import`·`import()`·`require()` 어느 경로로 로드돼도 같은 ESM 파일</strong>을 가리킬 수 있습니다. 조건은 "Top-level `await`가 없는 ESM 그래프"입니다. Top-level `await`가 있으면 `require` 경로에서 `ERR_REQUIRE_ASYNC_MODULE`이 납니다.

```json
{
  "exports": {
    ".": {
      "module-sync": "./dist/index.mjs",
      "default": "./dist/index.cjs"
    }
  }
}
```

이 구조의 장점은 <strong>같은 파일 하나만 배포</strong>해도 되는 경우가 생긴다는 것입니다. 반대로 `import`/`require`로 파일을 둘로 나누면 4장의 dual package hazard가 따라옵니다.

## 4. 전환할 때 실제로 터지는 것들

### 4.1 `__dirname`과 `__filename`이 없습니다

가장 흔한 첫 오류입니다. `ReferenceError: __dirname is not defined`(22.24.0에서 메시지 확인).

정답은 두 단계로 나뉩니다.

```js
// 최신 Node (권장)
import path from 'node:path';
const dataDir = path.join(import.meta.dirname, 'data');
```

`import.meta.dirname`과 `import.meta.filename`은 <strong>v20.11.0, v21.2.0에 추가</strong>되어 <strong>v22.16.0, v24.0.0에서 experimental 딱지가 떨어졌습니다</strong>. 그러니 "22 이상"을 기준으로 잡는다면 안전하게 쓸 수 있고, 22.16 미만을 지원해야 한다면 아래 형태를 씁니다.

```js
// 구버전 호환
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
```

문서에 붙은 두 가지 단서를 기억해야 합니다. `import.meta.dirname`은 <strong>`file:` 모듈에서만</strong> 있습니다(`data:` URL 등에서는 없음). 그리고 `import.meta.filename`은 <strong>심볼릭 링크를 해결한 실제 경로</strong>입니다. pnpm이나 `npm link`처럼 심볼릭 링크가 얽힌 환경에서 "링크를 따라간 경로"와 "링크 자체 경로"가 다를 수 있습니다. 경로 문자열을 비교하는 코드가 있다면 이 차이를 확인해야 합니다.

또 하나, 파일 경로가 필요 없다면 경로를 만들지 마십시오. 리소스를 읽는 목적이라면 URL 그대로 넘기는 편이 안전합니다.

```js
import { readFile } from 'node:fs/promises';
const buf = await readFile(new URL('./templates/mail.html', import.meta.url));
```

`fileURLToPath`를 거치지 않으므로 <strong>퍼센트 인코딩된 문자(`#`, `?`, 공백)</strong>에서 깨지지 않습니다.

### 4.2 상대 경로에 확장자가 필수입니다

ESM 리졸버는 <strong>확장자 탐색을 하지 않고, 폴더를 모듈로 취급하지 않습니다</strong>. `index.js`로의 자동 해석도 없습니다. 22.24.0에서 확인한 오류입니다.

```
Error [ERR_MODULE_NOT_FOUND]: Cannot find module '/app/a' imported from /app/t2.mjs
```

```js
import './a';            // 실패
import './a.mjs';        // 성공
import './lib';          // 실패 (디렉터리 임포트)
import './lib/index.mjs' // 성공
```

CommonJS에서는 되던 것이 안 되는 이유는 단순합니다. ESM은 브라우저처럼 URL 기준으로 해석하고, 브라우저는 확장자를 추측하지 않습니다. 그리고 문서가 명시하듯 <strong><code>ERR_UNSUPPORTED_DIR_IMPORT</code></strong>가 별도 오류로 존재합니다.

이 규칙은 <strong>`exports` 맵과 만나면 두 배로 까다로워집니다</strong>. `exports`가 있는 패키지는 <strong>맵에 정의되지 않은 하위 경로가 전부 차단</strong>되고(`ERR_PACKAGE_PATH_NOT_EXPORTED`), `require('pkg/package.json')`조차 막힙니다. 문서는 그래서 "기존에 지원하던 진입점을 전부 export에 넣어야 breaking change를 피할 수 있다"고 경고합니다. 무심코 `exports`를 추가하면 소비자 쪽 빌드가 깨지는 이유입니다.

경로 규칙도 엄격합니다. target은 반드시 `./`로 시작하는 상대 URL이어야 하고, `..`·`.`·`node_modules` 세그먼트가 들어가면 안 됩니다(보안 목적). 패턴(`./features/*.js`)을 쓸 때는 <strong>양쪽에 확장자를 함께 쓰는 습관</strong>이 좋습니다. `"*.js"`가 양쪽에 있으면 노출되는 파일이 JS로 제한됩니다.

### 4.3 JSON import: `with { type: 'json' }`

`.mjs`에서 `import pkg from './package.json'`은 <strong>실패합니다</strong>. import 속성이 필수입니다.

```js
import pkg from './package.json' with { type: 'json' };
console.log(pkg.version);
```

버전 이력이 중요합니다.

- v17.1.0, v16.14.0: import <strong>assertions</strong>(`assert { type: 'json' }`) 실험 도입
- v18.20.0, v20.10.0, v21.0.0: <strong>import attributes</strong>(`with`)로 전환
- <strong>v22.0.0: import assertions 지원 제거</strong>
- v18.20.5, v20.18.3, v22.12.0, v23.1.0: JSON 모듈과 import attributes <strong>정식화</strong>

즉 22 이상에서 `assert` 문법을 쓰면 이렇게 됩니다(22.24.0에서 확인).

```
SyntaxError: Unexpected identifier 'assert'
```

문법 오류로 죽기 때문에 원인을 찾기 어렵습니다. 오래된 글의 `assert` 예제를 그대로 복사하면 여기서 걸립니다.

JSON import의 성질도 알아 둘 만합니다. <strong>`default` export만 제공</strong>하고 named export는 없습니다. 그리고 CommonJS 캐시에 항목이 생겨서, <strong>같은 경로를 `require()`로도 읽으면 같은 객체</strong>가 돌아옵니다. 객체를 변형하면 양쪽에 반영됩니다. 설정 객체를 복제해서 쓰고 싶다면 구조 분해나 `structuredClone`을 씁니다.

JSON이 아니라면 굳이 import 문법을 쓸 이유가 없습니다. 환경에 따라 파일이 바뀌는 설정이라면 이쪽이 낫습니다.

```js
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const pkg = require('./package.json'); // 캐시 공유, 변형 가능
```

캐시를 피하고 매번 새로 읽고 싶다면 `readFile` + `JSON.parse`입니다. 세 방법의 차이는 <strong>"캐시를 공유하는가"</strong>와 <strong>"빌드 도구가 정적으로 분석할 수 있는가"</strong>로 갈립니다. 번들러가 JSON을 인라인해야 하는 상황이면 `with { type: 'json' }`이 맞고, 런타임에 읽는 설정이면 `readFile`이 맞습니다.

참고로 <strong>텍스트 모듈</strong>(`with { type: 'text' }`)은 아직 `--experimental-import-text` 플래그 뒤에 있습니다. JSON과 같은 방식으로 쓰면 안 됩니다.

### 4.4 dual package hazard

패키지가 `import` 조건에서 ESM, `require` 조건에서 CJS를 내놓으면, <strong>같은 패키지가 한 프로세스에 두 번 로드</strong>될 수 있습니다. 의존성 트리 어딘가가 `require`로, 다른 곳이 `import`로 같은 패키지를 가져오면 그렇습니다.

결과는 조용하고 치명적입니다.

- 모듈 수준 상태(싱글턴, 레지스트리, 커넥션 풀, 캐시)가 <strong>두 벌</strong> 생깁니다.
- `instanceof` 검사가 실패합니다. A 경로로 만든 객체가 B 경로의 클래스 인스턴스가 아닙니다.
- 설정을 한쪽에서 바꿔도 다른 쪽에 반영되지 않습니다.

Node 문서는 이 항목을 이제 예제 저장소 링크로만 안내하지만, 원인은 3장의 조건부 export 구조 자체입니다. 회피 전략은 세 가지입니다.

1. <strong>ESM 하나만 배포</strong>하고, CommonJS 소비자는 `require(esm)`에 기대게 합니다(22.12 이상). 이게 `module-sync` 조건의 취지입니다.
2. <strong>CJS 하나만 배포</strong>하고 ESM 소비자는 default import로 받게 합니다.
3. 둘 다 내놓아야 한다면, <strong>CJS 구현을 단일 진실 원천</strong>으로 두고 ESM 쪽은 얇은 재수출 래퍼로 만듭니다. 상태는 한 곳에만 존재합니다.

앱 개발자 입장에서도 같은 현상이 나옵니다. 라이브러리를 `.mjs`로 바꿨는데 어떤 도구는 `require`로, 어떤 도구는 `import`로 같은 패키지를 잡으면 위 증상이 나타납니다. 디버깅 방법은 <strong>`require.cache`와 ESM 로더 캐시를 따로 확인</strong>하는 것입니다. 두 캐시는 별개라 한쪽만 비워도 해결되지 않습니다.

### 4.5 TypeScript: `nodenext`와 `.mts`

TS는 Node의 판별 규칙을 그대로 흉내 냅니다. 공식 핸드북의 표를 옮기면 이렇습니다.

| 입력 파일 | 출력 파일 | 모듈 종류 | 이유 |
| --- | --- | --- | --- |
| `main.mts` | `main.mjs` | ESM | 확장자 |
| `utils.cts` | `utils.cjs` | CJS | 확장자 |
| `example.ts` | `example.js` | CJS | `package.json`에 `"type": "module"` 없음 |

즉 <strong>`.mts`는 `.mjs`로, `.cts`는 `.cjs`로 emit</strong>됩니다. 타입 선언은 `.d.mts`/`.d.cts`입니다. 이 매핑은 `--module`이 `commonjs`여도 파일 단위로 우선합니다(TS 5.6부터).

그래서 ESM 프로젝트의 정석 설정은 이렇게 됩니다.

```json
{
  "compilerOptions": {
    "module": "nodenext",
    "target": "esnext",
    "strict": true,
    "verbatimModuleSyntax": true,
    "erasableSyntaxOnly": true
  }
}
```

`module: "nodenext"`는 `moduleResolution: "nodenext"`, `esModuleInterop: true`, `target: "esnext"`를 <strong>암묵적으로 함께 켭니다</strong>. 핸드북은 Node에서 돌릴 프로젝트에 `esnext`나 `commonjs`를 쓰는 것이 <strong>틀렸다</strong>고까지 표현합니다. 타입 검사가 런타임과 다른 모델을 쓰게 되기 때문입니다. `node16`, `node18`(TS 5.8, import attributes 지원), `node20`(require(esm) 지원), `nodenext` 중에서 고르면 됩니다.

여기에 함정이 하나 있습니다. <strong>TS 소스에서 확장자를 "출력 파일 기준"으로 써야 합니다.</strong>

```ts
// math.mts
export const add = (a: number, b: number) => a + b;

// main.mts
import { add } from './math.mjs'; // .mts가 아니라 .mjs
```

`./math.mts`라고 쓰고 싶어지지만, emit된 `main.mjs`가 Node에서 돌 때 실제 파일은 `math.mjs`이므로 그렇게 써야 합니다. 이 규칙이 불편해서 나온 옵션이 <strong>`rewriteRelativeImportExtensions`</strong>(TS 5.7)입니다. `.ts`·`.mts`·`.cts` 확장자로 쓴 상대 경로를 출력에서 JS 확장자로 바꿔 줍니다.

또 하나, <strong>타입만 가져올 때는 `type` 키워드를 붙여야 합니다.</strong> Node의 타입 스트리핑은 인라인 타입을 공백으로 지우는 방식이라, `import { SomeType }`은 <strong>값 import로 취급되어 런타임 오류</strong>가 됩니다. `verbatimModuleSyntax`를 켜면 이 실수가 컴파일 단계에서 잡힙니다.

```ts
import type { Config } from './types.mjs';
import { load, type LoadOptions } from './loader.mjs';
```

덧붙여, Node 22.18 이후는 <strong>타입 스트리핑이 기본</strong>이라 `.ts`를 그냥 실행할 수 있습니다(v23.6.0, v22.18.0 기본 활성, v24.12.0, v25.2.0에서 stable). 다만 `tsconfig.json`은 읽지 않으므로 `paths` 별칭은 동작하지 않고, `enum`·런타임 `namespace`·파라미터 프로퍼티·데코레이터는 <strong><code>ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX</code></strong>가 됩니다. 개발 중 실행은 `node --experimental-strip-private-modules`나 `tsx`로 처리하고, 배포는 빌드 산출물로 하는 편이 안전합니다.

## 5. 마이그레이션 판단과 체크리스트

### 지금 무엇을 골라야 하나

| 상황 | 권장 |
| --- | --- |
| 신규 프로젝트, Node 22 이상 | `"type": "module"` + `.js`, `.mjs`는 경계 파일에만 |
| 라이브러리 배포, 소비자에 CJS 포함 | `exports`에 `module-sync` 또는 `import`/`require` 분리 + 단일 상태 원칙 |
| 라이브러리 배포, 소비자 전원 Node 22.12 이상 | ESM 단일 배포 + `require(esm)` |
| 레거시 CJS 저장소, ESM 도입 시작 | `.mjs` 파일 하나부터, `createRequire`로 기존 자산 재사용 |
| 도구 설정 파일이 깨짐 | 해당 파일만 `.cjs`로 변경 |
| Next.js·Vite 등 번들러 프로젝트 | `moduleResolution: "bundler"`가 기본. Node 런타임 코드와 설정을 분리 |

마지막 줄은 주의가 필요합니다. 번들러는 자체 리졸버를 쓰므로 Node의 확장자 규칙을 강제하지 않습니다. 그래서 "번들러에서는 되는데 `node`로 직접 돌리면 깨지는" 코드가 나옵니다. <strong>스크립트·CLI·서버 엔트리포인트는 Node 기준으로 검증</strong>해야 합니다.

### 전환 체크리스트

1. `package.json`에 `"type"`을 <strong>명시</strong>했는가(비용과 모호함을 동시에 줄입니다).
2. `__dirname`·`__filename`·`require`·`module`·`exports` 참조를 모두 찾았는가.
3. 상대 경로 import에 <strong>확장자</strong>가 붙어 있는가(`./a` → `./a.mjs`).
4. 디렉터리 임포트(`./lib`)와 `index.js` 자동 해석에 의존하지 않는가.
5. JSON을 import한다면 <strong>`with { type: 'json' }`</strong>인가(`assert` 아님).
6. 패키지 진입점 그래프에 <strong>Top-level `await`</strong>가 없는가(`require` 소비자를 지원한다면).
7. CJS를 named import로 받는 코드가 <strong>default import + 구조 분해</strong>로 바뀌었는가.
8. `exports` 맵을 추가했다면 <strong>기존에 동작하던 하위 경로가 전부 남아 있는가</strong>.
9. TS라면 `module`/`moduleResolution`이 <strong>`nodenext`</strong>이고, 상대 경로가 <strong>출력 확장자</strong> 기준인가.
10. 테스트 러너와 린터가 `.mjs`/`.cjs`를 같은 규칙으로 처리하는가.

## 6. 정리

`.mjs`는 "ESM 파일"이라는 표지이고, 그 표지가 필요한 이유는 <strong>한 저장소·한 프로세스에 두 모듈 시스템이 공존</strong>하기 때문입니다. 그래서 판별 규칙을 외우는 것보다 <strong>어느 계층이 어느 시스템을 쓰는지 정하는 것</strong>이 먼저입니다. 엔트리포인트는 ESM, 레거시 유틸은 CJS, 도구 설정은 `.cjs`처럼 경계를 정하고 나면 나머지는 규칙이 따라옵니다.

실무에서 가장 자주 되돌아오는 세 가지만 다시 짚으면 이렇습니다.

- <strong>확장자와 `type`이 판정의 전부</strong>이고, 확장자가 이깁니다. `type`을 생략하면 문법 감지가 대신하지만 성능 비용이 붙습니다.
- <strong>`require(esm)`은 Node 22.12 이후 기본</strong>입니다. 동기 그래프만 가능하고, Top-level `await`는 `ERR_REQUIRE_ASYNC_MODULE`로 막힙니다. 이 한 줄이 "라이브러리에 Top-level `await`를 둘 것인가"를 결정합니다.
- <strong>`__dirname`·확장자·JSON import</strong>가 전환 후 첫 30분을 잡아먹는 3대장입니다. 각각 `import.meta.dirname`, 명시적 확장자, `with { type: 'json' }`으로 대응합니다.

## 참고

- Node.js, Modules: Packages — 모듈 형식 판별, 문법 감지, `exports` 맵, 조건부 export: https://nodejs.org/api/packages.html
- Node.js, Modules: ECMAScript modules — `import.meta`, import attributes, Top-level `await`, CommonJS 상호운용: https://nodejs.org/api/esm.html
- Node.js, Modules: CommonJS modules — `require(esm)` 조건과 `module.exports` 상호운용 export: https://nodejs.org/api/modules.html
- Node.js, Modules: TypeScript — 타입 스트리핑과 `.mts`/`.cts` 판별: https://nodejs.org/api/typescript.html
- Node.js Releases — 버전별 LTS·EOL 상태: https://nodejs.org/en/about/previous-releases
- TypeScript, Modules Theory — `module` 옵션과 모듈 형식 감지 표: https://www.typescriptlang.org/docs/handbook/modules/theory.html
- TypeScript, TSConfig `module` — `node16`/`node18`/`node20`/`nodenext` 차이: https://www.typescriptlang.org/tsconfig/module
