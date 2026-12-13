"use client";

import { Fragment } from "react";
import {
  type BlockImageInfo,
  type BlockStyleInfo,
  type MarkdownBlock,
  tokenizeInlineMarkdown,
} from "../core";
import { cn } from "../utils/cn";

export function InlineImagePreview({
  image,
  onImageClick,
  imageExpandAriaLabel = (alt: string) => `Expand ${alt}`,
}: {
  image: BlockImageInfo;
  onImageClick?: (src: string, alt?: string) => void;
  imageExpandAriaLabel?: (alt: string) => string;
}) {
  const alt = image.alt || "image";
  return (
    <div className="knit-md-inline-image-preview" contentEditable={false}>
      {onImageClick ? (
        <button
          type="button"
          className="knit-md-inline-image-btn"
          aria-label={imageExpandAriaLabel(alt)}
          onClick={(e) => {
            e.stopPropagation();
            onImageClick(image.url, image.alt || undefined);
          }}
        >
          <img src={image.url} alt={alt} loading="lazy" />
        </button>
      ) : (
        <img src={image.url} alt={alt} loading="lazy" />
      )}
    </div>
  );
}

/**
 * Block renderer when editing preview is on.
 * Font size, line height and block decoration (code frame, quote line, heading size, etc.) match the preview,
 * while Markdown symbols are rendered without hiding any (DOM text === block.raw is guaranteed).
 */
export function EditingPreviewBlock({
  block,
  styleInfo,
  onImageClick,
  imageExpandAriaLabel,
}: {
  block: MarkdownBlock;
  styleInfo: BlockStyleInfo;
  onImageClick?: (src: string, alt?: string) => void;
  imageExpandAriaLabel?: (alt: string) => string;
}) {
  const rawLines = block.raw.split("\n");
  const isCode = styleInfo.kind === "code";
  const isHr = styleInfo.kind === "hr";
  const isTable = styleInfo.kind === "table";

  const lineEntries: Array<{ text: string; offset: number; isFirst: boolean; isLast: boolean }> =
    [];
  let cursor = 0;
  for (let i = 0; i < rawLines.length; i++) {
    const text = rawLines[i] ?? "";
    lineEntries.push({
      text,
      offset: cursor,
      isFirst: i === 0,
      isLast: i === rawLines.length - 1,
    });
    cursor += text.length + 1;
  }

  return (
    <>
      <div
        data-knit-preview-text="true"
        className={cn("knit-md-editing-preview", `knit-md-style-${styleInfo.kind}`)}
      >
        {lineEntries.map((entry) => {
          const line = entry.text;
          const newline = entry.isLast ? "" : "\n";
          const lineKey = `l-${entry.offset}`;

          if (isCode) {
            const isFenceLine =
              (entry.isFirst && /^[ \t]{0,3}(?:`{3,}|~{3,})/.test(line)) ||
              (entry.isLast && !entry.isFirst && /^[ \t]{0,3}(?:`{3,}|~{3,})[ \t]*$/.test(line));
            return (
              <Fragment key={lineKey}>
                {isFenceLine ? <span className="knit-md-syntax">{line}</span> : line}
                {newline}
              </Fragment>
            );
          }

          if (isHr) {
            return (
              <Fragment key={lineKey}>
                <span className="knit-md-syntax">{line}</span>
                {newline}
              </Fragment>
            );
          }

          if (isTable) {
            return (
              <Fragment key={lineKey}>
                {line}
                {newline}
              </Fragment>
            );
          }

          const tokens = tokenizeInlineMarkdown(line);
          let tokenOffset = entry.offset;
          const tokenEntries = tokens.map((token) => {
            const currentOffset = tokenOffset;
            tokenOffset += token.text.length;
            return { token, key: `t-${currentOffset}-${token.type}` };
          });

          return (
            <Fragment key={lineKey}>
              {tokenEntries.map(({ token, key }) => {
                switch (token.type) {
                  case "syntax":
                    return (
                      <span key={key} className="knit-md-syntax">
                        {token.text}
                      </span>
                    );
                  case "bold":
                    return (
                      <strong key={key} className="knit-md-inline-bold">
                        {token.text}
                      </strong>
                    );
                  case "italic":
                    return (
                      <em key={key} className="knit-md-inline-italic">
                        {token.text}
                      </em>
                    );
                  case "strike":
                    return (
                      <del key={key} className="knit-md-inline-strike">
                        {token.text}
                      </del>
                    );
                  case "code":
                    return (
                      <code key={key} className="knit-md-inline-code">
                        {token.text}
                      </code>
                    );
                  case "link-label":
                    return (
                      <span key={key} className="knit-md-inline-link-label">
                        {token.text}
                      </span>
                    );
                  case "link-url":
                    return (
                      <span key={key} className="knit-md-inline-link-url">
                        {token.text}
                      </span>
                    );
                  default:
                    return <Fragment key={key}>{token.text}</Fragment>;
                }
              })}
              {newline}
            </Fragment>
          );
        })}
      </div>
      {styleInfo.image ? (
        <InlineImagePreview
          image={styleInfo.image}
          onImageClick={onImageClick}
          imageExpandAriaLabel={imageExpandAriaLabel}
        />
      ) : null}
    </>
  );
}
