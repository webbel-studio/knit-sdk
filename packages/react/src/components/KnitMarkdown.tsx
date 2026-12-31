"use client";

import { cn, isExternalHref, parseKnitMarkdown } from "@webbel/knit-ui-shared";
import { toJsxRuntime } from "hast-util-to-jsx-runtime";
import { type ComponentType, type JSX, useMemo } from "react";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";

export type KnitMarkdownComponents = Partial<{
  [K in keyof JSX.IntrinsicElements]: ComponentType<JSX.IntrinsicElements[K]>;
}>;

export interface KnitMarkdownProps {
  content: string;
  components?: KnitMarkdownComponents;
  className?: string;
  onImageClick?: (src: string, alt?: string) => void;
}

/**
 * Safe Markdown renderer shared by posts and comments (remark + rehype + rehype-sanitize)
 * As tier-1 UI customization, it supports replacing per Markdown element (h1, p, a, code, img, etc.) with React components.
 */
export function KnitMarkdown({ content, components, className, onImageClick }: KnitMarkdownProps) {
  const hast = useMemo(() => parseKnitMarkdown(content), [content]);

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
