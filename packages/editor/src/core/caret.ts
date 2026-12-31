interface CaretPositionLike {
  offsetNode: Node | null;
  offset: number;
}

interface DocumentWithCaretPosition {
  caretPositionFromPoint?: (x: number, y: number) => CaretPositionLike | null;
  caretRangeFromPoint?: (x: number, y: number) => Range | null;
}

function getCaretNodeAndOffset(
  clientX: number,
  clientY: number,
): { node: Node; offset: number } | null {
  if (typeof document === "undefined") return null;
  const doc = document as unknown as DocumentWithCaretPosition;

  if (typeof doc.caretPositionFromPoint === "function") {
    const pos = doc.caretPositionFromPoint(clientX, clientY);
    if (pos?.offsetNode) {
      return { node: pos.offsetNode, offset: pos.offset };
    }
  }

  if (typeof doc.caretRangeFromPoint === "function") {
    const range = doc.caretRangeFromPoint(clientX, clientY);
    if (range?.startContainer) {
      return { node: range.startContainer, offset: range.startOffset };
    }
  }

  return null;
}

/**
 * Returns the character offset of the click point (clientX, clientY) within all DOM text of the container.
 * Text in the container is treated as its text nodes concatenated in order (via TreeWalker).
 */
export function getTextOffsetFromPoint(
  container: HTMLElement,
  clientX: number,
  clientY: number,
): number | null {
  if (clientX === 0 && clientY === 0) return null;
  const caret = getCaretNodeAndOffset(clientX, clientY);
  if (!caret) return null;
  if (!container.contains(caret.node)) return null;

  // On a text node, add up the lengths of the preceding text nodes for an exact offset
  if (caret.node.nodeType === Node.TEXT_NODE) {
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
    let total = 0;
    let current = walker.nextNode();
    while (current) {
      if (current === caret.node) {
        return total + caret.offset;
      }
      total += current.textContent?.length ?? 0;
      current = walker.nextNode();
    }
    return null;
  }

  // On an element node (empty line, click past the end of a line), add up the characters before the offset-th child
  if (caret.node.nodeType === Node.ELEMENT_NODE) {
    const targetEl = caret.node as Element;
    const childBoundary = targetEl.childNodes[caret.offset] ?? null;

    if (childBoundary) {
      const range = document.createRange();
      range.setStart(container, 0);
      range.setEndBefore(childBoundary);
      return range.toString().length;
    }

    const range = document.createRange();
    range.setStart(container, 0);
    range.setEnd(targetEl, targetEl.childNodes.length);
    return range.toString().length;
  }

  return null;
}
