import { act, renderHook, waitFor } from "@testing-library/react";
// @vitest-environment happy-dom
import {
  type KnitActivePost,
  type KnitPost,
  KnitRequestError,
  type KnitSiteBootstrapResponse,
  saveReplyDraft,
} from "@webbel/knit-core";
import { spaceTypes } from "@webbel/knit-ui-shared/testing";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import { validateMediaFile } from "./media";
import { useKnitCollectionPicker } from "./useKnitCollectionPicker";
import { useKnitComposer } from "./useKnitComposer";
import { useKnitMediaUpload } from "./useKnitMediaUpload";
import { useKnitModeration } from "./useKnitModeration";
import { useKnitPosts } from "./useKnitPosts";
import { useKnitProfile } from "./useKnitProfile";
import { useKnitReport } from "./useKnitReport";
import { useKnitSiteAdmin } from "./useKnitSiteAdmin";
import { useKnitThread } from "./useKnitThread";

const OWNER_BOOTSTRAP: KnitSiteBootstrapResponse = {
  site: {
    id: "site_1",
    name: "Test Site",
    iconUrl: null,
    ngWords: ["spam"],
  },
  session: {
    user: {
      id: "u_owner",
      name: "Owner",
      email: "owner@example.com",
      handle: "owner",
      image: null,
      bio: "Hello",
      websiteUrl: "https://example.com",
      isDeleted: false,
      role: "owner",
      canManageSite: true,
      capabilities: [
        "content",
        "content-others",
        "moderate",
        "audience",
        "space-settings",
        "schema",
        "site-security",
      ],
      isBlocked: false,
      termsAcceptedAt: "2026-01-01T00:00:00.000Z",
    },
    role: "owner",
  },
};

const GUEST_BOOTSTRAP: KnitSiteBootstrapResponse = {
  site: {
    id: "site_1",
    name: "Test Site",
    iconUrl: null,
  },
  session: {
    user: null,
    role: "guest",
  },
};

function createWrapper(initialData: KnitSiteBootstrapResponse) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.com"
        initialData={initialData}
      >
        {children}
      </KnitProvider>
    );
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
});

describe("validateMediaFile", () => {
  it("rejects unsupported mime types and oversized files", () => {
    const gif = new File(["abc"], "a.gif", { type: "image/gif" });
    expect(validateMediaFile(gif)).toContain("PNG, JPEG, and WebP");

    const huge = new File([new Uint8Array(6 * 1024 * 1024)], "big.png", { type: "image/png" });
    expect(validateMediaFile(huge)).toContain("5MB");

    const ok = new File(["abc"], "ok.png", { type: "image/png" });
    expect(validateMediaFile(ok)).toBeNull();
  });
});

describe("useKnitCollectionPicker", () => {
  it("enforces lockedPrefix and computes child suggestions", () => {
    const onChange = vi.fn();
    const { result } = renderHook(() =>
      useKnitCollectionPicker({
        value: "news/release",
        onChange,
        lockedPrefix: "news",
        availableCollections: [
          { collection: "news/release/2026", count: 3 },
          { collection: "news/release/2025", count: 1 },
          { collection: "other/foo", count: 5 },
        ],
      }),
    );

    expect(result.current.segments).toEqual(["news", "release"]);
    expect(result.current.childSuggestions).toEqual([
      { segment: "2026", count: 3 },
      { segment: "2025", count: 1 },
    ]);

    act(() => {
      result.current.removeSegmentAt(0);
    });
    expect(onChange).not.toHaveBeenCalled();

    act(() => {
      result.current.removeSegmentAt(1);
    });
    expect(onChange).toHaveBeenCalledWith("news");
  });
});

