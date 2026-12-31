import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { type KnitActivePost, KnitClient } from "@webbel/knit-core";
import type { KnitMessagesOverride } from "@webbel/knit-ui-shared";
import { spaceTypes } from "@webbel/knit-ui-shared/testing";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import { KnitPostDetail } from "./KnitPostDetail";
import { KnitPostEditor } from "./KnitPostEditor";
import { KnitPostList } from "./KnitPostList";
import { KnitThreadSection } from "./KnitThreadSection";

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

type Who = "anon" | "reader" | "owner";

function renderWith(
  ui: () => JSX.Element,
  options: { who?: Who; messages?: KnitMessagesOverride; posts?: KnitActivePost[]; more?: boolean },
) {
  const { who = "anon", messages, posts = [], more = false } = options;
  const json = (body: unknown) =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (input) => {
    const path = new URL(String(input), "http://x").pathname.replace("/api/knit", "");
    if (path === "/v1/site") {
      return json({
        site: { id: "s", name: "My Site", iconUrl: null, spaces: { nonPublic: true } },
        session:
          who === "anon"
            ? { user: null, role: "guest" }
            : {
                user: { id: "u", name: "U", role: who, canManageSite: who === "owner" },
                role: who,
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
            readableBy: "public",
            writableBy: "admins",
            lockedMode: "hide",
            defaultReplyPolicy: "open",
            maxReplyDepth: 1,
          },
        ],
      });
    }
    if (path === "/v1/posts") {
      return json({ items: posts, nextCursor: more ? "c" : null, hasMore: more });
    }
    if (path === "/v1/collections") {
      return json({
        collections: [
          { collection: "news", count: 1 },
          { collection: "blog/a", count: 1 },
        ],

        tags: [],
      });
    }
    return json({ items: [], total: 0, collections: [], tags: [], pendingCount: 0 });
  });
  const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
  render(() => (
    <KnitProvider
      publishableKey="pk"
      apiUrl="https://api.example.com"
      client={client}
      messages={messages}
    >
      {ui()}
    </KnitProvider>
  ));
}

/** The markdown editor draws its placeholder as a textarea attribute or as text, depending on its mode */
async function expectPlaceholder(text: string) {
  // The editor chunk loads lazily, so wait for its placeholder to appear
  await waitFor(
    () => {
      const asAttribute = screen.queryAllByPlaceholderText(text).length > 0;
      const asText = screen.queryAllByText(text).length > 0;
      expect(asAttribute || asText).toBe(true);
    },
    { timeout: 5000 },
  );
}

describe("KnitThreadSection texts", () => {
  it("uses the default heading and empty text without props", async () => {
    renderWith(() => <KnitThreadSection post={POST} />, {});
    expect(await screen.findByText("Comments (0)")).toBeTruthy();
    expect(await screen.findByText("No comments yet.")).toBeTruthy();
  });

  it("prefers messages over the default, and the prop over messages", async () => {
    renderWith(() => <KnitThreadSection post={POST} title="Thoughts" />, {
      messages: { comments: { title: () => "From messages", empty: "Nothing from messages" } },
    });
    expect(await screen.findByText("Thoughts")).toBeTruthy();
    expect(screen.queryByText("From messages")).toBeNull();
    // `empty` is not set as a prop, so messages applies
    expect(await screen.findByText("Nothing from messages")).toBeTruthy();
  });

  it("passes the count to a function title", async () => {
    renderWith(() => <KnitThreadSection post={POST} title={(count) => `${count} replies`} />, {});
    expect(await screen.findByText("0 replies")).toBeTruthy();
  });

  it("hides the heading and the empty text with null", async () => {
    const { container } = (() => {
      renderWith(() => <KnitThreadSection post={POST} title={null} empty={null} />, {});
      return { container: document.body };
    })();
    await screen.findByRole("region");
    expect(container.querySelector(".knit-comments-header")).toBeNull();
    expect(container.querySelector(".knit-comments-empty")).toBeNull();
  });

  it("overrides the comment box placeholder and submit label", async () => {
    renderWith(
      () => <KnitThreadSection post={POST} placeholder="Say something" submitLabel="Send" />,
      {
        who: "owner",
      },
    );
    expect(await screen.findByRole("button", { name: "Send" })).toBeTruthy();
    await expectPlaceholder("Say something");
  });
});

