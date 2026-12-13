import { cleanup, render, waitFor } from "@testing-library/react";
// @vitest-environment happy-dom
import { KnitClient } from "@webbel/knit-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "./KnitProvider";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function siteResponse(): Response {
  return new Response(
    JSON.stringify({
      site: {
        id: "site_test",
        name: "Test Site",
        iconUrl: null,
        branding: { required: true },
      },
      session: { user: null, role: null },
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

describe("KnitProvider client prop", () => {
  it("sends requests through the injected client instead of creating its own", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async () => siteResponse());
    const globalFetch = vi.spyOn(globalThis, "fetch");
    const client = new KnitClient({ bffBasePath: "/api/knit-demo", fetchImpl });

    render(
      <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.com" client={client}>
        <div />
      </KnitProvider>,
    );

    await waitFor(() => expect(fetchImpl).toHaveBeenCalled());
    expect(String(fetchImpl.mock.calls[0]?.[0])).toBe("/api/knit-demo/v1/site");
    expect(globalFetch).not.toHaveBeenCalled();
  });

  it("keeps using the first client after a rerender with a different client", async () => {
    const firstFetch = vi.fn<typeof fetch>().mockImplementation(async () => siteResponse());
    const secondFetch = vi.fn<typeof fetch>().mockImplementation(async () => siteResponse());
    const first = new KnitClient({ bffBasePath: "/api/first", fetchImpl: firstFetch });
    const second = new KnitClient({ bffBasePath: "/api/second", fetchImpl: secondFetch });

    const { rerender } = render(
      <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.com" client={first}>
        <div />
      </KnitProvider>,
    );
    await waitFor(() => expect(firstFetch).toHaveBeenCalled());

    rerender(
      <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.com" client={second}>
        <div />
      </KnitProvider>,
    );

    expect(secondFetch).not.toHaveBeenCalled();
  });
});
