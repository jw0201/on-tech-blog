import type { APIRoute } from "astro";
import { getCollection } from "astro:content";
import { getSortedPosts } from "@/utils/getSortedPosts";
import { getPostUrl } from "@/utils/getPostPaths";
import config from "@/config";

const { site } = config;

const GITHUB_URL = "https://github.com/jw0201";

function formatDate(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: site.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find(p => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export const GET: APIRoute = async () => {
  const posts = getSortedPosts(await getCollection("posts"));

  const postLines = posts.map(({ data, id, filePath }) => {
    const url = new URL(getPostUrl(id, filePath, site.lang), site.url).href;
    const description = oneLine(data.description);
    const date = formatDate(data.pubDatetime);
    return `- [${oneLine(data.title)}](${url})${
      description ? `: ${description}` : ""
    } (${date})`;
  });

  const body = [
    `# ${site.title}`,
    "",
    `> ${oneLine(site.description)}`,
    "",
    `작성자: ${site.author} — 백엔드·보안·데이터 플랫폼 시니어 엔지니어 (GitHub: ${site.profile ?? GITHUB_URL})`,
    "",
    "## Posts",
    "",
    ...postLines,
    "",
  ].join("\n");

  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
