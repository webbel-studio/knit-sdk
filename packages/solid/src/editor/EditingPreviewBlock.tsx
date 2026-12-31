import {
  type BlockImageInfo,
  type BlockStyleInfo,
  type MarkdownBlock,
  tokenizeInlineMarkdown,
} from "@webbel/knit-editor/core";
import { cn } from "@webbel/knit-ui-shared";
import { For, type JSX, Show, createMemo } from "solid-js";

export function InlineImagePreview(props: {
  image: BlockImageInfo;
  onImageClick?: (src: string, alt?: string) => void;
  imageExpandAriaLabel?: (alt: string) => string;
}): JSX.Element {
  const alt = () => props.image.alt || "image";
  const expandLabel = () => (props.imageExpandAriaLabel ?? ((a: string) => `Expand ${a}`))(alt());
  return (
    <div class="knit-md-inline-image-preview" contentEditable={false}>
      <Show
        when={props.onImageClick}
        fallback={<img src={props.image.url} alt={alt()} loading="lazy" />}
      >
        {(onImageClick) => (
          <button
            type="button"
            class="knit-md-inline-image-btn"
            aria-label={expandLabel()}
            onClick={(e) => {
              e.stopPropagation();
              onImageClick()(props.image.url, props.image.alt || undefined);
            }}
          >
            <img src={props.image.url} alt={alt()} loading="lazy" />
          </button>
        )}
      </Show>
    </div>
  );
}

/**
 * Block renderer when editing preview is on.
 * Font size, line height and block decoration (code frame, quote line, heading size, etc.) match the preview,
 * while Markdown symbols are rendered without hiding any (DOM text === block.raw is guaranteed).
 */
export function EditingPreviewBlock(props: {
  block: MarkdownBlock;
  styleInfo: BlockStyleInfo;
  onImageClick?: (src: string, alt?: string) => void;
  imageExpandAriaLabel?: (alt: string) => string;
}): JSX.Element {
  const lineEntries = createMemo(() => {
    const rawLines = props.block.raw.split("\n");
    const entries: Array<{ text: string; offset: number; isFirst: boolean; isLast: boolean }> = [];
    let cursor = 0;
    for (let i = 0; i < rawLines.length; i++) {
      const text = rawLines[i] ?? "";
      entries.push({
        text,
        offset: cursor,
        isFirst: i === 0,
        isLast: i === rawLines.length - 1,
      });
      cursor += text.length + 1;
    }
    return entries;
  });
  const kind = () => props.styleInfo.kind;

  return (
    <>
      <div
        data-knit-preview-text="true"
        class={cn("knit-md-editing-preview", `knit-md-style-${kind()}`)}
      >
        <For each={lineEntries()}>
          {(entry) => {
            const line = entry.text;
            const newline = entry.isLast ? "" : "\n";

            if (kind() === "code") {
              const isFenceLine =
                (entry.isFirst && /^[ \t]{0,3}(?:`{3,}|~{3,})/.test(line)) ||
                (entry.isLast && !entry.isFirst && /^[ \t]{0,3}(?:`{3,}|~{3,})[ \t]*$/.test(line));
              return (
                <>
                  {isFenceLine ? <span class="knit-md-syntax">{line}</span> : line}
                  {newline}
                </>
              );
            }

            if (kind() === "hr") {
              return (
                <>
                  <span class="knit-md-syntax">{line}</span>
                  {newline}
                </>
              );
            }

            if (kind() === "table") {
              return (
                <>
                  {line}
                  {newline}
                </>
              );
            }

            const tokens = tokenizeInlineMarkdown(line);
            return (
              <>
                <For each={tokens}>
                  {(token) => {
                    switch (token.type) {
                      case "syntax":
                        return <span class="knit-md-syntax">{token.text}</span>;
                      case "bold":
                        return <strong class="knit-md-inline-bold">{token.text}</strong>;
                      case "italic":
                        return <em class="knit-md-inline-italic">{token.text}</em>;
                      case "strike":
                        return <del class="knit-md-inline-strike">{token.text}</del>;
                      case "code":
                        return <code class="knit-md-inline-code">{token.text}</code>;
                      case "link-label":
                        return <span class="knit-md-inline-link-label">{token.text}</span>;
                      case "link-url":
                        return <span class="knit-md-inline-link-url">{token.text}</span>;
                      default:
                        return <>{token.text}</>;
                    }
                  }}
                </For>
                {newline}
              </>
            );
          }}
        </For>
      </div>
      <Show when={props.styleInfo.image}>
        {(image) => (
          <InlineImagePreview
            image={image()}
            onImageClick={props.onImageClick}
            imageExpandAriaLabel={props.imageExpandAriaLabel}
          />
        )}
      </Show>
    </>
  );
}
