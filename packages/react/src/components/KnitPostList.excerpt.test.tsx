// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { type KnitActivePost, KnitClient } from "@webbel/knit-core";
import { spaceTypes } from "@webbel/knit-ui-shared/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import { openPostMenu } from "../testing/openPostMenu";
import type { KnitPostEditorProps } from "./KnitPostEditor";
import { KnitPostList, type KnitPostListProps } from "./KnitPostList";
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

function renderList(props: Partial<KnitPostListProps>) {
  const user = { id: "owner", name: "Owner", role: "owner", capabilities: ["content"] };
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
        session: { user, role: "owner" },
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
    if (path === "/v1/posts") return json({ items: [POST], nextCursor: null, hasMore: false });
    return json({ items: [], total: 0, collections: [], tags: [], pendingCount: 0 });
  });
  const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
  return render(
    <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
      <KnitPostList
        space="club"
        initialPosts={{ items: [POST], nextCursor: null, hasMore: false }}
        {...props}
      />
    </KnitProvider>,
  );
}

describe("KnitPostList bodyDisplay", () => {
  it("reaches the default card", () => {
    const { container } = renderList({ bodyDisplay: "excerpt" });
    expect(container.querySelector(".knit-post-excerpt")?.textContent).toBe("Some bold body");
  });

  it("reaches a custom PostCard", () => {
    const PostCard = ({ bodyDisplay }: KnitPostCardProps) => <p>mode:{bodyDisplay}</p>;
    renderList({ bodyDisplay: "excerpt", components: { PostCard } });
    expect(screen.getByText("mode:excerpt")).toBeTruthy();
  });

  it("applies excerptLength in the default card", () => {
    const { container } = renderList({ bodyDisplay: "excerpt", excerptLength: 6 });
    expect(container.querySelector(".knit-post-excerpt")?.textContent).toBe("Some…");
  });

  it("passes excerptLength to a custom PostCard", () => {
    const PostCard = ({ excerptLength }: KnitPostCardProps) => <p>length:{excerptLength}</p>;
    renderList({ excerptLength: 42, components: { PostCard } });
    expect(screen.getByText("length:42")).toBeTruthy();
  });

  it("passes a custom PostCard the default or normalized excerptLength", () => {
    const PostCard = ({ excerptLength }: KnitPostCardProps) => <p>length:{excerptLength}</p>;
    for (const [excerptLength, expected] of [
      [undefined, 160],
      [5.9, 5],
      [0, 160],
      [Number.NaN, 160],
    ] as const) {
      renderList({ excerptLength, components: { PostCard } });
      expect(screen.getByText(`length:${expected}`)).toBeTruthy();
      cleanup();
    }
  });

  it("opens the editor with the full body from an excerpt card", async () => {
    const PostEditor = ({ initialPost }: KnitPostEditorProps) => <p>editing:{initialPost?.body}</p>;
    renderList({ bodyDisplay: "excerpt", components: { PostEditor } });
    await openPostMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit" }));
    await waitFor(() => expect(screen.getByText(`editing:${POST.body}`)).toBeTruthy());
  });
});
