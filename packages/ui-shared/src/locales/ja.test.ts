import { KNIT_EDITOR_MESSAGES_JA } from "@webbel/knit-editor/locales/ja";
import { describe, expect, it } from "vitest";
import { DEFAULT_KNIT_MESSAGES } from "../messages";
import { KNIT_MESSAGES_JA } from "./ja";

/** Every leaf path of a message set, functions and arrays counted as leaves. */
function leafPaths(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return [prefix];
  return Object.entries(value).flatMap(([key, child]) =>
    leafPaths(child, prefix ? `${prefix}.${key}` : key),
  );
}

describe("KNIT_MESSAGES_JA", () => {
  it("has exactly the keys of the English defaults", () => {
    expect(leafPaths(KNIT_MESSAGES_JA).sort()).toEqual(leafPaths(DEFAULT_KNIT_MESSAGES).sort());
  });

  it("uses the editor's own Japanese pack", () => {
    expect(KNIT_MESSAGES_JA.editor).toBe(KNIT_EDITOR_MESSAGES_JA);
  });
});
