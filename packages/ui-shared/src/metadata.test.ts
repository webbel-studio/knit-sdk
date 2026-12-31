import type { KnitActivePost } from "@webbel/knit-core";
import { describe, expect, it } from "vitest";
import { extractMarkdownExcerpt } from "./excerpt";
import { generateKnitPostMetadata } from "./metadata";

describe("SSR metadata helpers", () => {
  it("strips markdown syntax when generating excerpts", () => {
    const excerpt = extractMarkdownExcerpt(
      "# Release v0.1\n\nThis is a **Knit** [DevLog](https://example.com) test.\n```ts\nconst x = 1;\n```",
      80,
    );
    expect(excerpt).toBe("Release v0.1 This is a Knit DevLog test.");
  });

  it("leaves image alt text out and keeps snake_case", () => {
    expect(extractMarkdownExcerpt("![secret alt](https://example.com/a.png) use my_var_name")).toBe(
      "use my_var_name",
    );
  });

  it("generates article OpenGraph and Twitter card metadata with attachment image", () => {
    const post: KnitActivePost = {
      id: "pst_1",
      siteId: "site_example",
      space: "default",
      typeKey: "post",
      fields: {},
      parentId: null,
      rootId: null,
      authorId: "usr_1",
      author: {
        id: "usr_1",
        name: "Owner",
        handle: "owner",
        image: null,
        bio: "",
        websiteUrl: null,
        isDeleted: false,
      },
      title: "Example 0.1 Release",
      slug: "example-0-1",
      body: "Added new features.",
      collection: "default",
      tags: ["release"],
      attachments: [
        {
          id: "med_1",
          key: "sites/site_example/post/a.png",
          url: "https://cdn.knit.example/a.png",
          contentType: "image/png",
          size: 1024,
        },
      ],
      status: "published",
      replyPolicy: "open",
      isDeleted: false,
      deletedBy: null,
      publishedAt: "2026-01-01T00:00:00.000Z",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };

    const meta = generateKnitPostMetadata(post, { siteName: "Example DevLog" });
    expect(meta.title).toBe("Example 0.1 Release | Example DevLog");
    expect(meta.description).toBe("Added new features.");
    expect(meta.openGraph?.type).toBe("article");
    expect(meta.twitter?.card).toBe("summary_large_image");
  });

  describe("locked and non-public posts never leave their body in metadata", () => {
    const base: KnitActivePost = {
      id: "pst_2",
      siteId: "site_example",
      space: "club",
      typeKey: "post",
      fields: {},
      parentId: null,
      rootId: null,
      authorId: "usr_1",
      author: {
        id: "usr_1",
        name: "Owner",
        handle: "owner",
        image: null,
        bio: "",
        websiteUrl: null,
        isDeleted: false,
      },
      title: null,
      slug: "news",
      body: "MEMBERS ONLY BODY",
      collection: "default",
      tags: [],
      attachments: [
        {
          id: "med_2",
          key: "sites/site_example/post/b.png",
          url: "https://cdn.knit.example/b.png",
          contentType: "image/png",
          size: 1,
        },
      ],
      status: "published",
      replyPolicy: "open",
      isDeleted: false,
      deletedBy: null,
      publishedAt: "2026-01-01T00:00:00.000Z",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };

    it("uses only the admin-written excerpt for a locked post, and asks crawlers to skip it", () => {
      const meta = generateKnitPostMetadata(
        {
          ...base,
          title: "Members news",
          body: "",
          attachments: [],
          locked: true,
          excerpt: "Teaser",
        },
        { siteName: "Example" },
      );
      expect(meta.title).toBe("Members news | Example");
      expect(meta.description).toBe("Teaser");
      expect(meta.robots).toEqual({ index: false, follow: false });
    });

    it("leaves the dates out for an unreadable non-public post, but keeps them for a locked headline", () => {
      const hidden = generateKnitPostMetadata({ ...base, readableBy: "participants" });
      expect(hidden.openGraph).not.toHaveProperty("publishedTime");
      expect(hidden.openGraph).not.toHaveProperty("modifiedTime");
      const headline = generateKnitPostMetadata({
        ...base,
        readableBy: "members",
        locked: true,
        body: "",
        attachments: [],
      });
      expect(headline.openGraph).toHaveProperty("publishedTime");
    });

    it("does not derive a title, description or image from the body of a non-public post", () => {
      const meta = generateKnitPostMetadata({ ...base, readableBy: "members" });
      expect(JSON.stringify(meta)).not.toContain("MEMBERS ONLY");
      expect(JSON.stringify(meta)).not.toContain("b.png");
      expect(meta.description).toBeUndefined();
      expect(meta.robots).toEqual({ index: false, follow: false });
    });

    it("uses a generic title for a participants post without a title (not 'Members only')", () => {
      const meta = generateKnitPostMetadata({ ...base, readableBy: "participants" });
      expect(meta.title).toBe("Private post");
      expect(meta.robots).toEqual({ index: false, follow: false });
      expect(JSON.stringify(meta)).not.toContain("MEMBERS ONLY BODY");
    });

    it("does not use the title of a readable non-public post either (a subject line can hold personal data)", () => {
      for (const readableBy of ["participants", "members"] as const) {
        const meta = generateKnitPostMetadata(
          { ...base, readableBy, title: "My phone number is 090-1234-5678" },
          { siteName: "Site" },
        );
        expect(JSON.stringify(meta)).not.toContain("090-1234-5678");
        expect(meta.robots).toEqual({ index: false, follow: false });
      }
      // For a headline-only (locked) post, the title is safe to show, so use it
      const locked = generateKnitPostMetadata({
        ...base,
        title: "Members news",
        body: "",
        locked: true,
        readableBy: "members",
      });
      expect(locked.title).toBe("Members news");
    });

    it("has no description for a public post that is only an image", () => {
      const meta = generateKnitPostMetadata({
        ...base,
        readableBy: "public",
        body: "![photo](https://cdn.knit.example/c.png)",
      });
      expect(meta.description).toBeUndefined();
    });

    it("keeps the body-based metadata for public posts", () => {
      const meta = generateKnitPostMetadata({ ...base, readableBy: "public" });
      expect(meta.description).toBe("MEMBERS ONLY BODY");
    });
  });
});