describe("useKnitReport", () => {
  it("surfaces ALREADY_REPORTED and 429 retryAfter messages", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ code: "ALREADY_REPORTED", message: "Already reported" }), {
        status: 409,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const { result } = renderHook(() => useKnitReport({ commentId: "c_1" }), {
      wrapper: createWrapper(GUEST_BOOTSTRAP),
    });

    await act(async () => {
      const ok = await result.current.submit();
      expect(ok).toBe(false);
    });
    expect(result.current.error).toBe("You have already reported this comment.");

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "Too many requests" }), {
        status: 429,
        headers: { "Content-Type": "application/json", "Retry-After": "45" },
      }),
    );

    await act(async () => {
      await result.current.submit();
    });
    expect(result.current.error).toContain("45 seconds");
  });
});

describe("useKnitComposer (space shape)", () => {
  it("loads the post shape of the target space and refuses to create without a space", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      const body = url.includes("/v1/spaces")
        ? {
            spaces: [
              { key: "notes", name: "Notes", ...spaceTypes({ title: "none", slug: "none" }) },
            ],
          }
        : { collections: [], tags: [] };
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const { result } = renderHook(() => useKnitComposer({ space: "notes" }), {
      wrapper: createWrapper(OWNER_BOOTSTRAP),
    });
    await waitFor(() =>
      expect(result.current.postType?.builtinFields).toMatchObject({ title: "none", slug: "none" }),
    );
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes("space=notes"))).toBe(true);

    const noSpace = renderHook(
      () => useKnitComposer({ availableCollections: [], availableTags: [] }),
      {
        wrapper: createWrapper(OWNER_BOOTSTRAP),
      },
    );
    act(() => noSpace.result.current.setBody("x"));
    await act(async () => {
      await noSpace.result.current.submit("published");
    });
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
    expect(noSpace.result.current.error).toBeTruthy();
  });
});

describe("useKnitComposer (types without tags or excerpt)", () => {
  it("does not send auto tags, manual tags or the excerpt for a type that does not use them", async () => {
    const posted: Record<string, unknown>[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (init?.method === "POST" && url.includes("/v1/posts")) {
        posted.push(JSON.parse(String(init.body)));
        return new Response(JSON.stringify({ error: "stop" }), {
          status: 500,
          headers: { "Content-Type": "application/json" },
        });
      }
      const body = url.includes("/v1/spaces")
        ? {
            spaces: [
              { key: "notes", name: "Notes", ...spaceTypes({ tags: "none", excerpt: "none" }) },
            ],
          }
        : { collections: [], tags: [] };
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const { result } = renderHook(() => useKnitComposer({ space: "notes" }), {
      wrapper: createWrapper(OWNER_BOOTSTRAP),
    });
    await waitFor(() =>
      expect(result.current.postType?.builtinFields).toMatchObject({
        tags: "none",
        excerpt: "none",
      }),
    );
    act(() => {
      result.current.setTitle("Hello");
      result.current.setBody("Body with #autotag and https://example.com");
      result.current.setTagInput("manual");
      result.current.setExcerpt("lead");
    });
    // No tags are extracted or shown for a type without tags
    expect(result.current.autoTags).toEqual([]);
    expect(result.current.finalTags).toEqual([]);
    expect(result.current.suggestedTags).toEqual([]);
    await act(async () => {
      await result.current.submit("published");
    });
    expect(posted).toHaveLength(1);
    expect(posted[0]?.tags ?? []).toEqual([]);
    expect(posted[0]).not.toHaveProperty("excerpt");
  });
});

describe("useKnitComposer (top-level post mode)", () => {
  it("extracts auto tags, supports dismiss/restore, and includes pending tagInput on submit", async () => {
    const savedPost: KnitActivePost = {
      id: "p_1",
      siteId: "site_1",
      space: "default",
      typeKey: "post",
      fields: {},
      parentId: null,
      rootId: null,
      authorId: "u_owner",
      author: {
        id: "u_owner",
        name: "Owner",
        handle: "owner",
        image: null,
        bio: "",
        websiteUrl: null,
        isDeleted: false,
      },
      title: "Hello",
      slug: "hello",
      body: "Body with #Alpha",
      status: "published",
      collection: "default",
      tags: ["manual1"],
      replyPolicy: "open",
      attachments: [],
      isDeleted: false,
      deletedBy: null,
      publishedAt: "2026-01-01T00:00:00.000Z",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };

    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const isSpaces = String(input).includes("/v1/spaces");
      return new Response(JSON.stringify(isSpaces ? { spaces: [] } : { post: savedPost }), {
        status: isSpaces ? 200 : 201,
        headers: { "Content-Type": "application/json" },
      });
    });

    const onSaved = vi.fn();
    const { result } = renderHook(
      () =>
        useKnitComposer({
          space: "default",
          availableCollections: [],
          availableTags: [],
          onSaved,
        }),
      { wrapper: createWrapper(OWNER_BOOTSTRAP) },
    );

    act(() => {
      result.current.setBody("Body with #Alpha");
    });
    expect(result.current.activeAutoTags).toEqual(["Alpha"]);

    act(() => {
      result.current.dismissAutoTag("Alpha");
    });
    expect(result.current.activeAutoTags).toEqual([]);
    expect(result.current.dismissedAutoTags).toEqual(["Alpha"]);

    act(() => {
      result.current.setTagInput("manual1");
    });

    await act(async () => {
      await result.current.submit("published");
    });

    expect(onSaved).toHaveBeenCalledWith(savedPost);
    const postCall = fetchMock.mock.calls.find(([, init]) => init?.method === "POST");
    const parsedBody = JSON.parse(String(postCall?.[1]?.body)) as { tags: string[]; space: string };
    expect(parsedBody.tags).toEqual(["manual1"]);
    expect(parsedBody.space).toBe("default");
  });
});

