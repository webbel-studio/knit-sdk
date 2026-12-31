import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { type KnitActivePost, KnitClient } from "@webbel/knit-core";
import { spaceTypes } from "@webbel/knit-ui-shared/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import { KnitPostCard, KnitPostList } from "./KnitPostList";

afterEach(cleanup);

const POST = {
  id: "pst_1",
  siteId: "s",
  space: "blog",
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
  body: "# Heading\n\nThis is **bold** body text with `code`.",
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

describe("KnitPostCard excerpt mode (Solid)", () => {
  it("renders a plain-text excerpt in excerpt mode", () => {
    render(() => (
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.test"
        tokenStorage={null}
        initialData={{
          site: { id: "s", name: "S", iconUrl: null, ngWords: [] },
          session: { user: null, role: "guest" },
        }}
      >
        <KnitPostCard
          post={POST}
          isOwner={false}
          postHref="/posts/hello"
          bodyDisplay="excerpt"
          excerptLength={24}
        />
      </KnitProvider>
    ));
    expect(screen.getByText(/Heading This is bold/)).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Heading" })).toBeNull();
  });

  it("shows Read more for untitled posts in excerpt mode even when showReadMore is false", () => {
    render(() => (
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.test"
        tokenStorage={null}
        initialData={{
          site: { id: "s", name: "S", iconUrl: null, ngWords: [] },
          session: { user: null, role: "guest" },
        }}
      >
        <KnitPostCard
          post={{ ...POST, title: null }}
          isOwner={false}
          postHref="/posts/hello"
          bodyDisplay="excerpt"
          showReadMore={false}
        />
      </KnitProvider>
    ));
    expect(screen.getByRole("link", { name: "Read more →" })).toBeTruthy();
  });

  it("prefers admin excerpt when present and truncates it to excerptLength", () => {
    render(() => (
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.test"
        tokenStorage={null}
        initialData={{
          site: { id: "s", name: "S", iconUrl: null, ngWords: [] },
          session: { user: null, role: "guest" },
        }}
      >
        <KnitPostCard
          post={{ ...POST, excerpt: "Admin teaser text for readers" }}
          isOwner={false}
          postHref="/posts/hello"
          bodyDisplay="excerpt"
          excerptLength={10}
        />
      </KnitProvider>
    ));
    expect(screen.getByText("Admin tea…")).toBeTruthy();
  });

  it("passes normalized excerptLength to custom PostCard in KnitPostList", async () => {
    let receivedLength: number | undefined;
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
          session: { user: null, role: "guest" },
        });
      }
      if (path === "/v1/spaces") {
        return json({
          spaces: [
            {
              key: "blog",
              name: "Blog",
              ...spaceTypes({ title: "optional", slug: "optional" }),
              readableBy: "public",
              writableBy: "admins",
              defaultReplyPolicy: "open",
              maxReplyDepth: 1,
            },
          ],
        });
      }
      return json({ items: [POST], nextCursor: null, hasMore: false });
    });
    const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
    render(() => (
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.test"
        tokenStorage={null}
        client={client}
      >
        <KnitPostList
          space="blog"
          bodyDisplay="excerpt"
          excerptLength={42.9}
          initialPosts={{ items: [POST], nextCursor: null, hasMore: false }}
          components={{
            PostCard: (cardProps) => {
              receivedLength = cardProps.excerptLength;
              return <div data-testid="custom-card">{cardProps.post.title}</div>;
            },
          }}
        />
      </KnitProvider>
    ));
    await waitFor(() => expect(screen.getByTestId("custom-card")).toBeTruthy());
    expect(receivedLength).toBe(42);
    fireEvent.click(screen.getByTestId("custom-card"));
  });
});
