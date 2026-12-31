import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
// @vitest-environment happy-dom
import { type KnitActivePost, KnitClient } from "@webbel/knit-core";
import { rootPostType, spaceTypes } from "@webbel/knit-ui-shared/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider, useKnitSession } from "../context/KnitProvider";
import {
  type KnitComposerFieldKey,
  type KnitComposerSubmitPayload,
  type UseKnitComposerOptions,
  normalizeFieldVisibilityOptions,
  useKnitComposer,
} from "./useKnitComposer";

afterEach(cleanup);

const REQUIRED = rootPostType("required", {
  title: "required",
  slug: "required",
  excerpt: "required",
  tags: "required",
});
const NONE = rootPostType("none", {
  title: "none",
  slug: "none",
  excerpt: "none",
  tags: "none",
});

let collectionsCalls = 0;

function setup() {
  collectionsCalls = 0;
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
            key: "default",
            name: "Default",
            ...spaceTypes({}),
            readableBy: "public",
            writableBy: "admins",
            lockedMode: "hide",
            defaultReplyPolicy: "open",
            maxReplyDepth: 1,
          },
          {
            key: "required",
            name: "Required",
            rootType: REQUIRED,
            replyTypes: [],
            defaultReplyType: REQUIRED,
            readableBy: "public",
            writableBy: "admins",
            lockedMode: "hide",
            defaultReplyPolicy: "open",
            maxReplyDepth: 1,
          },
          {
            key: "none",
            name: "None",
            rootType: NONE,
            replyTypes: [],
            defaultReplyType: NONE,
            readableBy: "public",
            writableBy: "admins",
            lockedMode: "hide",
            defaultReplyPolicy: "open",
            maxReplyDepth: 1,
          },
        ],
      });
    }
    if (path === "/v1/collections") collectionsCalls += 1;
    return json({ ok: true, items: [], collections: [], tags: [] });
  });
  return new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
}

const POST = {
  id: "pst_1",
  siteId: "s",
  space: "default",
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
  body: "body #hello",
  collection: "news",
  tags: ["hello"],
  attachments: [],
  status: "published",
  replyPolicy: "open",
  excerpt: "old excerpt",
  adminLabels: ["old"],
  isDeleted: false,
  deletedBy: null,
  publishedAt: "2026-12-01T00:00:00.000Z",
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
} as unknown as KnitActivePost;

function renderComposer(options: UseKnitComposerOptions, body = "hello #party https://x.com/a") {
  const payloads: KnitComposerSubmitPayload[] = [];
  function Editor() {
    const c = useKnitComposer({
      ...options,
      onSubmit: async (p) => {
        payloads.push(p);
        return options.initialPost ?? undefined;
      },
    });
    return (
      <>
        <output data-testid="visibility">{JSON.stringify(c.fieldVisibility)}</output>
        <output data-testid="type">{c.typeKey ?? ""}</output>
        <output data-testid="error">{c.error ?? ""}</output>
        <button type="button" onClick={() => c.setBody(body)}>
          body
        </button>
        <button type="button" onClick={() => void c.submit()}>
          save
        </button>
      </>
    );
  }
  function AfterSession() {
    const { user } = useKnitSession();
    return user ? <Editor /> : null;
  }
  render(
    <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={setup()}>
      <AfterSession />
    </KnitProvider>,
  );
  return payloads;
}

async function submitWhenReady(payloads: KnitComposerSubmitPayload[], type = "post") {
  await waitFor(() => expect(screen.getByTestId("type").textContent).toBe(type));
  fireEvent.click(screen.getByText("body"));
  fireEvent.click(screen.getByText("save"));
  await waitFor(() => expect(payloads).toHaveLength(1));
  return payloads[0] as KnitComposerSubmitPayload;
}

describe("normalizeFieldVisibilityOptions", () => {
  const asList = (value: unknown) => value as readonly KnitComposerFieldKey[] | undefined;

  it("narrows the allowlist when an untyped caller passes both lists", () => {
    expect(normalizeFieldVisibilityOptions(["title", "tags"], ["tags"])).toEqual({
      visibleFields: ["title"],
    });
    expect(normalizeFieldVisibilityOptions([], ["tags"])).toEqual({ visibleFields: [] });
  });

  it("passes a single list through and treats neither as empty", () => {
    expect(normalizeFieldVisibilityOptions(["title"], undefined)).toEqual({
      visibleFields: ["title"],
    });
    expect(normalizeFieldVisibilityOptions(undefined, ["tags"])).toEqual({
      hiddenFields: ["tags"],
    });
    expect(normalizeFieldVisibilityOptions(undefined, undefined)).toEqual({});
  });

  it("treats null as unset, as the hook did before the exclusivity constraint", () => {
    expect(normalizeFieldVisibilityOptions(asList(null), ["tags"])).toEqual({
      hiddenFields: ["tags"],
    });
    expect(normalizeFieldVisibilityOptions(["title"], asList(null))).toEqual({
      visibleFields: ["title"],
    });
    expect(normalizeFieldVisibilityOptions(asList(null), asList(null))).toEqual({});
  });
});

