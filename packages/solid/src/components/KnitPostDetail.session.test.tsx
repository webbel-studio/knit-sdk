import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { type KnitActivePost, KnitClient } from "@webbel/knit-core";
import { spaceTypes } from "@webbel/knit-ui-shared/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider, useKnitAuth } from "../context/KnitProvider";

import { KnitPostDetail } from "./KnitPostDetail";

/** Opens the "⋯" menu of a post card, which holds its publish toggle, Edit and Delete. */
async function openPostMenu(): Promise<void> {
  fireEvent.click(await screen.findByRole("button", { name: "More actions" }));
}

afterEach(cleanup);

const POST = {
  id: "pst_1",
  siteId: "s",
  space: "book",
  typeKey: "post",
  fields: {},
  parentId: null,
  rootId: null,
  authorId: "u1",
  author: {
    id: "u1",
    name: "Alice",
    handle: null,
    image: null,
    bio: "",
    websiteUrl: null,
    isDeleted: false,
  },
  title: null,
  slug: "p",
  body: "my message",
  collection: "default",
  tags: [],
  attachments: [],
  status: "published",
  replyPolicy: "closed",
  isDeleted: false,
  deletedBy: null,
  publishedAt: "2026-12-01T00:00:00.000Z",
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
} as KnitActivePost;

function setup(initialPost: KnitActivePost = POST) {
  let signedIn = true;
  let blocked = false;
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
        session: signedIn
          ? {
              user: { id: "u1", name: "Alice", role: "member", isBlocked: blocked },
              role: "member",
            }
          : { user: null, role: "guest" },
      });
    }
    if (path === "/v1/spaces") {
      return json({
        spaces: [
          {
            key: "book",
            name: "Book",
            ...spaceTypes({ title: "none", slug: "none" }),
            readableBy: "public",
            writableBy: "signedIn",
            defaultReplyPolicy: "closed",
            maxReplyDepth: 1,
          },
        ],
      });
    }
    // Refetching also returns the same shape (headline-only)
    if (path === "/v1/posts/pst_1") return json({ post: initialPost });
    if (path === "/auth/logout") {
      signedIn = false;
      return json({ ok: true });
    }
    return json({ ok: true, items: [], collections: [], tags: [], pendingCount: 0 });
  });
  const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
  function Controls() {
    const { logout, refresh } = useKnitAuth();
    return (
      <>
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
          relogin
        </button>
        <button
          type="button"
          onClick={() => {
            blocked = true;
            void refresh();
          }}
        >
          block
        </button>
      </>
    );
  }
  render(() => (
    <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
      <Controls />
      <KnitPostDetail initialPost={initialPost} />
    </KnitProvider>
  ));
}

describe("KnitPostDetail while editing", () => {
  it("closes the edit form on logout and does not reopen it when the same user signs in again", async () => {
    setup();
    await openPostMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit" }));
    await screen.findByRole("button", { name: "Cancel" });
    fireEvent.click(screen.getByRole("button", { name: "logout" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "More actions" })).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "relogin" }));
    // After signing in again, the Edit button returns, but the edit form does not reopen
    await screen.findByRole("button", { name: "More actions" });
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
  });

  it("closes the edit form when the reader gets blocked", async () => {
    setup();
    await openPostMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit" }));
    await screen.findByRole("button", { name: "Cancel" });
    fireEvent.click(screen.getByRole("button", { name: "block" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull());
  });

  it("shows no edit or delete for a headline-only (locked) post, even to its own author", async () => {
    setup({ ...POST, locked: true, body: "", title: "Headline" });
    await screen.findByText("Headline");
    // Wait for session and space settings to settle before asserting
    await new Promise((r) => setTimeout(r, 300));
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
  });
});
