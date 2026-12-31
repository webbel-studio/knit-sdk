import { cleanup, render, waitFor } from "@solidjs/testing-library";
import { KnitClient, type KnitSiteBootstrapResponse } from "@webbel/knit-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import {
  type UseKnitPushSubscriptionResult,
  useKnitPushSubscription,
} from "./useKnitPushSubscription";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.restoreAllMocks();
  // biome-ignore lint/performance/noDelete: test cleanup of a stubbed property
  delete (window.navigator as { serviceWorker?: unknown }).serviceWorker;
});

const ORIGIN = window.location.origin;
const ENDPOINT = "https://push.example.test/sub/123";
const SW_PATH = "/knit-sw.js";

function stubPushEnvironment(endpoint: string | null = ENDPOINT) {
  const swUrl = new URL(SW_PATH, ORIGIN).href;
  const reg = {
    active: { scriptURL: swUrl, state: "activated" },
    waiting: null,
    installing: null,
    pushManager: {
      getSubscription: vi.fn(async () =>
        endpoint ? { endpoint, getKey: () => new ArrayBuffer(16), unsubscribe: vi.fn() } : null,
      ),
      subscribe: vi.fn(),
    },
  };
  Object.defineProperty(window.navigator, "serviceWorker", {
    configurable: true,
    value: {
      getRegistrations: vi.fn(async () => [reg]),
      getRegistration: vi.fn(async () => reg),
      register: vi.fn(async () => reg),
    },
  });
  if (!("PushManager" in window)) {
    Object.defineProperty(window, "PushManager", { configurable: true, value: class {} });
  }
  Object.defineProperty(window, "Notification", {
    configurable: true,
    value: { permission: "granted", requestPermission: vi.fn(async () => "granted") },
  });
}

function mountHook(siteId = "site_1", userId = "user_1") {
  const bootstrap: KnitSiteBootstrapResponse = {
    site: {
      id: siteId,
      name: "My Site",
      iconUrl: null,
      push: { enabled: true, vapidPublicKey: "BEl62iUYgUivxIkv69yViEuiBIa" },
    },
    session: {
      user: {
        id: userId,
        name: "Reader",
        email: "r@example.com",
        handle: null,
        image: null,
        bio: "",
        websiteUrl: null,
        isDeleted: false,
        role: "reader",
        canManageSite: false,
        capabilities: [],
        isBlocked: false,
        isAudience: false,
        termsAcceptedAt: "2026-01-01T00:00:00.000Z",
      },
      role: "reader",
    },
  } as unknown as KnitSiteBootstrapResponse;

  const client = new KnitClient({
    apiUrl: "https://api.example.test",
    publishableKey: "pk_test",
    tokenStorage: null,
    fetchImpl: (async () =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })) as typeof fetch,
  });

  let hook!: UseKnitPushSubscriptionResult;
  function Probe() {
    hook = useKnitPushSubscription();
    return null;
  }
  render(() => (
    <KnitProvider
      publishableKey="pk_test"
      apiUrl="https://api.example.test"
      tokenStorage={null}
      serviceWorkerPath={SW_PATH}
      client={client}
      initialData={bootstrap}
    >
      <Probe />
    </KnitProvider>
  ));
  return hook;
}

describe("useKnitPushSubscription origin-scoped record and legacy migration (Solid)", () => {
  it("recognizes the current origin-scoped JSON record format", async () => {
    stubPushEnvironment(ENDPOINT);
    window.localStorage.setItem(
      `knit_push_reg:${ORIGIN}`,
      JSON.stringify(["site_1", "user_1", ENDPOINT]),
    );
    const hook = mountHook("site_1", "user_1");
    await waitFor(() => expect(hook.isChecked).toBe(true));
    expect(hook.isSubscribed).toBe(true);
  });

  it("migrates a unique matching legacy record to the origin-scoped key", async () => {
    stubPushEnvironment(ENDPOINT);
    const legacyKey = `knit_push_reg:site_1:user_1:${ORIGIN}`;
    window.localStorage.setItem(legacyKey, ENDPOINT);

    const hook = mountHook("site_1", "user_1");
    await waitFor(() => expect(hook.isChecked).toBe(true));
    expect(hook.isSubscribed).toBe(true);
    expect(window.localStorage.getItem(legacyKey)).toBeNull();
    expect(window.localStorage.getItem(`knit_push_reg:${ORIGIN}`)).toBe(
      JSON.stringify(["site_1", "user_1", ENDPOINT]),
    );
  });

  it("does not migrate when multiple legacy records share the same endpoint", async () => {
    stubPushEnvironment(ENDPOINT);
    const legacyA = `knit_push_reg:site_1:user_1:${ORIGIN}`;
    const legacyB = `knit_push_reg:site_1:user_2:${ORIGIN}`;
    window.localStorage.setItem(legacyA, ENDPOINT);
    window.localStorage.setItem(legacyB, ENDPOINT);

    const hook = mountHook("site_1", "user_1");
    await waitFor(() => expect(hook.isChecked).toBe(true));
    expect(hook.isSubscribed).toBe(false);
    expect(window.localStorage.getItem(`knit_push_reg:${ORIGIN}`)).toBeNull();
    expect(window.localStorage.getItem(legacyA)).toBe(ENDPOINT);
    expect(window.localStorage.getItem(legacyB)).toBe(ENDPOINT);
  });
});
