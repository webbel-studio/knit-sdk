import { cleanup, render } from "@solidjs/testing-library";
import type { KnitSiteBootstrapResponse } from "@webbel/knit-core";
import { KNIT_EDITOR_MESSAGES_JA } from "@webbel/knit-editor/locales/ja";
import { afterEach, describe, expect, it } from "vitest";
import { KnitProvider, useKnitMessages } from "../context/KnitProvider";
import { KNIT_MESSAGES_JA } from "./ja";

afterEach(cleanup);

const bootstrap: KnitSiteBootstrapResponse = {
  site: { id: "site_test", name: "Test Site", iconUrl: null, ngWords: [] },
  session: { user: null, role: "guest" },
} as unknown as KnitSiteBootstrapResponse;

describe("@webbel/knit-solid/locales/ja", () => {
  it("uses the editor's own Japanese pack", () => {
    expect(KNIT_MESSAGES_JA.editor).toBe(KNIT_EDITOR_MESSAGES_JA);
  });

  it("renders Japanese and lets a later layer win", () => {
    function Probe() {
      const m = useKnitMessages();
      return (
        <div>
          <span data-testid="new-post">{m.postList.newPost}</span>
          <span data-testid="cancel">{m.common.cancel}</span>
          <span data-testid="bold">{m.editor.toolbar.bold}</span>
        </div>
      );
    }
    const { getByTestId } = render(() => (
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.com"
        initialData={bootstrap}
        locale="ja-JP"
        messages={[KNIT_MESSAGES_JA, { postList: { newPost: "日記を書く" } }]}
      >
        <Probe />
      </KnitProvider>
    ));
    expect(getByTestId("new-post").textContent).toBe("日記を書く");
    expect(getByTestId("cancel").textContent).toBe(KNIT_MESSAGES_JA.common.cancel);
    expect(getByTestId("bold").textContent).toBe(KNIT_MESSAGES_JA.editor.toolbar.bold);
  });
});
