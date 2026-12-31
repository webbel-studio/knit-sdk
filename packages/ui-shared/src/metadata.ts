import type { KnitActivePost } from "@webbel/knit-core";
import { extractMarkdownExcerpt } from "./excerpt";

/**
 * SEO / OGP metadata helper for server-rendered post pages (e.g. Next.js `generateMetadata()`).
 */
export function generateKnitPostMetadata(
  post: KnitActivePost | null,
  options?: { siteName?: string; fallbackTitle?: string },
) {
  if (!post) {
    return {
      title: options?.fallbackTitle ?? "Post not found",
    };
  }

  // Headline-only (locked) posts and posts in non-public spaces get no description, title or image from the body
  // (so members/participants body text is not left in HTML, OGP or caches).
  // Only the admin-written excerpt is used, and the post is kept out of search engines
  const restricted = post.locked === true || (post.readableBy ?? "public") !== "public";
  // A title can be used only for public posts and headline-only (locked) posts, whose title may be shown.
  // Posts in non-public spaces whose body was readable (including subjects of `participants` spaces) do not use the title either
  const title =
    post.locked === true
      ? post.title?.trim() || options?.fallbackTitle || "Members only"
      : restricted
        ? options?.fallbackTitle ||
          (post.readableBy === "members" ? "Members only" : "Private post")
        : post.title?.trim() || extractMarkdownExcerpt(post.body, 48) || post.slug || post.id;
  const fullTitle = options?.siteName ? `${title} | ${options.siteName}` : title;
  const description = restricted
    ? post.locked === true && post.excerpt
      ? extractMarkdownExcerpt(post.excerpt, 150) || undefined
      : undefined
    : extractMarkdownExcerpt(post.body, 150) || undefined;
  const firstImage = restricted ? undefined : post.attachments[0]?.url;

  return {
    title: fullTitle,
    robots: restricted ? { index: false, follow: false } : undefined,
    description,
    openGraph: {
      title: fullTitle,
      description,
      type: "article" as const,
      // Headline-only (locked) posts may show the date, but the time of unreadable private posts (e.g. `participants` spaces) is not shown
      ...(restricted && post.locked !== true
        ? {}
        : { publishedTime: post.publishedAt ?? post.createdAt, modifiedTime: post.updatedAt }),
      ...(firstImage ? { images: [{ url: firstImage }] } : {}),
    },
    twitter: {
      card: firstImage ? ("summary_large_image" as const) : ("summary" as const),
      title: fullTitle,
      description,
      ...(firstImage ? { images: [firstImage] } : {}),
    },
  };
}
