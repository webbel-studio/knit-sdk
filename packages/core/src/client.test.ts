import { describe, expect, it, vi } from "vitest";
import { KnitClient, KnitRequestError, type KnitTokenStorage } from "./client";

function createMemoryStorage(): KnitTokenStorage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

describe("KnitClient", () => {
  it("uses BFF mode when bffBasePath is configured", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ site: { id: "s1" }, session: { user: null, role: "guest" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const client = new KnitClient({
      bffBasePath: "/api/knit",
      fetchImpl: mockFetch,
    });

    expect(client.mode).toBe("bff");
    await client.getSite();

    const [url, init] = mockFetch.mock.calls[0] ?? [];
    expect(url).toBe("/api/knit/v1/site");
    expect(init?.credentials).toBe("same-origin");
    const headers = new Headers(init?.headers);
    expect(headers.get("X-Knit-Publishable-Key")).toBeNull();
  });

  it("requires publishableKey when using Direct mode", () => {
    expect(() => new KnitClient({ apiUrl: "https://api.knit.example" })).toThrow(/publishableKey/);
  });

  it("handles Direct mode auth exchange, bearer attachment, multi-tab storage sync, session expiry callback, and logout", async () => {
    const storage = createMemoryStorage();
    const onSessionExpired = vi.fn();
    const mockFetch = vi
      .fn<typeof fetch>()
      // 1. POST /v1/auth/exchange
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            token: "kses_direct_token_1",
            expiresAt: new Date(Date.now() + 3600_000).toISOString(),
            user: { id: "u1", name: "Owner", email: "owner@example.com" },
            role: "owner",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      // 2. GET /v1/site (with Bearer token)
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            site: { id: "site_example" },
            session: { user: { id: "u1" }, role: "owner" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      // 3. GET /v1/site (expired session header)
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            site: { id: "site_example" },
            session: { user: null, role: "guest" },
          }),
          {
            status: 200,
            headers: {
              "Content-Type": "application/json",
              "X-Knit-Session-Expired": "1",
            },
          },
        ),
      )
      // 4. POST /v1/auth/logout (network error still clears local token)
      .mockRejectedValueOnce(new Error("network down"));

    const client = new KnitClient({
      publishableKey: "pk_dev_123",
      apiUrl: "https://api.knit.example/",
      tokenStorage: storage,
      onSessionExpired,
      fetchImpl: mockFetch,
    });

    expect(client.mode).toBe("direct");

    const exchanged = await client.exchangeAuthCode({
      code: "kac_123",
      codeVerifier: "v".repeat(48),
      redirectUri: "https://example.com",
    });
    expect(exchanged.role).toBe("owner");
    expect((exchanged as unknown as Record<string, unknown>).token).toBeUndefined();
    expect(client.getSessionToken()).toBe("kses_direct_token_1");
    expect(storage.map.get("knit_session:pk_dev_123")).toBe("kses_direct_token_1");

    // A token refresh in another tab is reflected immediately
    storage.map.set("knit_session:pk_dev_123", "kses_from_other_tab");
    expect(client.getSessionToken()).toBe("kses_from_other_tab");
    storage.map.set("knit_session:pk_dev_123", "kses_direct_token_1");

    const [exchangeUrl, exchangeInit] = mockFetch.mock.calls[0] ?? [];
    expect(exchangeUrl).toBe("https://api.knit.example/v1/auth/exchange");
    expect(new Headers(exchangeInit?.headers).get("X-Knit-Publishable-Key")).toBe("pk_dev_123");

    await client.getSite();
    const [siteUrl, siteInit] = mockFetch.mock.calls[1] ?? [];
    expect(siteUrl).toBe("https://api.knit.example/v1/site");
    const siteHeaders = new Headers(siteInit?.headers);
    expect(siteHeaders.get("X-Knit-Publishable-Key")).toBe("pk_dev_123");
    expect(siteHeaders.get("Authorization")).toBe("Bearer kses_direct_token_1");

    // On an expiry notice, the token is deleted and onSessionExpired is called
    await client.getSite();
    expect(client.getSessionToken()).toBeNull();
    expect(storage.map.has("knit_session:pk_dev_123")).toBe(false);
    expect(onSessionExpired).toHaveBeenCalledTimes(1);

    // After reset, the local token is discarded even if logout fails
    client.setSessionToken("kses_direct_token_2");
    await expect(client.logout()).rejects.toThrow("network down");
    expect(client.getSessionToken()).toBeNull();
  });

  it("throws when Direct mode exchangeAuthCode response omits token", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          user: { id: "u1", name: "Owner", email: "owner@example.com" },
          role: "owner",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const client = new KnitClient({
      publishableKey: "pk_dev_123",
      apiUrl: "https://api.knit.example",
      tokenStorage: null,
      fetchImpl: mockFetch,
    });

    await expect(
      client.exchangeAuthCode({
        code: "kac_123",
        codeVerifier: "v".repeat(48),
        redirectUri: "https://example.com",
      }),
    ).rejects.toThrow(/Session token/);
  });

  it("parses Retry-After header and details on 429 rate limit responses", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          code: "RATE_LIMIT_EXCEEDED",
          message: "Too many requests",
          details: { retryAfterSeconds: 42 },
        }),
        {
          status: 429,
          headers: {
            "Content-Type": "application/json",
            "Retry-After": "35",
          },
        },
      ),
    );

    const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl: mockFetch });
    let caught: unknown;
    try {
      await client.createReport("cmt_1", { reason: "spam" });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(KnitRequestError);
    const reqErr = caught as KnitRequestError;
    expect(reqErr.status).toBe(429);
    expect(reqErr.code).toBe("RATE_LIMIT_EXCEEDED");
    expect(reqErr.retryAfterSeconds).toBe(35);
  });

  it("calls moderation report and block endpoints with expected paths and payloads", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            report: { id: "rep_1", status: "open", createdAt: "2026-01-01T00:00:00Z" },
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [],
            total: 0,
            page: 1,
            pageSize: 20,
            hasMore: false,
            openCount: 0,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            id: "rep_1",
            status: "resolved",
            resolutionAction: "delete_comment",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ items: [], total: 0 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            block: {
              id: "blk_1",
              siteId: "s1",
              userId: "u2",
              user: {
                id: "u2",
                name: "Spammer",
                handle: null,
                image: null,
                bio: "",
                websiteUrl: null,
                isDeleted: false,
              },
              reason: "spam",
              createdAt: "2026-01-01T00:00:00Z",
            },
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, userId: "u2" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );

    const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl: mockFetch });

    await client.createReport("pst_reply_1", { reason: "spam", detail: "bad link" });
    await client.listReports({ status: "open", page: 2, pageSize: 10 });
    await client.resolveReport("rep_1", { action: "delete_comment" });
    await client.listBlockedUsers();
    await client.blockUser({ userId: "u2", reason: "spam" });
    await client.unblockUser("u2");

    expect(mockFetch.mock.calls[0]?.[0]).toBe("/api/knit/v1/posts/pst_reply_1/reports");
    expect(mockFetch.mock.calls[1]?.[0]).toBe(
      "/api/knit/v1/moderation/reports?status=open&page=2&pageSize=10",
    );
    expect(mockFetch.mock.calls[2]?.[0]).toBe("/api/knit/v1/moderation/reports/rep_1/resolve");
    expect(mockFetch.mock.calls[3]?.[0]).toBe("/api/knit/v1/moderation/blocks");
    expect(mockFetch.mock.calls[4]?.[0]).toBe("/api/knit/v1/moderation/blocks");
    expect(mockFetch.mock.calls[5]?.[0]).toBe("/api/knit/v1/moderation/blocks/u2");
  });

  describe("pageUrl sent with requests (notification email link target)", () => {
    const ok = () =>
      new Response(JSON.stringify({ post: {}, report: {} }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      });
    const sentBody = (mockFetch: ReturnType<typeof vi.fn<typeof fetch>>) =>
      JSON.parse(String(mockFetch.mock.calls[0]?.[1]?.body)) as Record<string, unknown>;

    function withWindow(location: { origin: string; pathname: string }, run: () => Promise<void>) {
      vi.stubGlobal("window", { location });
      return run().finally(() => vi.unstubAllGlobals());
    }

    it("attaches the current page URL (without query or fragment) to replies and reports in the browser", async () => {
      await withWindow(
        { origin: "https://blog.example.com", pathname: "/posts/hello" },
        async () => {
          const mockFetch = vi.fn<typeof fetch>().mockImplementation(async () => ok());
          const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl: mockFetch });
          await client.createPost({ parentId: "pst_1", space: "blog", body: "hi" });
          await client.createReport("pst_2", { reason: "spam" });
          expect(sentBody(mockFetch)).toEqual({
            parentId: "pst_1",
            space: "blog",
            body: "hi",
            pageUrl: "https://blog.example.com/posts/hello",
          });
          expect(JSON.parse(String(mockFetch.mock.calls[1]?.[1]?.body))).toEqual({
            reason: "spam",
            pageUrl: "https://blog.example.com/posts/hello",
          });
        },
      );
    });

    it("uses an explicit pageUrl when provided, and attaches the current page URL to root posts when omitted", async () => {
      await withWindow({ origin: "https://blog.example.com", pathname: "/x" }, async () => {
        const mockFetch = vi.fn<typeof fetch>().mockImplementation(async () => ok());
        const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl: mockFetch });
        await client.createPost({
          parentId: "pst_1",
          space: "blog",
          body: "hi",
          pageUrl: "https://blog.example.com/y",
        });
        expect(sentBody(mockFetch).pageUrl).toBe("https://blog.example.com/y");
        // Root posts also get the URL of the page they were sent from
        await client.createPost({ space: "blog", title: "t", body: "b" } as never);
        expect(JSON.parse(String(mockFetch.mock.calls[1]?.[1]?.body)).pageUrl).toBe(
          "https://blog.example.com/x",
        );
      });
    });

    it("attaches the current page URL when creating root posts with null or undefined parentId", async () => {
      await withWindow({ origin: "https://blog.example.com", pathname: "/x" }, async () => {
        const mockFetch = vi.fn<typeof fetch>().mockImplementation(async () => ok());
        const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl: mockFetch });
        await client.createPost({ parentId: null, space: "blog", title: "t", body: "b" } as never);
        await client.createPost({ parentId: undefined, space: "blog", body: "b" } as never);
        for (const call of mockFetch.mock.calls) {
          expect(JSON.parse(String(call[1]?.body)).pageUrl).toBe("https://blog.example.com/x");
        }
      });
    });

    it("omits pageUrl when origin is null or non-http(s), and strips search and hash", async () => {
      const mockFetch = vi.fn<typeof fetch>().mockImplementation(async () => ok());
      const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl: mockFetch });
      for (const origin of ["null", "chrome-extension://abc", "file://", ""]) {
        await withWindow({ origin, pathname: "/x" }, async () => {
          await client.createReport("pst_1", { reason: "spam" });
        });
      }
      for (const call of mockFetch.mock.calls) {
        expect(JSON.parse(String(call[1]?.body))).not.toHaveProperty("pageUrl");
      }
      mockFetch.mockClear();
      vi.stubGlobal("window", {
        location: {
          origin: "https://blog.example.com",
          pathname: "/p",
          search: "?token=secret",
          hash: "#frag",
        },
      });
      try {
        await client.createReport("pst_1", { reason: "spam" });
      } finally {
        vi.unstubAllGlobals();
      }
      expect(sentBody(mockFetch).pageUrl).toBe("https://blog.example.com/p");
    });

    it("uses an explicit pageUrl when passed to createReport", async () => {
      await withWindow({ origin: "https://blog.example.com", pathname: "/x" }, async () => {
        const mockFetch = vi.fn<typeof fetch>().mockImplementation(async () => ok());
        const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl: mockFetch });
        await client.createReport("pst_1", {
          reason: "spam",
          pageUrl: "https://blog.example.com/y",
        });
        expect(sentBody(mockFetch).pageUrl).toBe("https://blog.example.com/y");
      });
    });

    it("omits pageUrl outside the browser (when window is undefined)", async () => {
      const mockFetch = vi.fn<typeof fetch>().mockImplementation(async () => ok());
      const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl: mockFetch });
      await client.createPost({ parentId: "pst_1", space: "blog", body: "hi" });
      expect(sentBody(mockFetch)).not.toHaveProperty("pageUrl");
    });
  });

  it("sends typeKey and custom field values when creating and updating root posts and replies", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockImplementation(
      async () =>
        new Response(JSON.stringify({ post: {} }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl: mockFetch });
    await client.createPost({
      space: "devlog",
      typeKey: "release",
      body: "b",
      fields: { version: "1.0" },
    });
    await client.createPost({
      parentId: "pst_1",
      space: "devlog",
      typeKey: "answer",
      body: "a",
      fields: { accepted: true },
    });
    await client.updatePost("pst_2", { fields: { version: "1.1", stage: null } });
    const bodies = mockFetch.mock.calls.map((call) => JSON.parse(String(call[1]?.body)));
    expect(bodies[0]).toMatchObject({ typeKey: "release", fields: { version: "1.0" } });
    expect(bodies[1]).toMatchObject({
      space: "devlog",
      typeKey: "answer",
      fields: { accepted: true },
    });
    expect(bodies[2]).toEqual({ fields: { version: "1.1", stage: null } });
    expect(mockFetch.mock.calls[2]?.[1]?.method).toBe("PATCH");
  });
});

