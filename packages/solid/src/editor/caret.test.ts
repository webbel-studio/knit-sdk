import { getTextOffsetFromPoint } from "@webbel/knit-editor/core";
// Ported from packages/editor (same scenarios); the implementation is shared via editor/core.
import { afterEach, describe, expect, it } from "vitest";

type DocCaretMock = {
  caretPositionFromPoint?: (
    x: number,
    y: number,
  ) => { offsetNode: Node | null; offset: number } | null;
  caretRangeFromPoint?: (x: number, y: number) => Range | null;
};

const doc = document as unknown as DocCaretMock;
const origCaretPositionFromPoint = doc.caretPositionFromPoint;
const origCaretRangeFromPoint = doc.caretRangeFromPoint;

afterEach(() => {
  doc.caretPositionFromPoint = origCaretPositionFromPoint;
  doc.caretRangeFromPoint = origCaretRangeFromPoint;
  document.body.innerHTML = "";
});

describe("getTextOffsetFromPoint", () => {
  it("returns null for (0, 0) coordinates or when no caret API is available", () => {
    const container = document.createElement("div");
    container.textContent = "abcdef";
    document.body.appendChild(container);

    doc.caretPositionFromPoint = undefined;
    doc.caretRangeFromPoint = undefined;
    expect(getTextOffsetFromPoint(container, 0, 0)).toBeNull();
    expect(getTextOffsetFromPoint(container, 10, 10)).toBeNull();
  });

  it("accumulates offsets across nested text nodes via caretPositionFromPoint", () => {
    const container = document.createElement("div");
    const span1 = document.createElement("span");
    span1.textContent = "## ";
    const span2 = document.createElement("span");
    span2.textContent = "abc";
    const span3 = document.createElement("span");
    span3.textContent = "def";
    container.append(span1, span2, span3);
    document.body.appendChild(container);

    const targetNode = span3.firstChild;
    if (!targetNode) throw new Error("expected text node");

    doc.caretPositionFromPoint = () => ({
      offsetNode: targetNode,
      offset: 2,
    });

    // "## " (3) + "abc" (3) + offset 2 = 8
    expect(getTextOffsetFromPoint(container, 50, 12)).toBe(8);
  });

  it("falls back to caretRangeFromPoint when caretPositionFromPoint is unavailable", () => {
    const container = document.createElement("div");
    const textNode = document.createTextNode("hello world");
    container.appendChild(textNode);
    document.body.appendChild(container);

    doc.caretPositionFromPoint = undefined;
    doc.caretRangeFromPoint = () => {
      const range = document.createRange();
      range.setStart(textNode, 6);
      range.setEnd(textNode, 6);
      return range;
    };

    expect(getTextOffsetFromPoint(container, 30, 10)).toBe(6);
  });

  it("computes offset when caret hits an element node boundary or end of element", () => {
    const container = document.createElement("div");
    const span1 = document.createElement("span");
    span1.textContent = "abc";
    const span2 = document.createElement("span");
    span2.textContent = "defg";
    container.append(span1, span2);
    document.body.appendChild(container);

    // Hit at child 1 (span2) boundary -> length of span1 is 3
    doc.caretPositionFromPoint = () => ({
      offsetNode: container,
      offset: 1,
    });
    expect(getTextOffsetFromPoint(container, 24, 10)).toBe(3);

    // Hit at end (offset = childNodes.length) -> total character count is 7
    doc.caretPositionFromPoint = () => ({
      offsetNode: container,
      offset: 2,
    });
    expect(getTextOffsetFromPoint(container, 80, 10)).toBe(7);
  });

  it("returns null when the caret node is outside the container", () => {
    const container = document.createElement("div");
    container.textContent = "inside";
    const outside = document.createElement("div");
    outside.textContent = "outside";
    document.body.append(container, outside);

    doc.caretPositionFromPoint = () => ({
      offsetNode: outside.firstChild,
      offset: 2,
    });

    expect(getTextOffsetFromPoint(container, 10, 10)).toBeNull();
  });
});
