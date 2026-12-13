import { type KnitActivePost, KnitRequestError } from "@webbel/knit-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createKnitServerClient, extractMarkdownExcerpt, generateKnitPostMetadata } from "./server";

describe("Next.js SSR metadata helpers", () => {
  it("strips markdown syntax when generating excerpts", () => {
    const excerpt = extractMarkdownExcerpt(
      "# Release v0.1\n\nThis is a **Knit** [DevLog](https://example.com) test.\n```ts\nconst x = 1;\n```",
      80,
    );
    expect(excerpt).toBe("Release v0.1 This is a Knit DevLog test.");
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

    it("keeps the body-based metadata for public posts", () => {
      const meta = generateKnitPostMetadata({ ...base, readableBy: "public" });
      expect(meta.description).toBe("MEMBERS ONLY BODY");
    });
  });
});

describe("createKnitServerClient", () => {
  beforeEach(() => {
    // Start from a clean slate so KNIT_* variables in the host environment cannot leak into tests.
    for (const name of Object.keys(process.env)) {
      if (/^(NEXT_PUBLIC_)?KNIT_/.test(name)) vi.stubEnv(name, "");
    }
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("reads publishableKey from environment variables without requiring secretKey", async () => {
    vi.stubEnv("NEXT_PUBLIC_KNIT_API_URL", "https://api.example.com/");
    vi.stubEnv("NEXT_PUBLIC_KNIT_PUBLISHABLE_KEY", "pk_live_env");
    vi.stubEnv("KNIT_SECRET_KEY", "");
    vi.stubEnv("KNIT_SITE_ORIGIN", "https://blog.example.com");

    const fetchMock = vi.fn<typeof fetch>(
      async () =>
        new Response(JSON.stringify({ site: { id: "site_env" }, session: { role: "guest" } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );

    const client = createKnitServerClient({ fetchImpl: fetchMock });
    await client.getBootstrap();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("https://api.example.com/v1/site");
    const headers = init?.headers as Headers;
    expect(headers.get("X-Knit-Publishable-Key")).toBe("pk_live_env");
    expect(headers.get("X-Knit-Secret-Key")).toBeNull();
    expect(headers.get("X-Knit-Origin")).toBe("https://blog.example.com");
  });

  it("forwards optional KNIT_SECRET_KEY when configured", async () => {
    vi.stubEnv("KNIT_API_URL", "https://api.example.com");
    vi.stubEnv("KNIT_PUBLISHABLE_KEY", "pk_live_strict");
    vi.stubEnv("KNIT_SECRET_KEY", "sk_live_strict");

    const fetchMock = vi.fn<typeof fetch>(
      async () =>
        new Response(JSON.stringify({ site: { id: "site_strict" }, session: { role: "guest" } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );

    const client = createKnitServerClient({ fetchImpl: fetchMock });
    await client.getBootstrap();

    const [, init] = fetchMock.mock.calls[0] ?? [];
    const headers = init?.headers as Headers;
    expect(headers.get("X-Knit-Publishable-Key")).toBe("pk_live_strict");
    expect(headers.get("X-Knit-Secret-Key")).toBe("sk_live_strict");
  });

  it("throws a helpful error when required configuration is missing", () => {
    vi.stubEnv("KNIT_API_URL", "");
    vi.stubEnv("NEXT_PUBLIC_KNIT_API_URL", "");
    vi.stubEnv("KNIT_PUBLISHABLE_KEY", "");
    vi.stubEnv("NEXT_PUBLIC_KNIT_PUBLISHABLE_KEY", "");

    expect(() => createKnitServerClient()).toThrow(/apiUrl/);

    vi.stubEnv("KNIT_API_URL", "https://api.example.com");
    expect(() => createKnitServerClient()).toThrow(/publishableKey/);
  });

  it("forwards collection, collectionPrefix, and tag query params in listPosts and supports listCollections", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (url) => {
      if (String(url).includes("/v1/collections")) {
        return new Response(
          JSON.stringify({
            collections: [{ collection: "twitter/picked", count: 2 }],
            tags: [{ tag: "twitter", count: 2 }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ items: [], nextCursor: null, hasMore: false }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const client = createKnitServerClient({
      apiUrl: "https://api.example.com",
      publishableKey: "pk_live_test",
      fetchImpl: fetchMock,
    });

    await client.listPosts({
      space: "default",
      collection: "twitter/picked",
      collectionPrefix: "twitter",
      tag: "devlog",
      cursor: "abc",
      pageSize: 5,
    });
    const [postsUrl] = fetchMock.mock.calls[0] ?? [];
    expect(String(postsUrl)).toBe(
      "https://api.example.com/v1/posts?space=default&cursor=abc&pageSize=5&collection=twitter%2Fpicked&collectionPrefix=twitter&tag=devlog",
    );

    const colRes = await client.listCollections({ space: "default", status: "all" });
    const [colUrl] = fetchMock.mock.calls[1] ?? [];
    expect(String(colUrl)).toBe("https://api.example.com/v1/collections?space=default&status=all");
    expect(colRes.collections).toEqual([{ collection: "twitter/picked", count: 2 }]);
  });

  it("throws structured KnitRequestError for API JSON errors (e.g. SITE_SUSPENDED)", async () => {
    const fetchMock = vi.fn<typeof fetch>(
      async () =>
        new Response(
          JSON.stringify({ code: "SITE_SUSPENDED", message: "This site is currently suspended." }),
          {
            status: 403,
            headers: { "Content-Type": "application/json", "Retry-After": "120" },
          },
        ),
    );

    const client = createKnitServerClient({
      apiUrl: "https://api.example.com",
      publishableKey: "pk_live_test",
      fetchImpl: fetchMock,
    });

    await expect(client.getBootstrap()).rejects.toSatisfy((err: unknown) => {
      return (
        err instanceof KnitRequestError &&
        err.status === 403 &&
        err.code === "SITE_SUSPENDED" &&
        err.message === "This site is currently suspended." &&
        err.retryAfterSeconds === 120
      );
    });

    await expect(client.getPostBySlug("hello", { space: "default" })).rejects.toSatisfy(
      (err: unknown) => {
        return (
          err instanceof KnitRequestError && err.status === 403 && err.code === "SITE_SUSPENDED"
        );
      },
    );
  });

  it("throws structured KnitRequestError with NETWORK_ERROR when fetch rejects", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => {
      throw new TypeError("fetch failed");
    });

    const client = createKnitServerClient({
      apiUrl: "https://api.example.com",
      publishableKey: "pk_live_test",
      fetchImpl: fetchMock,
    });

    await expect(client.getBootstrap()).rejects.toSatisfy((err: unknown) => {
      return (
        err instanceof KnitRequestError &&
        err.status === 0 &&
        err.code === "NETWORK_ERROR" &&
        err.message === "fetch failed"
      );
    });
  });

  it("throws structured KnitRequestError with REQUEST_TIMEOUT when request exceeds timeoutMs", async () => {
    const fetchMock = vi.fn<typeof fetch>(
      async (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        }),
    );

    const client = createKnitServerClient({
      apiUrl: "https://api.example.com",
      publishableKey: "pk_live_test",
      timeoutMs: 25,
      fetchImpl: fetchMock,
    });

    await expect(client.getBootstrap()).rejects.toSatisfy((err: unknown) => {
      return (
        err instanceof KnitRequestError &&
        err.status === 504 &&
        err.code === "REQUEST_TIMEOUT" &&
        err.message.includes("25ms")
      );
    });
  });
});
