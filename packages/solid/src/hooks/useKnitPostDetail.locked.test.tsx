import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
// @vitest-environment happy-dom
import { type KnitActivePost, KnitClient } from "@webbel/knit-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider, useKnitAuth } from "../context/KnitProvider";
import { useKnitPostDetail } from "./useKnitPostDetail";

afterEach(cleanup);

const LOCKED = {
  id: "pst_1",
  siteId: "s",
  space: "club",
  typeKey: "post",
  fields: {},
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
  title: "Members news",
  slug: "news",
  body: "",
  collection: "default",
  tags: [],
  attachments: [],
  status: "published",
  replyPolicy: "closed",
  isDeleted: false,
  deletedBy: null,
  publishedAt: null,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
  locked: true,
} as KnitActivePost;

function Probe() {
  const detail = useKnitPostDetail({ initialPost: LOCKED });
  return <p data-testid="body">{detail.post.locked ? "locked" : detail.post.body}</p>;
}

function render_(signedIn: boolean) {
  const calls: string[] = [];
  const json = (body: unknown) =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (input) => {
    const url = new URL(String(input), "http://x");
    const path = url.pathname.replace("/api/knit", "");
    calls.push(path);
    if (path === "/v1/site") {
      return json({
        site: { id: "s", name: "S", iconUrl: null },
        session: signedIn
          ? { user: { id: "member", name: "Member", role: "member" }, role: "member" }
          : { user: null, role: "guest" },
      });
    }
    if (path === "/v1/posts/pst_1")
      return json({ post: { ...LOCKED, locked: false, body: "FULL BODY" } });
    return json({ ok: true });
  });
  const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
  render(() => (
    <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
      <Probe />
    </KnitProvider>
  ));
  return calls;
}

describe("useKnitPostDetail for a locked post", () => {
  it("refetches the post once the reader is signed in, so the body appears without a reload", async () => {
    const calls = render_(true);
    await waitFor(() => expect(screen.getByTestId("body").textContent).toBe("FULL BODY"));
    expect(calls).toContain("/v1/posts/pst_1");
  });

  it("stays locked and does not refetch for a signed-out reader", async () => {
    const calls = render_(false);
    await waitFor(() => expect(calls).toContain("/v1/site"));
    expect(screen.getByTestId("body").textContent).toBe("locked");
    expect(calls).not.toContain("/v1/posts/pst_1");
  });
});

describe("useKnitPostDetail after logout", () => {
  it("does not leave a members-only body on screen after the reader signs out", async () => {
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
      if (path === "/v1/posts/pst_1") {
        return signedIn
          ? json({ post: { ...LOCKED, locked: false, readableBy: "members", body: "SECRET BODY" } })
          : json({ code: "SPACE_NOT_FOUND", message: "Space not found." }, 404);
      }
      return json({ ok: true });
    });
    const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });

    function Detail() {
      const detail = useKnitPostDetail({
        initialPost: { ...LOCKED, locked: false, readableBy: "members", body: "SECRET BODY" },
      });
      const { logout } = useKnitAuth();
      return (
        <div>
          <p data-testid="body">{detail.post.locked ? "hidden" : detail.post.body}</p>
          <p data-testid="title">{detail.post.title ?? "no-title"}</p>
          <p data-testid="author">{detail.post.author.name || "no-name"}</p>
          <button type="button" onClick={() => void logout()}>
            logout
          </button>
        </div>
      );
    }
    render(() => (
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
        <Detail />
      </KnitProvider>
    ));
    await waitFor(() => expect(screen.getByTestId("body").textContent).toBe("SECRET BODY"));
    fireEvent.click(screen.getByRole("button", { name: "logout" }));
    await waitFor(() => expect(screen.getByTestId("body").textContent).toBe("hidden"));
    // Also do not leave the title (e.g., subject in a `participants` space) on screen
    expect(screen.getByTestId("title").textContent).toBe("no-title");
    expect(screen.getByTestId("author").textContent).toBe("no-name");
  });
});

