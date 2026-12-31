import type { MarkdownBlock } from "./blocks";
import { getBlockStyleInfo } from "./preview";

export interface MeasuredCaret {
  /** Horizontal caret position (clientX) */
  x: number;
  /** On the first visual line (wrapping included) */
  isOnFirstVisualLine: boolean;
  /** On the last visual line (wrapping included) */
  isOnLastVisualLine: boolean;
}

function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}

function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff;
}

/**
 * Whether the offset is in the middle of a UTF-16 surrogate pair (between the high and low surrogate).
 */
export function isInsideSurrogatePair(text: string, offset: number): boolean {
  return (
    offset > 0 &&
    offset < text.length &&
    isHighSurrogate(text.charCodeAt(offset - 1)) &&
    isLowSurrogate(text.charCodeAt(offset))
  );
}

/**
 * Returns the column (0-indexed) of the offset from the start of its logical line.
 */
export function getLineColumnAtOffset(text: string, offset: number): number {
  const clamped = Math.max(0, Math.min(offset, text.length));
  const prevNl = clamped > 0 ? text.lastIndexOf("\n", clamped - 1) : -1;
  return clamped - (prevNl + 1);
}

/**
 * Returns the offset closest to the given column on the first (first) or last (last) logical line.
 * Never lands inside a surrogate pair.
 * Fallback for environments without DOM layout (SSR / happy-dom).
 */
export function getOffsetForLogicalLineColumn(
  text: string,
  edge: "first" | "last",
  column: number,
): number {
  if (text.length === 0) return 0;
  const col = Math.max(0, column);
  let target: number;
  if (edge === "first") {
    const nl = text.indexOf("\n");
    const lineLen = nl === -1 ? text.length : nl;
    target = Math.min(col, lineLen);
  } else {
    const lastNl = text.lastIndexOf("\n");
    const lineStart = lastNl === -1 ? 0 : lastNl + 1;
    const lineLen = text.length - lineStart;
    target = lineStart + Math.min(col, lineLen);
  }
  if (isInsideSurrogatePair(text, target)) {
    return target - 1;
  }
  return target;
}

function getLineHeightPx(el: HTMLElement): number {
  const cs = window.getComputedStyle(el);
  const parsed = Number.parseFloat(cs.lineHeight);
  if (Number.isFinite(parsed) && parsed > 0) return parsed;
  const fontSize = Number.parseFloat(cs.fontSize);
  return Number.isFinite(fontSize) && fontSize > 0 ? fontSize * 1.5 : 24;
}

function getContentLeftPx(el: HTMLElement): number {
  const rect = el.getBoundingClientRect();
  const cs = window.getComputedStyle(el);
  const padLeft = Number.parseFloat(cs.paddingLeft) || 0;
  const borderLeft = Number.parseFloat(cs.borderLeftWidth) || 0;
  return rect.left + padLeft + borderLeft;
}

function copyComputedTextStyle(source: HTMLElement, target: HTMLElement): void {
  const cs = window.getComputedStyle(source);
  target.style.fontFamily = cs.fontFamily;
  target.style.fontSize = cs.fontSize;
  target.style.fontWeight = cs.fontWeight;
  target.style.fontStyle = cs.fontStyle;
  target.style.lineHeight = cs.lineHeight;
  target.style.letterSpacing = cs.letterSpacing;
  target.style.tabSize = cs.tabSize;
  target.style.paddingTop = cs.paddingTop;
  target.style.paddingRight = cs.paddingRight;
  target.style.paddingBottom = cs.paddingBottom;
  target.style.paddingLeft = cs.paddingLeft;
  target.style.borderTopWidth = cs.borderTopWidth;
  target.style.borderRightWidth = cs.borderRightWidth;
  target.style.borderBottomWidth = cs.borderBottomWidth;
  target.style.borderLeftWidth = cs.borderLeftWidth;
  target.style.borderStyle = cs.borderStyle;
  target.style.whiteSpace =
    cs.whiteSpace && cs.whiteSpace !== "normal" ? cs.whiteSpace : "pre-wrap";
  target.style.wordBreak = cs.wordBreak || "break-word";
  target.style.overflowWrap = cs.overflowWrap || "break-word";
}

interface PosCoord {
  x: number;
  top: number;
}

/**
 * Measures the visual position (x, top) of character boundary offset pos (0 <= pos <= textLen)
 * in a text node (assumed to have one trailing "\u200b").
 */
