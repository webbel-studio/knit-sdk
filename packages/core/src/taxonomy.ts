import type { KnitAutoTagInput, KnitAutoTagResolver } from "./types";

export const DEFAULT_KNIT_COLLECTION = "default";
export const KNIT_COLLECTION_MAX_DEPTH = 8;

/**
 * Normalizes a collection path.
 * - Lowercase, slash-separated
 * - Strips leading/trailing slashes, repeated slashes and blank segments
 * - Returns "default" if empty
 */
export function normalizeCollection(raw?: string | null): string {
  const normalized = normalizeCollectionPrefix(raw);
  return normalized ?? DEFAULT_KNIT_COLLECTION;
}

/**
 * Normalizes a collection prefix used for filtering.
 * Returns null for empty or slash-only input.
 */
export function normalizeCollectionPrefix(raw?: string | null): string | null {
  if (!raw) return null;
  const segments = raw
    .replace(/\\/g, "/")
    .split("/")
    .map((segment) =>
      segment
        .replace(/\p{Cc}/gu, "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "-")
        .replace(/[#?%]/g, ""),
    )
    .filter((segment) => segment.length > 0 && segment !== "." && segment !== "..");

  if (segments.length === 0) return null;
  return segments.join("/");
}

/**
 * Splits a collection path into hierarchy segments.
 * Returns [] for "default" or an empty string.
 */
export function splitCollectionPath(collection?: string | null): string[] {
  const normalized = normalizeCollection(collection);
  if (normalized === DEFAULT_KNIT_COLLECTION) return [];
  return normalized.split("/");
}

/**
 * Normalizes hierarchy segments and joins them into a collection path.
 */
export function joinCollectionSegments(segments: readonly string[]): string {
  return normalizeCollection(segments.join("/"));
}

/**
 * Normalizes a single tag (trims, strips a leading # or ＃).
 */
export function normalizeTag(raw: string): string {
  return raw
    .trim()
    .replace(/^[#＃]+/, "")
    .trim();
}

/**
 * Trims tags and drops empty strings and duplicates, keeping first-seen order.
 */
export function normalizeTags(raw?: readonly string[] | null): string[] {
  if (!raw || raw.length === 0) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    const cleaned = normalizeTag(item);
    if (!cleaned) continue;
    const dedupeKey = cleaned.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    result.push(cleaned);
  }
  return result;
}

const DEFAULT_HOST_TAG_RULES: ReadonlyArray<{ hosts: readonly string[]; tag: string }> = [
  { hosts: ["x.com", "twitter.com"], tag: "twitter" },
  { hosts: ["github.com", "gist.github.com"], tag: "github" },
  { hosts: ["youtube.com", "youtu.be"], tag: "youtube" },
  { hosts: ["zenn.dev"], tag: "zenn" },
  { hosts: ["qiita.com"], tag: "qiita" },
  { hosts: ["note.com"], tag: "note" },
];

function stripCodeBlocksAndInlineCode(markdown: string): string {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const keptLines: string[] = [];
  let activeFenceChar: "`" | "~" | null = null;
  let activeFenceLength = 0;

  for (const line of lines) {
    if (activeFenceChar === null) {
      const openMatch = line.match(/^[ \t]{0,3}(`{3,}|~{3,})/);
      if (openMatch?.[1]) {
        const fence = openMatch[1];
        activeFenceChar = fence[0] as "`" | "~";
        activeFenceLength = fence.length;
        continue;
      }
      keptLines.push(line);
    } else {
      const closeMatch = line.match(/^[ \t]{0,3}(`{3,}|~{3,})[ \t]*$/);
      if (
        closeMatch?.[1] &&
        closeMatch[1][0] === activeFenceChar &&
        closeMatch[1].length >= activeFenceLength
      ) {
        activeFenceChar = null;
        activeFenceLength = 0;
      }
    }
  }

  // Strip inline code (`...`)
  return keptLines.join("\n").replace(/`[^`\n]+`/g, " ");
}

function extractUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s)>"'`]+/gi);
  return matches ?? [];
}

function resolveDefaultUrlTags(text: string): string[] {
  const tags: string[] = [];
  for (const rawUrl of extractUrls(text)) {
    try {
      const hostname = new URL(rawUrl).hostname.toLowerCase().replace(/^(www|mobile)\./, "");
      for (const rule of DEFAULT_HOST_TAG_RULES) {
        if (rule.hosts.some((h) => hostname === h || hostname.endsWith(`.${h}`))) {
          tags.push(rule.tag);
        }
      }
    } catch {
      // Ignore invalid URLs
    }
  }
  return tags;
}

function extractHashtags(textWithoutCode: string): string[] {
  // Strip Markdown link targets (including relative anchors) and raw URLs to avoid false #fragment matches
  const withoutUrls = textWithoutCode
    .replace(/\]\([^)\n]+\)/g, "]()")
    .replace(/https?:\/\/[^\s)>"'`]+/gi, " ");

  // Heading lines start with "# " and would not match anyway, but strip them explicitly
  const withoutHeadings = withoutUrls.replace(/^[ \t]*#{1,6}[ \t]+/gm, "");

  const tags: string[] = [];
  const regex = /(?:^|[\s([（「【『、。,])#([^\s#`"'()[\]{}<>,.!?！？、。/\\:;））」】』]+)/gu;
  let match = regex.exec(withoutHeadings);
  while (match !== null) {
    const candidate = match[1]?.trim() ?? "";
    // Numbers-only tags (e.g. #123) are excluded to avoid matching issue numbers
    if (candidate && !/^\d+$/.test(candidate)) {
      tags.push(candidate);
    }
    match = regex.exec(withoutHeadings);
  }
  return tags;
}

export interface ExtractTagsFromPostOptions {
  /** Custom auto-tag function (returns extra tags from body, title and collection) */
  resolveAutoTags?: KnitAutoTagResolver;
}

/**
 * Extracts tags from post content.
 * - #tags, ignoring Markdown headings, code blocks, inline code and URL fragments
 * - Automatic tags from external links (x.com / twitter.com → "twitter", etc.)
 * - Merges the custom resolveAutoTags function
 */
export function extractTagsFromPost(
  input: KnitAutoTagInput,
  options?: ExtractTagsFromPostOptions,
): string[] {
  const bodyWithoutCode = stripCodeBlocksAndInlineCode(input.body ?? "");
  const hashtags = extractHashtags(bodyWithoutCode);
  const urlTags = resolveDefaultUrlTags(bodyWithoutCode);
  const customTags = options?.resolveAutoTags ? options.resolveAutoTags(input) : [];
  return normalizeTags([...hashtags, ...urlTags, ...customTags]);
}
