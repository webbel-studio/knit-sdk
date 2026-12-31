import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
// @vitest-environment happy-dom
import { type KnitActivePost, KnitClient } from "@webbel/knit-core";
import { Show } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider, useKnitAuth, useKnitSession } from "../context/KnitProvider";
import { useKnitPosts } from "./useKnitPosts";

afterEach(cleanup);

const base = {
  id: "pst_1",
  siteId: "s",
  space: "default",
  parentId: null,
  rootId: null,
  authorId: "u1",
  author: {
    id: "u1",
    name: "O",
    handle: null,
    image: null,
    bio: "",
    websiteUrl: null,
    isDeleted: false,
  },
  title: "Hello",
  slug: "hello",
  body: "b",
  collection: "default",
  tags: [],
  attachments: [],
  status: "published",
  replyPolicy: "open",
  isDeleted: false,
  deletedBy: null,
  publishedAt: "2026-12-01T00:00:00.000Z",
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
};

describe("useKnitPosts and admin labels", () => {
  it("refetches an SSR list (fetched signed out) when an admin is already signed in, so existing labels show", async () => {
    const json = (body: unknown) =>
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const path = new URL(String(input), "http://x").pathname.replace("/api/knit", "");
      if (path === "/v1/site") {
        return json({
          site: { id: "s", name: "S", iconUrl: null },
          session: {
            user: { id: "admin", name: "Admin", role: "owner", canManageSite: true },
            role: "owner",
          },
        });
      }
      if (path === "/v1/posts") {
        return json({
          items: [{ ...base, adminLabels: ["open"] }],
          nextCursor: null,
          hasMore: false,
        });
      }
      if (path === "/v1/collections") return json({ collections: [], tags: [] });
      return json({ ok: true });
    });
    const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
    function List() {
      const list = useKnitPosts({
        space: "default",
        initialPosts: {
          items: [base as unknown as KnitActivePost],
          nextCursor: null,
          hasMore: false,
        },
        initialCollections: { collections: [], tags: [] },
      });
      return <p data-testid="labels">{list.posts[0]?.adminLabels?.join(",") ?? "none"}</p>;
    }
    // Simulate navigating to a page with an SSR list after the layout Provider is already signed in
    function AfterSession() {
      const session = useKnitSession();
      return (
        <Show when={session.user}>
          <List />
        </Show>
      );
    }
    render(() => (
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
        <AfterSession />
      </KnitProvider>
    ));
    await waitFor(() => expect(screen.getByTestId("labels").textContent).toBe("open"));
  });

  it("sends one refetch when a guest with a tag filter signs in as an admin, and it does not reuse the old filter", async () => {
    let admin = false;
    const requestedTags: (string | null)[] = [];
    const json = (body: unknown) =>
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = new URL(String(input), "http://x");
      const path = url.pathname.replace("/api/knit", "");
      if (path === "/v1/site") {
        return json({
          site: { id: "s", name: "S", iconUrl: null },
          session: admin
            ? {
                user: { id: "admin", name: "Admin", role: "owner", canManageSite: true },
                role: "owner",
              }
            : { user: null, role: "guest" },
        });
      }
      if (path === "/v1/posts") {
        const tag = url.searchParams.get("tag");
        if (admin) requestedTags.push(tag);
        // Empty when filtered by tag; 1 item when unfiltered
        const items = tag ? [] : [{ ...base, adminLabels: ["open"] }];
        return json({ items, nextCursor: null, hasMore: false });
      }
      if (path === "/v1/collections") return json({ collections: [], tags: [] });
      return json({ ok: true });
    });
    const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
    function List() {
      const list = useKnitPosts({ space: "default" });
      const { refresh } = useKnitAuth();
      return (
        <div>
          <p data-testid="posts">{list.posts.map((p) => p.title).join(",") || "none"}</p>
          <p data-testid="tag">{list.selectedTag ?? "no-tag"}</p>
          <button type="button" onClick={() => list.selectTag("old")}>
            pick
          </button>
          <button
            type="button"
            onClick={() => {
              admin = true;
              void refresh();
            }}
          >
            login-admin
          </button>
        </div>
      );
    }
    render(() => (
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
        <List />
      </KnitProvider>
    ));
    await waitFor(() => expect(screen.getByTestId("posts").textContent).toBe("Hello"));
    fireEvent.click(screen.getByRole("button", { name: "pick" }));
    await waitFor(() => expect(screen.getByTestId("tag").textContent).toBe("old"));
    fireEvent.click(screen.getByRole("button", { name: "login-admin" }));
    await waitFor(() => expect(screen.getByTestId("tag").textContent).toBe("no-tag"));
    await waitFor(() => expect(screen.getByTestId("posts").textContent).toBe("Hello"));
    await new Promise((r) => setTimeout(r, 50));
    // Only one refetch is sent, and it does not carry over the previous tag filter
    expect(requestedTags).toEqual([null]);
  });

  it("drops the labels from the list at once when the same user is demoted, before the refetch comes back", async () => {
    let canManage = true;
    const json = (body: unknown) =>
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const path = new URL(String(input), "http://x").pathname.replace("/api/knit", "");
      if (path === "/v1/site") {
        return json({
          site: { id: "s", name: "S", iconUrl: null },
          session: {
            user: { id: "admin", name: "Admin", role: "owner", canManageSite: canManage },
            role: "owner",
          },
        });
      }
      if (path === "/v1/posts") {
        // The refetch response arrives with a delay
        if (!canManage) await new Promise((r) => setTimeout(r, 150));
        return json({
          items: [canManage ? { ...base, adminLabels: ["open"] } : base],
          nextCursor: null,
          hasMore: false,
        });
      }
      if (path === "/v1/collections") return json({ collections: [], tags: [] });
      return json({ ok: true });
    });
    const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
    function List() {
      const list = useKnitPosts({ space: "default" });
      const { refresh } = useKnitAuth();
      return (
        <div>
          <p data-testid="labels">{list.posts[0]?.adminLabels?.join(",") ?? "none"}</p>
          <p data-testid="count">{list.posts.length}</p>
          <button
            type="button"
            onClick={() => {
              canManage = false;
              void refresh();
            }}
          >
            demote
          </button>
        </div>
      );
    }
    render(() => (
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
        <List />
      </KnitProvider>
    ));
    await waitFor(() => expect(screen.getByTestId("labels").textContent).toBe("open"));
    fireEvent.click(screen.getByRole("button", { name: "demote" }));
    // Labels are cleared from the screen (hook state) without waiting for the refetch response
    await waitFor(() => expect(screen.getByTestId("labels").textContent).toBe("none"));
    expect(screen.getByTestId("count").textContent).toBe("0");
  });
});
