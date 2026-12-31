import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createKnitHandler, createKnitServerClient, knitCacheTags } from "./index";

const okResponse = () =>
  new Response(JSON.stringify({ site: { id: "s1" }, session: { role: "guest" } }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });

describe("react/next env fallbacks", () => {
  beforeEach(() => {
    for (const name of Object.keys(process.env)) {
      if (/^(NEXT_PUBLIC_)?KNIT_/.test(name)) vi.stubEnv(name, "");
    }
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("createKnitHandler falls back to NEXT_PUBLIC_KNIT_* env vars", async () => {
    vi.stubEnv("NEXT_PUBLIC_KNIT_API_URL", "https://api.example.com/");
    vi.stubEnv("NEXT_PUBLIC_KNIT_PUBLISHABLE_KEY", "pk_live_next");
    const fetchImpl = vi.fn<typeof fetch>(async () => okResponse());

    const handler = createKnitHandler({ fetchImpl });
    const res = await handler.GET(new Request("https://example.com/api/knit/v1/site"), {
      params: Promise.resolve({ knit: ["v1", "site"] }),
    });

    expect(res.status).toBe(200);
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(String(url)).toBe("https://api.example.com/v1/site");
    expect((init?.headers as Headers).get("X-Knit-Publishable-Key")).toBe("pk_live_next");
  });

  it("createKnitServerClient falls back to NEXT_PUBLIC_KNIT_* env vars", async () => {
    vi.stubEnv("NEXT_PUBLIC_KNIT_API_URL", "https://api.example.com/");
    vi.stubEnv("NEXT_PUBLIC_KNIT_PUBLISHABLE_KEY", "pk_live_next");
    const fetchImpl = vi.fn<typeof fetch>(async () => okResponse());

    await createKnitServerClient({ fetchImpl }).getBootstrap();

    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe("https://api.example.com/v1/site");
    expect((init?.headers as Headers).get("X-Knit-Publishable-Key")).toBe("pk_live_next");
  });

  it("prefers KNIT_* over NEXT_PUBLIC_KNIT_*", () => {
    vi.stubEnv("NEXT_PUBLIC_KNIT_API_URL", "https://public.example.com");
    vi.stubEnv("KNIT_API_URL", "https://private.example.com");
    vi.stubEnv("KNIT_PUBLISHABLE_KEY", "pk_a");
    expect(() => createKnitServerClient()).not.toThrow();
  });

  it("passes cache and revalidateTag through to core", async () => {
    vi.stubEnv("KNIT_API_URL", "https://api.example.com");
    vi.stubEnv("KNIT_PUBLISHABLE_KEY", "pk_a");
    const fetchImpl = vi.fn<typeof fetch>(
      async () => new Response("{}", { status: 200, headers: { "X-Knit-Changed-Spaces": "blog" } }),
    );
    const revalidateTag = vi.fn();

    await createKnitServerClient({ fetchImpl, cache: { revalidate: 60 } }).getBootstrap();
    expect(fetchImpl.mock.calls[0]?.[1]).toMatchObject({
      next: { revalidate: 60, tags: knitCacheTags() },
    });

    await createKnitHandler({ fetchImpl, revalidateTag }).GET(
      new Request("https://example.com/api/knit/v1/site"),
      { params: Promise.resolve({ knit: ["v1", "site"] }) },
    );
    expect(revalidateTag).toHaveBeenCalledWith("knit:space:blog", { expire: 0 });
  });

  it("names the NEXT_PUBLIC_ fallbacks when configuration is missing", () => {
    expect(() => createKnitServerClient()).toThrow(/KNIT_API_URL \/ NEXT_PUBLIC_KNIT_API_URL/);
  });
});
