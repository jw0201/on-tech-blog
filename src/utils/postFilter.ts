import type { CollectionEntry } from "astro:content";

/**
 * Determines whether a post is eligible to be listed/rendered.
 *
 * Only drafts are hidden. This blog's frontmatter carries date-only `pubDate`
 * values (written by the scheduled publishing job), so a time-based
 * "scheduled post" hold would hide freshly published posts for hours; the
 * previous site showed every non-draft post immediately and this keeps that.
 */
export function postFilter({ data }: CollectionEntry<"posts">) {
  return !data.draft;
}