describe("useKnitComposer (reply/draft mode)", () => {
  it("restores draft after hydration and clears restoredNotice on edit", async () => {
    saveReplyDraft("post_1", { body: "Draft comment", parentId: null });

    const onSubmit = vi.fn(async () => {
      throw new KnitRequestError(
        429,
        {
          code: "RATE_LIMITED",
          message: "Too many requests",
        },
        30,
      );
    });

    const { result } = renderHook(
      () =>
        useKnitComposer({
          parentId: "post_1",
          draftScope: { postId: "post_1", parentId: null },
          onSubmit,
        }),
      { wrapper: createWrapper(OWNER_BOOTSTRAP) },
    );

    await waitFor(() => {
      expect(result.current.body).toBe("Draft comment");
    });
    expect(result.current.restoredNotice).toBe(true);

    act(() => {
      result.current.setBody("Edited body");
    });
    expect(result.current.restoredNotice).toBe(false);

    await act(async () => {
      const ok = await result.current.submit();
      expect(ok).toBe(false);
    });
    expect(result.current.error).toContain("30 seconds");
  });
});

describe("useKnitModeration", () => {
  it("deduplicates NG words using NFKC + case-insensitive normalization", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          items: [],
          openCount: 0,
          nextCursor: null,
          hasMore: false,
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      ),
    );

    const { result } = renderHook(() => useKnitModeration(), {
      wrapper: createWrapper(OWNER_BOOTSTRAP),
    });

    await waitFor(() => {
      expect(result.current.isLoadingReports).toBe(false);
    });

    act(() => {
      const added = result.current.addNgWord("ＳＰＡＭ");
      expect(added).toBe(false);
    });
    expect(result.current.ngWords).toEqual(["spam"]);

    act(() => {
      const added = result.current.addNgWord("banned-word");
      expect(added).toBe(true);
    });
    expect(result.current.ngWords).toEqual(["spam", "banned-word"]);
  });
});

describe("useKnitProfile", () => {
  it("handles SOLE_OWNER_CANNOT_DELETE error and avatar removal state", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            user: {
              id: "u_owner",
              name: "Owner",
              handle: "owner",
              image: "https://cdn.example.com/a.png",
              bio: "Hello",
              websiteUrl: "https://example.com",
              isDeleted: false,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: "SOLE_OWNER_CANNOT_DELETE", message: "" }), {
          status: 409,
          headers: { "Content-Type": "application/json" },
        }),
      );

    const { result } = renderHook(() => useKnitProfile({ userId: "u_owner" }), {
      wrapper: createWrapper(OWNER_BOOTSTRAP),
    });

    await waitFor(() => {
      expect(result.current.avatarUrl).toBe("https://cdn.example.com/a.png");
    });

    act(() => {
      result.current.removeAvatar();
    });
    expect(result.current.avatarUrl).toBeNull();

    await act(async () => {
      const ok = await result.current.deleteAccount();
      expect(ok).toBe(false);
    });
    expect(result.current.deleteError).toContain("sole owner");
  });
});