function measureOffsetInTextNode(
  range: Range,
  textNode: Text,
  text: string,
  pos: number,
  contentLeft: number,
  lineHeight: number,
): PosCoord | null {
  const textLen = text.length;
  let clamped = Math.max(0, Math.min(pos, textLen));
  if (isInsideSurrogatePair(text, clamped)) {
    clamped -= 1;
  }

  // Measuring the trailing "\u200b" at the end (textLen) gives a rect even for empty lines and trailing newlines
  if (clamped === textLen) {
    range.setStart(textNode, textLen);
    range.setEnd(textNode, textLen + 1);
    const rects = range.getClientRects();
    const r = rects[0] ?? range.getBoundingClientRect();
    if (r.height > 0 || r.left !== 0 || r.top !== 0) {
      return { x: r.left, top: r.top };
    }
    return null;
  }

  // Newline position: use the right edge of the previous character (the left edge of the line if it is empty)
  if (text[clamped] === "\n") {
    if (clamped > 0 && text[clamped - 1] !== "\n") {
      const charStart = isInsideSurrogatePair(text, clamped - 1) ? clamped - 2 : clamped - 1;
      range.setStart(textNode, charStart);
      range.setEnd(textNode, clamped);
      const rects = range.getClientRects();
      const r = rects[rects.length - 1] ?? range.getBoundingClientRect();
      if (r.height > 0 || r.right !== 0 || r.top !== 0) {
        return { x: r.right, top: r.top };
      }
    }

    // Newline on consecutive empty lines: loop to the next non-empty line (or the trailing "\u200b") and subtract lineHeight per empty line
    let nextPos = clamped + 1;
    let emptyLines = 1;
    while (nextPos < textLen && text[nextPos] === "\n") {
      nextPos += 1;
      emptyLines += 1;
    }

    if (nextPos === textLen) {
      range.setStart(textNode, textLen);
      range.setEnd(textNode, textLen + 1);
    } else {
      const charEnd = isInsideSurrogatePair(text, nextPos + 1) ? nextPos + 2 : nextPos + 1;
      range.setStart(textNode, nextPos);
      range.setEnd(textNode, charEnd);
    }
    const rects = range.getClientRects();
    const r = rects[0] ?? range.getBoundingClientRect();
    if (r.height > 0 || r.left !== 0 || r.top !== 0) {
      return { x: contentLeft, top: r.top - emptyLines * lineHeight };
    }
    return null;
  }

  // Left edge of a regular character (including surrogate pairs)
  const charEnd = isInsideSurrogatePair(text, clamped + 1) ? clamped + 2 : clamped + 1;
  range.setStart(textNode, clamped);
  range.setEnd(textNode, charEnd);
  const rects = range.getClientRects();
  const r = rects[0] ?? range.getBoundingClientRect();
  if (r.height > 0 || r.left !== 0 || r.top !== 0) {
    return { x: r.left, top: r.top };
  }
  return null;
}

/**
 * Creates a temporary measurement mirror element with the same width, left edge and editor CSS scope as the textarea.
 * Returns null where no DOM layout exists.
 */
function withMeasurementMirror<T>(
  textarea: HTMLTextAreaElement,
  text: string,
  options: { className: string; copySourceComputedStyle: boolean },
  fn: (
    mirror: HTMLDivElement,
    textNode: Text,
    range: Range,
    lineHeight: number,
    contentLeft: number,
  ) => T,
): T | null {
  if (typeof window === "undefined" || typeof document === "undefined") return null;
  const taRect = textarea.getBoundingClientRect();
  if (taRect.width <= 0) return null;

  const editorRoot = textarea.closest(".knit-md-editor");
  const host = editorRoot ?? textarea.parentElement ?? document.body;
  const mirror = document.createElement("div");
  mirror.className = options.className;
  mirror.setAttribute("aria-hidden", "true");

  // Apply minimal styles so wrapping and newlines measure correctly in headless use too (without editor.css)
  if (options.copySourceComputedStyle || !editorRoot) {
    copyComputedTextStyle(textarea, mirror);
  } else {
    mirror.style.whiteSpace = "pre-wrap";
    mirror.style.wordBreak = "break-word";
    mirror.style.overflowWrap = "break-word";
  }

  mirror.style.boxSizing = "border-box";
  mirror.style.position = "fixed";
  mirror.style.top = "0px";
  mirror.style.left = `${taRect.left}px`;
  mirror.style.width = `${taRect.width}px`;
  mirror.style.visibility = "hidden";
  mirror.style.pointerEvents = "none";
  mirror.style.zIndex = "-1";
  mirror.style.overflow = "visible";

  const textNode = document.createTextNode(`${text}\u200b`);
  mirror.appendChild(textNode);
  host.appendChild(mirror);

  try {
    // A transform on an ancestor shifts the containing block of position: fixed, so correct it by the measured difference
    const mirrorRect = mirror.getBoundingClientRect();
    const leftDiff = mirrorRect.left - taRect.left;
    if (mirrorRect.width > 0 && Math.abs(leftDiff) > 0.5) {
      mirror.style.left = `${taRect.left - leftDiff}px`;
    }

    const range = document.createRange();
    const lineHeight = getLineHeightPx(mirror);
    const contentLeft = getContentLeftPx(mirror);
    return fn(mirror, textNode, range, lineHeight, contentLeft);
  } finally {
    mirror.remove();
  }
}

