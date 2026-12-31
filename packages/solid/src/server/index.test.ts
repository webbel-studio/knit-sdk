// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createKnitHandler, createKnitServerClient } from "./index";

const okResponse = () =>
  new Response(JSON.stringify({ site: { id: "s1" }, session: { role: "guest" } }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });

describe("solid/server env fallbacks", () => {
  beforeEach(() => {
    for (const name of Object.keys(process.env)) {
      if (/^(NEXT_PUBLIC_|VITE_)?KNIT_/.test(name)) vi.stubEnv(name, "");
    }
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("createKnitHandler falls back to VITE_KNIT_* env vars", async () => {
    vi.stubEnv("VITE_KNIT_API_URL", "https://api.example.com/");
    vi.stubEnv("VITE_KNIT_PUBLISHABLE_KEY", "pk_live_vite");
    const fetchImpl = vi.fn<typeof fetch>(async () => okResponse());

    const handler = createKnitHandler({ fetchImpl });
    const res = await handler.GET(new Request("https://example.com/api/knit/v1/site"), {
      params: Promise.resolve({ knit: ["v1", "site"] }),
    });

    expect(res.status).toBe(200);
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(String(url)).toBe("https://api.example.com/v1/site");
    expect((init?.headers as Headers).get("X-Knit-Publishable-Key")).toBe("pk_live_vite");
  });

  it("createKnitServerClient falls back to VITE_KNIT_* env vars and ignores NEXT_PUBLIC_*", async () => {
    vi.stubEnv("NEXT_PUBLIC_KNIT_API_URL", "https://wrong.example.com");
    expect(() => createKnitServerClient()).toThrow(/KNIT_API_URL \/ VITE_KNIT_API_URL/);

    vi.stubEnv("VITE_KNIT_API_URL", "https://api.example.com/");
    vi.stubEnv("VITE_KNIT_PUBLISHABLE_KEY", "pk_live_vite");
    const fetchImpl = vi.fn<typeof fetch>(async () => okResponse());
    await createKnitServerClient({ fetchImpl }).getBootstrap();
    expect(fetchImpl.mock.calls[0]?.[0]).toBe("https://api.example.com/v1/site");
  });

  it("does not offer the Next.js cache options in its types", () => {
    const configs = () => {
      // @ts-expect-error revalidateTag is Next.js only
      createKnitHandler({ revalidateTag: () => {} });
      // @ts-expect-error cache is Next.js only
      createKnitServerClient({ cache: { revalidate: 60 } });
    };
    expect(configs).toBeTypeOf("function");
  });

  it("never reads the secret key from a VITE_ name", async () => {
    vi.stubEnv("VITE_KNIT_API_URL", "https://api.example.com");
    vi.stubEnv("VITE_KNIT_PUBLISHABLE_KEY", "pk_live_vite");
    vi.stubEnv("VITE_KNIT_SECRET_KEY", "sk_should_not_be_used");
    const fetchImpl = vi.fn<typeof fetch>(async () => okResponse());
    await createKnitServerClient({ fetchImpl }).getBootstrap();
    expect((fetchImpl.mock.calls[0]?.[1]?.headers as Headers).get("X-Knit-Secret-Key")).toBeNull();
  });

  describe("handle (SolidStart route entry)", () => {
    const setup = () => {
      vi.stubEnv("VITE_KNIT_API_URL", "https://api.example.com");
      vi.stubEnv("VITE_KNIT_PUBLISHABLE_KEY", "pk_live_vite");
      const fetchImpl = vi.fn<typeof fetch>(async () => okResponse());
      return { fetchImpl, handler: createKnitHandler({ fetchImpl }) };
    };

    it("dispatches by request.method and splits a catch-all string param", async () => {
      const { fetchImpl, handler } = setup();
      const res = await handler.handle({
        request: new Request("https://example.com/api/knit/v1/posts", {
          method: "POST",
          // Mutating requests must come from the site's own origin
          headers: { "Content-Type": "application/json", Origin: "https://example.com" },
          body: JSON.stringify({ title: "t" }),
        }),
        params: { knit: "v1/posts" },
      });
      expect(res.status).toBe(200);
      const [url, init] = fetchImpl.mock.calls[0] ?? [];
      expect(String(url)).toBe("https://api.example.com/v1/posts");
      expect(init?.method).toBe("POST");
    });

    it("accepts segments and a missing param", async () => {
      const { fetchImpl, handler } = setup();
      await handler.handle({
        request: new Request("https://example.com/api/knit/v1/site"),
        params: { knit: ["v1", "site"] },
      });
      expect(String(fetchImpl.mock.calls[0]?.[0])).toBe("https://api.example.com/v1/site");
      const res = await handler.handle({
        request: new Request("https://example.com/api/knit"),
        params: {},
      });
      expect(res.status).not.toBe(500);
    });

    it("works unbound, as in `export const GET = handler.handle`", async () => {
      const { fetchImpl, handler } = setup();
      const { handle } = handler;
      const res = await handle({
        request: new Request("https://example.com/api/knit/v1/site"),
        params: { knit: "v1/site" },
      });
      expect(res.status).toBe(200);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    });

    it("keeps the per-method entries", () => {
      const { handler } = setup();
      for (const m of ["GET", "POST", "PUT", "PATCH", "DELETE"] as const) {
        expect(typeof handler[m]).toBe("function");
      }
    });
  });
});
