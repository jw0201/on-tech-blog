---
title: "클로드 코드 디자인 스킬 10선: 무엇이 다른지 읽고 용도별로 고르는 기준"
description: "skills.sh 설치 수와 GitHub 저장소를 2026년 12월 15일 기준으로 직접 확인해, 방향 설정·디자인 데이터·디테일·모션·리뷰·컴포넌트·검증이라는 여섯 가지 일로 나눈 디자인 스킬 10개를 정리합니다. 각 스킬의 정확한 설치 명령, SKILL.md 안에 실제로 적힌 규칙, 강점과 한계, 함께 깔면 충돌하는 조합까지 실무 기준으로 비교합니다."
pubDate: 2026-12-15
tags: ["Claude Code", "AI", "Design", "Agent Skills", "Frontend", "UI"]
draft: false
---

에이전트에게 "랜딩 페이지 하나 만들어 줘"라고 하면 나오는 결과는 이제 꽤 쓸 만합니다. 문제는 그 결과가 <strong>어느 프로젝트에서나 비슷하다</strong>는 점입니다. 크림색 배경에 고대비 세리프, 살짝 기울인 이탤릭 한 단어, 테라코타 액센트, 똑같은 둥근 카드에 같은 그림자. 모델이 나쁘지 않아서가 아니라, 아무 제약 없이 두면 학습 데이터에서 가장 흔했던 평균값으로 수렴하기 때문입니다.

디자인 스킬은 그 평균값을 깨기 위해 나온 물건입니다. 2026년 12월 15일 기준 skills.sh에서 가장 많이 설치된 <strong><code>frontend-design</code></strong>이 125만 회, Vercel의 <strong><code>web-design-guidelines</code></strong>가 98만 회를 기록했고, 저장소 별점만 봐도 20만 개가 넘는 프로젝트가 있습니다. 그런데 목록형 글은 대부분 "설치 수 순위"에서 멈춥니다. 실무에서 실제로 문제가 되는 지점은 그다음입니다.

- 두 개를 깔았더니 같은 결정(팔레트, 타이포)에 서로 다른 규칙을 내려 결과가 흔들린다.
- 리뷰용인 줄 알고 깔았더니 방향 설정용이라 "고쳐 줘"라고 했을 때 아무 일도 안 일어난다.
- 스킬이 여러 스크립트를 실행하고 훅을 등록하는데, 무엇을 실행하는지 모른 채 깐다.
- 설치 명령이 저장소마다 다르고, 재배포본이 원본보다 검색에서 위에 뜬다.

이 글은 그 지점을 기준으로 씁니다. 2026년 12월 15일에 GitHub API로 저장소·라이선스·최근 푸시를 확인하고, 각 저장소의 <strong><code>SKILL.md</code></strong>를 직접 읽어 단어 수와 내부 규칙을 뽑고, skills.sh 검색 API로 설치 수를 조회해 10개를 골랐습니다. 열 개를 모두 설치해 결과물을 나란히 비교한 것은 아니라는 점을 먼저 밝혀 둡니다. 수치와 규칙은 원문에서 확인한 사실이고, "어떤 작업에 쓸 만한가"는 그 규칙을 읽고 내린 판단입니다.

## 스킬은 '디자인'이 아니라 여섯 가지 다른 일을 한다

이름이 다 비슷비슷해서 다 같은 종류처럼 보이지만, <strong><code>SKILL.md</code></strong>를 열어 보면 하는 일이 완전히 다릅니다. 이 분류가 이 글의 뼈대입니다.

| 유형 | 하는 일 | 해당 스킬 | 잘못 고르면 |
| --- | --- | --- | --- |
| 방향 설정 | 팔레트·타이포·레이아웃을 <strong>고르는 규칙</strong>을 준다 | frontend-design, hallmark, design-taste-frontend, impeccable | 두 개를 깔면 같은 결정에 상충하는 규칙이 들어간다 |
| 디자인 데이터 | 스타일·팔레트·폰트 조합을 <strong>검색해서 꺼내 준다</strong> | ui-ux-pro-max | 조회 도구라 취향 판단을 대신하지 않는다 |
| 디테일 다듬기 | radius·shadow·hover·숫자 정렬 같은 <strong>구체 값</strong>을 준다 | make-interfaces-feel-better | 정보 구조나 카피는 못 고친다 |
| 모션 | <strong>언제 애니메이션하지 말아야 하는지</strong>를 판단시킨다 | emil-design-eng | 레이아웃·접근성 규칙은 아니다 |
| 리뷰 | 규칙에 대조해 <strong>file:line으로 지적</strong>한다 | web-design-guidelines | 취향은 없고 규칙 준수만 본다 |
| 컴포넌트 | 프로젝트의 <strong>기존 컴포넌트 규약</strong>을 지키게 한다 | shadcn | shadcn/ui 프로젝트가 아니면 쓸 데가 없다 |
| 검증 | 브라우저로 <strong>열어서 확인</strong>한다 | webapp-testing | 판단은 없고 확인만 한다 |

핵심 규칙은 하나로 요약됩니다. <strong>같은 유형 두 개는 싸우고, 다른 유형끼리는 더해집니다.</strong> 방향 스킬을 두 개 깔면 "대담하게 가라"와 "절제하라"가 동시에 들어와 결과가 매번 달라지고, 방향 하나에 리뷰 하나, 검증 하나를 붙이면 각자 다른 결정을 맡아 충돌이 없습니다.

## 1. frontend-design — 가장 많이 깔린 기준선

Anthropic이 공개한 스킬로, 이 생태계의 사실상 기본값입니다. 저장소는 <strong><code>anthropics/skills</code></strong>(별 208,301개, 2026-12-04 마지막 푸시), 스킬 본문은 1,516단어, 라이선스는 스킬 폴더의 <strong><code>LICENSE.txt</code></strong> 기준 Apache 2.0입니다. skills.sh 설치 수는 1,256,862회로 이 글에서 다루는 10개 중 압도적 1위입니다.

```bash
npx skills add anthropics/skills --skill frontend-design

# Claude Code 플러그인으로 설치하려면 (플러그인 안에 예제 스킬 묶음으로 들어 있습니다)
/plugin marketplace add anthropics/skills
/plugin install example-skills@anthropic-agent-skills
```

이 스킬의 핵심은 "디자인 리드처럼 행동하라"는 역할 부여가 아니라 <strong>작업 순서</strong>에 있습니다. 코드를 쓰기 전에 토큰 시스템을 먼저 적게 만듭니다.

- 색: 이름 붙인 hex 값 4–6개로 구성한 기본 팔레트
- 타이포: 서체와 각자의 역할. 디스플레이용과 본문용을 굳이 나눌 필요는 없고, 나눈다면 확실히 구분되게
- 레이아웃: 한 문장 설명과 ASCII 와이어프레임으로 후보를 비교. 정렬 기준(좌측·중앙·양끝)까지 명시
- 원칙: 이 페이지를 이 페이지답게 만드는 것이 무엇인지

그다음이 진짜 값어치입니다. 그 계획을 브리프에 비추어 다시 검토하고, "비슷한 요청을 다른 프로젝트에서 받았다면 같은 결론에 도달했을까"를 스스로 물어 generic한 부분을 고칩니다. 바꾼 것과 이유를 말하게 되어 있습니다.

본문에는 AI가 만든 디자인이 현재 몰리는 다섯 가지 모양이 구체적인 색상값까지 적혀 있습니다.

