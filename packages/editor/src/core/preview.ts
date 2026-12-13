import type { MarkdownBlockType } from "./blocks";

export type BlockStyleKind =
  | "h1"
  | "h2"
  | "h3"
  | "h4"
  | "code"
  | "blockquote"
  | "list"
  | "table"
  | "hr"
  | "image"
  | "paragraph";

export interface BlockImageInfo {
  alt: string;
  url: string;
}

export interface BlockStyleInfo {
  kind: BlockStyleKind;
  headingLevel: 1 | 2 | 3 | 4 | 5 | 6 | null;
  image: BlockImageInfo | null;
}

export type InlinePreviewTokenType =
  | "text"
  | "syntax"
  | "bold"
  | "italic"
  | "strike"
  | "code"
  | "link-label"
  | "link-url";

export interface InlinePreviewToken {
  type: InlinePreviewTokenType;
  text: string;
}

const HEADING_LEVEL_RE = /^[ \t]{0,3}(#{1,6})(?:[ \t]+|$)/;
const IMAGE_LINE_RE = /^[ \t]*!\[([^\]]*)\]\(([^)\n]+)\)[ \t]*$/;
const SAFE_IMAGE_URL_RE = /^(?:https?:\/\/|\/)/i;

export function extractBlockImageInfo(raw: string): BlockImageInfo | null {
  const match = raw.match(IMAGE_LINE_RE);
  if (!match) return null;
  const alt = match[1] ?? "";
  const url = (match[2] ?? "").trim();
  if (!url || !SAFE_IMAGE_URL_RE.test(url)) return null;
  return { alt, url };
}

/**
 * Determines the style type applied to a block, shared by editing and editing preview,
 * from its kind and current raw text.
 * Typing a heading marker such as `## ` switches to heading style immediately.
 */
export function getBlockStyleInfo(raw: string, type: MarkdownBlockType): BlockStyleInfo {
  const headingMatch = raw.match(HEADING_LEVEL_RE);
  if (headingMatch?.[1]) {
    const level = Math.min(6, Math.max(1, headingMatch[1].length)) as 1 | 2 | 3 | 4 | 5 | 6;
    const kind: BlockStyleKind =
      level === 1 ? "h1" : level === 2 ? "h2" : level === 3 ? "h3" : "h4";
    return { kind, headingLevel: level, image: null };
  }

  if (type === "code") {
    return { kind: "code", headingLevel: null, image: null };
  }
  if (type === "blockquote") {
    return { kind: "blockquote", headingLevel: null, image: null };
  }
  if (type === "table") {
    return { kind: "table", headingLevel: null, image: null };
  }
  if (type === "hr") {
    return { kind: "hr", headingLevel: null, image: null };
  }
  if (type === "image") {
    return { kind: "image", headingLevel: null, image: extractBlockImageInfo(raw) };
  }
  if (type === "list") {
    return { kind: "list", headingLevel: null, image: null };
  }

  return { kind: "paragraph", headingLevel: null, image: null };
}

/**
 * Splits one line of Markdown into inline decoration tokens without dropping any symbol.
 * `tokenizeInlineMarkdown(line).map((t) => t.text).join("") === line` always holds.
 */
export function tokenizeInlineMarkdown(line: string): InlinePreviewToken[] {
  const tokens: InlinePreviewToken[] = [];
  if (line.length === 0) return tokens;

  const pushToken = (type: InlinePreviewTokenType, text: string) => {
    if (!text) return;
    const prev = tokens[tokens.length - 1];
    if (prev && prev.type === type) {
      prev.text += text;
    } else {
      tokens.push({ type, text });
    }
  };

  // Split the line-start block syntax prefix (heading, quote, list, task list) off first as syntax
  let pos = 0;
  const linePrefixMatch = line.match(
    /^[ \t]{0,3}(?:#{1,6}[ \t]+|>[ \t]?|(?:[-*+]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?)/,
  );
  if (linePrefixMatch?.[0]) {
    pushToken("syntax", linePrefixMatch[0]);
    pos = linePrefixMatch[0].length;
  }

  while (pos < line.length) {
    const rest = line.slice(pos);

    // Inline code `...`
    if (rest.startsWith("`")) {
      const closeIdx = rest.indexOf("`", 1);
      if (closeIdx > 1) {
        pushToken("syntax", "`");
        pushToken("code", rest.slice(1, closeIdx));
        pushToken("syntax", "`");
        pos += closeIdx + 1;
        continue;
      }
    }

    // Link [label](url) / image ![alt](url)
    const linkMatch = rest.match(/^(!?\[)([^\]\n]*)(\]\()([^)\n]*)(\))/);
    if (linkMatch) {
      pushToken("syntax", linkMatch[1] ?? "");
      pushToken("link-label", linkMatch[2] ?? "");
      pushToken("syntax", linkMatch[3] ?? "");
      pushToken("link-url", linkMatch[4] ?? "");
      pushToken("syntax", linkMatch[5] ?? "");
      pos += linkMatch[0].length;
      continue;
    }

    // Bold **...** or __...__
    if (rest.startsWith("**") || rest.startsWith("__")) {
      const delim = rest.slice(0, 2);
      const closeIdx = rest.indexOf(delim, 2);
      if (closeIdx > 2) {
        pushToken("syntax", delim);
        pushToken("bold", rest.slice(2, closeIdx));
        pushToken("syntax", delim);
        pos += closeIdx + 2;
        continue;
      }
    }

    // Strikethrough ~~...~~
    if (rest.startsWith("~~")) {
      const closeIdx = rest.indexOf("~~", 2);
      if (closeIdx > 2) {
        pushToken("syntax", "~~");
        pushToken("strike", rest.slice(2, closeIdx));
        pushToken("syntax", "~~");
        pos += closeIdx + 2;
        continue;
      }
    }

    // Italic *...* (single asterisk)
    if (rest.startsWith("*") && !rest.startsWith("**")) {
      const closeIdx = rest.indexOf("*", 1);
      if (closeIdx > 1) {
        pushToken("syntax", "*");
        pushToken("italic", rest.slice(1, closeIdx));
        pushToken("syntax", "*");
        pos += closeIdx + 1;
        continue;
      }
    }

    pushToken("text", line[pos] ?? "");
    pos += 1;
  }

  return tokens;
}

/**
 * Approximately maps an offset in the plain text clicked in finished preview (Markdown symbols hidden)
 * to the matching position in the original Markdown raw text.
 */
export function mapRenderedOffsetToRawOffset(
  raw: string,
  renderedText: string,
  renderedOffset: number,
): number {
  const clamped = Math.max(0, Math.min(renderedOffset, renderedText.length));
  if (raw.length === 0) return 0;
  if (raw === renderedText) return Math.min(clamped, raw.length);

  // Walk the rendered text from the start, advancing the matching character position in raw
  let rawIdx = 0;
  let renIdx = 0;

  while (renIdx < clamped && rawIdx < raw.length) {
    const ch = renderedText[renIdx];
    if (ch === undefined) break;

    if (raw[rawIdx] === ch) {
      rawIdx++;
      renIdx++;
      continue;
    }

    // Absorb newline and whitespace differences while looking for a character match a little ahead
    const searchLimit = Math.min(raw.length, rawIdx + 24);
    const found = raw.indexOf(ch, rawIdx);
    if (found !== -1 && found < searchLimit) {
      rawIdx = found + 1;
      renIdx++;
      continue;
    }

    renIdx++;
  }

  return Math.max(0, Math.min(rawIdx, raw.length));
}
