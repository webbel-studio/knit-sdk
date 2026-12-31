import { cleanup, renderHook, waitFor } from "@solidjs/testing-library";
// @vitest-environment happy-dom
import type { KnitSiteBootstrapResponse } from "@webbel/knit-core";
import { type JSX, createSignal } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import { useKnitNotifications } from "./useKnitNotifications";
import { useKnitPosts } from "./useKnitPosts";
import { useKnitThread } from "./useKnitThread";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const SIGNED_IN: KnitSiteBootstrapResponse = {
  site: { id: "site_1", name: "Test Site", iconUrl: null },
  session: {
    user: {
      id: "u_member",
      name: "Member",
      email: "m@example.com",
      handle: "member",
      image: null,
      bio: "",
      websiteUrl: null,
      isDeleted: false,
      role: "member",
      canManageSite: false,
      capabilities: [],
      isBlocked: false,
      termsAcceptedAt: "2026-01-01T00:00:00.000Z",
    },
    role: "member",
  },
};

function wrapper(props: { children?: JSX.Element }) {
  return (
    <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.com" initialData={SIGNED_IN}>
      {props.children}
    </KnitProvider>
  );
}

function json(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

describe("hook options as accessors", () => {
  it("useKnitPosts refetches the list when the space in the accessor changes", async () => {
    const spaces: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/v1/posts")) {
        spaces.push(url.searchParams.get("space") ?? "");
        return json({ items: [], nextCursor: null, hasMore: false });
      }
      return json({ collections: [], tags: [] });
    });
    const [space, setSpace] = createSignal("blog");
    const { result } = renderHook(() => useKnitPosts(() => ({ space: space() })), { wrapper });
    await waitFor(() => expect(spaces).toEqual(["blog"]));
    expect(result.space).toBe("blog");

    setSpace("news");
    await waitFor(() => expect(spaces).toEqual(["blog", "news"]));
    expect(result.space).toBe("news");
  });

  it("useKnitThread reloads the replies when the post in the accessor changes", async () => {
    const roots: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = new URL(String(input));
      const rootId = url.searchParams.get("rootId");
      if (rootId) roots.push(rootId);
      return json({ items: [], nextCursor: null, hasMore: false });
    });
    const [id, setId] = createSignal("post_1");
    renderHook(
      () =>
        useKnitThread(() => ({
          post: { id: id(), space: "notes", replyPolicy: "open", replyCount: 0 },
        })),
      { wrapper },
    );
    await waitFor(() => expect(roots).toHaveLength(1));
    setId("post_2");
    await waitFor(() => expect(roots).toHaveLength(2));
    expect(roots).toEqual(["post_1", "post_2"]);
  });
});

describe("cleanup", () => {
  it("useKnitNotifications stops polling the unread count once its owner is disposed", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    let unreadCalls = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (String(input).includes("/unread-count")) unreadCalls++;
      return json({ items: [], nextCursor: null, unreadCount: 0 });
    });
    const { cleanup: disposeHook } = renderHook(
      () => useKnitNotifications({ pollIntervalMs: 1000, loadList: false }),
      { wrapper },
    );
    await waitFor(() => expect(unreadCalls).toBe(1));
    vi.advanceTimersByTime(1000);
    await waitFor(() => expect(unreadCalls).toBe(2));
    disposeHook();
    vi.advanceTimersByTime(5000);
    await new Promise((r) => setTimeout(r, 20));
    expect(unreadCalls).toBe(2);
  });
});
