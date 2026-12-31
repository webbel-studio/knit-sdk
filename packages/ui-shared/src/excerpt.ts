import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";

/** The few mdast fields read here (kept local, like `KnitMarkdown`, to avoid a type dependency) */
interface MdastNode {
  type: string;
  value?: string;
  url?: string;
  alt?: string | null;
  children?: MdastNode[];
}

interface MarkdownSummary {
  text: string;
  /** First image of the body whose URL `KnitMarkdown` would render */
  image?: { url: string; alt?: string };
}

const createProcessor = () => unified().use(remarkParse).use(remarkGfm);

/** Built on first use: importing this module must not set up a parser (`@webbel/knit-react/next` imports it) */
let processor: ReturnType<typeof createProcessor> | undefined;

/** Nodes that contribute nothing: no text, and no image inside them */
const SKIPPED = new Set([
  "code",
  "table",
  "html",
  "definition",
  "footnoteDefinition",
  "footnoteReference",
  "thematicBreak",
]);

/** Blocks whose text must not run into its neighbors */
const BLOCKS = new Set(["heading", "paragraph", "list", "listItem", "blockquote"]);

/** Same rule as the sanitizer of `KnitMarkdown`: `http`, `https`, or no scheme at all */
function isAllowedImageUrl(url: string): boolean {
  const colon = url.indexOf(":");
  if (colon === -1) return url !== "";
  // A colon after the first `/`, `?` or `#` belongs to a relative URL, not a scheme
  if (/[/?#]/.test(url.slice(0, colon))) return true;
  const scheme = url.slice(0, colon);
  return scheme === "http" || scheme === "https";
}

/** Plain text of at most `maxLength` characters (code points), plus the first image of the body */
export function summarizeMarkdown(markdown: string, maxLength: number): MarkdownSummary {
  const parts: string[] = [];
  let image: MarkdownSummary["image"];

  const visit = (node: MdastNode) => {
    if (SKIPPED.has(node.type)) return;
    if (node.type === "text" || node.type === "inlineCode") {
      parts.push(node.value ?? "");
      return;
    }
    if (node.type === "break") {
      parts.push(" ");
      return;
    }
    if (node.type === "image") {
      if (!image && node.url && isAllowedImageUrl(node.url)) {
        image = { url: node.url, ...(node.alt ? { alt: node.alt } : {}) };
      }
      return;
    }
    const isBlock = BLOCKS.has(node.type);
    if (isBlock) parts.push(" ");
    for (const child of node.children ?? []) visit(child);
    if (isBlock) parts.push(" ");
  };
  processor ??= createProcessor();
  visit(processor.parse(markdown) as MdastNode);

  return { text: truncate(parts.join(""), maxLength), ...(image ? { image } : {}) };
}

/** Default of the `excerptLength` prop of post cards and lists */
export const DEFAULT_EXCERPT_LENGTH = 160;

/** The `excerptLength` to use: floored, and the default for anything that is not a finite number of 1 or more */
export function normalizeExcerptLength(length: number): number {
  return Number.isFinite(length) && length >= 1 ? Math.floor(length) : DEFAULT_EXCERPT_LENGTH;
}

/**
 * Cuts plain text (not Markdown) over `maxLength` code points. Text within the limit is returned as is.
 * Over the raw limit, runs of whitespace are collapsed first, so the result may then fit without an ellipsis
 */
export function truncateExcerpt(text: string, maxLength: number): string {
  return Array.from(text).length <= maxLength ? text : truncate(text, maxLength);
}

function truncate(value: string, maxLength: number): string {
  // `!(>= 1)` also covers NaN
  if (!(maxLength >= 1)) return "";
  const plain = value.replace(/\s+/g, " ").trim();
  const chars = Array.from(plain);
  if (chars.length <= maxLength) return plain;
  const head = chars.slice(0, Math.floor(maxLength) - 1).join("");
  return `${head.trimEnd()}…`;
}

/** Builds a plain-text excerpt from Markdown text (for lists, OGP descriptions and the like) */
export function extractMarkdownExcerpt(markdown: string, maxLength = 140): string {
  return summarizeMarkdown(markdown, maxLength).text;
}