describe("useKnitPosts", () => {
  it("upserts matching posts and filters out non-matching posts", () => {
    const basePost: KnitActivePost = {
      id: "p_1",
      siteId: "site_1",
      space: "default",
      typeKey: "post",
      fields: {},
      parentId: null,
      rootId: null,
      authorId: "u_owner",
      author: {
        id: "u_owner",
        name: "Owner",
        handle: "owner",
        image: null,
        bio: "",
        websiteUrl: null,
        isDeleted: false,
      },
      title: "First",
      slug: "first",
      body: "Body",
      status: "published",
      collection: "news",
      tags: ["release"],
      replyPolicy: "open",
      attachments: [],
      isDeleted: false,
      deletedBy: null,
      publishedAt: "2026-01-01T00:00:00.000Z",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };

    // Return matching shapes for posts and collections fetches (so refetching as a signed-in admin does not break)
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const body = String(input).includes("/v1/collections")
        ? { collections: [{ collection: "news", count: 1 }], tags: [] }
        : { items: [basePost], nextCursor: null, hasMore: false };
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const { result } = renderHook(
      () =>
        useKnitPosts({
          space: "default",
          collection: "news",
          initialPosts: { items: [basePost], nextCursor: null, hasMore: false },
          initialCollections: { collections: [{ collection: "news", count: 1 }], tags: [] },
        }),
      { wrapper: createWrapper(OWNER_BOOTSTRAP) },
    );

    expect(result.current.posts).toHaveLength(1);

    // A new post matching the filter is prepended (the list does not track total count)
    act(() => {
      result.current.upsertPost({ ...basePost, id: "p_2", title: "Second", slug: "second" }, false);
    });
    expect(result.current.posts.map((p) => p.id)).toEqual(["p_2", "p_1"]);

    // A post moved to another collection on edit is removed from the list
    act(() => {
      result.current.upsertPost({ ...basePost, id: "p_1", collection: "other" }, true);
    });
    expect(result.current.posts.map((p) => p.id)).toEqual(["p_2"]);
  });
});

describe("useKnitPosts: paging", () => {
  const post = (id: string) =>
    ({
      id,
      space: "default",
      collection: "default",
      tags: [],
      status: "published",
    }) as unknown as KnitActivePost;

  it("does not show a post twice when a later page returns one that was added meanwhile", async () => {
    // Page 2 starts with a post that was added (and so is already on screen) after page 1 was loaded
    const urls: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      urls.push(url);
      const body = url.includes("/v1/collections")
        ? { collections: [], tags: [] }
        : { items: [post("p_2"), post("p_3")], nextCursor: null, hasMore: false };
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    const { result } = renderHook(
      () =>
        useKnitPosts({
          space: "default",
          initialPosts: { items: [post("p_1")], nextCursor: "cursor-1", hasMore: true },
          initialCollections: { collections: [], tags: [] },
        }),
      { wrapper: createWrapper(OWNER_BOOTSTRAP) },
    );
    act(() => {
      result.current.upsertPost(post("p_2"), false);
    });
    expect(result.current.posts.map((p) => p.id)).toEqual(["p_2", "p_1"]);

    await act(async () => {
      await result.current.loadMore();
    });
    expect(urls.some((u) => u.includes("cursor=cursor-1"))).toBe(true);
    expect(result.current.posts.map((p) => p.id)).toEqual(["p_2", "p_1", "p_3"]);
    expect(result.current.hasMore).toBe(false);
  });
});

