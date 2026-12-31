import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { type KnitActivePost, KnitClient } from "@webbel/knit-core";
import { spaceTypes } from "@webbel/knit-ui-shared/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "../context/KnitProvider";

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

function renderDetail(post: KnitActivePost, canManageSite: boolean) {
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
          user: { id: "u1", name: "Alice", role: "editor", canManageSite },
          role: "editor",
        },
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
    // Refetch after login (drafts are treated as non-public, so they are refetched)
    if (path === "/v1/posts/p") return json({ post });
    return json({ ok: true, items: [], collections: [], tags: [], pendingCount: 0 });
  });
  const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
  render(() => (
    <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
      <KnitPostDetail initialPost={post} />
    </KnitProvider>
  ));
}

describe("KnitPostDetail for the author's own draft", () => {
  it("a demoted editor (no longer a site admin) can delete the draft but is not offered Edit", async () => {
    renderDetail({ ...POST, status: "draft" }, false);
    await openPostMenu();
    expect(screen.getByRole("menuitem", { name: "Delete" })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "Edit" })).toBeNull();
  });

  it("a site admin can still edit the draft, and a published post is editable by its author", async () => {
    renderDetail({ ...POST, status: "draft" }, true);
    await openPostMenu();
    expect(screen.getByRole("menuitem", { name: "Edit" })).toBeTruthy();
    cleanup();
    renderDetail(POST, false);
    await openPostMenu();
    await waitFor(() => expect(screen.getByRole("menuitem", { name: "Edit" })).toBeTruthy());
  });
});
