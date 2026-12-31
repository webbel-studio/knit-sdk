// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { type KnitActivePost, KnitClient } from "@webbel/knit-core";
import { DEFAULT_KNIT_MESSAGES, type KnitMessagesOverride } from "@webbel/knit-ui-shared";
import { spaceTypes } from "@webbel/knit-ui-shared/testing";
import type { JSX } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import { SiteAdmin } from "../primitives/SiteAdmin";
import { KnitPostDetail } from "./KnitPostDetail";
import { KnitPostList } from "./KnitPostList";
import { KnitThreadSection } from "./KnitThreadSection";

// Every lazy chunk fails to load, as in an old tab after a deploy or on a dropped connection
vi.mock("./KnitPostEditor", () => {
  throw new Error("Failed to fetch dynamically imported module");
});
vi.mock("./KnitOwnerPanel", () => {
  throw new Error("Failed to fetch dynamically imported module");
});
vi.mock("./KnitProfileModal", () => {
  throw new Error("Failed to fetch dynamically imported module");
});
vi.mock("./KnitReportModal", () => {
  throw new Error("Failed to fetch dynamically imported module");
});

const { loadFailed, reload, close } = DEFAULT_KNIT_MESSAGES.common;

beforeEach(() => {
  // Errors caught by a boundary are reported to console.error
  vi.spyOn(console, "error").mockImplementation(() => {});
});

let fetchSpy: ReturnType<typeof vi.fn<typeof fetch>>;

/** Waits until the session and the admin refetch of the detail post have settled (the card is re-rendered then) */
async function settled(refetchesPost = false): Promise<void> {
  await screen.findByRole("button", { name: DEFAULT_KNIT_MESSAGES.ownerPanel.triggerAriaLabel });
  if (refetchesPost) {
    await waitFor(() =>
      expect(fetchSpy.mock.calls.some(([u]) => String(u).includes("/v1/posts/pst_1"))).toBe(true),
    );
  }
  await new Promise((r) => setTimeout(r, 50));
}

/** Opens the "⋯" menu of the first post card. */
async function openPostMenu(): Promise<void> {
  fireEvent.click(await screen.findByRole("button", { name: "More actions" }));
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const author = (id: string, name: string) => ({
  id,
  name,
  handle: null,
  image: null,
  bio: "",
  websiteUrl: null,
  isDeleted: false,
});

const POST = {
  id: "pst_1",
  siteId: "s",
  space: "club",
  typeKey: "post",
  fields: {},
  parentId: null,
  rootId: null,
  authorId: "owner",
  author: author("owner", "Owner"),
  title: "Hello",
  slug: "hello",
  body: "body",
  collection: "default",
  tags: [],
  attachments: [],
  status: "published",
  replyPolicy: "open",
  replyCount: 1,
  isDeleted: false,
  deletedBy: null,
  publishedAt: "2026-12-01T00:00:00.000Z",
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
} as KnitActivePost;

const COMMENT = {
  ...POST,
  id: "cmt_1",
  typeKey: "reply",
  parentId: POST.id,
  rootId: POST.id,
  authorId: "other",
  author: author("other", "Reader"),
  title: null,
  slug: null,
  body: "a comment",
  replyCount: 0,
};

function renderWith(children: () => JSX.Element, messages?: KnitMessagesOverride) {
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
        session: {
          user: { id: "owner", name: "Me", role: "owner", canManageSite: true },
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
            readableBy: "anyone",
            writableBy: "admins",
            lockedMode: "hide",
            defaultReplyPolicy: "open",
            maxReplyDepth: 1,
          },
        ],
      });
    }
    if (path === "/v1/posts") {
      // Replies are listed from the same endpoint, filtered by the root post
      const isReplies = String(input).includes(POST.id);
      return json({ items: [isReplies ? COMMENT : POST], nextCursor: null, hasMore: false });
    }
    // The detail page refetches its post by ID
    if (path === `/v1/posts/${POST.id}`) return json({ post: POST });
    return json({ items: [], total: 0, collections: [], tags: [], pendingCount: 0 });
  });
  const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
  fetchSpy = fetchImpl;
  return render(() => (
    <KnitProvider
      publishableKey="pk"
      apiUrl="https://api.example.com"
      client={client}
      messages={messages}
    >
      <p>host app content</p>
      <SiteAdmin.Root>{children()}</SiteAdmin.Root>
    </KnitProvider>
  ));
}

