import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
// @vitest-environment happy-dom
import { type KnitActivePost, KnitClient } from "@webbel/knit-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider, useKnitAuth } from "../context/KnitProvider";
import { useKnitThread } from "./useKnitThread";

afterEach(cleanup);

const ROOT = {
  id: "pst_root",
  siteId: "s",
  space: "default",
  slug: "r",
  replyCount: 0,
} as unknown as KnitActivePost;

const reply = (id: string, body: string) => ({
  id,
  siteId: "s",
  space: "default",
  parentId: "pst_root",
  rootId: "pst_root",
  authorId: "u1",
  author: {
    id: "u1",
    name: "A",
    handle: null,
    image: null,
    bio: "",
    websiteUrl: null,
    isDeleted: false,
  },
  title: null,
  slug: null,
  body,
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
});

describe("useKnitThread when the session changes", () => {
  it("drops the replies the previous user could see (e.g. their own pending reply) and refetches", async () => {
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
            ? { user: { id: "u1", name: "A", role: "member" }, role: "member" }
            : { user: null, role: "guest" },
        });
      }
      if (path === "/auth/logout") {
        signedIn = false;
        return json({ ok: true });
      }
      if (path === "/v1/spaces") return json({ spaces: [] });
      if (path.startsWith("/v1/posts/pst_root/replies") || url.searchParams.has("rootId")) {
        // A user's own pending reply is only visible while signed in
        // The response arrives after re-render (matching real network behavior)
        await new Promise((r) => setTimeout(r, 20));
        const items = signedIn
          ? [reply("r1", "public reply"), reply("r2", "my pending reply")]
          : [reply("r1", "public reply")];
        return json({ items, pendingCount: signedIn ? 1 : 0 });
      }
      return json({ ok: true });
    });
    const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
    function Thread() {
      const thread = useKnitThread({ post: ROOT });
      const { logout } = useKnitAuth();
      return (
        <div>
          <p data-testid="items">{thread.items.map((i) => i.body).join("|") || "none"}</p>
          <button type="button" onClick={() => void logout()}>
            logout
          </button>
        </div>
      );
    }
    render(() => (
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
        <Thread />
      </KnitProvider>
    ));
    await waitFor(() =>
      expect(screen.getByTestId("items").textContent).toBe("public reply|my pending reply"),
    );
    fireEvent.click(screen.getByRole("button", { name: "logout" }));
    await waitFor(() => expect(screen.getByTestId("items").textContent).toBe("public reply"));
  });

  it("resets the reply count at once on logout, even when the refetch fails (the API answers 404)", async () => {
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
            ? { user: { id: "u1", name: "A", role: "member" }, role: "member" }
            : { user: null, role: "guest" },
        });
      }
      if (path === "/auth/logout") {
        signedIn = false;
        return json({ ok: true });
      }
      if (path === "/v1/spaces") return json({ spaces: [] });
      if (path.startsWith("/v1/posts/pst_root/replies") || url.searchParams.has("rootId")) {
        await new Promise((r) => setTimeout(r, 20));
        return signedIn
          ? json({ items: [reply("r1", "a"), reply("r2", "b")], pendingCount: 0 })
          : json({ code: "SPACE_NOT_FOUND", message: "Space not found." }, 404);
      }
      return json({ ok: true });
    });
    const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
    function Thread() {
      const thread = useKnitThread({ post: ROOT });
      const { logout } = useKnitAuth();
      return (
        <div>
          <p data-testid="count">{thread.totalCount}</p>
          <button type="button" onClick={() => void logout()}>
            logout
          </button>
        </div>
      );
    }
    render(() => (
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
        <Thread />
      </KnitProvider>
    ));
    await waitFor(() => expect(screen.getByTestId("count").textContent).toBe("2"));
    fireEvent.click(screen.getByRole("button", { name: "logout" }));
    await waitFor(() => expect(screen.getByTestId("count").textContent).toBe("0"));
    await new Promise((r) => setTimeout(r, 80));
    expect(screen.getByTestId("count").textContent).toBe("0");
  });
});
