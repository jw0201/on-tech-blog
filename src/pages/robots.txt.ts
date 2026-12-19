import type { APIRoute } from "astro";

// AI answer engines / search crawlers explicitly allowed to read the site.
const AI_CRAWLERS = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "PerplexityBot",
  "ClaudeBot",
  "anthropic-ai",
  "Google-Extended",
];

const getRobotsTxt = (sitemapURL: URL) => `
User-agent: *
Allow: /

${AI_CRAWLERS.map(bot => `User-agent: ${bot}\nAllow: /`).join("\n\n")}

Sitemap: ${sitemapURL.href}
`;

export const GET: APIRoute = ({ site }) => {
  const base = import.meta.env.BASE_URL.replace(/\/?$/, "/");
  const sitemapURL = new URL(`${base}sitemap-index.xml`, site);
  return new Response(getRobotsTxt(sitemapURL), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
