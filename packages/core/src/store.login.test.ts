// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitStore } from "./store";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function setup() {
  const store = new KnitStore({
    publishableKey: "pk_dev_123",
    apiUrl: "https://api.knit.example",
    bffBasePath: "/api/knit",
  });
  const popup = { closed: false, close: vi.fn() };
  vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window);
  const exchange = vi
    .spyOn(store.client, "exchangeAuthCode")
    .mockResolvedValue({ user: { id: "u1" }, role: "member" } as never);
  vi.spyOn(store, "refresh").mockResolvedValue(undefined as never);
  return { store, popup, exchange };
}

function stateOf(): string {
  const url = new URL(String(vi.mocked(window.open).mock.calls[0]?.[0]));
  return url.searchParams.get("state") ?? "";
}

describe("KnitStore.loginWithPopup", () => {
  it("accepts the code when the message arrives just after the popup closed", async () => {
    const { store, popup, exchange } = setup();
    const login = store.loginWithPopup();
    await vi.waitFor(() => expect(window.open).toHaveBeenCalled());
    // Popup closes first, and the message arrives after the close is observed
    popup.closed = true;
    await new Promise((r) => setTimeout(r, 100));
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: window.location.origin,
        source: popup as unknown as Window,
        data: { type: "knit:auth:callback", code: "kac_1", state: stateOf() },
      }),
    );
    await login;
    expect(exchange).toHaveBeenCalledWith(expect.objectContaining({ code: "kac_1" }));
  });

  it("closes the popup itself after receiving the result", async () => {
    const { store, popup } = setup();
    const login = store.loginWithPopup();
    await vi.waitFor(() => expect(window.open).toHaveBeenCalled());
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: window.location.origin,
        source: popup as unknown as Window,
        data: { type: "knit:auth:callback", code: "kac_1", state: stateOf() },
      }),
    );
    await login;
    expect(popup.close).toHaveBeenCalled();
  });

  it("ignores a null-source message while the popup is still open", async () => {
    const { store, popup, exchange } = setup();
    const login = store.loginWithPopup();
    await vi.waitFor(() => expect(window.open).toHaveBeenCalled());
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: window.location.origin,
        source: null,
        data: { type: "knit:auth:callback", code: "kac_x", state: stateOf() },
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
    await vi.waitFor(() => expect(window.open).toHaveBeenCalled());
    popup.closed = true;
    const send = (data: unknown) =>
      window.dispatchEvent(
        new MessageEvent("message", { origin: window.location.origin, source: null, data }),
      );
    // Ignore messages with a mismatched state without cancelling login
    send({ type: "knit:auth:callback", code: "kac_bad", state: "other" });
    send({ type: "knit:auth:callback", code: "kac_2", state: stateOf() });
    await login;
    expect(exchange).toHaveBeenCalledTimes(1);
    expect(exchange).toHaveBeenCalledWith(expect.objectContaining({ code: "kac_2" }));
  });

  it("ignores a message from another origin even with a null source", async () => {
    const { store, popup, exchange } = setup();
    const login = store.loginWithPopup();
    await vi.waitFor(() => expect(window.open).toHaveBeenCalled());
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: "https://evil.example",
        source: null,
        data: { type: "knit:auth:callback", code: "kac_x", state: stateOf() },
      }),
    );
    popup.closed = true;
    await expect(login).rejects.toMatchObject({ code: "LOGIN_CANCELLED" });
    expect(exchange).not.toHaveBeenCalled();
  });

  it("cancels soon when the popup closes without a message", async () => {
    const { store, popup, exchange } = setup();
    const login = store.loginWithPopup();
    await vi.waitFor(() => expect(window.open).toHaveBeenCalled());
    const closedAt = Date.now();
    popup.closed = true;
    await expect(login).rejects.toMatchObject({ code: "LOGIN_CANCELLED" });
    // When closed manually, do not leave the user blocked for long (poll interval + grace period)
    expect(Date.now() - closedAt).toBeLessThan(1000);
    expect(exchange).not.toHaveBeenCalled();
  });
});
