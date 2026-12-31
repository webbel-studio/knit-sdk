import { cleanup, render } from "@solidjs/testing-library";
import type { KnitSiteBootstrapResponse } from "@webbel/knit-core";
import { KNIT_EDITOR_MESSAGES_HU } from "@webbel/knit-editor/locales/hu";
import { afterEach, describe, expect, it } from "vitest";
import { KnitProvider, useKnitMessages } from "../context/KnitProvider";
import { KNIT_MESSAGES_HU } from "./hu";

afterEach(cleanup);

const bootstrap: KnitSiteBootstrapResponse = {
  site: { id: "site_test", name: "Test Site", iconUrl: null, ngWords: [] },
  session: { user: null, role: "guest" },
} as unknown as KnitSiteBootstrapResponse;

describe("@webbel/knit-solid/locales/hu", () => {
  it("uses the editor's own Hungarian pack", () => {
    expect(KNIT_MESSAGES_HU.editor).toBe(KNIT_EDITOR_MESSAGES_HU);
  });

  it("renders Hungarian and lets a later layer win", () => {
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
        locale="hu-HU"
        messages={[KNIT_MESSAGES_HU, { postList: { newPost: "Naplót írok" } }]}
      >
        <Probe />
      </KnitProvider>
    ));
    expect(getByTestId("new-post").textContent).toBe("Naplót írok");
    expect(getByTestId("cancel").textContent).toBe(KNIT_MESSAGES_HU.common.cancel);
    expect(getByTestId("bold").textContent).toBe(KNIT_MESSAGES_HU.editor.toolbar.bold);
  });
});
