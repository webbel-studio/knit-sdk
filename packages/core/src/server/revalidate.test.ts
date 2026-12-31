import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createKnitHandler } from "./handler";
import { hashKnitSecretKey, knitCacheTags, signKnitRevalidation } from "./revalidate";
import { createKnitServerClient } from "./server";

const SECRET_KEY = "sk_test_secret";
const NOW_SECONDS = 1798513200;
const encode = (text: string) => new TextEncoder().encode(text);

const config = { apiUrl: "https://api.example.com", publishableKey: "pk_test" };

function setup(extra: Parameters<typeof createKnitHandler>[0] = {}) {
  const revalidateTag = vi.fn();
  const fetchImpl = vi.fn<typeof fetch>(async () => new Response("{}"));
  const handler = createKnitHandler({
    ...config,
    secretKey: SECRET_KEY,
    revalidateTag,
    fetchImpl,
    ...extra,
  });
  return { handler, revalidateTag, fetchImpl };
}

const context = (path: string) => ({ params: Promise.resolve({ knit: path.split("/") }) });

/** A notice as Knit sends it: no Origin header */
async function notice(
  body: string,
  options: { secretKey?: string; timestamp?: number; signature?: string; sent?: string } = {},
) {
  const timestamp = String(options.timestamp ?? NOW_SECONDS);
  const signature =
    options.signature ??
    (await signKnitRevalidation(
      await hashKnitSecretKey(options.secretKey ?? SECRET_KEY),
      timestamp,
      encode(body),
    ));
  return new Request("https://example.com/api/knit/revalidate", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Knit-Revalidate-Timestamp": timestamp,
      "X-Knit-Revalidate-Signature": signature,
    },
    body: options.sent ?? body,
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW_SECONDS * 1000);
  vi.stubEnv("KNIT_SECRET_KEY", "");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("revalidation receiver", () => {
  const send = async (handler: ReturnType<typeof createKnitHandler>, request: Request) =>
    handler.POST(request, context("revalidate"));

  it("matches the sender's signature vector", async () => {
    // Same values as SIGNATURE_VECTOR in the API tests
    await expect(
      signKnitRevalidation(
        "92e41fe4432825f37f30b9996c4ebad67c5ccf049e0196aa19d77666837d66dd",
        "1798513200",
        encode('{"spaces":["blog","news"]}'),
      ),
    ).resolves.toBe("v1=d7ec76a3105c6529e97466684f650b78117903179bdf5c561d8b0ae319494a6c");
    // The key is SHA-256 of the Secret Key, as the API stores it
    await expect(hashKnitSecretKey("abc")).resolves.toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("purges the tag of each space and answers 204 without calling the API", async () => {
    const { handler, revalidateTag, fetchImpl } = setup();
    const res = await send(handler, await notice('{"spaces":["blog","news","blog"],"extra":1}'));
    expect(res.status).toBe(204);
    expect(res.headers.get("X-Knit-Revalidate")).toBe("1");
    expect(revalidateTag.mock.calls).toEqual([
      ["knit:space:blog", { expire: 0 }],
      ["knit:space:news", { expire: 0 }],
    ]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("purges the whole site for *", async () => {
    const { handler, revalidateTag } = setup();
    expect((await send(handler, await notice('{"spaces":["*"]}'))).status).toBe(204);
    expect(revalidateTag.mock.calls).toEqual([["knit", { expire: 0 }]]);
  });

  it("accepts an empty test notice and purges nothing", async () => {
    const { handler, revalidateTag } = setup();
    const res = await send(handler, await notice('{"spaces":[]}'));
    expect(res.status).toBe(204);
    expect(res.headers.get("X-Knit-Revalidate")).toBe("1");
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("reads the secret key from KNIT_SECRET_KEY", async () => {
    vi.stubEnv("KNIT_SECRET_KEY", SECRET_KEY);
    const { handler } = setup({ secretKey: undefined });
    expect((await send(handler, await notice('{"spaces":[]}'))).status).toBe(204);
  });

  it.each([
    ['{"spaces":["*","blog"]}'],
    ['{"spaces":["blog","Bad Key"]}'],
    ['{"spaces":["blog",1]}'],
    ['{"spaces":"blog"}'],
    ["null"],
    ["not json"],
  ])("rejects %s with 400 and purges nothing", async (body) => {
    const { handler, revalidateTag } = setup();
    const res = await send(handler, await notice(body));
    expect(res.status).toBe(400);
    expect(res.headers.get("X-Knit-Revalidate")).toBeNull();
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it.each([
    ["a tampered body", { sent: '{"spaces":["*"]}' }],
    ["a tampered signature", { signature: `v1=${"0".repeat(64)}` }],
    ["a missing signature", { signature: "" }],
    ["another key", { secretKey: "sk_test_other" }],
    ["an expired timestamp", { timestamp: NOW_SECONDS - 301 }],
    ["a timestamp too far ahead", { timestamp: NOW_SECONDS + 301 }],
  ])("rejects %s with 401", async (_name, options) => {
    const { handler, revalidateTag } = setup();
    const res = await send(handler, await notice('{"spaces":["blog"]}', options));
    expect(res.status).toBe(401);
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("accepts a timestamp at the edge of the tolerance", async () => {
    const { handler } = setup();
    const request = await notice('{"spaces":[]}', { timestamp: NOW_SECONDS - 300 });
    expect((await send(handler, request)).status).toBe(204);
  });

  it("rejects a body over 8 KiB with 413", async () => {
    const { handler } = setup();
    const body = `{"spaces":[],"pad":"${"a".repeat(8 * 1024)}"}`;
    expect((await send(handler, await notice(body))).status).toBe(413);
  });

  it("answers 404, not 403, without revalidateTag, even if nothing else is configured", async () => {
    const handler = createKnitHandler();
    const res = await send(handler, await notice('{"spaces":[]}'));
    expect(res.status).toBe(404);
    expect(res.headers.get("X-Knit-Revalidate")).toBeNull();
  });

  it("answers 500 without a secret key", async () => {
    const { handler } = setup({ secretKey: undefined });
    const res = await send(handler, await notice('{"spaces":[]}'));
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ code: "MISCONFIGURED_HANDLER" });
  });

  it("answers 500 when revalidateTag throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { handler } = setup({
      revalidateTag: () => {
        throw new Error("boom");
      },
    });
    const res = await send(handler, await notice('{"spaces":["blog"]}'));
    expect(res.status).toBe(500);
    expect(res.headers.get("X-Knit-Revalidate")).toBeNull();
  });

  it("keeps the CSRF check for every other mutating request", async () => {
    const { handler, fetchImpl } = setup();
    for (const path of ["v1/posts", "v1/revalidate", "revalidate/x", "auth/logout"]) {
      const res = await handler.POST(
        new Request(`https://example.com/api/knit/${path}`, { method: "POST" }),
        context(path),
      );
      expect(res.status, path).toBe(403);
    }
    const put = await handler.PUT(
      new Request("https://example.com/api/knit/revalidate", { method: "PUT" }),
      context("revalidate"),
    );
    expect(put.status).toBe(403);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("X-Knit-Changed-Spaces", () => {
  async function write(header: string, status = 200, extra = {}) {
    const fetchImpl = vi.fn<typeof fetch>(
      async () =>
        new Response('{"ok":true}', { status, headers: { "X-Knit-Changed-Spaces": header } }),
    );
    const { handler, revalidateTag } = setup({ fetchImpl, ...extra });
    const res = await handler.POST(
      new Request("https://example.com/api/knit/v1/posts", {
        method: "POST",
        headers: { Origin: "https://example.com", "Content-Type": "application/json" },
        body: "{}",
      }),
      context("v1/posts"),
    );
    expect(res.headers.get("X-Knit-Changed-Spaces")).toBeNull();
    expect(res.status).toBe(status);
    expect(await res.text()).toBe('{"ok":true}');
    return revalidateTag;
  }

  it("purges the changed spaces after a successful write", async () => {
    const revalidateTag = await write("blog, news");
    expect(revalidateTag.mock.calls.map((call) => call[0])).toEqual([
      "knit:space:blog",
      "knit:space:news",
    ]);
  });

  it("purges the whole site for *", async () => {
    expect((await write("*")).mock.calls).toEqual([["knit", { expire: 0 }]]);
  });

  it("purges nothing when the API request fails", async () => {
    expect(await write("blog", 409)).not.toHaveBeenCalled();
  });

  it.each([[""], ["blog,"], ["*,blog"], ["Bad Key"]])("ignores the value %j", async (header) => {
    expect(await write(header)).not.toHaveBeenCalled();
  });

  it("keeps the response when revalidateTag throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await write("blog", 200, {
      revalidateTag: () => {
        throw new Error("boom");
      },
    });
  });

  it("is not forwarded without revalidateTag either", async () => {
    await write("blog", 200, { revalidateTag: undefined });
  });
});

describe("server client cache", () => {
  async function initsOf(
    cache: { revalidate: number } | undefined,
    sessionToken?: string,
    status = 200,
  ) {
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response('{"post":null}', { status }));
    const client = createKnitServerClient({ ...config, cache, fetchImpl });
    await client.getBootstrap({ sessionToken }).catch(() => {});
    await client.listPosts({ space: "blog", sessionToken }).catch(() => {});
    await client.listCollections({ space: "blog", sessionToken }).catch(() => {});
    await client.getPost("p1", { space: "blog", sessionToken });
    await client.getPostBySlug("hello", { space: "blog", sessionToken });
    return fetchImpl.mock.calls.map(
      (call) => call[1] as RequestInit & { next?: { revalidate: number; tags: string[] } },
    );
  }

  const tagged = ["knit", "knit:space:blog"];

  it("sets revalidate and tags on every anonymous read, including ones that 404", async () => {
    for (const status of [200, 404]) {
      const inits = await initsOf({ revalidate: 60 }, undefined, status);
      expect(inits.map((init) => init.next?.tags)).toEqual([
        ["knit"],
        tagged,
        tagged,
        tagged,
        tagged,
      ]);
      expect(inits.every((init) => init.next?.revalidate === 60 && !("cache" in init))).toBe(true);
    }
  });

  it.each([
    ["without the cache option", undefined, undefined],
    ["with a session token", { revalidate: 60 }, "token"],
  ])("never caches %s", async (_name, cache, sessionToken) => {
    const inits = await initsOf(cache, sessionToken);
    expect(inits.every((init) => init.cache === "no-store" && !("next" in init))).toBe(true);
  });

  it("builds the public tags", () => {
    expect(knitCacheTags()).toEqual(["knit"]);
    expect(knitCacheTags({ space: "blog" })).toEqual(tagged);
  });
});