/**
 * Measures the visual caret position (X coordinate and first/last visual line flags) of the given offset in the current textarea.
 */
export function measureTextareaCaret(
  textarea: HTMLTextAreaElement,
  offset: number,
): MeasuredCaret | null {
  const text = textarea.value;
  const mirrorClassName = textarea.className
    .split(/\s+/)
    .filter((cls) => cls && cls !== "knit-md-textarea")
    .concat("knit-md-textarea-mirror")
    .join(" ");

  return withMeasurementMirror(
    textarea,
    text,
    { className: mirrorClassName, copySourceComputedStyle: true },
    (_mirror, textNode, range, lineHeight, contentLeft) => {
      const tolerance = Math.max(2, lineHeight * 0.4);
      const caretCoord = measureOffsetInTextNode(
        range,
        textNode,
        text,
        offset,
        contentLeft,
        lineHeight,
      );
      if (!caretCoord) return null;

      const firstCoord = measureOffsetInTextNode(range, textNode, text, 0, contentLeft, lineHeight);
      const lastCoord = measureOffsetInTextNode(
        range,
        textNode,
        text,
        text.length,
        contentLeft,
        lineHeight,
      );

      return {
        x: caretCoord.x,
        isOnFirstVisualLine: firstCoord ? caretCoord.top <= firstCoord.top + tolerance : true,
        isOnLastVisualLine: lastCoord ? caretCoord.top >= lastCoord.top - tolerance : true,
      };
    },
  );
}

/**
 * Computes the character offset closest to the horizontal coordinate targetX on the first (edge="first")
 * or last (edge="last") visual line of the destination block.
 * Falls back to logical line and column when DOM measurement is unavailable.
 */
export function findOffsetForTargetX(
  textarea: HTMLTextAreaElement,
  targetBlock: MarkdownBlock,
  edge: "first" | "last",
  targetX: number | null,
  fallbackColumn: number,
): number {
  const text = targetBlock.raw;
  if (text.length === 0) return 0;

  if (targetX === null) {
    return getOffsetForLogicalLineColumn(text, edge, fallbackColumn);
  }

  const styleInfo = getBlockStyleInfo(text, targetBlock.type);
  const mirrorClassName = `knit-md-textarea-mirror knit-md-style-${styleInfo.kind}`;

  const measured = withMeasurementMirror(
    textarea,
    text,
    { className: mirrorClassName, copySourceComputedStyle: false },
    (_mirror, textNode, range, lineHeight, contentLeft) => {
      const tolerance = Math.max(2, lineHeight * 0.4);

      // Limit the search to the target logical line (first or last)
      let rangeStart = 0;
      let rangeEnd = text.length;
      if (edge === "first") {
        const nl = text.indexOf("\n");
        rangeEnd = nl === -1 ? text.length : nl;
      } else {
        const lastNl = text.lastIndexOf("\n");
        rangeStart = lastNl === -1 ? 0 : lastNl + 1;
      }

      const anchorPos = edge === "first" ? rangeStart : rangeEnd;
      const anchorCoord = measureOffsetInTextNode(
        range,
        textNode,
        text,
        anchorPos,
        contentLeft,
        lineHeight,
      );
      if (!anchorCoord) return null;

      let bestOffset = anchorPos;
      let bestDist = Math.abs(anchorCoord.x - targetX);

      // Scan ascending for "first" and descending for "last", and stop once outside the target visual line
      const step = edge === "first" ? 1 : -1;
      const startPos = edge === "first" ? rangeStart : rangeEnd;
      const endPos = edge === "first" ? rangeEnd : rangeStart;

      for (let pos = startPos; edge === "first" ? pos <= endPos : pos >= endPos; pos += step) {
        if (isInsideSurrogatePair(text, pos)) continue;
        const coord = measureOffsetInTextNode(range, textNode, text, pos, contentLeft, lineHeight);
        if (!coord) continue;
        if (Math.abs(coord.top - anchorCoord.top) > tolerance) {
          break;
        }
        const dist = Math.abs(coord.x - targetX);
        if (dist < bestDist) {
          bestDist = dist;
          bestOffset = pos;
        }
      }

      return bestOffset;
    },
  );

  if (measured !== null) return measured;
  return getOffsetForLogicalLineColumn(text, edge, fallbackColumn);
}
