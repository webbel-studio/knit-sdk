import {
  getLineColumnAtOffset,
  getOffsetForLogicalLineColumn,
  isInsideSurrogatePair,
} from "@webbel/knit-editor/core";
// Ported from packages/editor (same scenarios); the implementation is shared via editor/core.
import { describe, expect, it } from "vitest";

describe("caretNavigation", () => {
  it("detects surrogate pair interior offsets accurately", () => {
    const emoji = "😀a😀";
    expect(isInsideSurrogatePair(emoji, 0)).toBe(false);
    expect(isInsideSurrogatePair(emoji, 1)).toBe(true);
    expect(isInsideSurrogatePair(emoji, 2)).toBe(false);
    expect(isInsideSurrogatePair(emoji, 3)).toBe(false);
    expect(isInsideSurrogatePair(emoji, 4)).toBe(true);
    expect(isInsideSurrogatePair(emoji, 5)).toBe(false);
  });

  it("computes logical line column at offset across newlines and empty lines", () => {
    expect(getLineColumnAtOffset("", 0)).toBe(0);
    expect(getLineColumnAtOffset("abcdef", 3)).toBe(3);
    expect(getLineColumnAtOffset("abc\ndefg", 4)).toBe(0);
    expect(getLineColumnAtOffset("abc\ndefg", 6)).toBe(2);
    expect(getLineColumnAtOffset("abc\n", 4)).toBe(0);
    expect(getLineColumnAtOffset("\nabc", 0)).toBe(0);
  });

  it("computes logical line target offset without landing inside surrogate pairs", () => {
    expect(getOffsetForLogicalLineColumn("", "first", 5)).toBe(0);
    expect(getOffsetForLogicalLineColumn("abc\ndefgh", "first", 10)).toBe(3);
    expect(getOffsetForLogicalLineColumn("abc\ndefgh", "last", 2)).toBe(6);
    expect(getOffsetForLogicalLineColumn("😀😀😀", "first", 1)).toBe(0);
    expect(getOffsetForLogicalLineColumn("😀😀😀", "first", 3)).toBe(2);
    expect(getOffsetForLogicalLineColumn("line1\n😀😀", "last", 1)).toBe(6);
  });
});
