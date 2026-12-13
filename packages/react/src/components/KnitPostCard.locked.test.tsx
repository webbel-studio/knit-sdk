import { cleanup, render, screen } from "@testing-library/react";
// @vitest-environment happy-dom
import type { KnitActivePost } from "@webbel/knit-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitPostCard } from "./KnitPostList";

afterEach(cleanup);

const LOCKED: KnitActivePost = {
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
  excerpt: "A teaser written by the admin",
  collection: "default",
  tags: [],
  attachments: [],
  status: "published",
  replyPolicy: "closed",
  isDeleted: false,
  deletedBy: null,
  publishedAt: "2026-12-01T00:00:00.000Z",
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-02T00:00:00.000Z",
  replyCount: 0,
  locked: true,
};

describe("KnitPostCard for a locked post", () => {
  it("shows the title, the admin-written excerpt and a members-only label; no comment count, edited badge or author link", () => {
    const onAuthorClick = vi.fn();
    render(<KnitPostCard post={LOCKED} isOwner={false} onAuthorClick={onAuthorClick} />);
    expect(screen.getByText("Members news")).toBeTruthy();
    expect(screen.getByText("A teaser written by the admin")).toBeTruthy();
    expect(screen.getByText(/Members only/)).toBeTruthy();
    expect(screen.queryByText(/comment/i)).toBeNull();
    expect(screen.queryByText("Edited")).toBeNull();
    // Author is not clickable (profiles are not returned to users who cannot read the post)
    expect(screen.queryByRole("button", { name: /Owner/ })).toBeNull();
  });

  it("renders the body of an unlocked post", () => {
    render(
      <KnitPostCard post={{ ...LOCKED, locked: false, body: "Full body text" }} isOwner={false} />,
    );
    expect(screen.getByText("Full body text")).toBeTruthy();
    expect(screen.queryByText(/Members only/)).toBeNull();
  });

  it("does not call a masked participants-only post or draft 'Members only'", () => {
    const { unmount } = render(
      <KnitPostCard post={{ ...LOCKED, readableBy: "participants" }} isOwner={false} />,
    );
    expect(screen.getByText(/Not available/)).toBeTruthy();
    expect(screen.queryByText(/Members only/)).toBeNull();
    unmount();
    render(<KnitPostCard post={{ ...LOCKED, status: "draft" }} isOwner={false} />);
    expect(screen.getByText(/Not available/)).toBeTruthy();
    expect(screen.queryByText(/Members only/)).toBeNull();
  });
});
