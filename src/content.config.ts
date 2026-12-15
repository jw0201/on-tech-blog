import { defineCollection } from "astro:content";
import { z } from "astro/zod";
import { glob } from "astro/loaders";
import config from "../astro-paper.config";

// Posts stay in `src/content/posts` (the scheduled publishing job writes there),
// and the existing frontmatter (`pubDate`, optional `series`) keeps working:
// `pubDatetime` is derived from `pubDate` so the AstroPaper theme can read it.
export const BLOG_PATH = "src/content/posts";

const posts = defineCollection({
  loader: glob({ pattern: "**/[^_]*.{md,mdx}", base: `./${BLOG_PATH}` }),
  schema: ({ image }) =>
    z
      .object({
        author: z.string().default(config.site.author),
        pubDate: z.coerce.date().optional(),
        pubDatetime: z.coerce.date().optional(),
        modDatetime: z.coerce.date().optional().nullable(),
        title: z.string(),
        featured: z.boolean().optional(),
        draft: z.boolean().default(false),
        tags: z.array(z.string()).default([]),
        series: z.string().optional(),
        ogImage: image().or(z.string()).optional(),
        description: z.string().default(""),
        canonicalURL: z.string().optional(),
        hideEditPost: z.boolean().optional(),
        timezone: z.string().optional(),
      })
      .refine(data => data.pubDate ?? data.pubDatetime, {
        message: "A post needs `pubDate` or `pubDatetime`.",
        path: ["pubDate"],
      })
      .transform(data => ({
        ...data,
        pubDatetime: (data.pubDatetime ?? data.pubDate) as Date,
      })),
});

const pages = defineCollection({
  loader: glob({ pattern: "**/[^_]*.{md,mdx}", base: "./src/content/pages" }),
  schema: z.object({
    title: z.string(),
    description: z.string().optional(),
    ogImage: z.string().optional(),
    canonicalURL: z.string().optional(),
  }),
});

export const collections = { posts, pages };
