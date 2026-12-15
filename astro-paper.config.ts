import { defineAstroPaperConfig } from "./src/types/config";

export default defineAstroPaperConfig({
  site: {
    url: "https://jw0201.github.io",
    title: "J의 기술 노트",
    description:
      "AI 에이전트, 백엔드, 배포와 운영까지. 오늘의 기술을 내일 써먹게 정리하는 기술 블로그입니다.",
    author: "김종민",
    profile: "https://github.com/jw0201",
    ogImage: "default-og.jpg",
    lang: "ko",
    timezone: "Asia/Seoul",
    dir: "ltr",
  },
  posts: {
    perPage: 10,
    perIndex: 8,
    scheduledPostMargin: 15 * 60 * 1000,
  },
  features: {
    lightAndDarkMode: true,
    // Per-post OG images need a font with Hangul glyphs; the theme's default
    // font (Google Sans Code) has none, so the static default OG image is used.
    dynamicOgImage: false,
    showArchives: true,
    showBackButton: true,
    editPost: {
      enabled: true,
      url: "https://github.com/jw0201/on-tech-blog/edit/main/",
    },
    search: "pagefind",
  },
  socials: [{ name: "github", url: "https://github.com/jw0201" }],
  shareLinks: [
    { name: "x", url: "https://x.com/intent/post?url=" },
    { name: "facebook", url: "https://www.facebook.com/sharer.php?u=" },
    { name: "mail", url: "mailto:?subject=See%20this%20post&body=" },
  ],
});
