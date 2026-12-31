// @vitest-environment happy-dom
import { cleanup, render } from "@testing-library/react";
import { KnitClient } from "@webbel/knit-core";
import { afterEach, expect, it } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import { KnitDefaultStyles } from "./KnitDefaultStyles";

afterEach(() => {
  cleanup();
  document.head.innerHTML = "";
});

// The provider fetches the site on mount. Never answered, so the test does not reach the network.
const client = new KnitClient({
  apiUrl: "https://api.example.test",
  publishableKey: "pk_test",
  fetchImpl: (() => new Promise<Response>(() => {})) as typeof fetch,
});

it("injects the nonce <style> once, before the site's stylesheets", () => {
  document.head.innerHTML = "<style id='site'></style>";
  render(
    <KnitProvider
      publishableKey="pk_test"
      apiUrl="https://api.example.test"
      client={client}
      // initialData=null would make the provider fetch /v1/site for real; pass a bootstrap instead
      initialData={{
        site: { id: "site_test", name: "Test Site", iconUrl: null, ngWords: [] },
        session: { user: null, role: "guest" },
      }}
      styleNonce="n"
    >
      <KnitDefaultStyles />
      <KnitDefaultStyles />
    </KnitProvider>,
  );
  expect(document.head.querySelectorAll("style[data-knit-styles]")).toHaveLength(1);
  expect(document.head.firstElementChild?.hasAttribute("data-knit-styles")).toBe(true);
});
