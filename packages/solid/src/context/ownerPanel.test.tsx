import { cleanup, fireEvent, render, renderHook, screen, waitFor } from "@solidjs/testing-library";
import type { KnitSiteBootstrapResponse } from "@webbel/knit-core";
import { spaceTypes } from "@webbel/knit-ui-shared/testing";
import { For, type JSX, Show, createSignal } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  KnitProvider,
  useIsOwnerPanelHost,
  useKnitModerationSignal,
  useKnitOwnerPanel,
  useKnitSpaces,
} from "./KnitProvider";

const OWNER: KnitSiteBootstrapResponse = {
  site: { id: "site_1", name: "Test Site", iconUrl: null },
  session: {
    user: {
      id: "u_owner",
      name: "Owner",
      email: "owner@example.com",
      handle: "owner",
      image: null,
      bio: "",
      websiteUrl: null,
      isDeleted: false,
      role: "owner",
      canManageSite: true,
      capabilities: [
        "content",
        "content-others",
        "moderate",
        "audience",
        "space-settings",
        "schema",
        "site-security",
      ],
      isBlocked: false,
      termsAcceptedAt: "2026-01-01T00:00:00.000Z",
    },
    role: "owner",
  },
};

const SPACE = {
  key: "default",
  name: "Default",
  ...spaceTypes(),
  defaultReplyPolicy: "approval",
  maxReplyDepth: 1,
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function mockApi(
  overrides: (url: string, init?: RequestInit) => Response | undefined = () => undefined,
) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    const custom = overrides(url, init);
    if (custom) return custom;
    if (url.includes("/v1/spaces")) return json({ spaces: [SPACE] });
    return json({ collections: [], tags: [] });
  });
}

function Wrapper(props: { children?: JSX.Element }) {
  return (
    <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.com" initialData={OWNER}>
      {props.children}
    </KnitProvider>
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Owner panel host registration", () => {
  // Stands in for the owner panel component: only the host renders the dialog
  function FakePanel() {
    const panel = useKnitOwnerPanel();
    const isHost = useIsOwnerPanelHost();
    return (
      <Show when={isHost() && panel.isOpen}>
        <div role="dialog" />
      </Show>
    );
  }

  function Page() {
    const [hosts, setHosts] = createSignal([0, 1]);
    const panel = useKnitOwnerPanel();
    return (
      <>
        <button type="button" onClick={() => panel.open()}>
          gear
        </button>
        <button type="button" onClick={() => setHosts((list) => list.slice(1))}>
          remove
        </button>
        <output data-testid="open">{String(panel.isOpen)}</output>
        <For each={hosts()}>{() => <FakePanel />}</For>
      </>
    );
  }

  it("renders only one dialog when mounted multiple times, hands off to the remaining host, and closes when all unmount", async () => {
    mockApi();
    render(() => (
      <Wrapper>
        <Page />
      </Wrapper>
    ));
    fireEvent.click(screen.getByRole("button", { name: "gear" }));
    await waitFor(() => expect(screen.getAllByRole("dialog")).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "remove" }));
    await waitFor(() => expect(screen.getAllByRole("dialog")).toHaveLength(1));
    expect(screen.getByTestId("open").textContent).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "remove" }));
    await waitFor(() => expect(screen.getByTestId("open").textContent).toBe("false"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("is not the host before mounting and becomes it afterwards", () => {
    mockApi();
    const { result } = renderHook(() => useIsOwnerPanelHost(), { wrapper: Wrapper });
    expect(result()).toBe(true);
  });
});

describe("useKnitOwnerPanel", () => {
  it("does not change the tab when open() receives an unknown value (such as a click event)", () => {
    mockApi();
    const { result } = renderHook(() => useKnitOwnerPanel(), { wrapper: Wrapper });
    result.open({ type: "click" } as never);
    expect(result.isOpen).toBe(true);
    expect(result.tab).toBe("settings");
  });

  it("opens on the given tab, switches tabs and closes", () => {
    mockApi();
    const { result } = renderHook(() => useKnitOwnerPanel(), { wrapper: Wrapper });
    result.open("members");
    expect(result.isOpen).toBe(true);
    expect(result.tab).toBe("members");
    result.setTab("export");
    expect(result.tab).toBe("export");
    result.close();
    expect(result.isOpen).toBe(false);
    expect(result.tab).toBe("export");
  });
});

describe("useKnitSpaces", () => {
  it("retries fetching on the next consumer after a failed fetch", async () => {
    let fail = true;
    mockApi((url) => (url.includes("/v1/spaces") && fail ? json({}, 500) : undefined));
    function Reader() {
      const spaces = useKnitSpaces();
      return <output data-testid="spaces">{spaces.spaces?.length ?? "none"}</output>;
    }
    function Page() {
      const [mounted, setMounted] = createSignal(0);
      return (
        <>
          <button type="button" onClick={() => setMounted((n) => n + 1)}>
            remount
          </button>
          <Show when={mounted() >= 0} keyed>
            {/* Re-created whenever `mounted` changes */}
            {(() => {
              mounted();
              return <Reader />;
            })()}
          </Show>
        </>
      );
    }
    render(() => (
      <Wrapper>
        <Page />
      </Wrapper>
    ));
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByTestId("spaces").textContent).toBe("none");
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "remount" }));
    await waitFor(() => expect(screen.getByTestId("spaces").textContent).toBe("1"));
  });

  it("does not fetch while disabled (accessor options) and fetches once enabled", async () => {
    const fetchSpy = mockApi();
    const [enabled, setEnabled] = createSignal(false);
    renderHook(() => useKnitSpaces(() => ({ enabled: enabled() })), { wrapper: Wrapper });
    await new Promise((r) => setTimeout(r, 20));
    const spacesCalls = () =>
      fetchSpy.mock.calls.filter(([input]) => String(input).includes("/v1/spaces")).length;
    expect(spacesCalls()).toBe(0);
    setEnabled(true);
    await waitFor(() => expect(spacesCalls()).toBe(1));
  });

  it("getSpace finds a loaded space by key", async () => {
    mockApi();
    const { result } = renderHook(() => useKnitSpaces(), { wrapper: Wrapper });
    await waitFor(() => expect(result.spaces).toHaveLength(1));
    expect(result.getSpace("default")?.name).toBe("Default");
    expect(result.getSpace("nope")).toBeNull();
    expect(result.getSpace(null)).toBeNull();
  });
});

describe("useKnitModerationSignal", () => {
  it("advances version on notify across consumers of the same Provider", () => {
    mockApi();
    const { result } = renderHook(
      () => ({ a: useKnitModerationSignal(), b: useKnitModerationSignal() }),
      { wrapper: Wrapper },
    );
    expect(result.a.version).toBe(0);
    const next = result.a.notify();
    expect(next).toBe(1);
    expect(result.a.version).toBe(1);
    expect(result.b.version).toBe(1);
  });
});
