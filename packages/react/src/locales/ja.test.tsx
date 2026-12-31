// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { KNIT_EDITOR_MESSAGES_JA } from "@webbel/knit-editor/locales/ja";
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
import { KNIT_MESSAGES_JA } from "./ja";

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

describe("KNIT_MESSAGES_JA", () => {
  it("has exactly the keys of the English defaults", () => {
    // The type already requires every key; this also catches a stray key a cast could hide
    expect(leafPaths(KNIT_MESSAGES_JA).sort()).toEqual(leafPaths(DEFAULT_KNIT_MESSAGES).sort());
  });

  it("uses the editor's own Japanese pack", () => {
    expect(KNIT_MESSAGES_JA.editor).toBe(KNIT_EDITOR_MESSAGES_JA);
  });
});

describe("layered messages", () => {
  it("lays overrides over the given base instead of the English defaults", () => {
    const merged = mergeKnitMessages({ postList: { newPost: "書く" } }, KNIT_MESSAGES_JA);
    expect(merged.postList.newPost).toBe("書く");
    expect(merged.common.cancel).toBe(KNIT_MESSAGES_JA.common.cancel);
    expect(merged.report.reasons.spam).toEqual(KNIT_MESSAGES_JA.report.reasons.spam);
    expect(merged.editor.placeholder).toBe(KNIT_MESSAGES_JA.editor.placeholder);
  });

  it("applies layers in order, later ones winning, and skips undefined layers", () => {
    const resolved = resolveKnitMessages([
      KNIT_MESSAGES_JA,
      undefined,
      { common: { login: "サインイン" }, editor: { toolbar: { bold: "強調" } } },
      { common: { login: "入る" } },
    ]);
    expect(resolved.common.login).toBe("入る");
    expect(resolved.common.logout).toBe(KNIT_MESSAGES_JA.common.logout);
    expect(resolved.editor.toolbar.bold).toBe("強調");
    expect(resolved.editor.toolbar.italic).toBe(KNIT_MESSAGES_JA.editor.toolbar.italic);
  });

  it("overrides one nested text and keeps its siblings from the base", () => {
    const merged = mergeKnitMessages(
      {
        postEditor: { replyPolicies: { closed: "受け付けない（独自）" } },
        ownerPanel: {
          readableBy: { members: "サポーター" },
          writableBy: { members: "サポーター" },
          lockedMode: { hide: "隠す" },
          widenWho: { public: "誰でも" },
        },
      },
      KNIT_MESSAGES_JA,
    );
    expect(merged.postEditor.replyPolicies.closed).toBe("受け付けない（独自）");
    expect(merged.postEditor.replyPolicies.open).toBe(
      KNIT_MESSAGES_JA.postEditor.replyPolicies.open,
    );
    expect(merged.ownerPanel.readableBy.members).toBe("サポーター");
    expect(merged.ownerPanel.readableBy.public).toBe(KNIT_MESSAGES_JA.ownerPanel.readableBy.public);
    expect(merged.ownerPanel.writableBy.members).toBe("サポーター");
    expect(merged.ownerPanel.writableBy.admins).toBe(KNIT_MESSAGES_JA.ownerPanel.writableBy.admins);
    expect(merged.ownerPanel.lockedMode.hide).toBe("隠す");
    expect(merged.ownerPanel.lockedMode.headline).toBe(
      KNIT_MESSAGES_JA.ownerPanel.lockedMode.headline,
    );
    expect(merged.ownerPanel.widenWho.public).toBe("誰でも");
    expect(merged.ownerPanel.widenWho.members).toBe(KNIT_MESSAGES_JA.ownerPanel.widenWho.members);
    // The base is not changed
    expect(KNIT_MESSAGES_JA.ownerPanel.readableBy.members).not.toBe("サポーター");
  });

  it("replaces lists and functions as a whole", () => {
    const itemCount = (count: number) => `${count}本`;
    const merged = mergeKnitMessages(
      { collectionPicker: { unsetKeywords: ["なし"], itemCount } },
      KNIT_MESSAGES_JA,
    );
    expect(merged.collectionPicker.unsetKeywords).toEqual(["なし"]);
    expect(merged.collectionPicker.itemCount).toBe(itemCount);
  });

  it("skips false and null layers, so a layer can be written as a condition", () => {
    const isJa = false as boolean;
    const resolved = resolveKnitMessages([
      isJa && KNIT_MESSAGES_JA,
      null,
      { common: { login: "x" } },
    ]);
    expect(resolved.common.login).toBe("x");
    expect(resolved.common.cancel).toBe(DEFAULT_KNIT_MESSAGES.common.cancel);
  });

  it("resolves a single override and no input as before", () => {
    expect(resolveKnitMessages()).toBe(DEFAULT_KNIT_MESSAGES);
    expect(resolveKnitMessages([])).toBe(DEFAULT_KNIT_MESSAGES);
    expect(resolveKnitMessages({ common: { login: "x" } }).common.cancel).toBe(
      DEFAULT_KNIT_MESSAGES.common.cancel,
    );
  });

  it("takes a language pack and a site's wording through KnitProvider", () => {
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
        locale="ja-JP"
        messages={[KNIT_MESSAGES_JA, { postList: { newPost: "日記を書く" } }]}
      >
        <Probe />
      </KnitProvider>,
    );
    expect(screen.getByTestId("new-post").textContent).toBe("日記を書く");
    expect(screen.getByTestId("cancel").textContent).toBe(KNIT_MESSAGES_JA.common.cancel);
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
    const site = { postList: { newPost: "日記を書く" } };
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
    const { rerender } = render(tree([KNIT_MESSAGES_JA, site]));
    rerender(tree([KNIT_MESSAGES_JA, site]));
    expect(seen).toHaveLength(1);

    // A changed layer is picked up
    rerender(tree([KNIT_MESSAGES_JA, { postList: { newPost: "書く" } }]));
    expect(seen).toHaveLength(2);
    expect(seen[1]?.postList.newPost).toBe("書く");
  });
});
