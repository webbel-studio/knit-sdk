import { describe, expect, it } from "vitest";
import {
  DEFAULT_KNIT_COLLECTION,
  extractTagsFromPost,
  joinCollectionSegments,
  normalizeCollection,
  normalizeCollectionPrefix,
  normalizeTag,
  normalizeTags,
  splitCollectionPath,
} from "./taxonomy";

describe("collection normalization", () => {
  it("normalizes slashes, casing, whitespace, and empty values", () => {
    expect(normalizeCollection("")).toBe(DEFAULT_KNIT_COLLECTION);
    expect(normalizeCollection("   ///  ")).toBe(DEFAULT_KNIT_COLLECTION);
    expect(normalizeCollection(null)).toBe(DEFAULT_KNIT_COLLECTION);
    expect(normalizeCollection("/Twitter//Picked/")).toBe("twitter/picked");
    expect(normalizeCollection("dev log / Release Notes")).toBe("dev-log/release-notes");
    expect(normalizeCollection("a\\b\\c")).toBe("a/b/c");
    expect(normalizeCollection("twitter/\u0000picked\u001f")).toBe("twitter/picked");
  });

  it("normalizes collection prefix or returns null when empty", () => {
    expect(normalizeCollectionPrefix("")).toBeNull();
    expect(normalizeCollectionPrefix("///")).toBeNull();
    expect(normalizeCollectionPrefix("/Twitter/")).toBe("twitter");
    expect(normalizeCollectionPrefix("Twitter//Picked/")).toBe("twitter/picked");
  });

  it("splits and joins collection segments consistently", () => {
    expect(splitCollectionPath("default")).toEqual([]);
    expect(splitCollectionPath("")).toEqual([]);
    expect(splitCollectionPath("/twitter/picked/")).toEqual(["twitter", "picked"]);
    expect(joinCollectionSegments(["Twitter", "Picked"])).toBe("twitter/picked");
    expect(joinCollectionSegments([])).toBe("default");
  });
});

describe("tag normalization", () => {
  it("trims, strips leading hashes, and deduplicates preserving order", () => {
    expect(normalizeTag("  #TypeScript ")).toBe("TypeScript");
    expect(normalizeTag("＃日本語タグ")).toBe("日本語タグ");
    expect(normalizeTags([" #React ", "react", "Next.js", "", "  ", "#Next.js"])).toEqual([
      "React",
      "Next.js",
    ]);
  });
});

describe("extractTagsFromPost", () => {
  it("extracts hashtags while ignoring headings, code blocks, inline code, and URL fragments", () => {
    const body = [
      "# Heading One",
      "## Heading Two",
      "今日は #devlog と #TypeScript を書いた（#日本語タグ）。",
      "Inline code `#not-a-tag` and numeric-only #123 are ignored.",
      "```ts",
      "// #inside-code-block",
      "const color = '#ff00ff';",
      "```",
      "Reference link: https://example.com/docs#section-1",
      "[link](https://example.com/page#anchor)",
      "[TOC](#overview) and [Details](/docs#setup)",
    ].join("\n");

    expect(extractTagsFromPost({ body })).toEqual(["devlog", "TypeScript", "日本語タグ"]);
  });

  it("handles CRLF line endings and empty fenced code blocks without corrupting surrounding text", () => {
    const body = [
      "```\r\n```",
      "Normal body #validTag",
      "```ts\r\n// #ignoredInCrlfBlock\r\nconst url = 'https://x.com/ignored';\r\n```",
      "Trailing #afterBlock",
    ].join("\r\n");

    expect(extractTagsFromPost({ body })).toEqual(["validTag", "afterBlock"]);
  });

  it("extracts domain-based tags from external URLs such as x.com and github.com", () => {
    const body = [
      "Found an interesting post: https://x.com/example/status/123456",
      "Repository is here https://github.com/knit-dev/knit",
      "Walkthrough video https://youtu.be/abcdefg",
    ].join("\n");

    expect(extractTagsFromPost({ body })).toEqual(["twitter", "github", "youtube"]);
  });

  it("supports custom resolveAutoTags hook and deduplicates merged tags", () => {
    const tags = extractTagsFromPost(
      {
        title: "Release v1.0",
        body: "Check https://twitter.com/example/status/1 #release",
        collection: "twitter/picked",
      },
      {
        resolveAutoTags: (input) => [
          ...(input.collection?.startsWith("twitter") ? ["curated", "twitter"] : []),
          ...(input.title?.includes("Release") ? ["announcement"] : []),
        ],
      },
    );

    expect(tags).toEqual(["release", "twitter", "curated", "announcement"]);
  });
});
