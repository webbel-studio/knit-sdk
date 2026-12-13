import { describe, expect, it } from "vitest";
import { isKnitPostOfType } from "./postTypes";
import type { KnitActivePost, KnitDeletedPost } from "./types";

const base = {
  id: "p1",
  siteId: "s1",
  parentId: null,
  rootId: null,
  space: "default",
  typeKey: "devlog",
  fields: { version: "1.0" },
  collection: "default",
  tags: [],
  status: "published" as const,
  replyPolicy: "open" as const,
  publishedAt: null,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};

const active: KnitActivePost = {
  ...base,
  isDeleted: false,
  deletedBy: null,
  authorId: "u1",
  author: {
    id: "u1",
    name: "U",
    handle: null,
    image: null,
    bio: "",
    websiteUrl: null,
    isDeleted: false,
  },
  title: "T",
  slug: "t",
  body: "b",
  attachments: [],
};

describe("isKnitPostOfType", () => {
  it("returns true only for readable posts with a matching typeKey", () => {
    expect(isKnitPostOfType(active, "devlog")).toBe(true);
    expect(isKnitPostOfType(active, "other")).toBe(false);
  });

  it("returns false for locked summary-only posts and deleted nodes even when typeKey matches (since fields is {})", () => {
    expect(isKnitPostOfType({ ...active, locked: true, fields: {} }, "devlog")).toBe(false);
    const deleted: KnitDeletedPost = {
      ...base,
      fields: {},
      isDeleted: true,
      deletedBy: "author",
      authorId: null,
      author: null,
      title: null,
      slug: null,
      body: null,
      attachments: [],
    };
    expect(isKnitPostOfType(deleted, "devlog")).toBe(false);
  });
});
