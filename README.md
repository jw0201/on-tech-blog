# J의 기술 노트

[AstroPaper](https://github.com/satnaing/astro-paper) 테마로 만든 기술 블로그입니다. 글은
`src/content/posts`의 Markdown 파일로 관리하고, GitHub Pages 워크플로로 배포합니다.

- 사이트: https://jw0201.github.io/on-tech-blog/
- 테마 설정: `astro-paper.config.ts` (제목·소개·소셜 링크·기능 토글)
- 사이트·`base` 경로: `astro.config.ts` (`site: https://jw0201.github.io`, `base: /on-tech-blog`)
- 글 스키마: `src/content.config.ts` — `title`, `description`, `pubDate`(또는 `pubDatetime`),
  `tags`, `draft`, 선택 `series`를 그대로 받습니다.

## Local

```bash
npm install
npm run dev
```

## Build

```bash
npm run build   # astro build + pagefind 검색 인덱스 생성
```

## GitHub Pages

1. GitHub repository settings에서 Pages source를 GitHub Actions로 설정합니다.
2. `main` 브랜치에 push하면 `.github/workflows/deploy.yml`이 빌드·배포합니다.

## Daily Posts

OpenClaw 예약 작업 `✍️ on-tech-blog 에이전트 글 2시간마다 게시`가
`src/content/posts/YYYY-MM-DD-{slug}.md`에 글을 써서 커밋·푸시합니다.
생성 기준 프롬프트는 `.openclaw/daily-tech-blog-prompt.md`에 있습니다.