describe("useKnitPostDetail after logout, when the signed-out reader still gets the headline", () => {
  it("shows the headline (title and excerpt) again after the mask, because the refetch is not canceled", async () => {
    let signedIn = true;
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
      if (path === "/v1/posts/pst_1") {
        // Just like real network traffic, the response arrives after re-render
        await new Promise((r) => setTimeout(r, 20));
        return signedIn
          ? json({ post: { ...LOCKED, locked: false, readableBy: "members", body: "SECRET BODY" } })
          : json({
              post: {
                ...LOCKED,
                locked: true,
                readableBy: "members",
                title: "Members news",
                excerpt: "Teaser",
              },
            });
      }
      return json({ ok: true });
    });
    const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });

    function Detail() {
      const detail = useKnitPostDetail({
        initialPost: {
          ...LOCKED,
          locked: false,
          readableBy: "members",
          title: "Full title",
          body: "SECRET BODY",
        },
      });
      const { logout } = useKnitAuth();
      return (
        <div>
          <p data-testid="body">{detail.post.locked ? "hidden" : detail.post.body}</p>
          <p data-testid="title">{detail.post.title ?? "no-title"}</p>
          <p data-testid="excerpt">{detail.post.excerpt ?? "no-excerpt"}</p>
          <button type="button" onClick={() => void logout()}>
            logout
          </button>
        </div>
      );
    }
    render(() => (
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
        <Detail />
      </KnitProvider>
    ));
    await waitFor(() => expect(screen.getByTestId("body").textContent).toBe("SECRET BODY"));
    expect(screen.getByTestId("title").textContent).toBe("Full title");
    fireEvent.click(screen.getByRole("button", { name: "logout" }));
    await waitFor(() => expect(screen.getByTestId("title").textContent).toBe("Members news"));
    expect(screen.getByTestId("excerpt").textContent).toBe("Teaser");
    expect(screen.getByTestId("body").textContent).toBe("hidden");
  });
});

describe("useKnitPostDetail across login and user switches", () => {
  type Who = "guest" | "member" | "outsider";
  function setup(start: Who, initial: KnitActivePost) {
    let who: Who = start;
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
          session:
            who === "guest"
              ? { user: null, role: "guest" }
              : { user: { id: who, name: who, role: "member" }, role: "member" },
        });
      }
      if (path === "/v1/posts/pst_1") {
        // Just like real network traffic, the response arrives after re-render
        await new Promise((r) => setTimeout(r, 20));
        return who === "member"
          ? json({ post: { ...LOCKED, locked: false, readableBy: "members", body: "FULL BODY" } })
          : json({
              post: { ...LOCKED, locked: true, readableBy: "members", title: "Members news" },
            });
      }
      return json({ ok: true });
    });
    const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
    function Detail() {
      const detail = useKnitPostDetail({ initialPost: initial });
      const { refresh } = useKnitAuth();
      return (
        <div>
          <p data-testid="body">{detail.post.locked ? "locked" : detail.post.body}</p>
          <button
            type="button"
            onClick={() => {
              who = "member";
              void refresh();
            }}
          >
            as-member
          </button>
          <button
            type="button"
            onClick={() => {
              who = "outsider";
              void refresh();
            }}
          >
            as-outsider
          </button>
        </div>
      );
    }
    render(() => (
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
        <Detail />
      </KnitProvider>
    ));
  }

  it("shows the body when a signed-out reader signs in as a member", async () => {
    setup("guest", LOCKED);
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.getByTestId("body").textContent).toBe("locked");
    fireEvent.click(screen.getByRole("button", { name: "as-member" }));
    await waitFor(() => expect(screen.getByTestId("body").textContent).toBe("FULL BODY"));
  });

  it("goes back to the headline when a member is replaced by a user who is not a member", async () => {
    setup("member", { ...LOCKED, locked: false, readableBy: "members", body: "FULL BODY" });
    await waitFor(() => expect(screen.getByTestId("body").textContent).toBe("FULL BODY"));
    fireEvent.click(screen.getByRole("button", { name: "as-outsider" }));
    await waitFor(() => expect(screen.getByTestId("body").textContent).toBe("locked"));
    await new Promise((r) => setTimeout(r, 80));
    expect(screen.getByTestId("body").textContent).toBe("locked");
  });
});