const list = () => (
  <KnitPostList space="club" initialPosts={{ items: [POST], nextCursor: null, hasMore: false }} />
);

async function expectFallbackThenClose() {
  expect((await screen.findByRole("alert")).textContent).toBe(loadFailed);
  expect(screen.getByRole("button", { name: reload })).toBeTruthy();
  expect(screen.getByText("host app content")).toBeTruthy();
  // The inline fallback has one "Close" button; the dialog also has the backdrop button
  const buttons = screen.getAllByRole("button", { name: close });
  fireEvent.click(buttons[buttons.length - 1] as HTMLElement);
  expect(screen.queryByRole("alert")).toBeNull();
}

describe("a lazy chunk that fails to load", () => {
  it("keeps the post list when the new-post editor cannot load", async () => {
    renderWith(list);
    fireEvent.click(
      await screen.findByRole("button", { name: DEFAULT_KNIT_MESSAGES.postList.newPost }),
    );
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByText("Hello")).toBeTruthy();
    await expectFallbackThenClose();
  });

  it("brings the post back after closing the failed inline editor in the list", async () => {
    renderWith(list);
    await settled();
    await openPostMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Edit" }));
    await expectFallbackThenClose();
    expect(screen.getByText("Hello")).toBeTruthy();
  });

  it("keeps the post list when the owner panel cannot load", async () => {
    renderWith(list);
    fireEvent.click(
      await screen.findByRole("button", {
        name: DEFAULT_KNIT_MESSAGES.ownerPanel.triggerAriaLabel,
      }),
    );
    expect(await screen.findByRole("dialog", { name: loadFailed })).toBeTruthy();
    expect(screen.getByText("Hello")).toBeTruthy();
    await expectFallbackThenClose();
  });

  it("keeps the post list when the profile modal cannot load, and closes on Escape", async () => {
    renderWith(list);
    await settled();
    // The toolbar chip and the post's author button both open the profile
    fireEvent.click((await screen.findAllByRole("button", { name: /Owner/ }))[0] as HTMLElement);
    expect(await screen.findByRole("dialog", { name: loadFailed })).toBeTruthy();
    expect(screen.getByText("Hello")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("brings the post back after closing the failed editor on the detail page", async () => {
    renderWith(() => <KnitPostDetail initialPost={POST} showThread={false} />);
    await settled(true);
    await openPostMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Edit" }));
    await expectFallbackThenClose();
    expect(screen.getByText("Hello")).toBeTruthy();
  });

  it("keeps the comments when the profile modal cannot load", async () => {
    renderWith(() => <KnitThreadSection post={POST} />);
    fireEvent.click(await screen.findByRole("button", { name: /Reader/ }));
    expect(await screen.findByRole("dialog", { name: loadFailed })).toBeTruthy();
    expect(screen.getByText("a comment")).toBeTruthy();
    await expectFallbackThenClose();
  });

  it("keeps the comments when the report modal cannot load", async () => {
    renderWith(() => <KnitThreadSection post={POST} />);
    await screen.findByText("a comment");
    fireEvent.click(await screen.findByRole("button", { name: "More actions" }));
    fireEvent.click(
      await screen.findByRole("menuitem", { name: DEFAULT_KNIT_MESSAGES.comments.report }),
    );
    await expectFallbackThenClose();
    expect(screen.getByText("a comment")).toBeTruthy();
  });

  it("shows the texts the host site passes, and reloads the page", async () => {
    const reloadPage = vi.spyOn(window.location, "reload").mockImplementation(() => {});
    renderWith(list, { common: { loadFailed: "Custom failure", reload: "Custom reload" } });
    fireEvent.click(
      await screen.findByRole("button", { name: DEFAULT_KNIT_MESSAGES.postList.newPost }),
    );
    expect((await screen.findByRole("alert")).textContent).toBe("Custom failure");
    fireEvent.click(screen.getByRole("button", { name: "Custom reload" }));
    expect(reloadPage).toHaveBeenCalledTimes(1);
  });
});
