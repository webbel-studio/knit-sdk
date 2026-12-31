import { describe, expect, it } from "vitest";
import {
  extractMarkdownExcerpt,
  normalizeExcerptLength,
  summarizeMarkdown,
  truncateExcerpt,
} from "./excerpt";
import { parseKnitMarkdown } from "./markdown";

const text = (markdown: string, max = 200) => summarizeMarkdown(markdown, max).text;

describe("summarizeMarkdown text", () => {
  it("keeps the text of headings, inline code, emphasis, links, lists and quotes", () => {
    const markdown =
      "# Title `v1`\n\n**bold**ly ~~old~~ [link](https://x.test)\n\n- one\n- two\n\n> quoted";
    expect(text(markdown)).toBe("Title v1 boldly old link one two quoted");
  });

  it("turns line breaks into spaces", () => {
    expect(text("a\nb  \nc")).toBe("a b c");
  });

  it("preserves snake_case, hyphens and arithmetic", () => {
    expect(text("my_var_name is well-known: 2 * 3")).toBe("my_var_name is well-known: 2 * 3");
  });

  it("drops code blocks, tables, HTML, footnotes and rules", () => {
    const markdown =
      "a\n\n```\ncode\n```\n\n| h |\n| - |\n| cell |\n\n<div>html</div>\n\n---\n\nb[^1]\n\n[^1]: note";
    expect(text(markdown)).toBe("a b");
  });
});

describe("summarizeMarkdown image", () => {
  it("returns the first image without putting its alt in the text", () => {
    expect(summarizeMarkdown("x ![alt text](https://x.test/a.png) ![b](/b.png)", 100)).toEqual({
      text: "x",
      image: { url: "https://x.test/a.png", alt: "alt text" },
    });
  });

  it("ignores an image written in a code fence", () => {
    expect(summarizeMarkdown("```\n![a](https://x.test/a.png)\n```", 100).image).toBeUndefined();
  });

  it("skips javascript: and data: URLs and keeps looking", () => {
    const markdown = "![a](javascript:alert) ![b](data:image/png;base64,AA) ![c](images/c.png)";
    expect(summarizeMarkdown(markdown, 100).image?.url).toBe("images/c.png");
  });
});

describe("summarizeMarkdown image URL rule", () => {
  const imageUrl = (url: string) => summarizeMarkdown(`![a](${url})`, 100).image?.url;
  /** The `src` that the shared Markdown sanitizer keeps for the same image */
  const renderedSrc = (url: string) => {
    const root = parseKnitMarkdown(`![a](${url})`);
    let found: string | undefined;
    const walk = (node: {
      type: string;
      tagName?: string;
      properties?: Record<string, unknown>;
      children?: unknown[];
    }) => {
      if (
        node.type === "element" &&
        node.tagName === "img" &&
        typeof node.properties?.src === "string"
      ) {
        found = node.properties.src;
      }
      for (const child of node.children ?? []) {
        if (child && typeof child === "object") walk(child as typeof node);
      }
    };
    walk(root as unknown as Parameters<typeof walk>[0]);
    return found;
  };

  it("takes a colon after `/`, `?` or `#` as part of a relative URL", () => {
    for (const url of ["foo/bar:baz.png", "a.png?t=b:c", "a.png#b:c"]) {
      expect(imageUrl(url)).toBe(url);
      expect(renderedSrc(url)).toBe(url);
    }
  });

  it("rejects an upper-case scheme, as the sanitizer does", () => {
    for (const url of ["HTTP://x.test/a.png", "HTTPS://x.test/a.png"]) {
      expect(imageUrl(url)).toBeUndefined();
      expect(renderedSrc(url)).toBeUndefined();
    }
  });

  it("ignores reference-style images (not resolved)", () => {
    expect(summarizeMarkdown("![alt][ref]\n\n[ref]: https://x.test/a.png", 100)).toEqual({
      text: "",
    });
  });
});

describe("excerptLength helpers", () => {
  it("normalizes the length", () => {
    expect(normalizeExcerptLength(40.9)).toBe(40);
    for (const length of [0, 0.5, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(normalizeExcerptLength(length)).toBe(160);
    }
  });

  it("returns plain text within the limit as is, and cuts by code points over it", () => {
    expect(truncateExcerpt("**a　 b**", 8)).toBe("**a　 b**");
    expect(truncateExcerpt("ab😀cd", 4)).toBe("ab😀…");
  });

  it("collapses whitespace over the raw limit, with no ellipsis if the text then fits", () => {
    expect(truncateExcerpt("a   b   c", 6)).toBe("a b c");
  });

  it("leaves only the ellipsis at a limit of 1", () => {
    expect(truncateExcerpt("ab", 1)).toBe("…");
    expect(text("ab", 1)).toBe("…");
  });
});

describe("summarizeMarkdown length", () => {
  it("keeps text at the limit and cuts one over it", () => {
    expect(text("abcde", 5)).toBe("abcde");
    expect(text("abcdef", 5)).toBe("abcd…");
  });

  it("counts code points, so an emoji is not split", () => {
    expect(text("ab😀cd", 4)).toBe("ab😀…");
    expect(text("日本語の文章です", 5)).toBe("日本語の…");
  });

  it("is empty for a limit of 0, a negative one or NaN", () => {
    for (const max of [0, -1, Number.NaN]) expect(text("abc", max)).toBe("");
  });

  it("defaults to 140 characters in extractMarkdownExcerpt", () => {
    expect(Array.from(extractMarkdownExcerpt("a".repeat(200)))).toHaveLength(140);
  });
});