describe("useKnitComposer field visibility and preset values", () => {
  it("sends presets and no auto tags when every field is hidden on create", async () => {
    const payloads = renderComposer({
      space: "default",
      visibleFields: [],
      defaultValues: {
        title: "Preset title",
        slug: "preset-slug",
        tags: ["preset"],
        replyPolicy: "closed",
        excerpt: "preset excerpt",
        adminLabels: ["preset-label"],
      },
    });
    const payload = await submitWhenReady(payloads);
    expect(JSON.parse(screen.getByTestId("visibility").textContent ?? "{}")).toEqual({
      title: false,
      slug: false,
      collection: false,
      tags: false,
      replyPolicy: false,
      excerpt: false,
      adminLabels: false,
    });
    expect(payload.title).toBe("Preset title");
    expect(payload.slug).toBe("preset-slug");
    // The hashtag and URL in the body attach nothing while the tags field is hidden
    expect(payload.tags).toEqual(["preset"]);
    expect(payload.replyPolicy).toBe("closed");
    expect(payload.excerpt).toBe("preset excerpt");
    expect(payload.adminLabels).toEqual(["preset-label"]);
    expect(payload.collection).toBe("default");
  });

  it("falls back to natural defaults when hidden fields have no preset on create", async () => {
    const payloads = renderComposer({
      space: "default",
      hiddenFields: [
        "title",
        "slug",
        "collection",
        "tags",
        "replyPolicy",
        "excerpt",
        "adminLabels",
      ],
    });
    const payload = await submitWhenReady(payloads);
    expect(payload.title).toBeNull();
    // Omitted, so the server generates the slug
    expect(payload.slug).toBeUndefined();
    expect(payload.tags).toEqual([]);
    // Omitted, so the space default applies
    expect(payload.replyPolicy).toBeUndefined();
    expect(payload.excerpt).toBeNull();
    expect(payload.adminLabels).toEqual([]);
    expect(payload.collection).toBe("default");
  });

  it("hides a field listed in both lists when a JavaScript caller passes both (runtime fallback)", async () => {
    // The type rejects setting both lists; this simulates an untyped caller
    const bothLists = {
      space: "default",
      visibleFields: ["title", "tags"],
      hiddenFields: ["tags"],
    } as unknown as UseKnitComposerOptions;
    const payloads = renderComposer(bothLists);
    const payload = await submitWhenReady(payloads);
    const visibility = JSON.parse(screen.getByTestId("visibility").textContent ?? "{}");
    expect(visibility.title).toBe(true);
    expect(visibility.tags).toBe(false);
    expect(visibility.slug).toBe(false);
    expect(payload.tags).toEqual([]);
  });

  it("omits hidden fields when editing, so presets never overwrite the post", async () => {
    const payloads = renderComposer(
      {
        initialPost: POST,
        visibleFields: [],
        defaultValues: {
          title: "Preset",
          slug: "preset",
          tags: ["preset"],
          replyPolicy: "closed",
          excerpt: "preset",
          adminLabels: ["preset"],
        },
      },
      "edited #newtag",
    );
    const payload = await submitWhenReady(payloads);
    for (const key of [
      "title",
      "slug",
      "collection",
      "tags",
      "replyPolicy",
      "excerpt",
      "adminLabels",
    ]) {
      expect(payload[key as keyof KnitComposerSubmitPayload]).toBeUndefined();
    }
    expect(payload.body).toBe("edited #newtag");
  });

  it("still sends an explicit lockedCollection while the collection field is hidden on edit", async () => {
    const payloads = renderComposer({
      initialPost: POST,
      hiddenFields: ["collection"],
      lockedCollection: "announcements",
    });
    const payload = await submitWhenReady(payloads);
    expect(payload.collection).toBe("announcements");
  });

  it("does not let hiding bypass required fields, but presets satisfy them", async () => {
    const payloads = renderComposer({
      space: "required",
      hiddenFields: ["title", "slug", "tags", "excerpt"],
    });
    await waitFor(() => expect(screen.getByTestId("type").textContent).toBe("required"));
    fireEvent.click(screen.getByText("body"));
    fireEvent.click(screen.getByText("save"));
    await waitFor(() => expect(screen.getByTestId("error").textContent).not.toBe(""));
    expect(payloads).toHaveLength(0);
    cleanup();

    const presetPayloads = renderComposer({
      space: "required",
      hiddenFields: ["title", "slug", "tags", "excerpt"],
      defaultValues: { title: "T", slug: "t", tags: ["t"], excerpt: "e" },
    });
    const payload = await submitWhenReady(presetPayloads, "required");
    expect(payload.title).toBe("T");
    expect(payload.slug).toBe("t");
    expect(payload.tags).toEqual(["t"]);
    expect(payload.excerpt).toBe("e");
  });

  it("never shows or sends fields the post type does not use, preset or not", async () => {
    const payloads = renderComposer({
      space: "none",
      visibleFields: ["title", "slug", "tags", "excerpt"],
      defaultValues: { title: "T", slug: "t", tags: ["t"], excerpt: "e" },
    });
    const payload = await submitWhenReady(payloads, "none");
    const visibility = JSON.parse(screen.getByTestId("visibility").textContent ?? "{}");
    expect(visibility.title).toBe(false);
    expect(visibility.slug).toBe(false);
    expect(visibility.tags).toBe(false);
    expect(visibility.excerpt).toBe(false);
    expect(payload.title).toBeUndefined();
    expect(payload.slug).toBeUndefined();
    expect(payload.tags).toEqual([]);
    expect(payload.excerpt).toBeUndefined();
  });

  it("presets visible fields as editable initial values", async () => {
    const payloads = renderComposer({
      space: "default",
      defaultValues: { title: "Preset title", tags: ["preset"], replyPolicy: "approval" },
    });
    const payload = await submitWhenReady(payloads);
    const visibility = JSON.parse(screen.getByTestId("visibility").textContent ?? "{}");
    expect(Object.values(visibility).every(Boolean)).toBe(true);
    expect(payload.title).toBe("Preset title");
    expect(payload.replyPolicy).toBe("approval");
    // Auto tags still attach while the tags field is visible
    expect(payload.tags).toContain("preset");
    expect(payload.tags).toContain("party");
  });

  it("keeps the current behavior when nothing is configured", async () => {
    const payloads = renderComposer({ space: "default" });
    const payload = await submitWhenReady(payloads);
    expect(payload.title).toBeNull();
    expect(payload.slug).toBeUndefined();
    expect(payload.collection).toBe("default");
    expect(payload.tags).toContain("party");
    expect(payload.replyPolicy).toBeUndefined();
  });

  it("ignores presets when editing a post whose fields are empty", async () => {
    const payloads = renderComposer({
      space: "default",
      initialPost: { ...POST, title: null, slug: null },
      defaultValues: { title: "Preset", slug: "preset", replyPolicy: "closed" },
    });
    const payload = await submitWhenReady(payloads);
    expect(payload.title).toBeNull();
    expect(payload.slug).toBeUndefined();
    expect(payload.replyPolicy).toBeUndefined();
  });

  it.each([
    ["visibleFields", () => ({ visibleFields: ["title", "slug", "collection", "tags"] as const })],
    ["hiddenFields", () => ({ hiddenFields: ["excerpt"] as const })],
  ])(
    "does not refetch candidates when inline %s arrays change identity",
    async (_name, makeOptions) => {
      const payloads: KnitComposerSubmitPayload[] = [];
      function Editor() {
        const c = useKnitComposer({
          space: "default",
          // New array identities on every render, same content
          ...makeOptions(),
          onSubmit: async (p) => {
            payloads.push(p);
            return undefined;
          },
        });
        return (
          <>
            <output data-testid="type">{c.typeKey ?? ""}</output>
            <button type="button" onClick={() => c.setBody("hello")}>
              body
            </button>
            <button type="button" onClick={() => void c.submit()}>
              save
            </button>
          </>
        );
      }
      function AfterSession() {
        const { user } = useKnitSession();
        return user ? <Editor /> : null;
      }
      render(
        <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={setup()}>
          <AfterSession />
        </KnitProvider>,
      );
      await waitFor(() => expect(screen.getByTestId("type").textContent).toBe("post"));
      await waitFor(() => expect(collectionsCalls).toBe(1));
      fireEvent.click(screen.getByText("body"));
      fireEvent.click(screen.getByText("save"));
      await waitFor(() => expect(payloads).toHaveLength(1));
      expect(collectionsCalls).toBe(1);
    },
  );

  it("keeps root-field presets out of a reply payload", async () => {
    const payloads = renderComposer({
      space: "default",
      parentId: "pst_1",
      defaultValues: { title: "Preset", replyPolicy: "closed", tags: ["preset"] },
    });
    const payload = await submitWhenReady(payloads, "reply");
    expect(payload.title).toBeNull();
    expect(payload.replyPolicy).toBeUndefined();
    expect(payload.tags).toEqual([]);
  });
});
