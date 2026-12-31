// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitStore } from "./store";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function setup(options: { bffBasePath?: string } = { bffBasePath: "/api/knit" }) {
  const store = new KnitStore({
    publishableKey: "pk_dev_123",
    apiUrl: "https://api.knit.example",
    bffBasePath: options.bffBasePath,
    tokenStorage: options.bffBasePath ? undefined : null,
  });
  const popup = { closed: false, close: vi.fn(), location: { replace: vi.fn() } };
  vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window);
  const exchange = vi
    .spyOn(store.client, "exchangeAuthCode")
    .mockResolvedValue({ user: { id: "u1" }, role: "member" } as never);
  vi.spyOn(store, "refresh").mockResolvedValue(undefined as never);
  return { store, popup, exchange };
}

function popupUrl(popup: { location: { replace: ReturnType<typeof vi.fn> } }): URL {
  return new URL(String(popup.location.replace.mock.calls[0]?.[0]));
}

function stateOf(popup: { location: { replace: ReturnType<typeof vi.fn> } }): string {
  return popupUrl(popup).searchParams.get("state") ?? "";
}

describe("KnitStore.loginWithPopup", () => {
  it("opens about:blank synchronously before crypto.subtle.digest", async () => {
    const { store, popup } = setup();
    const digest = vi.spyOn(crypto.subtle, "digest");
    const login = store.loginWithPopup();

    expect(window.open).toHaveBeenCalledTimes(1);
    const [url, name, features] = vi.mocked(window.open).mock.calls[0] ?? [];
    expect(url).toBe("about:blank");
    expect(name).toBe("knit-auth-popup");
    expect(features).toContain("width=460");
    expect(features).toContain("height=620");

    await vi.waitFor(() => expect(popup.location.replace).toHaveBeenCalled());
    expect(digest).toHaveBeenCalled();
    expect(vi.mocked(window.open).mock.invocationCallOrder[0]).toBeLessThan(
      digest.mock.invocationCallOrder[0] ?? Number.POSITIVE_INFINITY,
    );

    popup.closed = true;
    await expect(login).rejects.toMatchObject({ code: "LOGIN_CANCELLED" });
  });

  it("navigates to the auth popup URL with expected params in BFF and Direct modes", async () => {
    const bff = setup({ bffBasePath: "/api/knit" });
    const bffLogin = bff.store.loginWithPopup();
    await vi.waitFor(() => expect(bff.popup.location.replace).toHaveBeenCalled());
    const bffUrl = popupUrl(bff.popup);
    expect(`${bffUrl.origin}${bffUrl.pathname}`).toBe("https://api.knit.example/auth/popup");
    expect(bffUrl.searchParams.get("publishable_key")).toBe("pk_dev_123");
    expect(bffUrl.searchParams.get("redirect_uri")).toBe(
      `${window.location.origin}/api/knit/auth/callback`,
    );
    expect(bffUrl.searchParams.get("response_mode")).toBe("query");
    expect(bffUrl.searchParams.get("code_challenge")).toBeTruthy();
    expect(bffUrl.searchParams.get("code_challenge_method")).toBe("S256");
    expect(bffUrl.searchParams.get("state")).toBeTruthy();
    bff.popup.closed = true;
    await expect(bffLogin).rejects.toMatchObject({ code: "LOGIN_CANCELLED" });

    const direct = setup({ bffBasePath: undefined });
    const directLogin = direct.store.loginWithPopup();
    await vi.waitFor(() => expect(direct.popup.location.replace).toHaveBeenCalled());
    const directUrl = popupUrl(direct.popup);
    expect(`${directUrl.origin}${directUrl.pathname}`).toBe("https://api.knit.example/auth/popup");
    expect(directUrl.searchParams.get("publishable_key")).toBe("pk_dev_123");
    expect(directUrl.searchParams.get("redirect_uri")).toBe(window.location.origin);
    expect(directUrl.searchParams.get("response_mode")).toBe("web_message");
    expect(directUrl.searchParams.get("code_challenge")).toBeTruthy();
    expect(directUrl.searchParams.get("code_challenge_method")).toBe("S256");
    expect(directUrl.searchParams.get("state")).toBeTruthy();
    direct.popup.closed = true;
    await expect(directLogin).rejects.toMatchObject({ code: "LOGIN_CANCELLED" });
  });

  it("records the error in state when window.open throws", async () => {
    const { store } = setup();
    const boom = new Error("window.open failed");
    vi.mocked(window.open).mockImplementation(() => {
      throw boom;
    });

    await expect(store.loginWithPopup()).rejects.toBe(boom);
    expect(store.getState().error).toBe(boom.message);
    expect(store.getState().isAuthenticating).toBe(false);
  });

  it("closes the blank popup without navigating when PKCE generation fails", async () => {
    const { store, popup } = setup();
    vi.spyOn(crypto.subtle, "digest").mockRejectedValue(new Error("boom"));

    await expect(store.loginWithPopup()).rejects.toThrow("boom");
    expect(popup.close).toHaveBeenCalledTimes(1);
    expect(popup.location.replace).not.toHaveBeenCalled();
    expect(store.getState().isAuthenticating).toBe(false);
  });

  it("cancels without navigating if the popup is closed during PKCE generation", async () => {
    const { store, popup } = setup();
    let resolveDigest!: (value: ArrayBuffer) => void;
    vi.spyOn(crypto.subtle, "digest").mockReturnValue(
      new Promise<ArrayBuffer>((resolve) => {
        resolveDigest = resolve;
      }),
    );

    const login = store.loginWithPopup();
    await vi.waitFor(() => expect(resolveDigest).toBeDefined());
    popup.closed = true;
    resolveDigest(new Uint8Array(32).buffer);

    await expect(login).rejects.toMatchObject({ code: "LOGIN_CANCELLED" });
    expect(popup.location.replace).not.toHaveBeenCalled();
  });

  it("cleans up listeners and closes the popup when location.replace throws", async () => {
    const { store, popup } = setup();
    const boom = new Error("replace failed");
    popup.location.replace.mockImplementation(() => {
      throw boom;
    });
    const addSpy = vi.spyOn(window, "addEventListener");
    const removeSpy = vi.spyOn(window, "removeEventListener");

    await expect(store.loginWithPopup()).rejects.toBe(boom);
    expect(popup.close).toHaveBeenCalledTimes(1);
    const addedMessageCall = addSpy.mock.calls.find(([type]) => type === "message");
    expect(addedMessageCall).toBeDefined();
    expect(removeSpy).toHaveBeenCalledWith("message", addedMessageCall?.[1]);
    expect(store.getState().isAuthenticating).toBe(false);
  });

  it("does not open another popup when login is already in progress", async () => {
    const { store, popup } = setup();
    const first = store.loginWithPopup();
    await vi.waitFor(() => expect(popup.location.replace).toHaveBeenCalled());

    await expect(store.loginWithPopup()).rejects.toMatchObject({ code: "AUTH_IN_PROGRESS" });
    expect(window.open).toHaveBeenCalledTimes(1);

    popup.closed = true;
    await expect(first).rejects.toMatchObject({ code: "LOGIN_CANCELLED" });
  });

  it("accepts the code when the message arrives just after the popup closed", async () => {
    const { store, popup, exchange } = setup();
    const login = store.loginWithPopup();
    await vi.waitFor(() => expect(popup.location.replace).toHaveBeenCalled());
    // Popup closes first, and the message arrives after the close is observed
    popup.closed = true;
    await new Promise((r) => setTimeout(r, 100));
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: window.location.origin,
        source: popup as unknown as Window,
        data: { type: "knit:auth:callback", code: "kac_1", state: stateOf(popup) },
      }),
    );
    await login;
    expect(exchange).toHaveBeenCalledWith(expect.objectContaining({ code: "kac_1" }));
  });

  it("closes the popup itself after receiving the result", async () => {
    const { store, popup } = setup();
    const login = store.loginWithPopup();
    await vi.waitFor(() => expect(popup.location.replace).toHaveBeenCalled());
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: window.location.origin,
        source: popup as unknown as Window,
        data: { type: "knit:auth:callback", code: "kac_1", state: stateOf(popup) },
      }),
    );
    await login;
    expect(popup.close).toHaveBeenCalled();
  });

  it("ignores a null-source message while the popup is still open", async () => {
    const { store, popup, exchange } = setup();
    const login = store.loginWithPopup();
    await vi.waitFor(() => expect(popup.location.replace).toHaveBeenCalled());
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: window.location.origin,
        source: null,
        data: { type: "knit:auth:callback", code: "kac_x", state: stateOf(popup) },
      }),
    );
    await new Promise((r) => setTimeout(r, 50));
    expect(exchange).not.toHaveBeenCalled();
    popup.closed = true;
    await expect(login).rejects.toMatchObject({ code: "LOGIN_CANCELLED" });
  });

  it("accepts a late message whose source is null only when the state matches", async () => {
    const { store, popup, exchange } = setup();
    const login = store.loginWithPopup();
    await vi.waitFor(() => expect(popup.location.replace).toHaveBeenCalled());
    popup.closed = true;
    const send = (data: unknown) =>
      window.dispatchEvent(
        new MessageEvent("message", { origin: window.location.origin, source: null, data }),
      );
    // Ignore messages with a mismatched state without cancelling login
    send({ type: "knit:auth:callback", code: "kac_bad", state: "other" });
    send({ type: "knit:auth:callback", code: "kac_2", state: stateOf(popup) });
    await login;
    expect(exchange).toHaveBeenCalledTimes(1);
    expect(exchange).toHaveBeenCalledWith(expect.objectContaining({ code: "kac_2" }));
  });

  it("ignores a message from another origin even with a null source", async () => {
    const { store, popup, exchange } = setup();
    const login = store.loginWithPopup();
    await vi.waitFor(() => expect(popup.location.replace).toHaveBeenCalled());
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: "https://evil.example",
        source: null,
        data: { type: "knit:auth:callback", code: "kac_x", state: stateOf(popup) },
      }),
    );
    popup.closed = true;
    await expect(login).rejects.toMatchObject({ code: "LOGIN_CANCELLED" });
    expect(exchange).not.toHaveBeenCalled();
  });

  it("cancels soon when the popup closes without a message", async () => {
    const { store, popup, exchange } = setup();
    const login = store.loginWithPopup();
    await vi.waitFor(() => expect(popup.location.replace).toHaveBeenCalled());
    const closedAt = Date.now();
    popup.closed = true;
    await expect(login).rejects.toMatchObject({ code: "LOGIN_CANCELLED" });
    // When closed manually, do not leave the user blocked for long (poll interval + grace period)
    expect(Date.now() - closedAt).toBeLessThan(1000);
    expect(exchange).not.toHaveBeenCalled();
  });

  it("appends login_hint and auth_method query params when provided", async () => {
    const { store, popup } = setup();
    const login = store.loginWithPopup({
      loginHint: "  User@Example.COM  ",
      authMethod: "email_otp",
    });
    await vi.waitFor(() => expect(popup.location.replace).toHaveBeenCalled());
    const url = popupUrl(popup);
    expect(url.searchParams.get("login_hint")).toBe("User@Example.COM");
    expect(url.searchParams.get("auth_method")).toBe("email_otp");
    popup.closed = true;
    await expect(login).rejects.toMatchObject({ code: "LOGIN_CANCELLED" });
  });

  it("ignores empty or whitespace-only loginHint and non-email_otp authMethod", async () => {
    const { store, popup } = setup();
    const login = store.loginWithPopup({
      loginHint: "   ",
      authMethod: "other" as "email_otp",
    });
    await vi.waitFor(() => expect(popup.location.replace).toHaveBeenCalled());
    const url = popupUrl(popup);
    expect(url.searchParams.has("login_hint")).toBe(false);
    expect(url.searchParams.has("auth_method")).toBe(false);
    popup.closed = true;
    await expect(login).rejects.toMatchObject({ code: "LOGIN_CANCELLED" });
  });
});
