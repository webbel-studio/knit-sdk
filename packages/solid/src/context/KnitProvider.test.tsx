import { cleanup, render, waitFor } from "@solidjs/testing-library";
import { KnitClient, type KnitSiteBootstrapResponse } from "@webbel/knit-core";
import { createSignal } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider, useKnitSession, useKnitSite, useKnitState } from "./KnitProvider";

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

    render(() => (
      <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.com" client={client}>
        <div />
      </KnitProvider>
    ));

    await waitFor(() => expect(fetchImpl).toHaveBeenCalled());
    expect(String(fetchImpl.mock.calls[0]?.[0])).toBe("/api/knit-demo/v1/site");
    expect(globalFetch).not.toHaveBeenCalled();
  });

  it("keeps using the first client after the prop changes to a different client", async () => {
    const firstFetch = vi.fn<typeof fetch>().mockImplementation(async () => siteResponse());
    const secondFetch = vi.fn<typeof fetch>().mockImplementation(async () => siteResponse());
    const first = new KnitClient({ bffBasePath: "/api/first", fetchImpl: firstFetch });
    const second = new KnitClient({ bffBasePath: "/api/second", fetchImpl: secondFetch });
    const [client, setClient] = createSignal(first);

    render(() => (
      <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.com" client={client()}>
        <div />
      </KnitProvider>
    ));
    await waitFor(() => expect(firstFetch).toHaveBeenCalled());

    setClient(second);

    expect(secondFetch).not.toHaveBeenCalled();
  });
});

describe("KnitProvider theme prop", () => {
  function setup(theme?: () => "light" | "dark" | "auto" | undefined) {
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async () => siteResponse());
    const client = new KnitClient({ bffBasePath: "/api/knit-demo", fetchImpl });
    return render(() => (
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.com"
        client={client}
        theme={theme?.()}
      >
        <div data-testid="child" />
      </KnitProvider>
    ));
  }

  it("sets no attribute by default so the page and system setting decide", () => {
    const { getByTestId } = setup();
    expect(getByTestId("child").parentElement?.hasAttribute("data-knit-theme")).toBe(false);
  });

  it("pins the subtree to light or dark", () => {
    const light = setup(() => "light");
    expect(light.getByTestId("child").parentElement?.getAttribute("data-knit-theme")).toBe("light");
    cleanup();
    const dark = setup(() => "dark");
    expect(dark.getByTestId("child").parentElement?.getAttribute("data-knit-theme")).toBe("dark");
  });

  it("does not remount children when the theme changes", () => {
    const [theme, setTheme] = createSignal<"light" | "dark" | "auto">("auto");
    const { getByTestId } = setup(theme);
    const before = getByTestId("child");
    setTheme("light");
    expect(getByTestId("child")).toBe(before);
    expect(before.parentElement?.getAttribute("data-knit-theme")).toBe("light");
    setTheme("auto");
    expect(before.parentElement?.hasAttribute("data-knit-theme")).toBe(false);
  });
});

describe("KnitProvider initialData", () => {
  const bootstrap: KnitSiteBootstrapResponse = {
    site: { id: "site_test", name: "Test Site", iconUrl: null },
    session: { user: null, role: "guest" },
  };

  it("seeds the state before the first render and does not fetch", () => {
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async () => siteResponse());
    const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
    function Probe() {
      const site = useKnitSite();
      return <output data-testid="site">{site()?.name}</output>;
    }
    const { getByTestId } = render(() => (
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.com"
        client={client}
        initialData={bootstrap}
      >
        <Probe />
      </KnitProvider>
    ));
    expect(getByTestId("site").textContent).toBe("Test Site");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("fetches the site on mount when there is no initialData, and the state view updates", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async () => siteResponse());
    const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
    function Probe() {
      const state = useKnitState();
      const session = useKnitSession();
      return (
        <output data-testid="out">
          {state.site?.name ?? "none"}:{String(session.isAuthenticated)}
        </output>
      );
    }
    const { getByTestId } = render(() => (
      <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.com" client={client}>
        <Probe />
      </KnitProvider>
    ));
    await waitFor(() => expect(getByTestId("out").textContent).toBe("Test Site:false"));
  });
});

describe("onAuthChange", () => {
  it("calls the latest onAuthChange after logout", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async () => siteResponse());
    const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
    const first = vi.fn();
    const second = vi.fn();
    const [handler, setHandler] = createSignal(first);
    let logout: (() => Promise<void>) | undefined;
    const { useKnitAuth } = await import("./KnitProvider");
    function Probe() {
      logout = useKnitAuth().logout;
      return null;
    }
    render(() => (
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.com"
        client={client}
        onAuthChange={handler()}
      >
        <Probe />
      </KnitProvider>
    ));
    setHandler(() => second);
    await logout?.();
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});
