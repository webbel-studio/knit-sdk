import { cn, isExternalHref, parseKnitMarkdown } from "@webbel/knit-ui-shared";
import type { Element, ElementContent, RootContent } from "hast";
import { find, html, svg } from "property-information";
import { type Component, type JSX, Show, createMemo, splitProps } from "solid-js";
import { Dynamic } from "solid-js/web";

export type KnitMarkdownComponents = Partial<{
  [K in keyof JSX.IntrinsicElements]: Component<JSX.IntrinsicElements[K]>;
}>;

export interface KnitMarkdownProps {
  content: string;
  /**
   * Replaces Markdown elements by tag name. A replacement receives the element's attributes with
   * DOM names (`class`, `colspan`, `aria-label`, ...) and its rendered `children`.
   * Do not destructure its props (use `splitProps`).
   */
  components?: KnitMarkdownComponents;
  class?: string;
  /** Also accepted for copy-paste parity with React; merged into `class` */
  className?: string;
  onImageClick?: (src: string, alt?: string) => void;
}

// Boolean attributes that Solid must set as DOM properties (an empty string would read as false)
const PROPERTY_BOOLEANS = new Set(["checked", "disabled"]);

/** Converts hast properties to the attribute names and values Solid spreads onto an element. */
function toDomProps(element: Element): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const schema = element.tagName === "svg" ? svg : html;
  for (const [name, value] of Object.entries(element.properties ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    const info = find(schema, name);
    const attribute = info.attribute;
    if (Array.isArray(value)) {
      out[attribute] = value.join(info.commaSeparated ? ", " : " ");
    } else if (value === true) {
      out[attribute] = PROPERTY_BOOLEANS.has(attribute) ? true : "";
    } else {
      out[attribute] = value;
    }
  }
  return out;
}

/**
 * Safe Markdown renderer shared by posts and comments (remark + rehype + rehype-sanitize).
 * Renders the sanitized hast tree directly: no `innerHTML`, and `raw`/comment nodes are dropped.
 * As tier-1 UI customization, it supports replacing per Markdown element (h1, p, a, code, img, etc.)
 * with Solid components.
 */
export function KnitMarkdown(props: KnitMarkdownProps) {
  const hast = createMemo(() => parseKnitMarkdown(props.content));

  const defaultComponents: KnitMarkdownComponents = {
    a: (anchorProps) => {
      const [local, rest] = splitProps(anchorProps, ["href", "children"]);
      return (
        <a
          {...rest}
          href={local.href}
          {...(isExternalHref(local.href) ? { target: "_blank", rel: "noopener noreferrer" } : {})}
        >
          {local.children}
        </a>
      );
    },
    img: (imgProps) => {
      const [local, rest] = splitProps(imgProps, ["src", "alt"]);
      const alt = () => (typeof local.alt === "string" ? local.alt : "");
      return (
        <Show when={typeof local.src === "string" && local.src}>
          {(src) => (
            <Show when={props.onImageClick} fallback={<img {...rest} src={src()} alt={alt()} />}>
              <button
                type="button"
                class="knit-md-img-btn"
                onClick={() =>
                  props.onImageClick?.(src(), typeof local.alt === "string" ? local.alt : undefined)
                }
              >
                <img {...rest} src={src()} alt={alt()} />
              </button>
            </Show>
          )}
        </Show>
      );
    },
  };

  const merged = (): Record<string, Component<Record<string, unknown>> | undefined> =>
    ({ ...defaultComponents, ...props.components }) as Record<
      string,
      Component<Record<string, unknown>> | undefined
    >;

  const renderNode = (node: RootContent | ElementContent): JSX.Element => {
    if (node.type === "text") return node.value;
    if (node.type !== "element") return null; // raw, comment, doctype: dropped
    const component = merged()[node.tagName] ?? node.tagName;
    return (
      <Dynamic component={component} {...toDomProps(node)}>
        {renderChildren(node.children)}
      </Dynamic>
    );
  };
  const renderChildren = (children: (RootContent | ElementContent)[]): JSX.Element =>
    children.map(renderNode);

  return (
    <div class={cn("knit-markdown", props.class, props.className)}>
      {renderChildren(hast().children)}
    </div>
  );
}
