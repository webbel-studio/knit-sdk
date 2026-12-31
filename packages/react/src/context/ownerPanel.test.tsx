import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
// @vitest-environment happy-dom
import type { KnitSiteBootstrapResponse } from "@webbel/knit-core";
import { spaceTypes } from "@webbel/knit-ui-shared/testing";
import { type ReactNode, StrictMode, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitOwnerPanel } from "../components/KnitOwnerPanel";
import { KnitThreadItem } from "../components/KnitThreadSection";
import { useKnitComposer } from "../hooks/useKnitComposer";
import { useKnitModeration } from "../hooks/useKnitModeration";
import { useKnitPosts } from "../hooks/useKnitPosts";
import { OwnerPanel } from "../primitives/OwnerPanel";
import { SiteAdmin } from "../primitives/SiteAdmin";
import {
  KnitProvider,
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

const empty = { items: [], nextCursor: null, hasMore: false };
// Admin lists (reports, pending replies) keep their counts
const emptyCounted = { items: [], total: 0, page: 1, pageSize: 20, hasMore: false };

function mockApi(
  overrides: (url: string, init?: RequestInit) => Response | undefined = () => undefined,
) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    const custom = overrides(url, init);
    if (custom) return custom;
    if (url.includes("/v1/spaces")) return json({ spaces: [SPACE] });
    if (url.includes("/moderation/pending")) return json({ ...emptyCounted, pendingCount: 2 });
    if (url.includes("reports")) return json({ ...emptyCounted, openCount: 3 });
    return json({ collections: [], tags: [] });
  });
}

function Wrapper({ children }: { children: ReactNode }) {
  return (
    <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.com" initialData={OWNER}>
      {children}
    </KnitProvider>
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Owner panel renderer", () => {
  function Page() {
    const [hosts, setHosts] = useState(2);
    const panel = useKnitOwnerPanel();
    return (
      <SiteAdmin.Root>
        <OwnerPanel.Trigger>gear</OwnerPanel.Trigger>
        <button type="button" onClick={() => setHosts((n) => n - 1)}>
          remove
        </button>
        <output data-testid="open">{String(panel.isOpen)}</output>
        {Array.from({ length: hosts }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: only removes from the end
          <KnitOwnerPanel key={i} />
        ))}
      </SiteAdmin.Root>
    );
  }

  it("renders only one dialog when mounted multiple times, hands off to remaining host, and closes when all unmount", async () => {
    mockApi();
    render(
      <StrictMode>
        <Wrapper>
          <Page />
        </Wrapper>
      </StrictMode>,
    );
    fireEvent.click(screen.getByRole("button", { name: "gear" }));
    await waitFor(() => expect(screen.getAllByRole("dialog")).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "remove" }));
    await waitFor(() => expect(screen.getAllByRole("dialog")).toHaveLength(1));
    expect(screen.getByTestId("open").textContent).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "remove" }));
    await waitFor(() => expect(screen.getByTestId("open").textContent).toBe("false"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("does not change the tab when open() receives an unknown value (such as a click event)", () => {
    mockApi();
    const { result } = renderHook(() => useKnitOwnerPanel(), { wrapper: Wrapper });
    act(() => result.current.open({ type: "click" } as never));
    expect(result.current.isOpen).toBe(true);
    expect(result.current.tab).toBe("settings");
  });
});

describe("useKnitSpaces", () => {
  it("retries fetching on the next consumer after a failed fetch", async () => {
    let fail = true;
    mockApi((url) => (url.includes("/v1/spaces") && fail ? json({}, 500) : undefined));
    function Reader() {
      const { spaces } = useKnitSpaces();
      return <output data-testid="spaces">{spaces?.length ?? "none"}</output>;
    }
    function Page() {
      const [mounted, setMounted] = useState(0);
      return (
        <>
          <button type="button" onClick={() => setMounted((n) => n + 1)}>
            remount
          </button>
          <Reader key={mounted} />
        </>
      );
    }
    render(
      <Wrapper>
        <Page />
      </Wrapper>,
    );
    await act(() => new Promise((r) => setTimeout(r, 20)));
    expect(screen.getByTestId("spaces").textContent).toBe("none");
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "remount" }));
    await waitFor(() => expect(screen.getByTestId("spaces").textContent).toBe("1"));
  });
});

