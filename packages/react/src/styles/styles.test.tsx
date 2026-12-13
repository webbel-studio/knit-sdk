import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { KnitDefaultStyles } from "../components/KnitDefaultStyles";
import { KnitProvider } from "../context/KnitProvider";
import { KNIT_DEFAULT_STYLES } from "./knitCssText";

const __dirname = dirname(fileURLToPath(import.meta.url));

describe("Knit default styles", () => {
  it("keeps knitCssText.ts strictly in sync with knit.css", () => {
    const cssPath = resolve(__dirname, "./knit.css");
    const rawCss = readFileSync(cssPath, "utf8");
    expect(KNIT_DEFAULT_STYLES).toBe(rawCss);
    expect(rawCss.trimStart().startsWith("@layer knit")).toBe(true);
  });

  it("renders a single deduplicated <style> tag during SSR", () => {
    const html = renderToString(
      <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.com" initialData={null}>
        <KnitDefaultStyles />
        <KnitDefaultStyles />
      </KnitProvider>,
    );
    const matches = html.match(/data-href="knit-default-styles"/g) ?? [];
    expect(matches.length).toBe(1);
    expect(html).toContain('data-precedence="knit-default"');
    expect(html).toContain("@layer knit");
  });

  it("omits <style> when injectStyles is false", () => {
    const html = renderToString(
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.com"
        initialData={null}
        injectStyles={false}
      >
        <KnitDefaultStyles />
      </KnitProvider>,
    );
    expect(html).not.toContain("knit-default-styles");
    expect(html).not.toContain("@layer knit");
  });

  it("forwards styleNonce to <style nonce=...> and deduplicates across multiple components", () => {
    const html = renderToString(
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.com"
        initialData={null}
        styleNonce="nonce-abc-123"
      >
        <KnitDefaultStyles />
        <KnitDefaultStyles />
      </KnitProvider>,
    );
    const nonceMatches = html.match(/nonce="nonce-abc-123"/g) ?? [];
    expect(nonceMatches.length).toBe(1);
    expect(html).toContain("@layer knit");
  });

  it("falls back safely when rendered outside KnitProvider", () => {
    const html = renderToString(<KnitDefaultStyles />);
    expect(html).toContain('data-href="knit-default-styles"');
  });
});
