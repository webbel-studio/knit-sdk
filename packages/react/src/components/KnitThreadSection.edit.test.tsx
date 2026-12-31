// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { type KnitActivePost, KnitClient } from "@webbel/knit-core";
import type { KnitMarkdownEditorProps } from "@webbel/knit-editor";
import { spaceTypes } from "@webbel/knit-ui-shared/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import { useKnitComposer } from "../hooks/useKnitComposer";
import { Composer } from "../primitives/Composer";
import { KnitThreadComposer } from "./KnitThreadComposer";
import { KnitThreadSection } from "./KnitThreadSection";

afterEach(cleanup);

/** The real editor shows a textarea only while a block is being edited: replace it to type into the input */
function TextareaEditor({ value, onChange, onUploadImages }: KnitMarkdownEditorProps) {
  return (
    <>
      <textarea value={value} onChange={(e) => onChange(e.target.value)} />
      <button
        type="button"
        onClick={() =>
          void onUploadImages?.([new File(["x"], `${value}.png`, { type: "image/png" })])
        }
      >
        upload for {value}
      </button>
    </>
  );
}

/** Type check only (never rendered): the removed edit props are type errors */
function useRemovedEditProps() {
  // @ts-expect-error `editTargetId` was removed: pass `initialPost`
  useKnitComposer({ editTargetId: "pst_r1" });
  return [
    // @ts-expect-error `editTargetId` was removed
    <Composer.Root key="a" editTargetId="pst_r1">
      {null}
    </Composer.Root>,
    // @ts-expect-error `editTargetId` was removed
    <KnitThreadComposer key="b" postId="p" editTargetId="pst_r1" onSubmit={async () => {}} />,
  ];
}

void useRemovedEditProps;

const ROOT = {
  id: "pst_1",
  siteId: "s",
  space: "club",
  typeKey: "post",
  fields: {},
  parentId: null,
  rootId: null,
  authorId: "u",
  author: {
    id: "u",
    name: "U",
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
  replyCount: 1,
  isDeleted: false,
  deletedBy: null,
  publishedAt: "2026-12-01T00:00:00.000Z",
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
} as KnitActivePost;

const ATTACHMENT = {
  id: "med_1",
  url: "https://media.example.com/a.pdf",
  name: "a.pdf",
  contentType: "application/pdf",
  size: 10,
};

const REPLY = {
  ...ROOT,
  id: "pst_r1",
  typeKey: "reply",
  parentId: ROOT.id,
  rootId: ROOT.id,
  title: null,
  slug: null,
  body: "a reply",
  attachments: [ATTACHMENT],
} as unknown as KnitActivePost;

async function openReplyEditor() {
  const patches: { path: string; body: Record<string, unknown> }[] = [];
  const uploads: Record<string, unknown>[] = [];
  const json = (body: unknown) =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
    const path = new URL(String(input), "http://x").pathname.replace("/api/knit", "");
    if (init?.method === "PATCH") {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      patches.push({ path, body });
      return json({ post: { ...REPLY, ...body } });
    }
    if (init?.method === "POST") {
      uploads.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      return json({ uploadUrl: "https://media.example.com/put", headers: {}, key: "k" });
    }
    if (path === "/v1/site") {
      return json({
        site: { id: "s", name: "S", iconUrl: null, spaces: { nonPublic: true } },
        session: { user: { id: "u", name: "U", role: "reader" }, role: "reader" },
      });
    }
    if (path === "/v1/spaces") {
      return json({
        spaces: [
          {
            key: "club",
            name: "Club",
            ...spaceTypes(),
            readableBy: "public",
            writableBy: "admins",
            defaultReplyPolicy: "open",
            maxReplyDepth: 1,
          },
        ],
      });
    }
    return json({ items: [REPLY], nextCursor: null, hasMore: false });
  });
  const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
  render(
    <KnitProvider
      publishableKey="pk"
      apiUrl="https://api.example.com"
      client={client}
      markdownEditor={TextareaEditor}
    >
      <KnitThreadSection post={ROOT} />
    </KnitProvider>,
  );

  expect(await screen.findByText("a reply")).toBeTruthy();
  fireEvent.click(await screen.findByRole("button", { name: "More actions" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Edit" }));
  return { patches, uploads };
}

describe("editing a reply in KnitThreadSection", () => {
  it("starts from the reply's body and attachments and saves the edited body with the attachments", async () => {
    const { patches } = await openReplyEditor();
    const save = await screen.findByRole("button", { name: "Save changes" });
    // The thread also has a new-reply composer: pick the edit form's input by its initial value
    const input = await screen.findByDisplayValue("a reply");
    fireEvent.change(input, { target: { value: "an edited reply" } });
    fireEvent.click(save);

    await waitFor(() => expect(patches.length).toBe(1));
    expect(patches[0]?.path).toBe("/v1/posts/pst_r1");
    expect(patches[0]?.body.body).toBe("an edited reply");
    expect(patches[0]?.body.attachments).toEqual([ATTACHMENT]);
  });

  it("uploads an image for the reply being edited, in the post's space", async () => {
    const { uploads } = await openReplyEditor();
    fireEvent.click(await screen.findByRole("button", { name: "upload for a reply" }));
    await waitFor(() => expect(uploads.length).toBeGreaterThan(0));
    expect(uploads[0]).toMatchObject({ purpose: "post", space: "club", postId: "pst_r1" });
  });
});
