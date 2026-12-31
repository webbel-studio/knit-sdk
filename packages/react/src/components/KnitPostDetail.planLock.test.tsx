import { cleanup, fireEvent, render, screen } from "@testing-library/react";
// @vitest-environment happy-dom
import { type KnitActivePost, KnitClient } from "@webbel/knit-core";
import { spaceTypes } from "@webbel/knit-ui-shared/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import { KnitPostDetail } from "./KnitPostDetail";

afterEach(cleanup);

const POST = {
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
  replyPolicy: "open",
  isDeleted: false,
  deletedBy: null,
  publishedAt: "2026-12-01T00:00:00.000Z",
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
} as KnitActivePost;

const REPLY = {
  ...POST,
  id: "rep_1",
  parentId: "pst_1",
  rootId: "pst_1",
  slug: null,
  body: "my reply",
  authorId: "u1",
};

/** A site on Free whose non-public space "club" is writable by members (set up before the downgrade) */
function renderDetail(options: {
  role: "owner" | "editor" | "member";
  canManageSite: boolean;
  nonPublic: boolean;
  post?: KnitActivePost;
}) {
  const post = options.post ?? POST;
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
          spaces: { nonPublic: options.nonPublic },
          upgradeUrl: "https://knit.example.net/console/sites/s?tab=billing",
        },
        session: {
          user: {
            id: "u1",
            name: "Alice",
            role: options.role,
            canManageSite: options.canManageSite,
          },
          role: options.role,
        },
      });
    }
    if (path === "/v1/spaces") {
      return json({
        spaces: [
          {
            key: "club",
            name: "Club",
            ...spaceTypes({ title: "none", slug: "none" }),
            readableBy: "members",
            writableBy: "members",
            lockedMode: "hide",
            defaultReplyPolicy: "open",
            maxReplyDepth: 1,
          },
        ],
      });
    }
    if (path === "/v1/posts/pst_1") return json({ post });
    // Replies are fetched as listPosts({ rootId })
    if (path === "/v1/posts" && String(input).includes("rootId=")) {
      return json({ items: [REPLY], total: 1, page: 1, pageSize: 50, hasMore: false });
    }
    return json({ ok: true, items: [], total: 0, collections: [], tags: [], pendingCount: 0 });
  });
  const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
  render(
    <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
      <KnitPostDetail initialPost={post} showThread />
    </KnitProvider>,
  );
}

async function openAllMenus() {
  for (const button of await screen.findAllByRole("button", { name: "More actions" })) {
    fireEvent.click(button);
  }
}

describe("a non-public space whose writes the plan has paused (downgraded site)", () => {
  it("offers the author Delete (post and reply) but not Edit, and no comment form", async () => {
    renderDetail({ role: "member", canManageSite: false, nonPublic: false });
    await screen.findByText("my reply");
    await openAllMenus();
    // Deleting is not refused by the API, so it stays (post and reply). Editing is refused, so it is not offered
    expect(screen.getAllByRole("menuitem", { name: "Delete" }).length).toBe(2);
    expect(screen.queryByRole("menuitem", { name: "Edit" })).toBeNull();
    // No reply button and no comment form
    expect(screen.queryByRole("button", { name: "Reply" })).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("tells readers only that writing is paused, without mentioning the plan", async () => {
    renderDetail({ role: "member", canManageSite: false, nonPublic: false });
    expect(await screen.findByText("New posts and replies are paused in this space.")).toBeTruthy();
    expect(screen.queryByText(/upgrade/i)).toBeNull();
    expect(screen.queryByRole("link", { name: "See plans" })).toBeNull();
  });

  it("shows the plan explanation and the upgrade link to the owner", async () => {
    renderDetail({ role: "owner", canManageSite: true, nonPublic: false });
    expect(await screen.findByText("New posts and replies are paused")).toBeTruthy();
    const link = (await screen.findByRole("link", { name: "See plans" })) as HTMLAnchorElement;
    expect(link.href).toBe("https://knit.example.net/console/sites/s?tab=billing");
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
  });

  it("shows one notice, not two, when replies are also closed", async () => {
    renderDetail({
      role: "owner",
      canManageSite: true,
      nonPublic: false,
      post: { ...POST, replyPolicy: "closed" } as KnitActivePost,
    });
    expect(await screen.findByText("New posts and replies are paused")).toBeTruthy();
    expect(screen.queryByText(/closed/i)).toBeNull();
  });

  it("does not also say comments are shown after approval", async () => {
    renderDetail({
      role: "owner",
      canManageSite: true,
      nonPublic: false,
      post: { ...POST, replyPolicy: "approval" } as KnitActivePost,
    });
    expect(await screen.findByText("New posts and replies are paused")).toBeTruthy();
    expect(screen.queryByText(/shown after the site approves/)).toBeNull();
  });

  it("changes nothing on a plan that allows non-public spaces", async () => {
    renderDetail({ role: "member", canManageSite: false, nonPublic: true });
    await screen.findByText("my reply");
    await openAllMenus();
    // The post and the author's own reply can both be edited
    expect(screen.getAllByRole("menuitem", { name: "Edit" }).length).toBe(2);
    expect(screen.queryByText("New posts and replies are paused in this space.")).toBeNull();
  });
});
