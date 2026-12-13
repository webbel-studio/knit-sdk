import { describe, expect, it } from "vitest";
import { KNIT_EDITOR_TOOLS, isFullEditorVariant, resolveEditorTools } from "./editorTools";

const list = (v: Parameters<typeof resolveEditorTools>[0]) => [...resolveEditorTools(v)].sort();

describe("resolveEditorTools", () => {
  it("defaults to full, which has every tool", () => {
    expect(resolveEditorTools().size).toBe(KNIT_EDITOR_TOOLS.length);
    expect(list("full")).toEqual([...KNIT_EDITOR_TOOLS].sort());
  });

  it("compact has undo and redo but no headings, tables or fullscreen", () => {
    const tools = resolveEditorTools("compact");
    expect(tools.has("undo")).toBe(true);
    expect(tools.has("redo")).toBe(true);
    for (const t of ["heading-h1", "strike", "table", "codeBlock", "fullscreen"] as const) {
      expect(tools.has(t)).toBe(false);
    }
  });

  it("adds and removes from a base, expanding heading", () => {
    const tools = resolveEditorTools({
      base: "compact",
      add: ["heading", "table"],
      remove: ["image"],
    });
    expect(tools.has("heading-h1")).toBe(true);
    expect(tools.has("heading-h3")).toBe(true);
    expect(tools.has("table")).toBe(true);
    expect(tools.has("image")).toBe(false);
  });

  it("lets remove win over add, after expanding heading", () => {
    const tools = resolveEditorTools({ base: "compact", add: ["heading-h1"], remove: ["heading"] });
    expect(tools.has("heading-h1")).toBe(false);
  });

  it("shows exactly the tools in an array, and nothing for an empty one", () => {
    expect(list(["bold", "heading-h2"])).toEqual(["bold", "heading-h2"]);
    expect(resolveEditorTools([]).size).toBe(0);
  });

  it("ignores names outside the type", () => {
    expect(list(["bold", "nope"] as unknown as ["bold"])).toEqual(["bold"]);
  });
});

describe("isFullEditorVariant", () => {
  it("is true only for full and base: full", () => {
    expect(isFullEditorVariant()).toBe(true);
    expect(isFullEditorVariant("full")).toBe(true);
    expect(isFullEditorVariant({ base: "full", remove: ["table"] })).toBe(true);
    expect(isFullEditorVariant("compact")).toBe(false);
    expect(isFullEditorVariant({ base: "compact" })).toBe(false);
    expect(isFullEditorVariant([...KNIT_EDITOR_TOOLS])).toBe(false);
  });
});
