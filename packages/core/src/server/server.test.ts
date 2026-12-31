import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KnitRequestError } from "../client";
import { createKnitServerClient } from "./server";

describe("createKnitServerClient", () => {
  beforeEach(() => {
    // Start from a clean slate so KNIT_* variables in the host environment cannot leak into tests.
    for (const name of Object.keys(process.env)) {
      if (/^(NEXT_PUBLIC_|VITE_)?KNIT_/.test(name)) vi.stubEnv(name, "");
    }
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("reads publishableKey from environment variables without requiring secretKey", async () => {
    vi.stubEnv("KNIT_API_URL", "https://api.example.com/");
    vi.stubEnv("KNIT_PUBLISHABLE_KEY", "pk_live_env");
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

  it("checks envFallbacks names after KNIT_* and names them in the error", async () => {
    const envFallbacks = {
      apiUrl: ["FRAMEWORK_KNIT_API_URL"],
      publishableKey: ["FRAMEWORK_KNIT_PUBLISHABLE_KEY"],
    };
    expect(() => createKnitServerClient({ envFallbacks })).toThrow(
      /KNIT_API_URL \/ FRAMEWORK_KNIT_API_URL/,
    );

    vi.stubEnv("FRAMEWORK_KNIT_API_URL", "https://fallback.example.com/");
    vi.stubEnv("FRAMEWORK_KNIT_PUBLISHABLE_KEY", "pk_fallback");
    const fetchMock = vi.fn<typeof fetch>(
      async () =>
        new Response(JSON.stringify({ site: { id: "s" }, session: { role: "guest" } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    await createKnitServerClient({ envFallbacks, fetchImpl: fetchMock }).getBootstrap();
    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://fallback.example.com/v1/site");

    vi.stubEnv("KNIT_API_URL", "https://primary.example.com");
    await createKnitServerClient({ envFallbacks, fetchImpl: fetchMock }).getBootstrap();
    expect(fetchMock.mock.calls[1]?.[0]).toBe("https://primary.example.com/v1/site");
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
    vi.stubEnv("KNIT_PUBLISHABLE_KEY", "");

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

describe("createKnitServerClient getPost", () => {
  function setup(status: number, body: unknown) {
    const fetchImpl = vi.fn<typeof fetch>(
      async () =>
        new Response(JSON.stringify(body), {
          status,
          headers: { "Content-Type": "application/json" },
        }),
    );
    const client = createKnitServerClient({
      apiUrl: "https://api.example.com",
      publishableKey: "pk_live_test",
      fetchImpl,
    });
    return { client, fetchImpl };
  }

  it("looks the post up by ID and returns it", async () => {
    const { client, fetchImpl } = setup(200, { post: { id: "pst_1" } });
    await expect(client.getPost("pst_1", { space: "default" })).resolves.toEqual({ id: "pst_1" });
    expect(String(fetchImpl.mock.calls[0]?.[0])).toBe(
      "https://api.example.com/v1/posts/pst_1?space=default&by=id",
    );
  });

  it("returns null on 404", async () => {
    const { client } = setup(404, { code: "SPACE_NOT_FOUND", message: "Space not found." });
    await expect(client.getPost("pst_1", { space: "club" })).resolves.toBeNull();
  });

  it("throws on other errors", async () => {
    const { client } = setup(403, { code: "SITE_SUSPENDED", message: "Suspended." });
    await expect(client.getPost("pst_1", { space: "default" })).rejects.toSatisfy(
      (err: unknown) => err instanceof KnitRequestError && err.code === "SITE_SUSPENDED",
    );
  });
});
