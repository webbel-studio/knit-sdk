import type { Root } from "hast";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";

export type { Root as KnitMarkdownRoot } from "hast";

const sanitizeSchema = {
  ...defaultSchema,
  protocols: {
    ...defaultSchema.protocols,
    href: ["http", "https", "mailto"],
    src: ["http", "https"],
  },
};

interface MdastNode {
  type: string;
  value?: string;
  children?: MdastNode[];
}

/**
 * Remark plugin that renders single newlines (soft breaks) in paragraphs, quotes and lists as <br>.
 * Does not affect code blocks (code) or inline code (inlineCode).
 */
function remarkLineBreaks() {
  return (tree: MdastNode) => {
    const transformChildren = (node: MdastNode) => {
      if (!Array.isArray(node.children)) return;
      const nextChildren: MdastNode[] = [];
      for (const child of node.children) {
        if (
          child.type === "text" &&
          typeof child.value === "string" &&
          /[\r\n]/.test(child.value)
        ) {
          const parts = child.value.split(/\r?\n|\r/);
          for (let i = 0; i < parts.length; i++) {
            const part = parts[i];
            if (part) {
              nextChildren.push({ type: "text", value: part });
            }
            if (i < parts.length - 1) {
              nextChildren.push({ type: "break" });
            }
          }
        } else {
          transformChildren(child);
          nextChildren.push(child);
        }
      }
      node.children = nextChildren;
    };

    transformChildren(tree);
  };
}

const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkLineBreaks)
  .use(remarkRehype)
  .use(rehypeSanitize, sanitizeSchema);

/**
 * Parses Markdown into a sanitized hast tree (remark + rehype-sanitize). Frameworks render the tree
 * themselves, so the sanitize schema (http/https/mailto links, http/https images) is the same everywhere.
 */
export function parseKnitMarkdown(content: string): Root {
  return processor.runSync(processor.parse(content)) as Root;
}

/** True for absolute `http://` / `https://` links, which open in a new tab. */
export function isExternalHref(href: string | undefined): boolean {
  if (!href) return false;
  return /^https?:\/\//i.test(href);
}
