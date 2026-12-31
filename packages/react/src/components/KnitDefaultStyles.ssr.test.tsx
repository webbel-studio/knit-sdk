import { KnitClient } from "@webbel/knit-core";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import { KnitDefaultStyles } from "./KnitDefaultStyles";

const client = new KnitClient({
  apiUrl: "https://api.example.test",
  publishableKey: "pk_test",
  fetchImpl: (() => new Promise<Response>(() => {})) as typeof fetch,
});

describe("Knit default styles (SSR)", () => {
  it("renders a single deduplicated <style> tag during SSR", () => {
    const html = renderToString(
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.test"
        client={client}
        initialData={{
          site: { id: "site_test", name: "Test Site", iconUrl: null, ngWords: [] },
          session: { user: null, role: "guest" },
        }}
      >
        <KnitDefaultStyles />
        <KnitDefaultStyles />
      </KnitProvider>,
    );
    const matches = html.match(/data-href="knit-default-styles"/g) ?? [];
    expect(matches.length).toBe(1);
    expect(html).toContain('data-precedence="knit-default"');
    expect(html).toContain(":where(:root)");
    expect(html).not.toContain("@layer");
  });

  it("omits <style> when injectStyles is false", () => {
    const html = renderToString(
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.test"
        client={client}
        initialData={{
          site: { id: "site_test", name: "Test Site", iconUrl: null, ngWords: [] },
          session: { user: null, role: "guest" },
        }}
        injectStyles={false}
      >
        <KnitDefaultStyles />
      </KnitProvider>,
    );
    expect(html).not.toContain("knit-default-styles");
    expect(html).not.toContain(":where(:root)");
  });

  it("forwards styleNonce to <style nonce=...> and deduplicates across multiple components", () => {
    const html = renderToString(
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.test"
        client={client}
        initialData={{
          site: { id: "site_test", name: "Test Site", iconUrl: null, ngWords: [] },
          session: { user: null, role: "guest" },
        }}
        styleNonce="nonce-abc-123"
      >
        <KnitDefaultStyles />
        <KnitDefaultStyles />
      </KnitProvider>,
    );
    const nonceMatches = html.match(/nonce="nonce-abc-123"/g) ?? [];
    expect(nonceMatches.length).toBe(1);
    expect(html).toContain(":where(:root)");
    expect(html).not.toContain("@layer");
  });

  it("falls back safely when rendered outside KnitProvider", () => {
    const html = renderToString(<KnitDefaultStyles />);
    expect(html).toContain('data-href="knit-default-styles"');
  });
});
