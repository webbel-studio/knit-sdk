import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { type KnitActivePost, KnitClient } from "@webbel/knit-core";
import { spaceTypes } from "@webbel/knit-ui-shared/testing";
import { createSignal } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import type { KnitMarkdownEditorProps } from "../editor/types";
import { useKnitComposer } from "../hooks/useKnitComposer";
import { KnitPostEditor } from "./KnitPostEditor";

afterEach(cleanup);

function TextareaEditor(props: KnitMarkdownEditorProps) {
  return (
    <textarea
      aria-label="Body"
      value={props.value}
      onInput={(e) => props.onChange(e.currentTarget.value)}
    />
  );
}

const BASE_POST = {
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
  title: "Existing Title",
  slug: "existing-title",
  body: "Existing body",
  collection: "default",
  tags: ["existing"],
  attachments: [],
  status: "published",
  replyPolicy: "open",
  isDeleted: false,
  deletedBy: null,
  publishedAt: "2026-12-01T00:00:00.000Z",
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
} as KnitActivePost;

function makeClient(onPost?: (body: Record<string, unknown>, method: string) => void) {
  const json = (body: unknown) =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
    const path = new URL(String(input), "http://x").pathname.replace("/api/knit", "");
    if (init?.method === "POST" || init?.method === "PATCH") {
      const parsed = JSON.parse(String(init.body)) as Record<string, unknown>;
      onPost?.(parsed, init.method);
      return json({ post: { ...BASE_POST, ...parsed } });
    }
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
            ...spaceTypes({ title: "optional", slug: "optional", excerpt: "optional" }),
            readableBy: "public",
            writableBy: "admins",
            defaultReplyPolicy: "open",
            maxReplyDepth: 1,
          },
        ],
      });
    }
    return json({ collections: [], tags: [] });
  });
  return new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
}

describe("KnitPostEditor field visibility and defaultValues (Solid)", () => {
  it("shows only visibleFields and hides the draft button when showDraftButton is false", async () => {
    const client = makeClient();
    render(() => (
      <KnitProvider
        publishableKey="pk"
        apiUrl="https://api.example.test"
        client={client}
        markdownEditor={TextareaEditor}
      >
        <KnitPostEditor
          space="club"
          visibleFields={["title"]}
          showDraftButton={false}
          onSaved={() => {}}
        />
      </KnitProvider>
    ));

    expect(await screen.findByPlaceholderText(/Title/)).toBeTruthy();
    expect(screen.queryByPlaceholderText(/Slug/)).toBeNull();
    expect(screen.queryByLabelText("Excerpt")).toBeNull();
    expect(screen.queryByLabelText("Admin labels")).toBeNull();
    expect(screen.queryByRole("button", { name: "Save draft" })).toBeNull();
  });

  it("hides hiddenFields and sends defaultValues for hidden fields on create", async () => {
    let submitted: Record<string, unknown> | undefined;
    const client = makeClient((body) => {
      submitted = body;
    });
    render(() => (
      <KnitProvider
        publishableKey="pk"
        apiUrl="https://api.example.test"
        client={client}
        markdownEditor={TextareaEditor}
      >
        <KnitPostEditor
          space="club"
          hiddenFields={["title", "slug", "tags", "replyPolicy", "excerpt", "adminLabels"]}
          defaultValues={{
            title: "Preset Title",
            slug: "preset-slug",
            tags: ["preset"],
            replyPolicy: "closed",
            excerpt: "Preset excerpt",
            adminLabels: ["triage"],
          }}
          onSaved={() => {}}
        />
      </KnitProvider>
    ));

    await screen.findByRole("button", { name: "Save draft" });
    expect(screen.queryByPlaceholderText(/Title/)).toBeNull();
    fireEvent.input(screen.getByLabelText("Body"), { target: { value: "Hello world" } });
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));

    await waitFor(() => expect(submitted).toBeDefined());
    expect(submitted).toMatchObject({
      title: "Preset Title",
      slug: "preset-slug",
      tags: ["preset"],
      replyPolicy: "closed",
      excerpt: "Preset excerpt",
      adminLabels: ["triage"],
      body: "Hello world",
    });
  });

  it("fills untouched excerpt and adminLabels when they arrive late on initialPost", async () => {
    let submitted: Record<string, unknown> | undefined;
    const client = makeClient((body) => {
      submitted = body;
    });
    const [post, setPost] = createSignal<KnitActivePost>(BASE_POST);

    function Harness() {
      const composer = useKnitComposer(() => ({ initialPost: post() }));
      return (
        <div>
          <input
            aria-label="Excerpt"
            value={composer.excerpt}
            onInput={(e) => composer.setExcerpt(e.currentTarget.value)}
          />
          <input
            aria-label="Admin labels"
            value={composer.adminLabels}
            onInput={(e) => composer.setAdminLabels(e.currentTarget.value)}
          />
          <button type="button" onClick={() => void composer.submit()}>
            save
          </button>
        </div>
      );
    }

    render(() => (
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.test" client={client}>
        <Harness />
      </KnitProvider>
    ));

    // Wait for session bootstrap
    await new Promise((r) => setTimeout(r, 30));
    expect((screen.getByLabelText("Excerpt") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Admin labels") as HTMLInputElement).value).toBe("");

    // Admin fields arrive late
    setPost({ ...BASE_POST, excerpt: "Late excerpt", adminLabels: ["bug", "urgent"] });
    await waitFor(() =>
      expect((screen.getByLabelText("Excerpt") as HTMLInputElement).value).toBe("Late excerpt"),
    );
    expect((screen.getByLabelText("Admin labels") as HTMLInputElement).value).toBe("bug, urgent");

    // Untouched values are not sent back when saving
    fireEvent.click(screen.getByRole("button", { name: "save" }));
    await waitFor(() => expect(submitted).toBeDefined());
    expect(submitted).not.toHaveProperty("excerpt");
    expect(submitted).not.toHaveProperty("adminLabels");
  });

  it("does not overwrite excerpt when the user edited it before late arrival", async () => {
    const client = makeClient();
    const [post, setPost] = createSignal<KnitActivePost>(BASE_POST);

    function Harness() {
      const composer = useKnitComposer(() => ({ initialPost: post() }));
      return (
        <input
          aria-label="Excerpt"
          value={composer.excerpt}
          onInput={(e) => composer.setExcerpt(e.currentTarget.value)}
        />
      );
    }

    render(() => (
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.test" client={client}>
        <Harness />
      </KnitProvider>
    ));

    const input = screen.getByLabelText("Excerpt") as HTMLInputElement;
    fireEvent.input(input, { target: { value: "My edit" } });
    setPost({ ...BASE_POST, excerpt: "Late server excerpt" });
    await new Promise((r) => setTimeout(r, 30));
    expect(input.value).toBe("My edit");
  });
});
