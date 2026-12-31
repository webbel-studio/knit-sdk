import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createKnitHandler } from "./handler";

describe("createKnitHandler (BFF Proxy)", () => {
  beforeEach(() => {
    // Start from a clean slate so KNIT_* variables in the host environment cannot leak into tests.
    for (const name of Object.keys(process.env)) {
      if (/^(NEXT_PUBLIC_|VITE_)?KNIT_/.test(name)) vi.stubEnv(name, "");
    }
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("defers env validation until request time so builds without runtime env vars succeed", async () => {
    vi.stubEnv("KNIT_API_URL", "");
    vi.stubEnv("KNIT_PUBLISHABLE_KEY", "");

    // Does not throw at module evaluation time (when createKnitHandler is called)
    const handler = createKnitHandler();
    const res = await handler.GET(new Request("https://example.com/api/knit/v1/site"), {
      params: Promise.resolve({ knit: ["v1", "site"] }),
    });
    expect(res.status).toBe(500);
    const json = (await res.json()) as { code: string };
    expect(json.code).toBe("MISCONFIGURED_HANDLER");
  });

  it("checks envFallbacks names after KNIT_* and lists them in the error", async () => {
    const envFallbacks = {
      apiUrl: ["FRAMEWORK_KNIT_API_URL"],
      publishableKey: ["FRAMEWORK_KNIT_PUBLISHABLE_KEY"],
    };
    const missing = createKnitHandler({ envFallbacks });
    const missingRes = await missing.GET(new Request("https://example.com/api/knit/v1/site"), {
      params: Promise.resolve({ knit: ["v1", "site"] }),
    });
    expect(missingRes.status).toBe(500);

    vi.stubEnv("FRAMEWORK_KNIT_API_URL", "https://fallback.example.com");
    vi.stubEnv("FRAMEWORK_KNIT_PUBLISHABLE_KEY", "pk_fallback");
    const mockFetch = vi.fn<typeof fetch>().mockImplementation(
      async () =>
        new Response(JSON.stringify({ site: { id: "s1" } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    const handler = createKnitHandler({ envFallbacks, fetchImpl: mockFetch });
    await handler.GET(new Request("https://example.com/api/knit/v1/site"), {
      params: Promise.resolve({ knit: ["v1", "site"] }),
    });
    expect(String(mockFetch.mock.calls[0]?.[0])).toBe("https://fallback.example.com/v1/site");
    expect((mockFetch.mock.calls[0]?.[1]?.headers as Headers).get("X-Knit-Publishable-Key")).toBe(
      "pk_fallback",
    );

    // KNIT_* wins over the fallback
    vi.stubEnv("KNIT_API_URL", "https://primary.example.com");
    const preferred = createKnitHandler({ envFallbacks, fetchImpl: mockFetch });
    await preferred.GET(new Request("https://example.com/api/knit/v1/site"), {
      params: Promise.resolve({ knit: ["v1", "site"] }),
    });
    expect(String(mockFetch.mock.calls[1]?.[0])).toBe("https://primary.example.com/v1/site");
  });

  it("reads configuration from environment variables when arguments are omitted", async () => {
    vi.stubEnv("KNIT_API_URL", "https://api.example.com/");
    vi.stubEnv("KNIT_PUBLISHABLE_KEY", "pk_live_env");
    vi.stubEnv("KNIT_SECRET_KEY", "");

    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ site: { id: "s1" }, session: { user: null, role: "guest" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const handler = createKnitHandler({ fetchImpl: mockFetch });
    const res = await handler.GET(new Request("https://example.com/api/knit/v1/site"), {
      params: Promise.resolve({ knit: ["v1", "site"] }),
    });

    expect(res.status).toBe(200);
    const [url, init] = mockFetch.mock.calls[0] ?? [];
    expect(url).toBe("https://api.example.com/v1/site");
    const sentHeaders = new Headers(init?.headers);
    expect(sentHeaders.get("X-Knit-Publishable-Key")).toBe("pk_live_env");
    expect(sentHeaders.get("X-Knit-Secret-Key")).toBeNull();
    expect(sentHeaders.get("X-Knit-Origin")).toBe("https://example.com");
  });

  it("renders safe popup callback HTML with security headers and script-escaped payload", async () => {
    const handler = createKnitHandler({
      apiUrl: "http://localhost:8787",
      publishableKey: "pk_dev_example",
    });

    const req = new Request(
      "http://localhost:3000/api/knit/auth/callback?code=kac_123&state=st_%3C%2Fscript%3E",
    );
    const res = await handler.GET(req, { params: Promise.resolve({ knit: ["auth", "callback"] }) });

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("text/html");
    expect(res.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(res.headers.get("X-Frame-Options")).toBe("DENY");
    expect(res.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
    const html = await res.text();
    expect(html).toContain("knit:auth:callback");
    expect(html).not.toContain('</script>"');
    expect(html).toContain("\\u003c/script\\u003e");
    expect(html).toContain("Connection to the original window was lost");
  });

  it("exchanges auth code, sets HttpOnly cookie, and strips raw token from response body", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          token: "kses_secret_token_123",
          expiresAt: new Date(Date.now() + 3600_000).toISOString(),
          user: { id: "u1", name: "Owner", email: "owner@example.com" },
          role: "owner",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const handler = createKnitHandler({
      apiUrl: "http://localhost:8787",
      publishableKey: "pk_dev_example",
      fetchImpl: mockFetch,
    });

    const req = new Request("https://example.com/api/knit/auth/exchange", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://example.com",
      },
      body: JSON.stringify({
        code: "kac_123",
        codeVerifier: "v".repeat(48),
        redirectUri: "https://example.com/api/knit/auth/callback",
      }),
    });

    const res = await handler.POST(req, {
      params: Promise.resolve({ knit: ["auth", "exchange"] }),
    });
    expect(res.status).toBe(200);

    const setCookie = res.headers.get("Set-Cookie") ?? "";
    expect(setCookie).toContain("knit_session=kses_secret_token_123");
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");
    expect(setCookie).toContain("Secure");

    const json = (await res.json()) as Record<string, unknown>;
    expect(json.token).toBeUndefined();
    expect(json.role).toBe("owner");
  });

  it("blocks Login CSRF and cross-origin mutating requests", async () => {
    const mockFetch = vi.fn<typeof fetch>();
    const handler = createKnitHandler({
      apiUrl: "http://localhost:8787",
      publishableKey: "pk_dev_example",
      fetchImpl: mockFetch,
    });

    // 1. Reject auth/exchange submitted as a text/plain form
    const textPlainExchange = await handler.POST(
      new Request("https://example.com/api/knit/auth/exchange", {
        method: "POST",
        headers: {
          "Content-Type": "text/plain",
          Origin: "https://example.com",
        },
        body: JSON.stringify({ code: "kac_evil" }),
      }),
      { params: Promise.resolve({ knit: ["auth", "exchange"] }) },
    );
    expect(textPlainExchange.status).toBe(415);

    // 2. Reject auth/exchange with a cross-origin Origin header
    const crossOriginExchange = await handler.POST(
      new Request("https://example.com/api/knit/auth/exchange", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://evil.example.com",
        },
        body: JSON.stringify({ code: "kac_evil" }),
      }),
      { params: Promise.resolve({ knit: ["auth", "exchange"] }) },
    );
    expect(crossOriginExchange.status).toBe(403);

    // 3. Reject auth/logout with Sec-Fetch-Site: cross-site
    const crossSiteLogout = await handler.POST(
      new Request("https://example.com/api/knit/auth/logout", {
        method: "POST",
        headers: { "Sec-Fetch-Site": "cross-site" },
      }),
      { params: Promise.resolve({ knit: ["auth", "logout"] }) },
    );
    expect(crossSiteLogout.status).toBe(403);

    // 4. Reject POST /v1/posts from a different origin such as a subdomain
    const subdomainPost = await handler.POST(
      new Request("https://example.com/api/knit/v1/posts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://sub.example.com",
        },
        body: JSON.stringify({ body: "csrf" }),
      }),
      { params: Promise.resolve({ knit: ["v1", "posts"] }) },
    );
    expect(subdomainPost.status).toBe(403);

    // 5. Reject state-changing requests missing Origin and without Sec-Fetch-Site: same-origin
    const missingOriginPost = await handler.POST(
      new Request("https://example.com/api/knit/v1/posts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ body: "no-origin" }),
      }),
      { params: Promise.resolve({ knit: ["v1", "posts"] }) },
    );
    expect(missingOriginPost.status).toBe(403);

    expect(mockFetch).not.toHaveBeenCalled();

    // 6. Allow requests missing Origin when Sec-Fetch-Site is same-origin
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const sameOriginFetchPost = await handler.POST(
      new Request("https://example.com/api/knit/auth/logout", {
        method: "POST",
        headers: { "Sec-Fetch-Site": "same-origin" },
      }),
      { params: Promise.resolve({ knit: ["auth", "logout"] }) },
    );
    expect(sameOriginFetchPost.status).toBe(200);
  });

  it("forwards publishable key, optional secret key, origin, bearer token, and clears cookie on X-Knit-Session-Expired", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ site: { id: "site_example" }, session: { user: null } }), {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "X-Knit-Session-Expired": "1",
        },
      }),
    );

    const handler = createKnitHandler({
      apiUrl: "http://localhost:8787",
      publishableKey: "pk_dev_example",
      secretKey: "sk_dev_test",
      fetchImpl: mockFetch,
    });

    const req = new Request("http://localhost:3000/api/knit/v1/site", {
      method: "GET",
      headers: { Cookie: "knit_session=expired_token" },
    });

    const res = await handler.GET(req, { params: Promise.resolve({ knit: ["v1", "site"] }) });
    expect(res.status).toBe(200);
    expect(res.headers.get("Set-Cookie")).toContain("Max-Age=0");

    const [, init] = mockFetch.mock.calls[0] ?? [];
    const sentHeaders = new Headers(init?.headers);
    expect(sentHeaders.get("X-Knit-Publishable-Key")).toBe("pk_dev_example");
    expect(sentHeaders.get("X-Knit-Secret-Key")).toBe("sk_dev_test");
    expect(sentHeaders.get("X-Knit-Origin")).toBe("http://localhost:3000");
    expect(sentHeaders.get("Authorization")).toBe("Bearer expired_token");
  });

  it("returns the bookmark from the code exchange so the next request reads the new session", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ token: "kses_t", user: { id: "u" }, role: "member" }), {
        status: 200,
        headers: { "Content-Type": "application/json", "X-Knit-Db-Bookmark": "c=0009" },
      }),
    );
    const handler = createKnitHandler({
      apiUrl: "http://localhost:8787",
      publishableKey: "pk_dev_example",
      fetchImpl: mockFetch,
    });
    const res = await handler.POST(
      new Request("http://localhost:3000/api/knit/auth/exchange", {
        method: "POST",
        headers: { Origin: "http://localhost:3000", "Content-Type": "application/json" },
        body: JSON.stringify({
          code: "c",
          codeVerifier: "v",
          redirectUri: "http://localhost:3000/cb",
        }),
      }),
      { params: Promise.resolve({ knit: ["auth", "exchange"] }) },
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Knit-Db-Bookmark")).toBe("c=0009");
  });

  it("relays the read-consistency bookmark to the API and back", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json", "X-Knit-Db-Bookmark": "c=0002;0=0003" },
      }),
    );
    const handler = createKnitHandler({
      apiUrl: "http://localhost:8787",
      publishableKey: "pk_dev_example",
      fetchImpl: mockFetch,
    });
    const res = await handler.GET(
      new Request("http://localhost:3000/api/knit/v1/site", {
        headers: { "X-Knit-Db-Bookmark": "c=0001" },
      }),
      { params: Promise.resolve({ knit: ["v1", "site"] }) },
    );
    expect(res.headers.get("X-Knit-Db-Bookmark")).toBe("c=0002;0=0003");
    const [, init] = mockFetch.mock.calls[0] ?? [];
    expect(new Headers(init?.headers).get("X-Knit-Db-Bookmark")).toBe("c=0001");
  });

  it("rejects path traversal, encoded slashes, v1/auth direct access, and non-v1 endpoints", async () => {
    const handler = createKnitHandler({
      apiUrl: "http://localhost:8787",
      publishableKey: "pk_dev_example",
    });

    const traversal = await handler.GET(new Request("http://localhost:3000/api/knit/v1/.."), {
      params: Promise.resolve({ knit: ["v1", ".."] }),
    });
    expect(traversal.status).toBe(400);

    const encodedTraversal = await handler.GET(
      new Request("http://localhost:3000/api/knit/v1/..%2f..%2fhealth"),
      {
        params: Promise.resolve({ knit: ["v1", "../../health"] }),
      },
    );
    expect(encodedTraversal.status).toBe(400);

    const directAuthExchange = await handler.POST(
      new Request("http://localhost:3000/api/knit/v1/auth/exchange", {
        method: "POST",
        headers: { Origin: "http://localhost:3000" },
      }),
      {
        params: Promise.resolve({ knit: ["v1", "auth", "exchange"] }),
      },
    );
    expect(directAuthExchange.status).toBe(404);

    const forbidden = await handler.GET(new Request("http://localhost:3000/api/knit/health"), {
      params: Promise.resolve({ knit: ["health"] }),
    });
    expect(forbidden.status).toBe(404);
  });

  it("handles malformed cookies safely and returns 502 on upstream network errors", async () => {
    const failingFetch = vi.fn<typeof fetch>().mockRejectedValue(new Error("ECONNREFUSED"));
    const handler = createKnitHandler({
      apiUrl: "http://localhost:8787",
      publishableKey: "pk_dev_example",
      fetchImpl: failingFetch,
    });

    const res = await handler.GET(
      new Request("http://localhost:3000/api/knit/v1/site", {
        headers: { Cookie: "knit_session=%E0%A4%A" },
      }),
      { params: Promise.resolve({ knit: ["v1", "site"] }) },
    );

    expect(res.status).toBe(502);
    const json = (await res.json()) as { code: string };
    expect(json.code).toBe("UPSTREAM_UNAVAILABLE");
  });
});
