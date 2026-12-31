// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { KNIT_EDITOR_MESSAGES_HU } from "@webbel/knit-editor/locales/hu";
import {
  DEFAULT_KNIT_MESSAGES,
  type KnitMessages,
  type KnitMessagesInput,
  mergeKnitMessages,
  resolveKnitMessages,
} from "@webbel/knit-ui-shared";
import { useEffect } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { KnitProvider, useKnitMessages } from "../context/KnitProvider";
import { KNIT_MESSAGES_HU } from "./hu";

afterEach(cleanup);

const bootstrap = {
  site: { id: "site_test", name: "Test Site", iconUrl: null, ngWords: [] },
  session: { user: null, role: "guest" as const },
};

/** Every leaf path of a message set, functions and arrays counted as leaves. */
function leafPaths(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return [prefix];
  return Object.entries(value).flatMap(([key, child]) =>
    leafPaths(child, prefix ? `${prefix}.${key}` : key),
  );
}

describe("KNIT_MESSAGES_HU", () => {
  it("has exactly the keys of the English defaults", () => {
    // The type already requires every key; this also catches a stray key a cast could hide
    expect(leafPaths(KNIT_MESSAGES_HU).sort()).toEqual(leafPaths(DEFAULT_KNIT_MESSAGES).sort());
  });

  it("uses the editor's own Hungarian pack", () => {
    expect(KNIT_MESSAGES_HU.editor).toBe(KNIT_EDITOR_MESSAGES_HU);
  });
});

describe("layered Hungarian messages", () => {
  it("overrides one nested text and keeps its siblings from the pack", () => {
    const merged = mergeKnitMessages(
      { ownerPanel: { readableBy: { members: "Támogatók" } } },
      KNIT_MESSAGES_HU,
    );
    expect(merged.ownerPanel.readableBy.members).toBe("Támogatók");
    expect(merged.ownerPanel.readableBy.public).toBe(KNIT_MESSAGES_HU.ownerPanel.readableBy.public);
    expect(merged.editor.placeholder).toBe(KNIT_MESSAGES_HU.editor.placeholder);
    // The base is not changed
    expect(KNIT_MESSAGES_HU.ownerPanel.readableBy.members).not.toBe("Támogatók");
  });

  it("applies layers in order, later ones winning, and skips false layers", () => {
    const isHu = false as boolean;
    const resolved = resolveKnitMessages([
      KNIT_MESSAGES_HU,
      isHu && { common: { cancel: "x" } },
      { common: { login: "Belépés" }, editor: { toolbar: { bold: "Kiemelés" } } },
      { common: { login: "Lépj be" } },
    ]);
    expect(resolved.common.login).toBe("Lépj be");
    expect(resolved.common.cancel).toBe(KNIT_MESSAGES_HU.common.cancel);
    expect(resolved.editor.toolbar.bold).toBe("Kiemelés");
    expect(resolved.editor.toolbar.italic).toBe(KNIT_MESSAGES_HU.editor.toolbar.italic);
  });

  it("takes the pack and a site's wording through KnitProvider", () => {
    function Probe() {
      const m = useKnitMessages();
      return (
        <div>
          <span data-testid="new-post">{m.postList.newPost}</span>
          <span data-testid="cancel">{m.common.cancel}</span>
        </div>
      );
    }
    render(
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.com"
        initialData={bootstrap}
        locale="hu-HU"
        messages={[KNIT_MESSAGES_HU, { postList: { newPost: "Naplót írok" } }]}
      >
        <Probe />
      </KnitProvider>,
    );
    expect(screen.getByTestId("new-post").textContent).toBe("Naplót írok");
    expect(screen.getByTestId("cancel").textContent).toBe(KNIT_MESSAGES_HU.common.cancel);
  });

  it("keeps the same messages object when rerendered with an inline array of the same layers", () => {
    const seen: KnitMessages[] = [];
    function Probe() {
      const m = useKnitMessages();
      useEffect(() => {
        seen.push(m);
      }, [m]);
      return null;
    }
    const site = { postList: { newPost: "Naplót írok" } };
    const tree = (messages: KnitMessagesInput) => (
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.com"
        initialData={bootstrap}
        messages={messages}
      >
        <Probe />
      </KnitProvider>
    );
    const { rerender } = render(tree([KNIT_MESSAGES_HU, site]));
    rerender(tree([KNIT_MESSAGES_HU, site]));
    expect(seen).toHaveLength(1);
  });
});
