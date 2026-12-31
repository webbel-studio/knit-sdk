import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import type { KnitActivePost } from "@webbel/knit-core";
import { afterEach, describe, expect, it, vi } from "vitest";

import { KnitPostCard } from "./KnitPostList";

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
  slug: null,
  body: "hello",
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

describe("KnitPostCard actions for a post's own author (not a site admin)", () => {
  it("shows edit and delete when the handlers are given, without the owner-only toggle", async () => {
    render(() => <KnitPostCard post={POST} isOwner={false} onEdit={vi.fn()} onDelete={vi.fn()} />);
    expect(screen.queryByRole("menuitem", { name: "Edit" })).toBeNull();
    await openPostMenu();
    expect(screen.getByRole("menuitem", { name: "Edit" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Delete" })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: /Unpublish|Publish/ })).toBeNull();
  });

  it("shows no actions without handlers", () => {
    render(() => <KnitPostCard post={POST} isOwner={false} />);
    expect(screen.queryByRole("button", { name: "More actions" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
  });
});

describe("KnitPostCard for a masked author (signed out of a members-only post)", () => {
  it("does not leave a lone separator dot in front of the date", () => {
    const masked = { ...POST, author: { ...POST.author, name: "" } } as KnitActivePost;
    const { container } = render(() => <KnitPostCard post={masked} isOwner={false} />);
    expect(container.querySelector(".knit-post-dot")).toBeNull();
  });
});

describe("KnitPostCard footer", () => {
  const withCount = { ...POST, replyCount: 3 } as KnitActivePost;

  it("hides the comment count by default", () => {
    render(() => <KnitPostCard post={withCount} postHref="/posts/p1" isOwner={false} />);
    expect(screen.queryByText("3 comments")).toBeNull();
  });

  it("shows the count as text, or as a link to the comments when asked", () => {
    render(() => (
      <KnitPostCard post={withCount} postHref="/posts/p1" isOwner={false} showCommentCount />
    ));
    expect(screen.getByText("3 comments").closest("a")).toBeNull();
    cleanup();
    render(() => (
      <KnitPostCard
        post={withCount}
        postHref="/posts/p1"
        isOwner={false}
        showCommentCount
        linkCommentCount
      />
    ));
    expect(screen.getByRole("link", { name: "3 comments" }).getAttribute("href")).toBe(
      "/posts/p1#comments",
    );
  });

  it("puts Read more first, and can hide it", () => {
    const { container } = render(() => (
      <KnitPostCard post={POST} postHref="/posts/p1" isOwner={false} />
    ));
    expect(container.querySelector(".knit-post-footer")?.firstElementChild?.textContent).toMatch(
      /Read more/,
    );
    cleanup();
    render(() => (
      <KnitPostCard post={POST} postHref="/posts/p1" isOwner={false} showReadMore={false} />
    ));
    expect(screen.queryByText(/Read more/)).toBeNull();
  });
});
