import { cleanup, render, screen, waitFor } from "@solidjs/testing-library";
import { type KnitActivePost, KnitClient } from "@webbel/knit-core";
import { spaceTypes } from "@webbel/knit-ui-shared/testing";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import { KnitPostDetail } from "./KnitPostDetail";
import { KnitPostList } from "./KnitPostList";

afterEach(cleanup);

/** Headline-only shape (no body) fetched during unauthenticated SSR */
const LOCKED = {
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
    name: "",
    handle: null,
    image: null,
    bio: "",
    websiteUrl: null,
    isDeleted: false,
  },
  title: "Members news",
  slug: "news",
  body: "",
  excerpt: "teaser",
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
  replyCount: 0,
  locked: true,
  readableBy: "members",
} as KnitActivePost;

/** refetch: result of the refetch. "slow" never settles (before completion), "fail" fails (after failure) */
function setup(refetch: "slow" | "fail", ui: (post: KnitActivePost) => JSX.Element) {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (input) => {
    const path = new URL(String(input), "http://x").pathname.replace("/api/knit", "");
    if (path === "/v1/site") {
      return json({
        site: { id: "s", name: "S", iconUrl: null },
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
            ...spaceTypes(),
            readableBy: "members",
            writableBy: "admins",
            defaultReplyPolicy: "closed",
            maxReplyDepth: 1,
          },
        ],
      });
    }
    if (path === "/v1/posts/news" || path === "/v1/posts") {
      if (refetch === "slow") await new Promise(() => {});
      return json({ code: "INTERNAL", message: "boom" }, 500);
    }
    return json({ ok: true, items: [], collections: [], tags: [], pendingCount: 0 });
  });
  const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
  render(() => (
    <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
      {ui(LOCKED)}
    </KnitProvider>
  ));
}

const noActions = () => {
  for (const name of ["Edit", "Delete", "Unpublish", "Publish"]) {
    expect(screen.queryByRole("button", { name })).toBeNull();
  }
  expect(document.querySelector(".knit-post-owner-actions")).toBeNull();
};

describe("an Owner never gets edit / delete / publish on a locked (headline-only) post", () => {
  for (const mode of ["slow", "fail"] as const) {
    const when = mode === "slow" ? "before the refetch finishes" : "after the refetch failed";

    it(`detail: ${when}`, async () => {
      setup(mode, (post) => <KnitPostDetail initialPost={post} />);
      // Wait for the Owner session to resolve before asserting
      await screen.findAllByText("Owner");
      await new Promise((r) => setTimeout(r, 150));
      noActions();
    });

    it(`list: ${when}`, async () => {
      setup(mode, (post) => (
        <KnitPostList
          space="club"
          initialPosts={{ items: [post], nextCursor: null, hasMore: false }}
        />
      ));
      await waitFor(() => expect(screen.getByText("Members news")).toBeTruthy());
      await new Promise((r) => setTimeout(r, 300));
      noActions();
    });
  }
});