const REPLY = {
  ...POST,
  id: "pst_r1",
  parentId: POST.id,
  rootId: POST.id,
  title: null,
  slug: null,
  body: "a reply",
} as unknown as KnitActivePost;

describe("KnitThreadSection signed-out texts", () => {
  it("applies loginToComment to the new-comment box and to reply boxes, not placeholder or submitLabel", async () => {
    renderWith(
      () => (
        <KnitThreadSection
          post={POST}
          loginToComment="Join in"
          placeholder="Say something"
          submitLabel="Send"
        />
      ),
      { posts: [REPLY] },
    );
    expect(await screen.findByText("a reply")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Join in" }).length).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "Reply" }));
    expect((await screen.findAllByRole("button", { name: "Join in" })).length).toBe(2);
    expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
    // Only the new-comment box uses it; the reply box keeps messages.comments.replyPlaceholder
    await waitFor(() =>
      expect(
        screen.queryAllByPlaceholderText("Say something").length +
          screen.queryAllByText("Say something").length,
      ).toBe(1),
    );
    expect(screen.queryByRole("button", { name: "Sign in to comment" })).toBeNull();
  });

  it("falls back to the default for empty button texts instead of drawing an empty button", async () => {
    renderWith(() => <KnitThreadSection post={POST} loginToComment={null} />, {});
    expect(await screen.findByRole("button", { name: "Sign in to comment" })).toBeTruthy();
  });

  it("keeps the default submit label for an empty value, for a signed-in reader", async () => {
    renderWith(() => <KnitThreadSection post={POST} submitLabel={false} />, { who: "owner" });
    expect(await screen.findByRole("button", { name: "Post comment" })).toBeTruthy();
    cleanup();
    renderWith(() => <KnitThreadSection post={POST} submitLabel="" />, { who: "owner" });
    expect(await screen.findByRole("button", { name: "Post comment" })).toBeTruthy();
  });

  it("renders a block element passed as empty without nesting it in a paragraph", async () => {
    renderWith(
      () => <KnitThreadSection post={POST} empty={<div data-testid="rich-empty">None yet</div>} />,
      {},
    );
    const el = await screen.findByTestId("rich-empty");
    expect(el.closest("p")).toBeNull();
  });

  it("hides the heading when the function title returns undefined or true", async () => {
    renderWith(() => <KnitThreadSection post={POST} title={() => undefined} />, {});
    await screen.findByRole("region");
    expect(document.body.querySelector(".knit-comments-header")).toBeNull();
    cleanup();
    renderWith(() => <KnitThreadSection post={POST} title={() => true} />, {});
    await screen.findByRole("region");
    expect(document.body.querySelector(".knit-comments-header")).toBeNull();
  });

  it("hides the heading when the function title returns null or an empty string", async () => {
    renderWith(() => <KnitThreadSection post={POST} title={() => null} />, {});
    await screen.findByRole("region");
    expect(document.body.querySelector(".knit-comments-header")).toBeNull();
    cleanup();
    renderWith(() => <KnitThreadSection post={POST} title="" />, {});
    await screen.findByRole("region");
    expect(document.body.querySelector(".knit-comments-header")).toBeNull();
  });
});

const LIST_POSTS = { items: [POST], nextCursor: null, hasMore: false };

describe("KnitPostList texts", () => {
  it("overrides the new-post button and load more for a writer", async () => {
    renderWith(
      () => (
        <KnitPostList
          space="club"
          newPost="+ Write"
          loadMore="More please"
          initialPosts={{ items: [POST], nextCursor: "c", hasMore: true }}
        />
      ),
      { who: "owner", posts: [POST], more: true },
    );
    expect(await screen.findByRole("button", { name: "+ Write" })).toBeTruthy();
    expect(await screen.findByRole("button", { name: "More please" })).toBeTruthy();
  });

  it("keeps the default for empty button texts", async () => {
    renderWith(
      () => (
        <KnitPostList
          space="club"
          newPost={null}
          loadMore={""}
          initialPosts={{ items: [POST], nextCursor: "c", hasMore: true }}
        />
      ),
      { who: "owner", posts: [POST], more: true },
    );
    expect(await screen.findByRole("button", { name: "+ New post" })).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Load more" })).toBeTruthy();
  });

  it("shows the site name to a signed-out reader, the prop over it, and nothing for null", async () => {
    renderWith(() => <KnitPostList space="club" initialPosts={LIST_POSTS} />, { posts: [POST] });
    expect(await screen.findByText("My Site")).toBeTruthy();
    cleanup();
    renderWith(() => <KnitPostList space="club" title="Our posts" initialPosts={LIST_POSTS} />, {
      posts: [POST],
    });
    expect(await screen.findByText("Our posts")).toBeTruthy();
    expect(screen.queryByText("My Site")).toBeNull();
    cleanup();
    renderWith(() => <KnitPostList space="club" title={null} initialPosts={LIST_POSTS} />, {
      posts: [POST],
    });
    expect(await screen.findByText("Hello")).toBeTruthy();
    expect(screen.queryByText("My Site")).toBeNull();
    expect(document.body.querySelector(".knit-toolbar .knit-muted")).toBeNull();
  });

  it("overrides the all-collections pill, also under collectionPrefix", async () => {
    renderWith(
      () => <KnitPostList space="club" allCollections="Everything" initialPosts={LIST_POSTS} />,
      {
        posts: [POST],
      },
    );
    expect(await screen.findByRole("button", { name: "Everything" })).toBeTruthy();
    cleanup();
    renderWith(() => <KnitPostList space="club" initialPosts={LIST_POSTS} />, { posts: [POST] });
    expect(await screen.findByRole("button", { name: "All" })).toBeTruthy();
    cleanup();
    renderWith(
      () => (
        <KnitPostList
          space="club"
          collectionPrefix="blog"
          allCollections="Everything"
          initialPosts={LIST_POSTS}
        />
      ),
      { posts: [POST] },
    );
    expect(await screen.findByRole("button", { name: "Everything" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^All in blog/ })).toBeNull();
    cleanup();
    renderWith(
      () => <KnitPostList space="club" collectionPrefix="blog" initialPosts={LIST_POSTS} />,
      {
        posts: [POST],
      },
    );
    expect(await screen.findByRole("button", { name: /^All in blog/ })).toBeTruthy();
  });

  it("does not show the heading to a signed-in reader (their own chip is shown instead)", async () => {
    renderWith(() => <KnitPostList space="club" title="Our posts" initialPosts={LIST_POSTS} />, {
      who: "reader",
      posts: [POST],
    });
    expect(await screen.findByText("Hello")).toBeTruthy();
    await waitFor(() => expect(screen.queryByText("Our posts")).toBeNull());
  });
});

describe("KnitPostDetail back link", () => {
  it("overrides the text and hides the link with null", async () => {
    renderWith(
      () => <KnitPostDetail initialPost={POST} backHref="/posts" backToList="All posts" />,
      {},
    );
    expect(await screen.findByRole("link", { name: "All posts" })).toBeTruthy();
    cleanup();
    renderWith(() => <KnitPostDetail initialPost={POST} backHref="/posts" backToList="" />, {});
    expect(await screen.findByText("Hello")).toBeTruthy();
    expect(document.body.querySelector(".knit-post-permalink")).toBeNull();
    cleanup();
    renderWith(() => <KnitPostDetail initialPost={POST} backHref="/posts" backToList={null} />, {});
    expect(await screen.findByText("Hello")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Back/ })).toBeNull();
  });
});

describe("KnitPostEditor placeholders", () => {
  it("overrides the title, body and tag placeholders over messages", async () => {
    renderWith(
      () => (
        <KnitPostEditor
          space="club"
          onSaved={() => {}}
          titlePlaceholder="My title"
          bodyPlaceholder="My body"
          tagInputPlaceholder="My tags"
        />
      ),
      { who: "owner", messages: { postEditor: { titlePlaceholder: "From messages" } } },
    );
    expect(await screen.findByPlaceholderText("My title")).toBeTruthy();
    expect(await screen.findByPlaceholderText("My tags")).toBeTruthy();
    expect(screen.queryByPlaceholderText("From messages")).toBeNull();
    await expectPlaceholder("My body");
  });

  it("falls back to messages when the prop is not set", async () => {
    renderWith(() => <KnitPostEditor space="club" onSaved={() => {}} />, {
      who: "owner",
      messages: { postEditor: { titlePlaceholder: "From messages" } },
    });
    expect(await screen.findByPlaceholderText("From messages")).toBeTruthy();
  });
});
