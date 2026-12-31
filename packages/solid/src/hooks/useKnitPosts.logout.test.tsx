import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
// @vitest-environment happy-dom
import { type KnitActivePost, KnitClient } from "@webbel/knit-core";
import { Show } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider, useKnitAuth, useKnitSession } from "../context/KnitProvider";
import { useKnitPosts } from "./useKnitPosts";

afterEach(cleanup);

const POST = {
  id: "pst_1",
  siteId: "s",
  space: "club",
  parentId: null,
  rootId: null,
  authorId: "u1",
  author: {
    id: "u1",
    name: "Owner",
    handle: null,
    image: null,
    bio: "",
    websiteUrl: null,
    isDeleted: false,
  },
  title: "Members only title",
  slug: "t",
  body: "SECRET BODY",
  collection: "default",
  tags: ["insider"],
  attachments: [],
  status: "published",
  replyPolicy: "open",
  isDeleted: false,
  deletedBy: null,
  publishedAt: "2026-12-01T00:00:00.000Z",
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
};

describe("useKnitPosts after logout", () => {
  it("drops the posts and tags a member could read when the list becomes unreadable (404)", async () => {
    let signedIn = true;
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      });
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = new URL(String(input), "http://x");
      const path = url.pathname.replace("/api/knit", "");
      if (path === "/v1/site") {
        return json({
          site: { id: "s", name: "S", iconUrl: null },
          session: signedIn
            ? { user: { id: "member", name: "Member", role: "member" }, role: "member" }
            : { user: null, role: "guest" },
        });
      }
      if (path === "/auth/logout") {
        signedIn = false;
        return json({ ok: true });
      }
      if (path === "/v1/posts") {
        return signedIn
          ? json({ items: [POST], nextCursor: null, hasMore: false })
          : json({ code: "SPACE_NOT_FOUND", message: "Space not found." }, 404);
      }
      if (path === "/v1/collections") {
        return signedIn
          ? json({ collections: [], tags: [{ tag: "insider", count: 1 }] })
          : json({ code: "SPACE_NOT_FOUND", message: "Space not found." }, 404);
      }
      return json({ ok: true });
    });
    const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });

    function List() {
      const list = useKnitPosts({ space: "club" });
      const { logout } = useKnitAuth();
      return (
        <div>
          <p data-testid="posts">{list.posts.map((p) => p.title).join(",") || "none"}</p>
          <p data-testid="tags">{list.tags.map((t) => t.tag).join(",") || "none"}</p>
          <button type="button" onClick={() => void logout()}>
            logout
          </button>
        </div>
      );
    }
    render(() => (
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
        <List />
      </KnitProvider>
    ));
    await waitFor(() => expect(screen.getByTestId("posts").textContent).toBe("Members only title"));
    fireEvent.click(screen.getByRole("button", { name: "logout" }));
    await waitFor(() => expect(screen.getByTestId("posts").textContent).toBe("none"));
    expect(screen.getByTestId("tags").textContent).toBe("none");
  });
});

describe("useKnitPosts when the user changes", () => {
  it("clears the tag filter the previous user picked, so the next user does not get an empty list", async () => {
    let signedIn = true;
    const tagsRequested: (string | null)[] = [];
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
          session: signedIn
            ? { user: { id: "member", name: "Member", role: "member" }, role: "member" }
            : { user: null, role: "guest" },
        });
      }
      if (path === "/auth/logout") {
        signedIn = false;
        return json({ ok: true });
      }
      if (path === "/v1/posts") {
        tagsRequested.push(url.searchParams.get("tag"));
        return json({ items: [POST], nextCursor: null, hasMore: false });
      }
      if (path === "/v1/collections") return json({ collections: [], tags: [] });
      return json({ ok: true });
    });
    const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });

    function List() {
      const list = useKnitPosts({ space: "club" });
      const { logout } = useKnitAuth();
      return (
        <div>
          <p data-testid="posts">{list.posts.map((p) => p.title).join(",") || "none"}</p>
          <p data-testid="tag">{list.selectedTag ?? "no-tag"}</p>
          <button type="button" onClick={() => list.selectTag("insider")}>
            pick
          </button>
          <button type="button" onClick={() => void logout()}>
            logout
          </button>
        </div>
      );
    }
    render(() => (
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
        <List />
      </KnitProvider>
    ));
    await waitFor(() => expect(screen.getByTestId("posts").textContent).toBe("Members only title"));
    fireEvent.click(screen.getByRole("button", { name: "pick" }));
    await waitFor(() => expect(screen.getByTestId("tag").textContent).toBe("insider"));
    tagsRequested.length = 0;
    fireEvent.click(screen.getByRole("button", { name: "logout" }));
    await waitFor(() => expect(screen.getByTestId("tag").textContent).toBe("no-tag"));
    await waitFor(() => expect(tagsRequested.length).toBeGreaterThan(0));
    // Requests after logout do not include the tag selected by the previous user
    expect(tagsRequested.every((t) => t === null)).toBe(true);
  });
});

