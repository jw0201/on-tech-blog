import type { UIStrings } from "../types";

export default {
  nav: {
    home: "홈",
    posts: "글",
    tags: "태그",
    about: "소개",
    archives: "아카이브",
    search: "검색",
  },
  post: {
    publishedAt: "게시",
    updatedAt: "수정",
    sharePostIntro: "이 글 공유하기:",
    sharePostOn: "{{platform}}로 이 글 공유하기",
    sharePostViaEmail: "이메일로 이 글 공유하기",
    tagLabel: "태그",
    backToTop: "맨 위로",
    goBack: "뒤로",
    editPage: "이 글 고치기",
    previousPost: "이전 글",
    nextPost: "다음 글",
    comments: "댓글",
  },
  pagination: {
    prev: "이전",
    next: "다음",
    page: "페이지",
  },
  home: {
    socialLinks: "링크",
    featured: "추천 글",
    recentPosts: "최근 글",
    allPosts: "전체 글 보기",
  },
  footer: {
    copyright: "저작권",
    allRightsReserved: "모든 권리 보유.",
  },
  pages: {
    tagTitle: "태그",
    tagDesc: "이 태그로 정리한 글 모음입니다.",

    tagsTitle: "태그",
    tagsDesc: "글에 쓰인 모든 태그입니다.",

    postsTitle: "글",
    postsDesc: "지금까지 정리한 기술 글 전체입니다.",

    archivesTitle: "아카이브",
    archivesDesc: "연도와 월별로 모아 본 글 목록입니다.",

    searchTitle: "검색",
    searchDesc: "글 제목과 본문에서 찾아봅니다.",
  },
  a11y: {
    skipToContent: "본문으로 건너뛰기",
    openMenu: "메뉴 열기",
    closeMenu: "메뉴 닫기",
    toggleTheme: "테마 전환",
    searchPlaceholder: "글 검색...",
    noResults: "검색 결과가 없습니다",
    goToPreviousPage: "이전 페이지로",
    goToNextPage: "다음 페이지로",
  },
  notFound: {
    title: "404 찾을 수 없음",
    message: "페이지를 찾을 수 없습니다",
    goHome: "홈으로 돌아가기",
  },
} satisfies UIStrings;
