// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { KnitMarkdownEditor } from "../components/KnitMarkdownEditor";
import { DEFAULT_KNIT_EDITOR_MESSAGES, resolveEditorMessages } from "../messages";
import { KNIT_EDITOR_MESSAGES_JA } from "./ja";

afterEach(cleanup);

function leafPaths(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return [prefix];
  return Object.entries(value).flatMap(([key, child]) =>
    leafPaths(child, prefix ? `${prefix}.${key}` : key),
  );
}

describe("KNIT_EDITOR_MESSAGES_JA", () => {
  it("has exactly the keys of the English defaults", () => {
    expect(leafPaths(KNIT_EDITOR_MESSAGES_JA).sort()).toEqual(
      leafPaths(DEFAULT_KNIT_EDITOR_MESSAGES).sort(),
    );
  });
});

describe("layered editor messages", () => {
  it("applies layers in order and skips false, null and undefined", () => {
    const resolved = resolveEditorMessages([
      false,
      KNIT_EDITOR_MESSAGES_JA,
      null,
      undefined,
      { placeholder: "本文を書く", toolbar: { bold: "強調" } },
    ]);
    expect(resolved.placeholder).toBe("本文を書く");
    expect(resolved.toolbar.bold).toBe("強調");
    expect(resolved.toolbar.italic).toBe(KNIT_EDITOR_MESSAGES_JA.toolbar.italic);
    expect(resolved.ariaLabel).toBe(KNIT_EDITOR_MESSAGES_JA.ariaLabel);
  });

  it("resolves a single override and no input as before", () => {
    expect(resolveEditorMessages()).toBe(DEFAULT_KNIT_EDITOR_MESSAGES);
    expect(resolveEditorMessages({ placeholder: "x" }).ariaLabel).toBe(
      DEFAULT_KNIT_EDITOR_MESSAGES.ariaLabel,
    );
  });

  it("takes layers on KnitMarkdownEditor", () => {
    render(
      <KnitMarkdownEditor
        value=""
        onChange={() => {}}
        renderPreview={(md) => <div>{md}</div>}
        messages={[KNIT_EDITOR_MESSAGES_JA, { toolbar: { bold: "強調" } }]}
      />,
    );
    expect(screen.getByRole("button", { name: "強調" })).toBeTruthy();
    expect(
      screen.getByRole("toolbar", { name: KNIT_EDITOR_MESSAGES_JA.toolbarAriaLabel }),
    ).toBeTruthy();
  });
});
