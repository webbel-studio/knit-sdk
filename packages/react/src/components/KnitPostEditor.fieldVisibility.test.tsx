import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
// @vitest-environment happy-dom
import { type KnitActivePost, KnitClient } from "@webbel/knit-core";
import { spaceTypes } from "@webbel/knit-ui-shared/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import { Composer } from "../primitives/Composer";
import { openPostMenu } from "../testing/openPostMenu";
import { KnitPostDetail } from "./KnitPostDetail";
import type { KnitPostEditorProps } from "./KnitPostEditor";
import { KnitPostEditor } from "./KnitPostEditor";
import { KnitPostList } from "./KnitPostList";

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

function makeClient() {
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
            ...spaceTypes({}),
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
      return json({ items: [POST], nextCursor: null, hasMore: false });
    }
    if (path === "/v1/posts/pst_1") return json({ post: POST });
    return json({ items: [], total: 0, collections: [], tags: [], pendingCount: 0 });
  });
  return new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
}

function renderWith(node: React.ReactNode) {
  render(
    <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={makeClient()}>
      {node}
    </KnitProvider>,
  );
}

describe("KnitPostEditor field visibility", () => {
  it("hides the listed fields and the draft button, keeping title and body", async () => {
    renderWith(
      <KnitPostEditor
        space="club"
        hiddenFields={["slug", "collection", "tags", "replyPolicy", "excerpt", "adminLabels"]}
        showDraftButton={false}
        onSaved={() => {}}
      />,
    );
    expect(await screen.findByPlaceholderText("Title (optional)")).toBeTruthy();
    expect(screen.queryByPlaceholderText(/Slug \(optional/)).toBeNull();
    expect(screen.queryByPlaceholderText("e.g. blog/january")).toBeNull();
    expect(screen.queryByText("Tags")).toBeNull();
    expect(screen.queryByText("Comments")).toBeNull();
    expect(screen.queryByLabelText("Excerpt")).toBeNull();
    expect(screen.queryByLabelText("Admin labels")).toBeNull();
    expect(screen.queryByRole("button", { name: "Save draft" })).toBeNull();
    expect(screen.getByRole("button", { name: "Publish" })).toBeTruthy();
  });

  it("shows only the allowlisted fields", async () => {
    renderWith(<KnitPostEditor space="club" visibleFields={["title"]} onSaved={() => {}} />);
    expect(await screen.findByPlaceholderText("Title (optional)")).toBeTruthy();
    expect(screen.queryByPlaceholderText(/Slug \(optional/)).toBeNull();
    expect(screen.queryByText("Tags")).toBeNull();
    expect(screen.queryByText("Comments")).toBeNull();
    // The draft button is not a field, so the allowlist does not hide it
    expect(screen.getByRole("button", { name: "Save draft" })).toBeTruthy();
  });

  it("hides a field listed in both lists when an untyped caller passes both (runtime fallback)", async () => {
    // The type rejects setting both lists; this simulates a JavaScript caller
    const bothLists = {
      visibleFields: ["title", "slug"],
      hiddenFields: ["slug"],
    } as unknown as KnitPostEditorProps;
    renderWith(<KnitPostEditor space="club" {...bothLists} onSaved={() => {}} />);
    expect(await screen.findByPlaceholderText("Title (optional)")).toBeTruthy();
    expect(screen.queryByPlaceholderText(/Slug \(optional/)).toBeNull();
  });

  it("shows everything by default", async () => {
    renderWith(<KnitPostEditor space="club" onSaved={() => {}} />);
    expect(await screen.findByPlaceholderText("Title (optional)")).toBeTruthy();
    expect(screen.getByPlaceholderText(/Slug \(optional/)).toBeTruthy();
    expect(screen.getByText("Tags")).toBeTruthy();
    expect(screen.getByText("Comments")).toBeTruthy();
    expect(screen.getByLabelText("Excerpt")).toBeTruthy();
    expect(screen.getByLabelText("Admin labels")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save draft" })).toBeTruthy();
  });
});

describe("Composer primitives field visibility", () => {
  it("renders nothing for hidden fields", async () => {
    renderWith(
      <Composer.Root
        space="club"
        hiddenFields={["title", "slug", "tags", "replyPolicy", "excerpt", "adminLabels"]}
      >
        <Composer.TitleInput aria-label="title" />
        <Composer.SlugInput aria-label="slug" />
        <Composer.TagInput aria-label="tags" />
        <Composer.ReplyPolicySelect aria-label="reply policy" />
        <Composer.ExcerptInput aria-label="excerpt" />
        <Composer.AdminLabelsInput aria-label="admin labels" />
        <Composer.Submit>save</Composer.Submit>
      </Composer.Root>,
    );
    expect(await screen.findByRole("button", { name: "save" })).toBeTruthy();
    for (const label of ["title", "slug", "tags", "reply policy", "excerpt", "admin labels"]) {
      expect(screen.queryByLabelText(label)).toBeNull();
    }
  });
});

describe("postEditorProps forwarding", () => {
  it("passes field props to the editor a PostList opens, custom editors included", async () => {
    const received: KnitPostEditorProps[] = [];
    function CustomEditor(props: KnitPostEditorProps) {
      received.push(props);
      return <div>custom editor</div>;
    }
    renderWith(
      <KnitPostList
        space="club"
        initialPosts={{ items: [POST], nextCursor: null, hasMore: false }}
        components={{ PostEditor: CustomEditor }}
        postEditorProps={{
          visibleFields: ["title"],
          defaultValues: { replyPolicy: "closed" },
          showDraftButton: false,
        }}
      />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "+ New post" }));
    expect(await screen.findByText("custom editor")).toBeTruthy();
    expect(received[0]?.visibleFields).toEqual(["title"]);
    expect(received[0]?.defaultValues).toEqual({ replyPolicy: "closed" });
    expect(received[0]?.showDraftButton).toBe(false);
    // Internal props still come from the list itself
    expect(received[0]?.space).toBe("club");
  });

  it("passes field props to the editor a PostDetail opens", async () => {
    const received: KnitPostEditorProps[] = [];
    function CustomEditor(props: KnitPostEditorProps) {
      received.push(props);
      return <div>custom editor</div>;
    }
    renderWith(
      <KnitPostDetail
        initialPost={POST}
        components={{ PostEditor: CustomEditor }}
        postEditorProps={{ hiddenFields: ["tags", "excerpt"] }}
      />,
    );
    expect(await screen.findByText("Hello")).toBeTruthy();
    await openPostMenu();
    await waitFor(() => expect(screen.getByRole("menuitem", { name: "Edit" })).toBeTruthy());
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit" }));
    expect(await screen.findByText("custom editor")).toBeTruthy();
    expect(received[0]?.hiddenFields).toEqual(["tags", "excerpt"]);
    expect(received[0]?.initialPost?.id).toBe("pst_1");
  });
});

describe("toggling field visibility", () => {
  it("survives hiddenFields changing between renders", async () => {
    function Harness({ hidden }: { hidden: boolean }) {
      return (
        <Composer.Root space="club" hiddenFields={hidden ? ["replyPolicy"] : []}>
          <Composer.ReplyPolicySelect aria-label="reply policy" />
          <Composer.Submit>save</Composer.Submit>
        </Composer.Root>
      );
    }
    const { rerender } = render(
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={makeClient()}>
        <Harness hidden={false} />
      </KnitProvider>,
    );
    expect(await screen.findByLabelText("reply policy")).toBeTruthy();
    rerender(
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={makeClient()}>
        <Harness hidden />
      </KnitProvider>,
    );
    expect(screen.queryByLabelText("reply policy")).toBeNull();
    rerender(
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={makeClient()}>
        <Harness hidden={false} />
      </KnitProvider>,
    );
    expect(await screen.findByLabelText("reply policy")).toBeTruthy();
  });
});
