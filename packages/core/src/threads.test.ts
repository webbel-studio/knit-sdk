import { describe, expect, it } from "vitest";
import {
  type KnitDraftStorage,
  buildPostTree,
  clearReplyDraft,
  loadReplyDraft,
  saveReplyDraft,
} from "./threads";
import type { KnitActivePost, KnitDeletedPost, KnitPost } from "./types";

function makeActiveReply(overrides: Partial<KnitActivePost> & { id: string }): KnitActivePost {
  return {
    siteId: "site_1",
    space: "default",
    typeKey: "reply",
    fields: {},
    rootId: "pst_root",
    parentId: "pst_root",
    authorId: "usr_1",
    author: {
      id: "usr_1",
      name: "Alice",
      handle: "alice",
      image: null,
      bio: "",
      websiteUrl: null,
      isDeleted: false,
    },
    title: null,
    slug: null,
    body: `Body of ${overrides.id}`,
    collection: "default",
    tags: [],
    attachments: [],
    status: "published",
    replyPolicy: "closed",
    isDeleted: false,
    deletedBy: null,
    publishedAt: "2026-11-25T10:00:00.000Z",
    createdAt: "2026-11-25T10:00:00.000Z",
    updatedAt: "2026-11-25T10:00:00.000Z",
    ...overrides,
  };
}

function makeDeletedReply(overrides: Partial<KnitDeletedPost> & { id: string }): KnitDeletedPost {
  return {
    siteId: "site_1",
    space: "default",
    typeKey: "reply",
    fields: {},
    rootId: "pst_root",
    parentId: "pst_root",
    authorId: null,
    author: null,
    title: null,
    slug: null,
    body: null,
    collection: "default",
    tags: [],
    attachments: [],
    status: "published",
    replyPolicy: "closed",
    isDeleted: true,
    deletedBy: "author",
    publishedAt: "2026-11-25T10:00:00.000Z",
    createdAt: "2026-11-25T10:00:00.000Z",
    updatedAt: "2026-11-25T10:00:00.000Z",
    ...overrides,
  };
}

describe("buildPostTree", () => {
  it("groups 1-level replies under top-level replies when parentId matches rootId", () => {
    const flat: KnitPost[] = [
      makeActiveReply({ id: "p1", parentId: "pst_root" }),
      makeActiveReply({ id: "p2", parentId: "p1" }),
      makeActiveReply({ id: "p3", parentId: "pst_root" }),
      makeActiveReply({ id: "p4", parentId: "p1" }),
    ];

    const tree = buildPostTree(flat, { rootId: "pst_root" });
    expect(tree).toHaveLength(2);
    expect(tree[0]?.id).toBe("p1");
    expect(tree[0]?.replies?.map((r) => r.id)).toEqual(["p2", "p4"]);
    expect(tree[1]?.id).toBe("p3");
    expect(tree[1]?.replies).toEqual([]);
    expect(flat[0]?.replies).toBeUndefined();
  });

  it("flattens deeper replies to maxDepth=1 by default", () => {
    const flat: KnitPost[] = [
      makeActiveReply({ id: "p1", parentId: "pst_root" }),
      makeActiveReply({ id: "p2", parentId: "p1" }),
      makeActiveReply({ id: "p3", parentId: "p2" }),
    ];

    const tree = buildPostTree(flat, { rootId: "pst_root", maxDepth: 1 });
    expect(tree).toHaveLength(1);
    expect(tree[0]?.replies?.map((r) => r.id)).toEqual(["p2", "p3"]);
  });

  it("supports maxDepth=0 as a completely flat list", () => {
    const flat: KnitPost[] = [
      makeActiveReply({ id: "p1", parentId: "pst_root" }),
      makeActiveReply({ id: "p2", parentId: "p1" }),
    ];

    const tree = buildPostTree(flat, { rootId: "pst_root", maxDepth: 0 });
    expect(tree.map((p) => p.id)).toEqual(["p1", "p2"]);
  });

  it("preserves deleted parent nodes with their replies intact", () => {
    const flat: KnitPost[] = [
      makeDeletedReply({ id: "p1", parentId: "pst_root" }),
      makeActiveReply({ id: "p2", parentId: "p1" }),
    ];

    const tree = buildPostTree(flat, { rootId: "pst_root" });
    expect(tree).toHaveLength(1);
    expect(tree[0]?.isDeleted).toBe(true);
    expect(tree[0]?.replies?.map((r) => r.id)).toEqual(["p2"]);
  });

  it("promotes orphan, self-referencing, and cyclic nodes safely to top level", () => {
    const flat: KnitPost[] = [
      makeActiveReply({ id: "p_orphan", parentId: "missing_parent" }),
      makeActiveReply({ id: "p_self", parentId: "p_self" }),
      makeActiveReply({ id: "p_cyc_a", parentId: "p_cyc_b" }),
      makeActiveReply({ id: "p_cyc_b", parentId: "p_cyc_a" }),
    ];
    const tree = buildPostTree(flat, { rootId: "pst_root" });
    expect(tree.map((p) => p.id)).toEqual(["p_orphan", "p_self", "p_cyc_a", "p_cyc_b"]);
  });
});

describe("reply draft helpers", () => {
  function createMemoryStorage(): KnitDraftStorage {
    const map = new Map<string, string>();
    return {
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => map.set(k, v),
      removeItem: (k) => map.delete(k),
    };
  }

  it("saves, loads, and clears top-level and reply drafts independently", () => {
    const storage = createMemoryStorage();
    saveReplyDraft("pst_1", { body: "Top draft" }, storage);
    saveReplyDraft("pst_1", { body: "Reply draft", parentId: "pst_reply_1" }, storage);

    expect(loadReplyDraft("pst_1", { storage })?.body).toBe("Top draft");
    expect(loadReplyDraft("pst_1", { parentId: "pst_1", storage })?.body).toBe("Top draft");
    expect(loadReplyDraft("pst_1", { parentId: "pst_reply_1", storage })?.body).toBe("Reply draft");

    clearReplyDraft("pst_1", { storage });
    expect(loadReplyDraft("pst_1", { storage })).toBeNull();
    expect(loadReplyDraft("pst_1", { parentId: "pst_reply_1", storage })?.body).toBe("Reply draft");
  });

  it("keeps the fields only for the same post type (body is kept either way)", () => {
    const storage = createMemoryStorage();
    saveReplyDraft(
      "pst_1",
      { body: "b", fields: { severity: "high" }, typeKey: "bugReport" },
      storage,
    );
    expect(loadReplyDraft("pst_1", { storage, typeKey: "bugReport" })).toMatchObject({
      body: "b",
      fields: { severity: "high" },
      typeKey: "bugReport",
    });
    const other = loadReplyDraft("pst_1", { storage, typeKey: "answer" });
    expect(other?.body).toBe("b");
    expect(other?.fields).toBeUndefined();
    expect(loadReplyDraft("pst_1", { storage, typeKey: null })?.fields).toBeUndefined();
  });

  it("removes draft when body becomes empty", () => {
    const storage = createMemoryStorage();
    saveReplyDraft("pst_1", { body: "hello" }, storage);
    saveReplyDraft("pst_1", { body: "   " }, storage);
    expect(loadReplyDraft("pst_1", { storage })).toBeNull();
  });
});
