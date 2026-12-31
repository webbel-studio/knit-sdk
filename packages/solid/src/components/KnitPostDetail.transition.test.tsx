import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { type KnitActivePost, KnitClient } from "@webbel/knit-core";
import { spaceTypes } from "@webbel/knit-ui-shared/testing";
import { createSignal } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import { KnitPostDetail } from "./KnitPostDetail";

afterEach(cleanup);

const POST = {
  id: "pst_a",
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
  slug: "a",
  body: "first post body",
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
} as KnitActivePost;
const OTHER = { ...POST, id: "pst_b", slug: "b", body: "second post body" } as KnitActivePost;

function setup() {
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
        session: {
          user: { id: "u1", name: "Alice", role: "editor", canManageSite: true },
          role: "editor",
        },
      });
    }
    if (path === "/v1/spaces") {
      return json({
        spaces: [
          {
            key: "book",
            name: "Book",
            ...spaceTypes({ title: "none", slug: "none" }),
            readableBy: "public",
            writableBy: "signedIn",
            defaultReplyPolicy: "closed",
            maxReplyDepth: 1,
          },
        ],
      });
    }
    // Admins refetch the post to get its admin-only fields
    if (path === "/v1/posts/a") return json({ post: POST });
    if (path === "/v1/posts/b") return json({ post: OTHER });
    return json({ ok: true, items: [], collections: [], tags: [], pendingCount: 0 });
  });
  const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
  const [post, setPost] = createSignal<KnitActivePost>(POST);
  render(() => (
    <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
      <KnitPostDetail initialPost={post()} />
    </KnitProvider>
  ));
  return { setPost };
}

describe("KnitPostDetail on a changed initialPost", () => {
  it("shows the new post when the id changes, and drops the editing state", async () => {
    const { setPost } = setup();
    expect(await screen.findByText("first post body")).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "More actions" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Edit" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "More actions" })).toBeNull());

    setPost(OTHER);
    expect(await screen.findByText("second post body")).toBeTruthy();
    expect(screen.queryByText("first post body")).toBeNull();
    // Back to the read view of the new post: the previous post's editing state is gone
    expect(await screen.findByRole("button", { name: "More actions" })).toBeTruthy();
  });

  it("keeps the state when only the object identity changes (same id)", async () => {
    const { setPost } = setup();
    fireEvent.click(await screen.findByRole("button", { name: "More actions" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Edit" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "More actions" })).toBeNull());

    setPost({ ...POST, body: "revalidated body" });
    // Still editing, and the revalidated object is not applied
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole("button", { name: "More actions" })).toBeNull();
    expect(screen.queryByText("revalidated body")).toBeNull();
  });
});