describe("useKnitComposer reply policy", () => {
  it("omits replyPolicy when unchanged (server uses default) while displaying space default, and sends it when selected", async () => {
    const bodies: Record<string, unknown>[] = [];
    mockApi((url, init) => {
      if (init?.method !== "POST" || !url.includes("/v1/posts")) return undefined;
      bodies.push(JSON.parse(String(init.body)));
      return json({ post: { id: "p_1" } }, 201);
    });
    const { result } = renderHook(() => useKnitComposer({ space: "default" }), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(result.current.replyPolicy).toBe("approval"));
    act(() => result.current.setBody("one"));
    await act(async () => {
      await result.current.submit();
    });
    act(() => {
      result.current.setBody("two");
      result.current.setReplyPolicy("closed");
    });
    await act(async () => {
      await result.current.submit();
    });
    expect(bodies[0]).not.toHaveProperty("replyPolicy");
    expect(bodies[1]).toMatchObject({ replyPolicy: "closed" });
    expect(result.current.replyPolicy).toBe("approval");
  });
});

describe("useKnitModeration counts and approval error", () => {
  it("fetches both counts on mount and keeps approval errors visible after refetching the list", async () => {
    mockApi((url) =>
      url.includes("/approve") ? json({ code: "REPLY_CHANGED", message: "x" }, 409) : undefined,
    );
    const { result } = renderHook(() => useKnitModeration({ initialTab: "pending" }), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(result.current.openCount).toBe(3));
    expect(result.current.pendingCount).toBe(2);
    await act(async () => {
      await result.current.approveReply({
        id: "r_1",
        updatedAt: new Date().toISOString(),
      } as never);
    });
    expect(result.current.error).toBeTruthy();
  });

  it("refetches SiteAdmin counts after a moderation action", async () => {
    let pendingCount = 2;
    mockApi((url, init) => {
      if (init?.method === "DELETE") {
        pendingCount = 1;
        return json({ ok: true, id: "r_1", mode: "hard" });
      }
      return url.includes("/moderation/pending")
        ? json({ ...emptyCounted, pendingCount })
        : undefined;
    });
    function Counts() {
      const moderation = useKnitModeration({ initialTab: "pending" });
      return (
        <>
          <OwnerPanel.Trigger>
            {(s) => <span data-testid="count">{s.pendingCount}</span>}
          </OwnerPanel.Trigger>
          <button type="button" onClick={() => void moderation.rejectReply({ id: "r_1" } as never)}>
            reject
          </button>
        </>
      );
    }
    render(
      <Wrapper>
        <SiteAdmin.Root>
          <Counts />
        </SiteAdmin.Root>
      </Wrapper>,
    );
    await waitFor(() => expect(screen.getByTestId("count").textContent).toBe("2"));
    fireEvent.click(screen.getByRole("button", { name: "reject" }));
    await waitFor(() => expect(screen.getByTestId("count").textContent).toBe("1"));
  });
});

describe("Moderation notifications and pending reply display", () => {
  it("refetches the list without showing a loading state when notified", async () => {
    let items: unknown[] = [{ id: "p_1" }];
    mockApi((url) => (url.includes("/v1/posts") ? json({ ...empty, items }) : undefined));
    const { result } = renderHook(
      () => ({ list: useKnitPosts({ space: "default" }), signal: useKnitModerationSignal() }),
      { wrapper: Wrapper },
    );
    await waitFor(() => expect(result.current.list.posts).toHaveLength(1));
    items = [{ id: "p_1" }, { id: "p_2" }];
    act(() => {
      result.current.signal.notify();
    });
    expect(result.current.list.isLoading).toBe(false);
    await waitFor(() => expect(result.current.list.posts).toHaveLength(2));
  });

  it("displays a redacted pending reply as awaiting approval rather than deleted", () => {
    const hidden = { id: "r_1", isDeleted: true, status: "pending" };
    render(
      <Wrapper>
        <KnitThreadItem
          {...({ post: hidden, depth: 0, canReply: false } as unknown as Parameters<
            typeof KnitThreadItem
          >[0])}
        />
      </Wrapper>,
    );
    expect(screen.getByText("[Comment awaiting approval]")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
