import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
// @vitest-environment happy-dom
import { KnitClient } from "@webbel/knit-core";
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

function setup(startSignedIn: boolean) {
  let signedIn = startSignedIn;
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  const notFound = () => json({ code: "SPACE_NOT_FOUND", message: "Space not found." }, 404);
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
      return signedIn ? json({ items: [POST], nextCursor: null, hasMore: false }) : notFound();
    }
    if (path === "/v1/collections") {
      return signedIn
        ? json({ collections: [], tags: [{ tag: "insider", count: 1 }] })
        : notFound();
    }
    return json({ ok: true });
  });
  const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
  function List() {
    const list = useKnitPosts({ space: "club" });
    const { logout, refresh } = useKnitAuth();
    const session = useKnitSession();
    return (
      <div>
        <p data-testid="who">{session.user?.id ?? "guest"}</p>
        <p data-testid="posts">{list.posts.map((p) => p.title).join(",") || "none"}</p>
        <p data-testid="tags">{list.tags.map((t) => t.tag).join(",") || "none"}</p>
        <button type="button" onClick={() => void logout()}>
          logout
        </button>
        <button
          type="button"
          onClick={() => {
            signedIn = true;
            void refresh();
          }}
        >
          login
        </button>
      </div>
    );
  }
  render(() => (
    <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
      <List />
    </KnitProvider>
  ));
}

describe("useKnitPosts when the session changes", () => {
  it("drops the posts and tags a member could read after logout (the API answers 404)", async () => {
    setup(true);
    await waitFor(() => expect(screen.getByTestId("posts").textContent).toBe("Members only title"));
    fireEvent.click(screen.getByRole("button", { name: "logout" }));
    await waitFor(() => expect(screen.getByTestId("posts").textContent).toBe("none"));
    expect(screen.getByTestId("tags").textContent).toBe("none");
  });

  it("loads the list once a signed-out visitor signs in as a member", async () => {
    setup(false);
    await waitFor(() => expect(screen.getByTestId("who").textContent).toBe("guest"));
    await waitFor(() => expect(screen.getByTestId("posts").textContent).toBe("none"));
    fireEvent.click(screen.getByRole("button", { name: "login" }));
    await waitFor(() => expect(screen.getByTestId("posts").textContent).toBe("Members only title"));
    expect(screen.getByTestId("tags").textContent).toBe("insider");
  });
});
