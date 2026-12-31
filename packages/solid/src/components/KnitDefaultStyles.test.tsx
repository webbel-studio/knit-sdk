import { cleanup, render } from "@solidjs/testing-library";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import { KnitDefaultStyles } from "./KnitDefaultStyles";

const bootstrap = {
  site: { id: "s", name: "S", iconUrl: null },
  session: { user: null, role: "guest" as const },
};

function styles() {
  return document.head.querySelectorAll("style[data-knit-styles]");
}

beforeEach(() => {
  for (const node of styles()) node.remove();
});

afterEach(() => {
  cleanup();
  for (const node of styles()) node.remove();
});

function renderStyles(props: { injectStyles?: boolean; styleNonce?: string } = {}) {
  return render(() => (
    <KnitProvider
      publishableKey="pk_test"
      apiUrl="https://api.example.com"
      tokenStorage={null}
      initialData={bootstrap}
      {...props}
    >
      <KnitDefaultStyles />
      <KnitDefaultStyles />
    </KnitProvider>
  ));
}

describe("KnitDefaultStyles (client)", () => {
  it("injects one <style data-knit-styles> before the site's stylesheets even when rendered twice", () => {
    const siteStyle = document.createElement("style");
    siteStyle.id = "site";
    document.head.appendChild(siteStyle);
    try {
      renderStyles();
      expect(styles()).toHaveLength(1);
      expect(document.head.firstElementChild?.hasAttribute("data-knit-styles")).toBe(true);
      expect(styles()[0]?.textContent).toContain(".knit-");
      expect(styles()[0]?.hasAttribute("nonce")).toBe(false);
    } finally {
      siteStyle.remove();
    }
  });

  it("adds the nonce when styleNonce is set", () => {
    renderStyles({ styleNonce: "abc123" });
    expect(styles()).toHaveLength(1);
    expect(styles()[0]?.getAttribute("nonce")).toBe("abc123");
  });

  it("injects nothing when injectStyles is false", () => {
    renderStyles({ injectStyles: false });
    expect(styles()).toHaveLength(0);
  });

  it("does not inject again when a style already exists (server-rendered or manual import)", () => {
    const existing = document.createElement("style");
    existing.setAttribute("data-knit-styles", "");
    document.head.appendChild(existing);
    renderStyles();
    expect(styles()).toHaveLength(1);
  });

  it("works outside a Provider", () => {
    render(() => <KnitDefaultStyles />);
    expect(styles()).toHaveLength(1);
  });
});