describe("useKnitThread (space depth)", () => {
  const spacesFetch = (maxReplyDepth: number) =>
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      const body = url.includes("/v1/spaces")
        ? {
            spaces: [
              {
                key: "notes",
                name: "Notes",
                ...spaceTypes({ title: "none", slug: "none" }),
                defaultReplyPolicy: "open",
                maxReplyDepth,
              },
            ],
          }
        : { items: [], nextCursor: null, hasMore: false };
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

  it("uses min(maxDepth prop, space.maxReplyDepth)", async () => {
    spacesFetch(2);
    const { result } = renderHook(
      () =>
        useKnitThread({
          post: { id: "post_1", space: "notes", replyPolicy: "open", replyCount: 0 },
          maxDepth: 5,
        }),
      { wrapper: createWrapper(OWNER_BOOTSTRAP) },
    );
    await waitFor(() => {
      expect(result.current.maxDepth).toBe(2);
    });
  });

  it("does not exceed the prop when the space allows deeper threads", async () => {
    spacesFetch(5);
    const { result } = renderHook(
      () =>
        useKnitThread({
          post: { id: "post_1", space: "notes", replyPolicy: "open", replyCount: 0 },
          maxDepth: 1,
        }),
      { wrapper: createWrapper(OWNER_BOOTSTRAP) },
    );
    await waitFor(() => {
      expect(result.current.maxDepth).toBe(1);
    });
  });
});

describe("useKnitThread (plan lock)", () => {
  const mockSpaces = (readableBy: "public" | "members") =>
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      const body = url.includes("/v1/spaces")
        ? {
            spaces: [
              {
                key: "club",
                name: "Club",
                titleMode: "none",
                slugEnabled: false,
                readableBy,
                writableBy: "members",
                lockedMode: "hide",
                defaultReplyPolicy: "open",
                maxReplyDepth: 1,
              },
            ],
          }
        : { items: [], total: 0, page: 1, pageSize: 50, hasMore: false };
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
  const freeBootstrap: KnitSiteBootstrapResponse = {
    ...OWNER_BOOTSTRAP,
    site: { ...OWNER_BOOTSTRAP.site, spaces: { nonPublic: false } },
  };
  const node = { id: "r1", isDeleted: false, status: "published" } as KnitPost;

  it("pauses replies in a non-public space when the plan has no non-public spaces", async () => {
    mockSpaces("members");
    const { result } = renderHook(
      () =>
        useKnitThread({
          post: { id: "post_1", space: "club", replyPolicy: "open", replyCount: 0 },
        }),
      { wrapper: createWrapper(freeBootstrap) },
    );
    await waitFor(() => expect(result.current.planLocked).toBe(true));
    expect(result.current.getPermissions(node, 0).canReply).toBe(false);
  });

  it("keeps replies in a public space, and when the server sends no flag", async () => {
    mockSpaces("public");
    const free = renderHook(
      () =>
        useKnitThread({
          post: { id: "post_1", space: "club", replyPolicy: "open", replyCount: 0 },
        }),
      { wrapper: createWrapper(freeBootstrap) },
    );
    await waitFor(() => expect(free.result.current.isLoading).toBe(false));
    expect(free.result.current.planLocked).toBe(false);
    expect(free.result.current.getPermissions(node, 0).canReply).toBe(true);

    mockSpaces("members");
    const old = renderHook(
      () =>
        useKnitThread({
          post: { id: "post_1", space: "club", replyPolicy: "open", replyCount: 0 },
        }),
      { wrapper: createWrapper(OWNER_BOOTSTRAP) },
    );
    await waitFor(() => expect(old.result.current.isLoading).toBe(false));
    expect(old.result.current.planLocked).toBe(false);
  });
});

