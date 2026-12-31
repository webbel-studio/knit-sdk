// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { KnitActivePost } from "@webbel/knit-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitPostCard } from "./KnitPostList";
import type { KnitPostCardProps } from "./customization";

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
  body: "Some **bold** body",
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

const IMAGE = "![pic](https://x.test/a.png)";

function renderCard(post: Partial<KnitActivePost>, props: Partial<KnitPostCardProps> = {}) {
  return render(
    <KnitPostCard
      post={{ ...POST, ...post }}
      isOwner={false}
      postHref="/posts/hello"
      bodyDisplay="excerpt"
      {...props}
    />,
  );
}

const excerptOf = (container: HTMLElement) => container.querySelector(".knit-post-excerpt");

describe("KnitPostCard bodyDisplay", () => {
  it("renders the whole Markdown body by default", () => {
    const { container } = renderCard({ excerpt: "Admin" }, { bodyDisplay: undefined });
    expect(container.querySelector(".knit-markdown strong")?.textContent).toBe("bold");
    expect(excerptOf(container)).toBeNull();
  });

  it("builds a plain-text excerpt from the body", () => {
    const { container } = renderCard({});
    expect(excerptOf(container)?.textContent).toBe("Some bold body");
    expect(container.querySelector(".knit-markdown")).toBeNull();
  });

  it("prefers the admin-written excerpt, verbatim as text when within the limit", () => {
    const excerpt = `**${"a".repeat(158)}`;
    const { container } = renderCard({ excerpt });
    expect(excerptOf(container)?.textContent).toBe(excerpt);
  });

  it("cuts a body-built excerpt at excerptLength", () => {
    const { container } = renderCard({}, { excerptLength: 6 });
    expect(excerptOf(container)?.textContent).toBe("Some…");
  });

  it("cuts an admin excerpt at excerptLength, floored", () => {
    const { container } = renderCard({ excerpt: "abcdefgh" }, { excerptLength: 5.9 });
    expect(excerptOf(container)?.textContent).toBe("abcd…");
  });

  it("falls back to 160 for an invalid excerptLength", () => {
    for (const excerptLength of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      const { container } = renderCard({ excerpt: "a".repeat(300) }, { excerptLength });
      expect(excerptOf(container)?.textContent).toBe(`${"a".repeat(159)}…`);
      cleanup();
    }
  });

  it("ignores excerptLength in full mode", () => {
    const { container } = renderCard({}, { bodyDisplay: "full", excerptLength: 3 });
    expect(container.querySelector(".knit-markdown")?.textContent).toBe("Some bold body");
  });

  it("shows a locked post's admin excerpt untruncated", () => {
    const { container } = renderCard(
      { locked: true, excerpt: "A long teaser" },
      { excerptLength: 3 },
    );
    expect(excerptOf(container)?.textContent).toBe("A long teaser");
  });

  it("treats a whitespace-only excerpt as absent", () => {
    const { container } = renderCard({ excerpt: "   " });
    expect(excerptOf(container)?.textContent).toBe("Some bold body");
  });

  it("shows a locked post the same way in both modes", () => {
    const locked = { locked: true, excerpt: "Teaser", body: `BODY ${IMAGE}` };
    const full = renderCard(locked, { bodyDisplay: "full" }).container.innerHTML;
    cleanup();
    expect(renderCard(locked).container.innerHTML).toBe(full);
    expect(full).not.toContain("BODY");
  });

  it("shows both the admin excerpt and the body image when there are no attachments", () => {
    const { container } = renderCard({ excerpt: "Admin", body: IMAGE });
    expect(excerptOf(container)?.textContent).toBe("Admin");
    expect(screen.getByRole("button", { name: "pic" })).toBeTruthy();
  });

  it("shows no body image when there are attachments", () => {
    const { container } = renderCard({
      body: IMAGE,
      attachments: [
        { id: "m", key: "k", url: "https://x.test/att.png", contentType: "image/png", size: 1 },
      ],
    });
    expect(container.querySelectorAll(".knit-attachments-grid img")).toHaveLength(1);
    expect(container.innerHTML).not.toContain("x.test/a.png");
  });

  it("passes a clicked body image to onImageClick", () => {
    const onImageClick = vi.fn();
    renderCard({ body: IMAGE }, { onImageClick });
    fireEvent.click(screen.getByRole("button", { name: "pic" }));
    expect(onImageClick).toHaveBeenCalledWith(
      expect.objectContaining({ url: "https://x.test/a.png", alt: "pic" }),
    );
  });

  it("renders no paragraph for an empty body", () => {
    const { container } = renderCard({ body: "" });
    expect(excerptOf(container)).toBeNull();
  });

  it("links an untitled post even with showReadMore={false}, but not a titled one", () => {
    renderCard({ title: null }, { showReadMore: false });
    expect(screen.getByRole("link", { name: /Read more/ })).toBeTruthy();
    cleanup();
    renderCard({}, { showReadMore: false });
    expect(screen.queryByRole("link", { name: /Read more/ })).toBeNull();
  });
});
