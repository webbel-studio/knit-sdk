// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitClient, KnitError, KnitRequestError } from "./client";
import { KnitStore } from "./store";
import { KNIT_TRANSLATED_ERROR_CODES } from "./types";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("KnitError", () => {
  it("keeps KnitRequestError compatible while exposing the shared KnitError base", () => {
    const err = new KnitRequestError(403, { code: "USER_BLOCKED", message: "blocked" }, 10);
    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(KnitError);
    expect(err).toBeInstanceOf(KnitRequestError);
    expect(err).toMatchObject({
      name: "KnitRequestError",
      code: "USER_BLOCKED",
      status: 403,
      message: "blocked",
      retryAfterSeconds: 10,
    });
  });

  it("rejects unsupported files with coded, English developer messages", async () => {
    const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl: vi.fn() });
    const gif = new File(["x"], "a.gif", { type: "image/gif" });
    await expect(client.uploadImage(gif, "post", { space: "default" })).rejects.toMatchObject({
      code: "UNSUPPORTED_FILE_TYPE",
      message: "Only PNG, JPEG, and WebP images can be uploaded.",
    });
  });

  it("sends the post image target (space, parent, post) to presign, and nothing for avatars", async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url);
      if (target.includes("/v1/media/presign")) {
        return new Response(
          JSON.stringify({
            assetId: "med_1",
            key: "k",
            uploadUrl: "https://upload.example/put",
            publicUrl: "https://media.example/k",
            headers: { "Content-Type": "image/png" },
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      expect(init?.method).toBe("PUT");
      return new Response(null, { status: 200 });
    });
    const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
    const png = new File(["x"], "a.png", { type: "image/png" });

    await client.uploadImage(png, "post", { space: "blog", parentId: "pst_1", postId: null });
    await client.uploadImage(png, "avatar");

    const bodies = fetchImpl.mock.calls
      .filter(([url]) => String(url).includes("/v1/media/presign"))
      .map(([, init]) => JSON.parse(String(init?.body)));
    expect(bodies[0]).toMatchObject({ purpose: "post", space: "blog", parentId: "pst_1" });
    expect(bodies[0]).not.toHaveProperty("postId");
    expect(bodies[1]).toMatchObject({ purpose: "avatar" });
    expect(bodies[1]).not.toHaveProperty("space");
  });

  it("throws POPUP_BLOCKED when the login popup cannot be opened", async () => {
    vi.spyOn(window, "open").mockReturnValue(null);
    const store = new KnitStore({
      publishableKey: "pk_dev_123",
      apiUrl: "https://api.knit.example",
      tokenStorage: null,
    });
    const caught = await store.loginWithPopup().catch((err: unknown) => err);
    expect(caught).toBeInstanceOf(KnitError);
    expect(caught).toMatchObject({ code: "POPUP_BLOCKED" });
    expect(store.getState()).toMatchObject({
      isAuthenticating: false,
      errorCode: "POPUP_BLOCKED",
    });
  });

  it("adds ui_locales to the popup URL only when a locale is given", async () => {
    const urls: URL[] = [];
    vi.spyOn(window, "open").mockImplementation(() => {
      const popup = {
        closed: false,
        close: vi.fn(),
        location: {
          replace: vi.fn((href: string) => {
            urls.push(new URL(href));
            popup.closed = true;
          }),
        },
      };
      return popup as unknown as Window;
    });
    const store = new KnitStore({
      publishableKey: "pk_dev_123",
      apiUrl: "https://api.knit.example",
      tokenStorage: null,
    });
    await expect(store.loginWithPopup({ locale: " ja-JP " })).rejects.toMatchObject({
      code: "LOGIN_CANCELLED",
    });
    await expect(store.loginWithPopup()).rejects.toMatchObject({
      code: "LOGIN_CANCELLED",
    });
    expect(urls[0]?.searchParams.get("ui_locales")).toBe("ja-JP");
    expect(urls[1]?.searchParams.has("ui_locales")).toBe(false);
  });

  it("lists every login and upload code that @webbel/knit-core throws as translatable", () => {
    for (const code of [
      "AUTH_IN_PROGRESS",
      "POPUP_BLOCKED",
      "LOGIN_CANCELLED",
      "LOGIN_TIMEOUT",
      "AUTH_STATE_MISMATCH",
      "AUTH_POPUP_ERROR",
      "UNSUPPORTED_FILE_TYPE",
      "FILE_TOO_LARGE",
      "UPLOAD_FAILED",
    ]) {
      expect(KNIT_TRANSLATED_ERROR_CODES).toContain(code);
    }
  });
});