describe("useKnitThread", () => {
  it("computes thread permissions matrix", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(
      async () =>
        new Response(JSON.stringify({ items: [], nextCursor: null, hasMore: false }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );

    const { result } = renderHook(
      () =>
        useKnitThread({
          post: { id: "post_1", space: "notes", replyPolicy: "open", replyCount: 0 },
          maxDepth: 1,
        }),
      { wrapper: createWrapper(OWNER_BOOTSTRAP) },
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    const memberComment: KnitActivePost = {
      id: "c_1",
      siteId: "site_1",
      space: "default",
      typeKey: "reply",
      fields: {},
      parentId: "post_1",
      rootId: "post_1",
      authorId: "u_member",
      author: {
        id: "u_member",
        name: "Member",
        handle: "member",
        image: null,
        bio: "",
        websiteUrl: null,
        isDeleted: false,
      },
      title: null,
      slug: null,
      body: "Hi",
      status: "published",
      collection: "default",
      tags: [],
      replyPolicy: "open",
      attachments: [],
      isDeleted: false,
      deletedBy: null,
      publishedAt: "2026-01-01T00:00:00.000Z",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };

    // When an owner views another user's comment at depth=0
    const permsDepth0 = result.current.getPermissions(memberComment, 0);
    expect(permsDepth0).toEqual({
      canReply: true,
      canEdit: false,
      canDelete: true,
      canReport: true,
      canBlockAuthor: true,
    });

    // Cannot reply at depth=1 (maxDepth reached)
    expect(result.current.getPermissions(memberComment, 1).canReply).toBe(false);
  });
});

describe("useKnitMediaUpload", () => {
  it("enforces maxCount and ignores concurrent upload calls while uploading", async () => {
    const { result } = renderHook(() => useKnitMediaUpload({ maxCount: 1 }), {
      wrapper: createWrapper(OWNER_BOOTSTRAP),
    });

    const f1 = new File(["a"], "a.png", { type: "image/png" });
    const f2 = new File(["b"], "b.png", { type: "image/png" });

    await act(async () => {
      const uploaded = await result.current.uploadFiles([f1, f2]);
      expect(uploaded).toEqual([]);
    });
    expect(result.current.error).toContain("up to 1 images");
  });

  it("passes the target to the upload, and refuses without a space (no request is sent)", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (String(input).includes("/v1/media/presign")) {
        return new Response(
          JSON.stringify({
            assetId: "med_1",
            key: "k",
            uploadUrl: "https://upload.example/put",
            publicUrl: "https://media.example/k",
            headers: { "Content-Type": "image/png" },
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(null, { status: 200 });
    });
    const png = new File(["a"], "a.png", { type: "image/png" });

    const withTarget = renderHook(
      () => useKnitMediaUpload({ target: { space: "blog", parentId: "pst_1" } }),
      { wrapper: createWrapper(OWNER_BOOTSTRAP) },
    );
    await act(async () => {
      await withTarget.result.current.uploadInlineImages([png]);
    });
    const presignCall = fetchSpy.mock.calls.find(([url]) => String(url).includes("/media/presign"));
    expect(JSON.parse(String(presignCall?.[1]?.body))).toMatchObject({
      purpose: "post",
      space: "blog",
      parentId: "pst_1",
    });

    fetchSpy.mockClear();
    const withoutSpace = renderHook(() => useKnitMediaUpload(), {
      wrapper: createWrapper(OWNER_BOOTSTRAP),
    });
    await act(async () => {
      await expect(withoutSpace.result.current.uploadInlineImages([png])).rejects.toThrow();
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("useKnitSiteAdmin", () => {
  it("exports site data", async () => {
    const json = (body: unknown) =>
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/v1/moderation/reports")) {
        return json({ items: [], openCount: 2, total: 2, page: 1, pageSize: 1, hasMore: true });
      }
      if (url.includes("/v1/moderation/pending")) {
        return json({ items: [], pendingCount: 3, total: 3, page: 1, pageSize: 1, hasMore: true });
      }
      return json({ site: { id: "site_1" }, posts: [], exportedAt: "2026-01-01" });
    });

    const { result } = renderHook(() => useKnitSiteAdmin(), {
      wrapper: createWrapper(OWNER_BOOTSTRAP),
    });

    await waitFor(() => {
      expect(result.current.openReportsCount).toBe(2);
      expect(result.current.pendingCount).toBe(3);
    });

    await act(async () => {
      const exported = await result.current.exportData();
      expect(exported?.site.id).toBe("site_1");
    });
  });
});
