import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import { type KnitActivePost, KnitClient } from "@webbel/knit-core";
import { spaceTypes } from "@webbel/knit-ui-shared/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import { SiteAdmin } from "../primitives/SiteAdmin";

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

function renderList(nonPublic: boolean) {
  const json = (body: unknown) =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (input) => {
    const path = new URL(String(input), "http://x").pathname.replace("/api/knit", "");
    if (path === "/v1/site") {
      return json({
        site: {
          id: "s",
          name: "S",
          iconUrl: null,
          spaces: { nonPublic },
          upgradeUrl: "https://knit.example.net/console/sites/s?tab=billing",
        },
        session: {
          user: { id: "owner", name: "Owner", role: "owner", canManageSite: true },
          role: "owner",
        },
      });
    }
    if (path === "/v1/spaces") {
      return json({
        spaces: [
          {
            key: "club",
            name: "Club",
            ...spaceTypes({ title: "optional", slug: "optional" }),
            readableBy: "members",
            writableBy: "admins",
            lockedMode: "hide",
            defaultReplyPolicy: "open",
            maxReplyDepth: 1,
          },
        ],
      });
    }
    // The list refetches after sign-in, so the posts endpoint returns the same post
    if (path === "/v1/posts") {
      return json({ items: [POST], nextCursor: null, hasMore: false });
    }
    return json({ items: [], total: 0, collections: [], tags: [], pendingCount: 0 });
  });
  const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
  render(() => (
    <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
      <SiteAdmin.Root>
        <KnitPostList
          space="club"
          initialPosts={{ items: [POST], nextCursor: null, hasMore: false }}
        />
      </SiteAdmin.Root>
    </KnitProvider>
  ));
}

describe("KnitPostList in a space whose writes the plan has paused", () => {
  it("hides New post, Edit and the publish toggle, keeps Delete, and explains to the owner", async () => {
    renderList(false);
    expect(await screen.findByText("New posts and replies are paused")).toBeTruthy();
    expect(screen.getByRole("link", { name: "See plans" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "+ New post" })).toBeNull();
    await openPostMenu();
    expect(screen.queryByRole("menuitem", { name: "Edit" })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: /Unpublish|Publish|Draft/ })).toBeNull();
    // Deleting is not refused by the API
    expect(screen.getByRole("menuitem", { name: "Delete" })).toBeTruthy();
  });

  it("changes nothing on a plan that allows non-public spaces", async () => {
    renderList(true);
    expect(await screen.findByRole("button", { name: "+ New post" })).toBeTruthy();
    await openPostMenu();
    expect(screen.getByRole("menuitem", { name: "Edit" })).toBeTruthy();
    expect(screen.queryByText("New posts and replies are paused")).toBeNull();
  });
});
