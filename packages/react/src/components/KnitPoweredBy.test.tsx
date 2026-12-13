import { cleanup, render, screen } from "@testing-library/react";
// @vitest-environment happy-dom
import type { KnitSiteConfig } from "@webbel/knit-core";
import { afterEach, describe, expect, it } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import { KnitPoweredBy } from "./KnitPoweredBy";

afterEach(() => {
  cleanup();
});

const baseSite: KnitSiteConfig = {
  id: "site_test",
  name: "Test Site",
  iconUrl: null,
};

function renderWithSite(site: KnitSiteConfig) {
  return render(
    <KnitProvider
      publishableKey="pk_test"
      apiUrl="https://api.example.com"
      initialData={{ site, session: { user: null, role: "guest" } }}
    >
      <KnitPoweredBy />
    </KnitProvider>,
  );
}

describe("KnitPoweredBy", () => {
  it("shows the credit when branding is required", () => {
    renderWithSite({ ...baseSite, branding: { required: true } });
    expect(screen.queryByText("Powered by Knit")).not.toBeNull();
  });

  it("shows the credit when the server does not send branding (old / self-hosted servers)", () => {
    renderWithSite(baseSite);
    expect(screen.queryByText("Powered by Knit")).not.toBeNull();
  });

  it("hides the credit only when branding.required is false", () => {
    renderWithSite({ ...baseSite, branding: { required: false } });
    expect(screen.queryByText("Powered by Knit")).toBeNull();
  });
});