describe("useKnitPosts collections request ordering", () => {
  it("ignores a slow collections response from the signed-in session that arrives after logout", async () => {
    let signedIn = true;
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      });
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const path = new URL(String(input), "http://x").pathname.replace("/api/knit", "");
      if (path === "/v1/site") {
        return json({
          site: { id: "s", name: "S", iconUrl: null },
          session: signedIn
            ? { user: { id: "member", name: "Member", role: "member" }, role: "member" }
            : { user: null, role: "guest" },
        });
      }
      if (path === "/auth/logout") {
        signedIn = false;
        return json({ ok: true });
      }
      if (path === "/v1/posts") {
        return json({ items: [], nextCursor: null, hasMore: false });
      }
      if (path === "/v1/collections") {
        if (signedIn) {
          // The request initiated while signed in as a member arrives late
          await new Promise((r) => setTimeout(r, 120));
          return json({ collections: [], tags: [{ tag: "insider", count: 1 }] });
        }
        return json({ collections: [], tags: [] });
      }
      return json({ ok: true });
    });
    const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
    function List() {
      const list = useKnitPosts({ space: "club" });
      const { logout } = useKnitAuth();
      const session = useKnitSession();
      return (
        <div>
          <p data-testid="who">{session.user?.id ?? "guest"}</p>
          <p data-testid="tags">{list.tags.map((t) => t.tag).join(",") || "none"}</p>
          <button type="button" onClick={() => void logout()}>
            logout
          </button>
        </div>
      );
    }
    render(() => (
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
        <List />
      </KnitProvider>
    ));
    // Log out while the slow member request is still in flight
    await waitFor(() => expect(screen.getByTestId("who").textContent).toBe("member"));
    fireEvent.click(screen.getByRole("button", { name: "logout" }));
    await waitFor(() => expect(screen.getByTestId("who").textContent).toBe("guest"));
    // Even after the post-logout fetch finishes, the late response does not overwrite it
    await new Promise((r) => setTimeout(r, 200));
    expect(screen.getByTestId("tags").textContent).toBe("none");
  });
});

describe("useKnitPosts mounted while already signed in", () => {
  it("refetches a locked (headline-only) initial list, which the server rendered without the session", async () => {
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
          session: { user: { id: "member", name: "Member", role: "member" }, role: "member" },
        });
      }
      if (path === "/v1/posts") {
        return json({ items: [POST], nextCursor: null, hasMore: false });
      }
      if (path === "/v1/collections") {
        return json({ collections: [], tags: [{ tag: "insider", count: 1 }] });
      }
      return json({ ok: true });
    });
    const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
    const locked = {
      ...POST,
      body: "",
      tags: [],
      locked: true,
    } as unknown as typeof POST;

    function List() {
      const list = useKnitPosts({
        space: "club",
        initialPosts: {
          items: [locked as unknown as KnitActivePost],
          nextCursor: null,
          hasMore: false,
        },
        // SSR ran while signed out, so collections and list.tags are also empty
        initialCollections: { collections: [], tags: [] },
      });
      return (
        <div>
          <p data-testid="body">{list.posts[0]?.body || "locked"}</p>
          <p data-testid="tags">{list.tags.map((x) => x.tag).join(",") || "none"}</p>
        </div>
      );
    }
    // Client-side navigation scenario: Provider lives in a shared layout and is already signed in
    function Gate() {
      const session = useKnitSession();
      return (
        <Show when={session.isAuthenticated}>
          <List />
        </Show>
      );
    }
    render(() => (
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
        <Gate />
      </KnitProvider>
    ));
    await waitFor(() => expect(screen.getByTestId("body").textContent).toBe("SECRET BODY"));
    await waitFor(() => expect(screen.getByTestId("tags").textContent).toBe("insider"));
  });
});
