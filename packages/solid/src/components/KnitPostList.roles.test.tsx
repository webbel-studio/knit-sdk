import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import { type KnitActivePost, KnitClient } from "@webbel/knit-core";
import { spaceTypes } from "@webbel/knit-ui-shared/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "../context/KnitProvider";

import { KnitPostList } from "./KnitPostList";

/** Opens the "⋯" menu of a post card, which holds its publish toggle, Edit and Delete. */
async function openPostMenu(): Promise<void> {
  fireEvent.click(await screen.findByRole("button", { name: "More actions" }));
}

afterEach(cleanup);

const POST = {
  id: "pst_1",
  siteId: "s",
  space: "club",
  typeKey: "post",
  fields: {},
  parentId: null,
  rootId: null,
  authorId: "owner",
  author: {
    id: "owner",
    name: "Owner",
    handle: null,
    image: null,
    bio: "",
    websiteUrl: null,
    isDeleted: false,
  },
  title: "Hello",
  slug: "hello",
  body: "body",
  collection: "default",
  tags: [],
  attachments: [],
  status: "published",
  replyPolicy: "open",
  replyCount: 0,
  isDeleted: false,
  deletedBy: null,
  publishedAt: "2026-12-01T00:00:00.000Z",
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
} as KnitActivePost;

function renderList(
  user: Record<string, unknown>,
  writableBy: "admins" | "members" | "signedIn",
  posts: KnitActivePost[] = [POST],
) {
  const json = (body: unknown) =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (input) => {
    const path = new URL(String(input), "http://x").pathname.replace("/api/knit", "");
    if (path === "/v1/site") {
      return json({
        site: { id: "s", name: "S", iconUrl: null, spaces: { nonPublic: true } },
        session: { user, role: user.role },
      });
    }
    if (path === "/v1/spaces") {
      return json({
        spaces: [
          {
            key: "club",
            name: "Club",
            ...spaceTypes({ title: "optional", slug: "optional" }),
            readableBy: "public",
            writableBy,
            lockedMode: "hide",
            defaultReplyPolicy: "open",
            maxReplyDepth: 1,
          },
        ],
      });
    }
    if (path === "/v1/posts") {
      return json({ items: posts, nextCursor: null, hasMore: false });
    }
    return json({ items: [], total: 0, collections: [], tags: [], pendingCount: 0 });
  });
  const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
  render(() => (
    <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
      <KnitPostList
        space="club"
        initialPosts={{ items: posts, nextCursor: null, hasMore: false }}
      />
    </KnitProvider>
  ));
}

describe("KnitPostList by what the signed-in person can do", () => {
  it("shows New post to a writer (not only the owner)", async () => {
    renderList(
      { id: "w", name: "W", role: "writer", canManageSite: false, capabilities: ["content"] },
      "admins",
    );
    expect(await screen.findByRole("button", { name: "+ New post" })).toBeTruthy();
  });

  it("gives a plain reader no New post and no publish toggle on their own post", async () => {
    renderList(
      { id: "owner", name: "Reader", role: null, canManageSite: false, capabilities: [] },
      "members",
    );
    await openPostMenu();
    expect(screen.getByRole("menuitem", { name: "Delete" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "+ New post" })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: /Unpublish|Publish|Draft/ })).toBeNull();
  });

  it("opens the owner panel from the gear (the panel is loaded lazily and must become the host)", async () => {
    renderList(
      { id: "o", name: "O", role: "owner", canManageSite: true, capabilities: ["content"] },
      "admins",
    );
    fireEvent.click(await screen.findByRole("button", { name: "Open site management" }));
    // The lazy panel chunk can take longer than the default findBy timeout to load
    expect(
      await screen.findByRole("dialog", { name: "Site management" }, { timeout: 5000 }),
    ).toBeTruthy();
  });

  it("shows New post to any signed-in reader when the space is writable by signed-in readers", async () => {
    renderList(
      { id: "r", name: "Reader", role: null, canManageSite: false, capabilities: [] },
      "signedIn",
    );
    expect(await screen.findByRole("button", { name: "+ New post" })).toBeTruthy();
  });

  it("gives a blocked reader no New post even when the space is signed-in writable", async () => {
    renderList(
      {
        id: "b",
        name: "Blocked",
        role: null,
        canManageSite: false,
        capabilities: [],
        isBlocked: true,
      },
      "signedIn",
    );
    await screen.findByText("Hello");
    expect(screen.queryByRole("button", { name: "+ New post" })).toBeNull();
  });

  it("shows the create button in an empty signed-in writable space to a plain reader", async () => {
    renderList(
      { id: "r", name: "Reader", role: null, canManageSite: false, capabilities: [] },
      "signedIn",
      [],
    );
    expect(await screen.findByRole("button", { name: "Create first post" })).toBeTruthy();
  });

  it("shows New post to a member (audience) when the space is writable by members", async () => {
    renderList(
      {
        id: "m",
        name: "Member",
        role: null,
        canManageSite: false,
        capabilities: [],
        isAudience: true,
      },
      "members",
    );
    expect(await screen.findByRole("button", { name: "+ New post" })).toBeTruthy();
  });

  it("gives a blocked member no New post in a members-writable space", async () => {
    renderList(
      {
        id: "m",
        name: "Member",
        role: null,
        canManageSite: false,
        capabilities: [],
        isAudience: true,
        isBlocked: true,
      },
      "members",
    );
    await screen.findByText("Hello");
    expect(screen.queryByRole("button", { name: "+ New post" })).toBeNull();
  });
});
