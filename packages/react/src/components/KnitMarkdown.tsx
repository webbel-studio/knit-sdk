"use client";

import { toJsxRuntime } from "hast-util-to-jsx-runtime";
import { type ComponentType, type JSX, useMemo } from "react";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { cn } from "../utils/cn";

export type KnitMarkdownComponents = Partial<{
  [K in keyof JSX.IntrinsicElements]: ComponentType<JSX.IntrinsicElements[K]>;
}>;

export interface KnitMarkdownProps {
  content: string;
  components?: KnitMarkdownComponents;
  className?: string;
  onImageClick?: (src: string, alt?: string) => void;
}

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

function isExternalHref(href: string | undefined): boolean {
  if (!href) return false;
  return href.startsWith("http://") || href.startsWith("https://");
}

/**
 * Safe Markdown renderer shared by posts and comments (remark + rehype + rehype-sanitize)
 * As tier-1 UI customization, it supports replacing per Markdown element (h1, p, a, code, img, etc.) with React components.
 */
export function KnitMarkdown({ content, components, className, onImageClick }: KnitMarkdownProps) {
  const hast = useMemo(() => {
    const mdast = processor.parse(content);
    return processor.runSync(mdast);
  }, [content]);

  const rendered = useMemo(() => {
    const defaultComponents: KnitMarkdownComponents = {
      a: ({ href, children, ...rest }) => {
        const external = isExternalHref(href);
        return (
          <a
            {...rest}
            href={href}
            {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          >
            {children}
          </a>
        );
      },
      img: ({ src, alt, ...rest }) => {
        if (typeof src !== "string" || !src) return null;
        if (onImageClick) {
          return (
            <button
              type="button"
              className="knit-md-img-btn"
              onClick={() => onImageClick(src, typeof alt === "string" ? alt : undefined)}
            >
              <img {...rest} src={src} alt={typeof alt === "string" ? alt : ""} />
            </button>
          );
        }
        return <img {...rest} src={src} alt={typeof alt === "string" ? alt : ""} />;
      },
    };

    const mergedComponents = {
      ...defaultComponents,
      ...components,
    };

    return toJsxRuntime(hast, {
      Fragment,
      jsx,
      jsxs,
      components: mergedComponents as Record<string, ComponentType<Record<string, unknown>>>,
    });
  }, [hast, components, onImageClick]);

  return <div className={cn("knit-markdown", className)}>{rendered}</div>;
}
