// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { KnitMarkdownEditor } from "../components/KnitMarkdownEditor";
import { DEFAULT_KNIT_EDITOR_MESSAGES, resolveEditorMessages } from "../messages";
import { KNIT_EDITOR_MESSAGES_HU } from "./hu";

afterEach(cleanup);

function leafPaths(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return [prefix];
  return Object.entries(value).flatMap(([key, child]) =>
    leafPaths(child, prefix ? `${prefix}.${key}` : key),
  );
}

describe("KNIT_EDITOR_MESSAGES_HU", () => {
  it("has exactly the keys of the English defaults", () => {
    expect(leafPaths(KNIT_EDITOR_MESSAGES_HU).sort()).toEqual(
      leafPaths(DEFAULT_KNIT_EDITOR_MESSAGES).sort(),
    );
  });
});

describe("layered editor messages", () => {
  it("applies layers in order and skips false, null and undefined", () => {
    const resolved = resolveEditorMessages([
      false,
      KNIT_EDITOR_MESSAGES_HU,
      null,
      undefined,
      { placeholder: "Írd ide a szöveget", toolbar: { bold: "Kiemelés" } },
    ]);
    expect(resolved.placeholder).toBe("Írd ide a szöveget");
    expect(resolved.toolbar.bold).toBe("Kiemelés");
    expect(resolved.toolbar.italic).toBe(KNIT_EDITOR_MESSAGES_HU.toolbar.italic);
    expect(resolved.ariaLabel).toBe(KNIT_EDITOR_MESSAGES_HU.ariaLabel);
  });

  it("takes layers on KnitMarkdownEditor", () => {
    render(
      <KnitMarkdownEditor
        value=""
        onChange={() => {}}
        renderPreview={(md) => <div>{md}</div>}
        messages={[KNIT_EDITOR_MESSAGES_HU, { toolbar: { bold: "Kiemelés" } }]}
      />,
    );
    expect(screen.getByRole("button", { name: "Kiemelés" })).toBeTruthy();
    expect(
      screen.getByRole("toolbar", { name: KNIT_EDITOR_MESSAGES_HU.toolbarAriaLabel }),
    ).toBeTruthy();
  });
});