describe("read-consistency bookmark (X-Knit-Db-Bookmark)", () => {
  const json = (headers: Record<string, string> = {}) =>
    new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "Content-Type": "application/json", ...headers },
    });

  it("remembers the bookmark from a response and sends it with the next request", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json({ "X-Knit-Db-Bookmark": "c=0001;0=0002" }))
      .mockResolvedValueOnce(json());
    const client = new KnitClient({
      bffBasePath: "/api/knit",
      fetchImpl: mockFetch,
      rememberDbBookmark: true,
    });
    await client.request("/v1/posts", { method: "POST", body: "{}" });
    await client.request("/v1/posts");
    expect(new Headers(mockFetch.mock.calls[0]?.[1]?.headers).get("X-Knit-Db-Bookmark")).toBeNull();
    expect(new Headers(mockFetch.mock.calls[1]?.[1]?.headers).get("X-Knit-Db-Bookmark")).toBe(
      "c=0001;0=0002",
    );
  });

  it("starts from initialDbBookmark and exposes the latest one (for CLIs, one process per command)", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json({ "X-Knit-Db-Bookmark": "c=0003" }));
    const client = new KnitClient({
      apiUrl: "https://api.example.com",
      publishableKey: "pk",
      tokenStorage: null,
      fetchImpl: mockFetch,
      rememberDbBookmark: true,
      initialDbBookmark: "c=0001",
    });
    expect(client.getDbBookmark()).toBe("c=0001");
    await client.request("/v1/site");
    expect(new Headers(mockFetch.mock.calls[0]?.[1]?.headers).get("X-Knit-Db-Bookmark")).toBe(
      "c=0001",
    );
    expect(client.getDbBookmark()).toBe("c=0003");
  });

  it("does not remember bookmarks when disabled (a server-side client shared by many users)", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json({ "X-Knit-Db-Bookmark": "c=0001" }))
      .mockResolvedValueOnce(json());
    const client = new KnitClient({
      apiUrl: "https://api.example.com",
      publishableKey: "pk",
      tokenStorage: null,
      fetchImpl: mockFetch,
      rememberDbBookmark: false,
    });
    await client.request("/v1/site");
    await client.request("/v1/site");
    expect(new Headers(mockFetch.mock.calls[1]?.[1]?.headers).get("X-Knit-Db-Bookmark")).toBeNull();
  });
});

describe("KnitClient single post lookup", () => {
  function setup() {
    const fetchImpl = vi.fn<typeof fetch>(
      async () =>
        new Response(JSON.stringify({ post: { id: "pst_1" } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    return { fetchImpl, client: new KnitClient({ bffBasePath: "/api/knit", fetchImpl }) };
  }

  it("getPost looks the post up by ID, encoding it", async () => {
    const { client, fetchImpl } = setup();
    await client.getPost("pst 1/x", { space: "default" });
    expect(fetchImpl.mock.calls[0]?.[0]).toBe("/api/knit/v1/posts/pst%201%2Fx?space=default&by=id");
  });

  it("getPostBySlug does not send `by`", async () => {
    const { client, fetchImpl } = setup();
    await client.getPostBySlug("hello", { space: "default" });
    expect(fetchImpl.mock.calls[0]?.[0]).toBe("/api/knit/v1/posts/hello?space=default");
  });
});