1. 밝은 크림 배경(<strong><code>#F4F1EA</code></strong> 근처)에 고대비 세리프, 테라코타 액센트(문서에 Claude 인터랙션 색으로 <strong><code>#D97757</code></strong> 근처라고까지 적혀 있습니다)
2. 거의 검정 배경에 형광 초록 또는 주홍 액센트 하나
3. 헤어라인 구분선과 각진 모서리, 신문 같은 다단 조판
4. SaaS 카드 키트: 모든 콘텐츠를 똑같은 둥근 카드로 자르고, 위계와 무관하게 같은 radius, 같은 <strong><code>rgba(0,0,0,.1)</code></strong> 그림자, 장식용 그라디언트
5. 템플릿 크롬: 모든 제목 위의 대문자 eyebrow, 가운뎃점으로 이은 메타 문자열(<strong><code>A · B · C</code></strong>), 작은 데이터 라벨용 모노스페이스, 버튼 텍스트 끝의 화살표

이 목록이 유용한 이유는 금지 목록이라서가 아니라 <strong>브리프가 그 방향을 지정했다면 그대로 따라야 한다</strong>고 명시하기 때문입니다. "크림색 + 세리프로 가 달라"는 요청에는 그대로 가고, 브리프가 비워 둔 축에서만 기본값을 피하라는 태도입니다.

강점은 특정 팔레트나 컴포넌트를 강요하지 않는다는 점입니다. 그래서 디자인 시스템이 이미 있는 프로젝트에도 얹을 수 있고, 반대로 "그래서 뭘 써야 하는데"라는 답을 주지 않는다는 점이 한계입니다. 색을 고르는 기준은 주지만 색을 주지는 않습니다.

적합한 작업: 새 화면의 첫 방향을 잡을 때, 기존 페이지가 "AI가 만든 것 같다"는 말을 들었을 때, 여러 프로젝트를 오가며 매번 다른 인상을 만들어야 할 때.

## 2. hallmark — 규칙을 협상 불가로 못 박는 쪽

Together AI의 <strong><code>Nutlope/hallmark</code></strong>(별 70,472개, MIT, 버전 2.0.0). 본문 2,889단어, skills.sh 설치 159,302회. 이름 그대로 "AI 티가 나는 것을 거부하는" 설계입니다.

```bash
npx skills add nutlope/hallmark -g

# Claude Code 플러그인으로
/plugin marketplace add nutlope/hallmark
/plugin install hallmark@hallmark     # 슬래시 명령은 /hallmark:hallmark
```

frontend-design이 "이런 기본값을 피하라"고 조언하는 반면, hallmark는 <strong>Floor</strong>라는 이름의 16개 항목을 협상 불가로 선언합니다. 본문에 적힌 내용을 그대로 옮기면 이렇습니다.

- 모든 색과 폰트는 <strong><code>:root</code></strong>에 선언한 토큰을 통과해야 하고, 토큰 블록 밖에 리터럴 색상이나 <strong><code>font-family</code></strong>를 쓰지 않는다
- <strong><code>transition: all</code></strong> 금지, <strong><code>width</code></strong>·<strong><code>height</code></strong>·<strong><code>top</code></strong>·<strong><code>left</code></strong> 애니메이션 금지
- 로만체 제목 안에 이탤릭 단어 하나를 넣지 않는다
- <strong><code>html</code></strong>과 <strong><code>body</code></strong> 양쪽에 <strong><code>overflow-x: clip</code></strong>. <strong><code>hidden</code></strong>도 <strong><code>100vw</code></strong>도 쓰지 않는다
- 이미지가 들어간 그리드 트랙은 <strong><code>minmax(0, 1fr)</code></strong>, 디스플레이 제목에는 <strong><code>overflow-wrap: break-word; min-width: 0</code></strong>
- 모든 인터랙티브 요소에 즉시 나타나는 <strong><code>:focus-visible</code></strong>
- 모든 애니메이션에 <strong><code>prefers-reduced-motion: reduce</code></strong> 대응, 스크립트 없이도 콘텐츠가 보일 것
- 만들어 낸 지표·후기·로고 월·사례 건수 금지
- eyebrow 금지, 자간 넣은 대문자 라벨 금지. 라벨·캡션·표 헤더·태그·내비 링크는 본문 서체로 한 단계 작게, 문장형이나 소문자로, 자간 없이
- 가운뎃점으로 이은 메타 문자열, 링크 텍스트에 붙은 화살표, 장식용 상태 점 금지
- 보라–파랑 그라디언트, 카드 속 카드, 아이콘 대신 이모지, 손으로 그린 브라우저 창 금지
- 1280×800에서 히어로의 제목·한 문장·주요 액션이 스크롤 없이 전부 보일 것
- 한 화면에 약 80단어. 히어로의 텍스트는 제목, 한 문장, 액션뿐
- 1920에서 늘어나는 것은 여백이고 측정 폭과 그리드는 그대로
- CSS 소스의 첫 비어 있지 않은 줄이 hallmark 스탬프
- Node가 있으면 <strong><code>node /scripts/sloplint.mjs --render</code></strong>를 돌려 FAIL은 전부 고치고 REFLEX는 고치거나 사유를 남긴다

여기에 더해 <strong>Reflex</strong> 게이트(모델이 습관적으로 빠지는 기본값, 사유를 기록하면 넘길 수 있음)와 <strong>Finish</strong> 게이트(배포를 막지 않는 마감 디테일)로 층을 나눕니다. 이 층 구조가 실무적으로 중요합니다. "절대 하지 마"와 "보통은 피하되 이유가 있으면 괜찮다"를 구분하지 않으면, 규칙이 많아질수록 에이전트는 아무것도 못 하거나 규칙을 통째로 무시합니다.

빌드 절차도 구체적입니다. 재료(사진, 실제 숫자, 스크린샷)를 한 번에 묻고, 50개 테마 중 3개를 던져 주고(<strong><code>scripts/theme.mjs deal</code></strong>), 페이지의 해부 구조를 일의 종류에서 뽑고, 히어로만 먼저 만들어 차가운 시선으로 리뷰한 뒤 나머지를 붙입니다. 마지막에 <strong><code>sloplint</code></strong>가 여덟 가지 폭에서 렌더링해 검사하고, 별도 서브에이전트가 새 컨텍스트에서 최종 판정을 내립니다. 기존 페이지에는 이름을 부를 때만 손대고(<strong><code>/hallmark redesign &lt;path&gt;</code></strong>, <strong><code>/hallmark audit &lt;path&gt;</code></strong>), 리디자인은 <strong><code>sloplint --before</code></strong>로 링크·필드·핸들러·제목을 먼저 기록한 뒤 <strong><code>--kept</code></strong>로 하나라도 사라졌으면 실패시킵니다.

강점은 자기가 만든 결과를 <strong>기계적으로 검사</strong>한다는 점입니다. 규칙을 글로만 두는 스킬과 달리 FAIL을 낼 수 있는 린터와 렌더 검사가 붙어 있습니다. 한계도 분명합니다. 결과물이 자체 완결 HTML/CSS를 전제로 하고, React 컴포넌트 안에서 상태와 라우팅이 얽힌 기존 앱에는 그대로 들어가지 않습니다. Node 18 이상이 필요하고, 렌더 계층은 <strong><code>puppeteer-core</code></strong>와 Chrome을 추가로 요구합니다. 스크립트를 여럿 실행하는 스킬이라 설치 전에 <strong><code>scripts</code></strong> 폴더를 한 번 열어 보는 편이 좋습니다.

적합한 작업: 회사·제품 소개 페이지, 새 랜딩, "이 페이지가 AI가 만든 것 같다"는 말을 들은 페이지의 전면 리디자인.

## 3. design-taste-frontend — 사이트 종류를 먼저 분류하는 접근

<strong><code>Leonxlnx/taste-skill</code></strong>(별 129,517개, MIT), 스킬 이름은 <strong><code>design-taste-frontend</code></strong>, 버전 2.5.1. 본문 4,683단어로 이 글에서 가장 길고, 저장소 폴더는 1,631개 파일 35MB입니다. skills.sh 설치 수는 904,653회인데, 같은 스킬의 v1이 330,438회, v2 실험판이 19,553회로 따로 집계되니 이름이 비슷한 재배포본과 원본을 구분해야 합니다.

```bash
npx skills add https://github.com/Leonxlnx/taste-skill --skill "design-taste-frontend"

# Claude Code 플러그인 (taste-skill: 네임스페이스로 들어갑니다)
/plugin marketplace add Leonxlnx/taste-skill
/plugin install taste-skill@taste-skill
```

이 스킬의 독특한 지점은 디자인보다 <strong>사업 분류</strong>를 먼저 한다는 것입니다. 브리프를 software, gaming, tech, product, service, place 중 하나로 분류하고, 그 분류에 따라 허용되는 표현을 바꿉니다. 셰이더와 장면 연출은 기술 주제(테크·AI·개발자 도구·게임·핀테크·하드웨어)에만 쓰고, 동네 카페·빵집·게스트하우스에는 사진을 쓴다는 식입니다. 같은 "랜딩 페이지"라도 대상이 무엇이냐에 따라 문법이 달라져야 한다는 판단을 규칙으로 옮긴 것입니다.

하우스 규칙 9개도 꽤 실무적입니다.

- 이미지·렌더·시각 요소 아래에 캡션이나 설명을 달지 않는다. 라이선스 표기는 푸터 한 줄로
- 모든 시각 요소는 1440·1024·768·390에서 실제로 렌더링된다. 빈 바탕 금지
- 한 화면에 한 섹션. 1440×900에서 각 섹션이 정확히 한두 화면 높이이고, 다음 섹션 제목이 걸쳐 보이지 않는다
- 콘텐츠의 좌우 끝을 맞춘다
- 호버 마이크로 애니메이션: 링크 카드는 2px 들고, 사진은 프레임 안에서 1.02–1.03 확대, 버튼은 호버에서 한 단계, 클릭에서 눌림, 밑줄은 그려지고, 카드 루프는 2.5–4초로 돌다가 호버에서 다시 시작. 틸트·캐러셀·자동 탭 전환은 금지
- 실제 사진과 실제 제품 UI를 더 많이, 더 좋게
- 아이콘은 실제 제품의 컬러 아이콘. 직접 그린 아이콘 금지
- 주소는 거리와 구역까지만. 상세 주소·우편번호·좌표·사업자번호·실제 형식의 전화번호 금지, 연락처는 <strong><code>.example</code></strong> 도메인
- 페이지마다 히어로 등장과 "dealt moment" 한 번(긴 페이지는 두 번)

그리고 이 규칙을 강제하는 장치가 붙어 있습니다. 스킬 폴더의 <strong><code>scripts/gate.mjs</code></strong>가 Claude Code의 Stop 훅에 등록되어, 빌드가 끝날 때 <strong><code>.taste-skill/build.json</code></strong>을 읽고 실제 브라우저에서 검사합니다. Node 22 이상과 Chrome·Edge·Chromium이 필요하고, WebP 출력이나 히어로 사진의 모바일 크롭에는 ffmpeg가 선택적으로 쓰입니다.

강점은 "무엇을 만드는 사이트인가"를 설계의 첫 변수로 삼는다는 점, 그리고 팔레트·폰트 페어링·히어로 레이아웃 11종을 무작위로 던져 주는 방식으로 연속 빌드가 같은 모양으로 수렴하는 것을 막는다는 점입니다. 한계는 범위입니다. 회사·제품 사이트를 figma.com이나 x.ai 수준으로 만드는 것이 목표라서, 관리자 대시보드나 사내 도구처럼 밀도가 생명인 화면에는 규칙이 과합니다. 35MB 폴더도 부담이지만, 에이전트가 단계별로 지목된 파일만 읽는 구조라 설치 후 성능 문제로 이어지지는 않습니다.

적합한 작업: 랜딩·회사 소개·제품 사이트. 특히 "AI가 만든 것 같다"는 지적을 받은 페이지를 다시 만들 때.

## 4. impeccable — 방향을 명령어로 쪼갠 도구

<strong><code>pbakaus/impeccable</code></strong>(별 126,781개, Apache 2.0). skills.sh 설치 488,540회. 다른 스킬이 "좋은 디자인이란 무엇인가"를 설명하는 반면, 이쪽은 <strong>"무엇을 어떻게 바꿀지"를 동사로 쪼개</strong> 놓았습니다.

```bash
npx impeccable install        # 프로젝트 루트에서. 계정 필요 없음
# 설치 후 코딩 도구를 다시 열고
/impeccable init
```

24개 명령이 다섯 묶음으로 나뉩니다.

| 묶음 | 명령 | 쓰임 |
| --- | --- | --- |
| 방향 조정 | bolder, quieter, distill, colorize, typeset, layout, animate, delight, overdrive | 안전하게만 만든 디자인을 밀거나, 시끄러운 것을 낮추거나, 필요한 것만 남긴다 |
| 리뷰 | critique, audit | critique은 사용성 휴리스틱 기준 점수형 리뷰, audit은 접근성·성능·테마·반응형 기술 리포트 |
| 마감 | polish, harden, clarify, adapt, optimize, onboard | 배포 전 마감, 에러·i18n·오버플로·엣지 케이스, 카피 정리, 화면 크기 대응, 로딩·렌더링 성능, 첫 실행 흐름과 빈 상태 |
| 라이브 반복 | live, generate | 실행 중인 개발 서버에 오버레이를 띄워 요소를 골라 변형을 순환 |
| 계획·설정 | shape, init, document, extract | 코드 전 UX 계획, <strong><code>PRODUCT.md</code></strong> 작성, 기존 시각 시스템을 <strong><code>DESIGN.md</code></strong>로 문서화, 반복 패턴을 디자인 시스템으로 추출 |

여기서 실무적으로 값이 있는 것은 <strong>critique</strong>과 <strong>audit</strong>의 분리입니다. "이 화면 예쁘게 고쳐 줘"는 요청은 범위가 무한하지만, "온보딩 흐름을 critique해 달라"는 요청은 사용성 휴리스틱이라는 채점표를 갖습니다. audit은 발견 사항을 P0(막힘)부터 P3(다듬기)로 등급을 매깁니다.

두 번째 값은 <strong>결정적 슬롭 탐지기</strong>입니다. LLM도 API 키도 없이 63개 규칙으로 판정하고, Claude Code·Codex·GitHub Copilot 등에서는 디자인 훅이 에이전트가 편집한 모든 UI 파일을 스캔해 "다 됐다"고 말하기 전에 발견 사항을 돌려줍니다. 리뷰 스킬을 사람이 기억해서 호출해야 하는 구조의 약점을 훅으로 메운 셈입니다.

세 번째는 컨텍스트 파일입니다. <strong><code>/impeccable init</code></strong>이 코드를 읽고 추론할 수 없는 것만 물어 <strong><code>PRODUCT.md</code></strong>를 쓰고, 이후 모든 명령이 그 파일을 읽습니다. <strong><code>/impeccable document</code></strong>는 이미 있는 시각 시스템을 <strong><code>DESIGN.md</code></strong>로 뽑아, 변경이 브랜드에서 벗어나지 않게 붙잡습니다. 방향 스킬이 매번 새 취향을 제안하는 것과 정반대의 접근이고, 그래서 기존 제품에 얹기에 좋습니다.

강점은 README에 직접 적혀 있습니다. <strong>이미 존재하는 인터페이스에 가장 강하고, 새 페이지를 만드는 것은 더 어려운 모드</strong>라고 스스로 밝힙니다. 라이브 모드는 Vite·Next·SvelteKit·Astro·Nuxt·일반 HTML을 지원하지만 로컬 체크아웃 전용이고, 배포된 사이트에 주입하거나 운영 CSP를 약화해 쓰지 말라고 경고합니다. 이 정도 경계 표시는 신뢰의 근거로 볼 만합니다.

적합한 작업: 이미 있는 화면을 반복 개선할 때, 디자인 리뷰를 요청해야 하는데 무엇을 물어야 할지 모를 때, 브랜드 시스템에서 벗어나지 않게 하면서 손보고 싶을 때.

## 5. ui-ux-pro-max — 취향 대신 검색 가능한 데이터

<strong><code>nextlevelbuilder/ui-ux-pro-max-skill</code></strong>(별 164,001개, MIT), skills.sh 설치 513,192회. 한국어 README까지 제공하는 몇 안 되는 프로젝트이고, 접근이 위의 셋과 완전히 다릅니다. 규칙을 주는 대신 <strong>로컬 데이터베이스와 검색 스크립트</strong>를 줍니다.

```bash
# Claude Code 플러그인
/plugin marketplace add nextlevelbuilder/ui-ux-pro-max-skill
/plugin install ui-ux-pro-max@ui-ux-pro-max-skill

# 또는 CLI (전역 설치 후 프로젝트에서 초기화)
npm install -g ui-ux-pro-max-cli
cd /path/to/your/project
uipro init --ai claude          # --global 이면 ~/.claude/skills/에 설치
```

v2.0의 핵심은 <strong>디자인 시스템 생성기</strong>입니다. 대상과 업종을 넣으면 패턴, 스타일, 색상, 타이포를 한 번에 뽑아 줍니다. 뒤에 있는 데이터는 이렇습니다.

- 검색 가능한 UI 스타일 80개(활성 51개): 글래스모피즘, 클레이모피즘, 미니멀리즘, 브루탈리즘, 뉴모피즘, 벤토 그리드, 다크 모드, AI 네이티브 UI 등
- 업종별 색상 팔레트 194개(제품 유형 194개와 1:1 대응)
- 구글 폰트 임포트가 붙은 폰트 페어링 74개
- 대시보드·분석용 차트 추천 25종
- 기술 스택 22종: React, Next.js, Astro, Vue, Nuxt, Svelte, SwiftUI, React Native, Flutter, HTML+Tailwind, shadcn/ui, Jetpack Compose, Angular, Laravel, Three.js, JavaFX, WPF, WinUI 3, UWP, Avalonia, Uno Platform
- UX 가이드라인 141개: 안티패턴, 접근성, 텍스트 겹침에 강한 레이아웃, 지도 접근성·클러스터링, 폼 에러 처리(고친 에러 지우기, 입력 보존, 저장 안 한 변경 경고, 되돌리기, 다이얼로그 포커스), IME 안전 Enter 단축키
- 업종별 디자인 시스템 생성을 위한 추론 규칙 194개

검색 스크립트는 Python 3.x가 필요하고, 표준 라이브러리만 쓰며 아무것도 설치하지 않고 네트워크 요청도 보내지 않습니다. 폴더는 89개 파일 3.7MB입니다.

강점은 <strong>답이 데이터에 있다</strong>는 점입니다. 모델이 기억으로 "요즘 많이 쓰는 팔레트"를 꺼내는 대신, 검색해서 근거 있는 값을 가져옵니다. 반대로 한계도 여기서 나옵니다. 조회 도구이지 판단 도구가 아니라서, 팔레트 194개 중 무엇이 이 브랜드에 맞는지는 여전히 정해야 합니다. "스타일 80개"를 보여 주면 에이전트가 목록에서 하나를 고르는 것처럼 보이지만, 그 고르는 행위의 품질은 스킬이 아니라 모델과 브리프가 결정합니다.

적합한 작업: 업종이 뚜렷한 서비스의 초기 디자인 시스템을 잡을 때, 대시보드·차트 화면, 여러 프레임워크에 같은 시스템을 이식해야 할 때.

## 6. make-interfaces-feel-better — 값이 정해진 디테일 19개

<strong><code>jakubkrehel/make-interfaces-feel-better</code></strong>(별 4,626개, MIT, 본문 1,842단어, skills.sh 설치 81,459회). 규모는 작지만 이 글에서 소개하는 것 중 <strong>가장 즉시 적용되는</strong> 스킬입니다. 추상적 원칙 대신 숫자를 줍니다.

```bash
npx skills add jakubkrehel/make-interfaces-feel-better --skill make-interfaces-feel-better
```

본문의 원칙 중 실제로 결과를 바꾸는 것들입니다.

- <strong>동심원 radius</strong>: 바깥 radius = 안쪽 radius + padding. 중첩된 요소의 radius가 어긋나는 것이 "뭔가 이상한데"의 가장 흔한 원인입니다
- <strong>기하학적 정렬보다 광학적 정렬</strong>: 아이콘이 들어간 버튼, 재생 삼각형, 비대칭 아이콘은 수동 보정이 필요합니다
- <strong>그림자는 깊이, 테두리는 구조</strong>: 테두리가 오직 깊이를 위해 존재하는 버튼·카드·컨테이너라면 겹친 반투명 <strong><code>box-shadow</code></strong>를 씁니다. 구분선·레이아웃 경계·선택·포커스 상태의 테두리는 남깁니다
- <strong>중단 가능한 애니메이션</strong>: 인터랙션 상태 변화에는 CSS transition. 키프레임은 한 번만 도는 단계적 시퀀스에만
- <strong>등장 애니메이션 분할과 스태거</strong>: 드물게 일어나는 단계적 등장에서만 의미 단위로 쪼개 약 100ms 간격. 빈번한 인터랙션에는 스태거 금지
- <strong>퇴장은 조용하게</strong>: 높이 전체 대신 작은 고정 <strong><code>translateY</code></strong>. 등장보다 부드럽게, 둘 다 <strong><code>ease-out</code></strong>
- <strong>아이콘 전환</strong>: 표시/숨김 토글 대신 opacity·scale·blur. scale 0.25에서 1, opacity 0에서 1, blur 4px에서 0. motion 라이브러리가 있으면 <strong><code>spring, bounce: 0</code></strong>, 없으면 두 아이콘을 DOM에 두고 <strong><code>cubic-bezier(0.2, 0, 0, 1)</code></strong>로 교차 페이드
- <strong>tabular-nums</strong>: 갱신되는 숫자에는 <strong><code>font-variant-numeric: tabular-nums</code></strong>
- <strong>텍스트 줄바꿈</strong>: 제목에 <strong><code>text-wrap: balance</code></strong>, 본문에 <strong><code>text-wrap: pretty</code></strong>
- <strong>이미지 외곽선</strong>: 1px 저투명도 외곽선을 넣되 라이트 모드는 순수 검정 <strong><code>oklch(0 0 0 / 0.1)</code></strong>, 다크 모드는 순수 흰색. slate나 zinc 같은 틴트 중성색을 쓰면 아래 표면색을 빨아들여 이미지 가장자리가 지저분해집니다
- <strong>누를 때의 축소</strong>: <strong><code>scale(0.96)</code></strong>. 0.95보다 작으면 과장되어 보입니다
- <strong><code>transition: all</code></strong> 금지, <strong><code>will-change</code></strong>는 transform·opacity·filter에만 그리고 첫 프레임 끊김을 실제로 봤을 때만
- <strong>최소 히트 영역</strong>: 터치 44×44px, 밀도 높은 데스크톱 40×40px. 두 요소의 히트 영역이 겹치면 안 됩니다
- <strong>아이콘 선 굵기는 텍스트 굵기에 맞춘다</strong>: regular(400) 옆에는 1.5px, semibold(600) 옆에는 2px. 한 화면에 한 아이콘 세트
- <strong>모션 절제</strong>: 빈도 높은 인터랙션에는 커스텀 애니메이션 금지. 모션은 유일한 피드백 채널이 될 수 없고, 색·아이콘·라벨 같은 정적 단서가 함께 있어야 합니다

리뷰 모드도 정의되어 있습니다. <strong>quick</strong>은 주요 사용자 경로와 트래픽 높은 상태만 보고 HIGH·MEDIUM만 최대 5건, <strong>full</strong>은 요청 범위 전체를 다섯 카테고리(타이포·표면·애니메이션·아이콘·성능)로 훑어 최대 15건입니다. 출력은 Severity·Location·Before·After·Why 표로 고정되어 있고, 모드를 명시하고 실제로 검사한 범위를 보여 주며, 검사하지 않은 영역을 검사한 것처럼 보이게 하지 말라고 적혀 있습니다. 리뷰를 "그럴듯한 조언 목록"에서 <strong>감사 가능한 보고서</strong>로 바꾸는 부분입니다.

강점은 다른 스킬과 거의 충돌하지 않는다는 점입니다. 방향을 정하지 않고 디테일만 만지므로 어떤 방향 스킬과도 같이 쓸 수 있습니다. 한계는 그 반대입니다. 정보 구조, 카피, 브랜드 방향은 이 스킬이 정하지 않습니다. 페이지가 근본적으로 심심한데 radius와 그림자만 맞추면 "정돈됐지만 여전히 심심한" 페이지가 나옵니다.

적합한 작업: 기존 UI의 마감 품질을 올릴 때, "뭔가 어색한데 어디인지 모르겠다"는 상태, 디자인 리뷰 체크리스트가 필요할 때.

## 7. emil-design-eng — 모션을 '하지 말아야 할 때'부터 판단

<strong><code>emilkowalski/skills</code></strong>(별 65,505개, MIT), 스킬 이름 <strong><code>emil-design-eng</code></strong>, 본문 3,979단어, skills.sh 설치 539,041회. Vercel과 Linear에서 일한 Emil Kowalski의 설계 철학을 옮긴 스킬입니다. skills.sh의 저장소 표기는 <strong><code>emilkowalski/skill</code></strong>로 나오지만 GitHub에서 <strong><code>skills</code></strong>로 리다이렉트되니 같은 저장소이고, 이름이 비슷한 복제본을 피하려면 저장소 경로를 확인하는 편이 좋습니다.

```bash
npx skills@latest add emilkowalski/skills

# Claude Code 플러그인 (플러그인 스킬은 네임스페이스가 붙습니다)
/plugin marketplace add emilkowalski/skills
/plugin install emil@emilkowalski     # /emil:animate, /emil:review-animations 처럼 호출
```

이 스킬의 중심은 애니메이션 결정 프레임워크입니다. 코드를 쓰기 전에 순서대로 답하게 만듭니다. 첫 질문이 "이걸 애니메이션해야 하나"이고, 판단 기준은 <strong>사용자가 이 상호작용을 얼마나 자주 보는가</strong>입니다.

| 빈도 | 결정 |
| --- | --- |
| 하루 100회 이상 (키보드 단축키, 커맨드 팔레트 토글) | 애니메이션 없음. 예외 없음 |
| 하루 수십 회 (호버, 목록 이동) | 제거하거나 크게 줄인다 |
| 가끔 (모달, 드로어, 토스트) | 표준 애니메이션 |
| 드물게·처음 (온보딩, 피드백 폼, 축하) | 즐거움을 더해도 된다 |

키보드로 시작되는 동작에는 절대 애니메이션을 넣지 말라고 명시합니다. 하루 수백 번 반복되는 동작에 애니메이션이 붙으면 느리고 지연된 것처럼 느껴지고, 사용자의 입력과 분리되어 보입니다. Raycast에 열기/닫기 애니메이션이 없는 것이 그 최적해라는 예시까지 붙습니다.

리뷰 형식도 Before·After·Why 세 열의 표 하나로 고정되어 있습니다. 실제 행은 이런 식입니다.

| Before | After | Why |
| --- | --- | --- |
| <strong><code>transition: all 300ms</code></strong> | <strong><code>transition: transform 200ms var(--ease-out)</code></strong> | 속성을 명시하고 all을 피한다 |
| <strong><code>transform: scale(0)</code></strong> | <strong><code>transform: scale(0.95); opacity: 0</code></strong> | 현실에서 아무것도 무에서 나타나지 않는다 |
| 드롭다운에 <strong><code>ease-in</code></strong> | 커스텀 커브의 <strong><code>ease-out</code></strong> | ease-in은 굼떠 보이고, ease-out은 즉각적인 피드백을 준다 |
| 버튼에 <strong><code>:active</code></strong> 상태 없음 | <strong><code>:active</code></strong>에서 <strong><code>scale(0.97)</code></strong> | 버튼은 눌림에 반응해야 한다 |
| 팝오버에 <strong><code>transform-origin: center</code></strong> | <strong><code>transform-origin: var(--transform-origin)</code></strong> | 팝오버는 트리거에서 자라야 한다. 모달은 예외로 중앙 유지 |

같은 저장소에 20개가 넘는 스킬이 있습니다. <strong><code>apple-design</code></strong>(제스처 기반 UI와 물리적 모션), <strong><code>review-animations</code></strong>(모션 코드 리뷰, "기본은 지적이고 승인은 얻어야 하는 것"), <strong><code>animation-performance</code></strong>, <strong><code>gestures</code></strong>, <strong><code>pick-ui-library</code></strong>(토스트·드로어·커맨드 메뉴·차트에 어떤 라이브러리를 쓸지), <strong><code>learn-taste</code></strong>, <strong><code>find-animation-opportunities</code></strong>, <strong><code>break-ui</code></strong>, <strong><code>interrupt-ui</code></strong> 등입니다. 전부 깔면 방향이 겹칠 수 있으니, 필요한 것만 고르거나 플러그인으로 묶어 쓰는 편이 낫습니다.

강점은 모션을 "있으면 좋은 것"이 아니라 <strong>빈도의 함수</strong>로 다룬다는 점입니다. AI가 만든 UI에서 가장 흔한 실패가 모든 카드에 똑같은 fade-and-slide를 붙이는 것인데, 이 프레임워크는 그 습관을 첫 질문에서 차단합니다. 한계는 범위가 모션과 인터랙션 디테일에 있다는 것입니다. 레이아웃, 접근성, 폼 규칙은 다른 스킬의 몫입니다.

적합한 작업: 인터랙션이 많은 제품 UI, 커맨드 팔레트·드로어·토스트 같은 컴포넌트, "애니메이션이 어색하다"는 피드백을 받았을 때.

## 8. web-design-guidelines — 규칙 대조 리뷰의 표준

<strong><code>vercel-labs/agent-skills</code></strong>(별 35,970개), 스킬 이름 <strong><code>web-design-guidelines</code></strong>, skills.sh 설치 983,878회. 본문이 257단어로 이 글에서 가장 짧습니다. 짧은 이유가 있습니다. 규칙 본문을 스킬에 넣지 않고 <strong>별도 참조 파일로 분리</strong>해 두었기 때문입니다.

```bash
npx skills add vercel-labs/agent-skills --skill web-design-guidelines
# 컬렉션 전체를 받으려면
npx skills add vercel-labs/agent-skills
```

동작은 단순하고, 그 단순함이 장점입니다. 리뷰 요청을 받으면 번들된 <strong><code>references/command.md</code></strong>를 읽고, 지정된 파일을 읽고, 모든 규칙에 대조하고, <strong><code>file:line</code></strong> 형식으로 간결하게 보고합니다. Vercel Web Interface Guidelines의 스냅샷이 특정 커밋(<strong><code>434b7f9…</code></strong>)에 고정되어 있고 SHA-256 해시까지 본문에 적혀 있으며, <strong>규칙을 네트워크에서 가져오지 말라</strong>고 명시합니다. 리뷰 결과가 실행할 때마다 달라지지 않게 하려는 설계입니다.

커버하는 범주는 100개 이상 규칙, 11개 영역입니다. 접근성(aria-label, 시맨틱 HTML, 키보드 핸들러), 포커스 상태, 폼(autocomplete, 검증, 에러 처리), 애니메이션(<strong><code>prefers-reduced-motion</code></strong>, 합성 친화적 transform), 타이포(따옴표·말줄임표·tabular-nums), 이미지(치수, 지연 로딩, alt), 성능(가상화, 레이아웃 스래싱, preconnect), 내비게이션과 상태(URL에 상태 반영, 딥링크), 다크 모드와 테마(<strong><code>color-scheme</code></strong>, theme-color), 터치와 인터랙션(<strong><code>touch-action</code></strong>, tap-highlight), 로케일과 i18n(<strong><code>Intl.DateTimeFormat</code></strong>, <strong><code>Intl.NumberFormat</code></strong>).

강점은 <strong>취향이 없다는 것</strong>입니다. "이 버튼이 예쁜가"를 묻지 않고 "이 버튼에 접근 가능한 이름이 있는가"를 묻습니다. 그래서 방향 스킬과 절대 충돌하지 않고, CI나 PR 리뷰에 붙이기 좋습니다. 한계도 같은 지점입니다. 규칙을 지킨 페이지가 여전히 밋밋할 수 있고, 규칙 스냅샷이 고정되어 있어 upstream 가이드가 바뀌어도 자동으로 따라가지 않습니다. 본문에 갱신 절차(최신 커밋 SHA 받아 <strong><code>command.md</code></strong> 교체, 해시 갱신, zip 재생성)가 적혀 있으니 주기적으로 손봐야 합니다.

주의할 점 하나. 이 저장소에는 라이선스 파일이 없습니다. GitHub API로 조회하면 404가 나옵니다. 사내 정책상 라이선스 표기가 필요한 조직이라면 설치 전에 확인이 필요합니다. (다른 9개는 MIT 또는 Apache 2.0으로 명시되어 있습니다.)

적합한 작업: PR마다 UI 접근성·규칙 점검을 붙일 때, 리뷰 결과를 사람이 검토할 수 있는 형태로 받고 싶을 때, "규칙은 지켰는지"만 확인하고 싶을 때.

## 9. shadcn — 컴포넌트 규약을 지키게 하는 스킬

<strong><code>shadcn-ui/ui</code></strong>의 <strong><code>skills/shadcn</code></strong>(별 130,661개, MIT, 본문 2,811단어, skills.sh 설치 457,840회). 디자인 스킬처럼 보이지만 실제로 하는 일은 <strong>프로젝트의 컴포넌트 규약 유지</strong>입니다. AI가 만든 UI가 망가지는 흔한 이유가 "이미 있는 Button을 쓰지 않고 styled <strong><code>div</code></strong>를 새로 그리는 것"이기 때문입니다.

```bash
npx skills add https://github.com/shadcn-ui/ui --skill shadcn
```

이 스킬의 frontmatter에는 <strong><code>user-invocable: false</code></strong>가 있고, 허용 도구가 <strong><code>npx shadcn@latest *</code></strong>, <strong><code>pnpm dlx shadcn@latest *</code></strong>, <strong><code>bunx --bun shadcn@latest *</code></strong>로 제한되어 있습니다. 즉 사용자가 직접 호출하는 스킬이 아니라 작업 맥락에 맞으면 자동으로 붙고, 실행할 수 있는 명령은 shadcn CLI로 한정됩니다. 서드파티 스킬을 고를 때 <strong><code>allowed-tools</code></strong>를 먼저 보라는 조언이 왜 중요한지 보여 주는 좋은 예입니다.

본문은 프로젝트 컨텍스트를 실행 시점에 주입합니다. <strong><code>npx shadcn@latest info --json</code></strong>의 출력이 스킬 본문에 포함되고, 컴포넌트 문서는 <strong><code>npx shadcn@latest docs &lt;component&gt;</code></strong>로 가져옵니다. 그래서 프로젝트마다 다른 설정을 추측하지 않습니다.

규칙은 "항상 강제"되는 것과 스타일 가이드로 나뉘고, 강제 항목만 봐도 실무에서 자주 틀리는 지점을 정확히 찌릅니다.

- <strong><code>className</code></strong>은 레이아웃에만. 컴포넌트의 색이나 타이포를 덮어쓰지 않는다
- <strong><code>space-x-*</code></strong>·<strong><code>space-y-*</code></strong> 금지. <strong><code>flex</code></strong>와 <strong><code>gap-*</code></strong>를 쓴다
- 가로세로가 같으면 <strong><code>size-10</code></strong>. <strong><code>w-10 h-10</code></strong> 아님
- 말줄임은 <strong><code>truncate</code></strong> 한 단어로
- <strong><code>dark:</code></strong> 색상 오버라이드 금지. <strong><code>bg-background</code></strong>, <strong><code>text-muted-foreground</code></strong> 같은 시맨틱 토큰만
- 조건부 클래스는 <strong><code>cn()</code></strong>. 템플릿 리터럴 삼항 연산자 금지
- Dialog·Sheet·Popover 같은 오버레이에 수동 <strong><code>z-index</code></strong> 금지. 스태킹은 컴포넌트가 처리한다
- 폼은 <strong><code>FieldGroup</code></strong>과 <strong><code>Field</code></strong>. <strong><code>space-y-*</code></strong> 붙은 <strong><code>div</code></strong>로 폼 레이아웃을 짜지 않는다
- 2–7개 선택지는 <strong><code>ToggleGroup</code></strong>. <strong><code>Button</code></strong>을 루프 돌려 활성 상태를 직접 관리하지 않는다
- 검증 상태는 <strong><code>data-invalid</code></strong>와 <strong><code>aria-invalid</code></strong> 조합
- SelectItem은 SelectGroup 안에, DropdownMenuItem은 DropdownMenuGroup 안에
- Dialog·Sheet·Drawer에는 Title이 반드시 필요하다(접근성). 시각적으로 숨기려면 <strong><code>sr-only</code></strong>
- Button에는 <strong><code>isPending</code></strong>·<strong><code>isLoading</code></strong> prop이 없다. <strong><code>Spinner</code></strong>·<strong><code>data-icon</code></strong>·<strong><code>disabled</code></strong>를 조합한다
- Avatar에는 항상 AvatarFallback
- 안내 박스는 <strong><code>Alert</code></strong>, 빈 상태는 <strong><code>Empty</code></strong>, 구분선은 <strong><code>Separator</code></strong>. 직접 만든 styled <strong><code>div</code></strong> 금지

강점은 디자인 판단을 하지 않으면서 결과의 일관성을 크게 올린다는 점입니다. 한계는 명확합니다. shadcn/ui 프로젝트가 아니면 쓸 데가 없고, 프로젝트에 디자인 방향이 없으면 규약만 지킨 평범한 화면이 나옵니다. 그래서 방향 스킬과 같이 쓰는 것이 맞습니다.

적합한 작업: shadcn/ui 기반 제품의 지속 개발, 컴포넌트가 늘어날수록 스타일이 갈라지는 프로젝트, 디자인 시스템 문서를 코드 규칙으로 강제하고 싶을 때.

## 10. webapp-testing — 확인하지 않은 완료를 막는 도구

<strong><code>anthropics/skills</code></strong>의 <strong><code>webapp-testing</code></strong>(본문 501단어, skills.sh 설치 233,624회). 디자인 스킬은 아니지만 디자인 작업의 마지막 단계에 반드시 필요해서 넣었습니다. 에이전트가 "완료했습니다"라고 말할 때, 그 말의 근거를 만드는 스킬입니다.

```bash
npx skills add anthropics/skills --skill webapp-testing
```

동작 방식이 실용적입니다. Python Playwright 스크립트를 직접 작성하되, 서버 생명주기를 관리하는 <strong><code>scripts/with_server.py</code></strong>를 먼저 쓰게 합니다. 스크립트는 반드시 <strong><code>--help</code></strong>로 먼저 실행해 보고, 소스를 읽지 말라고 명시합니다. 스크립트가 매우 커서 컨텍스트를 오염시키기 때문이고, 블랙박스로 호출하라고까지 적혀 있습니다. 에이전트 스킬 설계에서 참고할 만한 문장입니다.

```bash
# 단일 서버
python scripts/with_server.py --server "npm run dev" --port 5173 -- python your_automation.py

# 백엔드 + 프론트엔드
python scripts/with_server.py \
  --server "cd backend && python server.py" --port 3000 \
  --server "cd frontend && npm run dev" --port 5173 \
  -- python your_automation.py
```

판단 트리도 있습니다. 정적 HTML이면 파일을 직접 읽어 셀렉터를 찾고, 동적 앱이면 서버가 이미 떠 있는지 확인하고, 떠 있으면 <strong>정찰 후 행동</strong> 순서로 갑니다. 이동하고 <strong><code>networkidle</code></strong>까지 기다린 뒤, 스크린샷을 찍거나 DOM을 검사하고, 렌더된 상태에서 셀렉터를 식별한 다음, 그 셀렉터로 동작합니다. 브라우저는 항상 headless Chromium입니다.

강점은 디자인 작업의 흔한 실패를 막는다는 점입니다. "반응형으로 만들었습니다"라고 말한 페이지가 390px에서 실제로 깨지는지, 히어로가 1280×800에서 잘리는지, 콘솔에 에러가 쏟아지는지는 열어 봐야 압니다. hallmark와 design-taste-frontend가 자체 렌더 검사를 넣은 이유와 같고, 그 기능이 없는 스킬 조합에서는 이 스킬이 그 자리를 채웁니다. 한계는 판단이 없다는 것입니다. 스크린샷을 찍어 주지만 "이게 좋은 디자인인가"는 답하지 않고, Python과 Playwright 설치가 필요하며, 대상은 로컬에서 띄운 앱입니다.

적합한 작업: 디자인 변경 후 회귀 확인, 폼·모달 같은 인터랙션 동작 확인, 배포 전 스크린샷 확보.

## 한눈에 비교

2026년 12월 15일 기준입니다. 설치 수는 skills.sh 검색 API가 보고한 <strong><code>npx skills</code></strong> 설치 횟수이고, 플러그인 설치나 수동 복사는 포함되지 않습니다. 단어 수는 저장소의 <strong><code>SKILL.md</code></strong>를 직접 내려받아 센 값입니다.

| 스킬 | 유형 | 저장소 | 설치 수 | 본문 단어 | 라이선스 | 런타임 요구 |
| --- | --- | --- | --- | --- | --- | --- |
| frontend-design | 방향 | anthropics/skills | 1,256,862 | 1,516 | Apache 2.0 | 없음 |
| hallmark | 방향 + 린트 | nutlope/hallmark | 159,302 | 2,889 | MIT | Node 18+, 렌더 검사 시 Chrome + puppeteer-core |
| design-taste-frontend | 방향 | leonxlnx/taste-skill | 904,653 | 4,683 | MIT | Node 22+, Chrome/Edge/Chromium, ffmpeg 선택 |
| impeccable | 방향 + 리뷰 | pbakaus/impeccable | 488,540 | 1,017 | Apache 2.0 | Node (CLI 설치), 라이브 모드 시 dev 서버 |
| ui-ux-pro-max | 디자인 데이터 | nextlevelbuilder/ui-ux-pro-max-skill | 513,192 | 2,557 | MIT | Python 3.x |
| make-interfaces-feel-better | 디테일 | jakubkrehel/make-interfaces-feel-better | 81,459 | 1,842 | MIT | 없음 |
| emil-design-eng | 모션 | emilkowalski/skills | 539,041 | 3,979 | MIT | 없음 |
| web-design-guidelines | 리뷰 | vercel-labs/agent-skills | 983,878 | 257 | 명시 없음 | 없음 |
| shadcn | 컴포넌트 | shadcn-ui/ui | 457,840 | 2,811 | MIT | Node (shadcn CLI) |
| webapp-testing | 검증 | anthropics/skills | 233,624 | 501 | Apache 2.0 | Python 3 + Playwright |

표에서 주의할 점 두 가지. 설치 수는 <strong>도달 범위</strong>이지 품질 순위가 아닙니다. 인기 있는 묶음에 포함되어 딸려 설치된 경우도 많습니다. 그리고 단어 수는 컨텍스트 비용의 대략치입니다. 스킬 본문은 작업이 맞을 때만 로드되지만, 한 번 로드되면 257단어(약 350토큰)에서 4,683단어(약 6,200토큰)까지 차지합니다.

## 어떤 작업에 무엇을 쓸까

조합은 "방향 하나 + 필요한 만큼의 다른 유형"이 기본형입니다.

| 상황 | 조합 | 이유 |
| --- | --- | --- |
| 새 랜딩·회사 소개 페이지 | frontend-design 또는 hallmark + webapp-testing | 방향을 하나만 잡고, 브라우저로 확인까지 |
| AI 티 나는 기존 페이지 전면 리디자인 | hallmark(redesign) + web-design-guidelines | Floor로 기본값을 막고, 규칙 위반은 리뷰로 |
| 이미 있는 제품 UI 반복 개선 | impeccable + make-interfaces-feel-better | critique로 우선순위를 잡고, 디테일은 값으로 고친다 |
| 디자인 시스템을 처음 세울 때 | ui-ux-pro-max + frontend-design | 데이터에서 팔레트·폰트 후보를 꺼내고, 방향은 하나로 결정 |
| 인터랙션이 많은 제품 화면 | emil-design-eng + make-interfaces-feel-better | 빈도로 모션을 거르고, 값으로 마감 |
| PR마다 접근성·규칙 점검 | web-design-guidelines | 취향이 없어 CI에 붙이기 좋다 |
| shadcn/ui 기반 지속 개발 | shadcn + 방향 스킬 하나 | 규약은 유지하고 방향은 따로 |
| 디자인에 자신이 없어 리뷰가 필요 | impeccable critique + make-interfaces-feel-better full | 점수형 리뷰와 감사 가능한 표를 함께 |

피해야 할 조합도 분명합니다.

- frontend-design + hallmark + design-taste-frontend를 동시에. 셋 다 팔레트·타이포·레이아웃을 결정하므로 매 요청마다 규칙이 경쟁합니다.
- ui-ux-pro-max를 방향 스킬 대신. 팔레트 194개를 보여 줄 뿐 무엇이 맞는지는 정해 주지 않습니다.
- 리뷰 스킬 없이 방향 스킬만. 방향 스킬은 "무엇을 만들지"만 정하고, "규칙을 지켰는지"는 확인하지 않습니다.
- 검증 없이 마무리. 렌더 검사가 없는 조합이면 webapp-testing이 그 자리를 메워야 합니다.

## 함께 쓸 때의 우선순위와 비용

스킬을 여러 개 깔아 두면 어느 규칙이 이기는지가 문제가 됩니다. 실무에서 통하는 순서는 이렇습니다.

1. 프로젝트의 <strong><code>CLAUDE.md</code></strong> 또는 <strong><code>AGENTS.md</code></strong> (색, 폰트, 금지 사항)
2. 디자인 시스템 문서(<strong><code>DESIGN.md</code></strong>, impeccable의 <strong><code>document</code></strong> 결과)
3. 방향 스킬 하나
4. 리뷰·디테일·검증 스킬

제품 고유의 규칙은 스킬이 아니라 <strong><code>CLAUDE.md</code></strong>에 두는 편이 낫습니다. 스킬은 작업이 맞을 때만 로드되지만 <strong><code>CLAUDE.md</code></strong>는 매번 읽히고, 일반 목적 스킬보다 우선합니다. "우리 브랜드 색은 <strong><code>#0B3D2E</code></strong>, 세리프 금지, 히어로에 캐러셀 금지" 같은 문장은 어떤 스킬보다 강합니다.

비용은 두 층입니다. 스킬의 이름과 설명은 항상 컨텍스트에 남고, 본문은 매칭될 때 로드됩니다. 그래서 열 개를 깔아 두는 것 자체는 크게 비싸지 않지만, 한 작업에서 방향 스킬 셋과 리뷰 스킬 둘이 동시에 로드되면 본문만 1만 토큰을 넘길 수 있습니다. 폴더 크기도 편차가 큽니다. 대부분은 30KB 미만의 파일 한두 개인데, ui-ux-pro-max는 89개 3.7MB, impeccable은 63개 2.2MB, design-taste-frontend는 1,631개 35MB입니다. 큰 폴더가 곧 성능 문제는 아니지만(에이전트는 단계에서 지목된 파일만 읽습니다) 설치 전에 검토할 양이 많아집니다.

## 설치 전에 확인할 것

서드파티 스킬은 지시문과 스크립트의 묶음이고, 에이전트는 그것을 사용자의 권한으로 실행합니다. 코드를 받을 때와 같은 기준을 적용하는 편이 좋습니다.

- <strong>allowed-tools</strong>: frontmatter에 적힌 허용 도구를 봅니다. shadcn은 shadcn CLI로만 제한하고, impeccable도 자체 CLI로 제한합니다. 범위가 넓은 스킬은 한 번 더 봅니다.
- <strong>scripts 폴더</strong>: 무엇을 내려받고 무엇을 쓰는지 확인합니다. hallmark는 Node 스크립트 여러 개를, design-taste-frontend는 Stop 훅을 등록합니다.
- <strong>hooks</strong>: 편집할 때마다 도는 훅은 성능과 동작에 영향을 줍니다. impeccable의 디자인 훅은 편집한 UI 파일을 스캔하고, design-taste-frontend의 Stop 훅은 빌드 종료 시 브라우저 검사를 실행합니다.
- <strong>원본 저장소</strong>: skills.sh에는 인기 스킬의 재배포본이 많이 올라와 있습니다. frontend-design 하나만 검색해도 <strong><code>pbakaus/impeccable/frontend-design</code></strong>(5.3만), <strong><code>cline/skills/frontend-design</code></strong>(1.1만)처럼 다른 저장소의 동명 스킬이 함께 나옵니다. 설치는 원본에서 합니다.
- <strong>라이선스</strong>: 이 글의 10개 중 vercel-labs/agent-skills만 저장소에 라이선스 파일이 없습니다. 나머지는 MIT 또는 Apache 2.0입니다.
- <strong>런타임</strong>: Python, Node 버전, Chrome 유무를 미리 확인합니다. <strong><code>node --version</code></strong> 하나로 design-taste-frontend의 Node 22 요구가 충족되는지 판단할 수 있습니다.

## 마지막으로, 실패하는 패턴 다섯 가지

- <strong>스킬을 많이 깔수록 좋아진다고 믿는 것.</strong> 방향 스킬 두 개는 시너지가 아니라 노이즈입니다. 한 프로젝트에 방향은 하나입니다.
- <strong>스킬이 취향을 대신 정해 줄 것이라 기대하는 것.</strong> 어떤 스킬도 "이 브랜드에 맞는 색"을 알지 못합니다. 스킬은 판단의 기준과 순서를 줄 뿐이고, 기준을 채우는 것은 브리프와 제품입니다.
- <strong>리뷰 결과를 그대로 반영하는 것.</strong> 리뷰 스킬은 file:line으로 정확히 지적하지만, 지적된 것이 항상 고칠 것이지는 아닙니다. HIGH·MEDIUM만 먼저 처리하고 LOW는 모아서 판단하는 편이 낫습니다.
- <strong>검증을 생략하는 것.</strong> 디자인 변경의 절반은 레이아웃이 깨지는 것으로 끝납니다. 390px과 1280×800 두 폭만 확인해도 대부분 걸러집니다.
- <strong>스킬 본문을 읽지 않는 것.</strong> 규칙이 명시적일수록 좋은 스킬이고, 명시적인 규칙은 읽으면 바로 판단할 수 있습니다. 257단어짜리 web-design-guidelines가 98만 회 설치된 이유도 여기 있습니다. 짧고, 검사 가능하고, 결과가 예측됩니다.

처음 시작한다면 최소 조합은 네 개입니다. <strong>frontend-design</strong>(방향), <strong>web-design-guidelines</strong>(리뷰), <strong>shadcn</strong>(컴포넌트), <strong>webapp-testing</strong>(검증). 여기에 마감 품질이 아쉬우면 <strong>make-interfaces-feel-better</strong>를, 모션이 어색하면 <strong>emil-design-eng</strong>을 더합니다. hallmark나 design-taste-frontend는 자체 린터와 렌더 검사가 붙어 있어 그 자체로 한 세트이므로, 방향 스킬을 그것으로 바꾸는 선택지로 보면 됩니다.

도구가 늘어날수록 판단은 줄어들지 않습니다. 스킬은 모델의 평균값을 흔들어 주는 장치이고, 그 흔들림이 이 제품에 맞는지는 여전히 사람이 정합니다.
