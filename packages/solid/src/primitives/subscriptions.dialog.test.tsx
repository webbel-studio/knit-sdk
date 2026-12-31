import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { KnitClient, type KnitSubscription } from "@webbel/knit-core";
import type { KnitMessagesInput } from "@webbel/knit-ui-shared";
import { createSignal } from "solid-js";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import { SubscriptionButton } from "./SubscriptionButton";

beforeAll(async () => {
  await import("./SubscriptionDialog");
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.restoreAllMocks();
  // biome-ignore lint/performance/noDelete: test cleanup of a stubbed property
  delete (window.navigator as { serviceWorker?: unknown }).serviceWorker;
});

const SUB_SITE: KnitSubscription = {
  id: "sub_site_1",
  siteId: "site_1",
  targetType: "site",
  targetId: "site_1",
  emailEnabled: true,
  pushEnabled: false,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
  targetTitle: "My Site",
  targetSpaceKey: null,
};

function makeClient(options: {
  allowSite?: boolean;
  items?: KnitSubscription[];
  failFirstLoad?: boolean;
  pushEnabled?: boolean;
  /** Answer to every change of a subscription (default: success) */
  onSave?: () => Promise<Response>;
}) {
  let items = [...(options.items ?? [])];
  let loads = 0;
  const calls: { method: string; path: string }[] = [];
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
    const path = new URL(String(input), "http://x").pathname;
    const method = init?.method ?? "GET";
    calls.push({ method, path });
    if (path === "/v1/site") {
      return json({
        site: {
          id: "site_1",
          name: "My Site",
          plan: "personal",
          subscriptions: {
            enabled: true,
            allowSite: options.allowSite ?? true,
            allowSpace: true,
            allowOwnPost: true,
            allowOtherPost: true,
          },
          push: options.pushEnabled
            ? { enabled: true, vapidPublicKey: "BEl62iUYgUivxIkv69yViEuiBIa" }
            : { enabled: false, vapidPublicKey: null },
        },
        spaces: [
          {
            id: "sp_1",
            key: "general",
            name: "General",
            readableBy: "public",
            writableBy: "admins",
          },
        ],
        postTypes: [],
        session: {
          user: { id: "u1", name: "Reader", isBlocked: false, role: "reader" },
          role: "reader",
        },
      });
    }
    if (path === "/v1/subscriptions" && method === "GET") {
      loads += 1;
      if (options.failFirstLoad && loads === 1) {
        return json({ code: "INTERNAL", message: "boom" }, 500);
      }
      return json({ items });
    }
    if (path.startsWith("/v1/subscriptions") && method !== "GET" && options.onSave) {
      return options.onSave();
    }
    if (path.startsWith("/v1/subscriptions/") && method === "DELETE") {
      items = [];
      return json({ ok: true });
    }
    if (path === "/v1/push-subscriptions" && method === "POST") {
      return json({ ok: true });
    }
    return json({ ok: true });
  });
  return {
    client: new KnitClient({
      apiUrl: "https://api.example.test",
      publishableKey: "pk_test",
      tokenStorage: null,
      fetchImpl,
    }),
    calls,
  };
}

describe("SubscriptionButton dialog flows (Solid)", () => {
  it("unsubscribes a paused subscription and moves focus to fallback container when the bell unmounts", async () => {
    const { client, calls } = makeClient({ allowSite: false, items: [SUB_SITE] });
    render(() => (
      <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.test" client={client}>
        <div data-testid="fallback-host">
          <div class="knit-sub-root">
            <SubscriptionButton targetType="site" targetId="site_1" />
          </div>
        </div>
      </KnitProvider>
    ));

    const trigger = await waitFor(() =>
      screen.getByRole("button", { name: "Getting update notifications" }),
    );
    fireEvent.click(trigger);

    const unsubBtn = await waitFor(() => screen.getByRole("button", { name: "Unsubscribe" }));
    fireEvent.click(unsubBtn);

    await waitFor(() =>
      expect(calls.some((c) => c.method === "DELETE" && c.path.includes("sub_site_1"))).toBe(true),
    );
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Getting update notifications" })).toBeNull(),
    );
    expect(document.activeElement).toBe(screen.getByTestId("fallback-host"));
  });

  it("shows Retry after initial subscriptions load failure and recovers on click", async () => {
    const { client } = makeClient({ failFirstLoad: true, items: [] });
    render(() => (
      <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.test" client={client}>
        <SubscriptionButton targetType="site" targetId="site_1" />
      </KnitProvider>
    ));

    const trigger = await waitFor(() =>
      screen.getByRole("button", { name: "Get update notifications" }),
    );
    fireEvent.click(trigger);

    const retry = await waitFor(() => screen.getByRole("button", { name: "Try again" }));
    fireEvent.click(retry);

    await waitFor(() =>
      expect((screen.getByRole("switch", { name: "Email" }) as HTMLInputElement).disabled).toBe(
        false,
      ),
    );
  });

  it("registers this device for Web Push when push is enabled but unregistered on this device", async () => {
    const swUrl = new URL("/knit-sw.js", window.location.origin).href;
    const sub = {
      endpoint: "https://push.example.test/sub/abc",
      getKey: () => new ArrayBuffer(16),
      unsubscribe: vi.fn(),
    };
    const reg = {
      active: { scriptURL: swUrl, state: "activated" },
      waiting: null,
      installing: null,
      pushManager: {
        getSubscription: vi.fn(async () => sub),
        subscribe: vi.fn(async () => sub),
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

    const { client, calls } = makeClient({
      pushEnabled: true,
      items: [{ ...SUB_SITE, emailEnabled: false, pushEnabled: true }],
    });
    render(() => (
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.test"
        serviceWorkerPath="/knit-sw.js"
        client={client}
      >
        <SubscriptionButton targetType="site" targetId="site_1" />
      </KnitProvider>
    ));

    const trigger = await waitFor(() =>
      screen.getByRole("button", { name: "Getting update notifications" }),
    );
    fireEvent.click(trigger);

    const enableBtn = await waitFor(() =>
      screen.getByRole("button", { name: "Also receive on this device" }),
    );
    fireEvent.click(enableBtn);

    await waitFor(() =>
      expect(calls.some((c) => c.method === "POST" && c.path === "/v1/push-subscriptions")).toBe(
        true,
      ),
    );
    await waitFor(() => expect(screen.getByText("This device is registered")).toBeTruthy());
  });

  const failedSave = () =>
    Promise.resolve(
      new Response(JSON.stringify({ code: "INTERNAL", message: "boom" }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      }),
    );

  async function openDialog(client: KnitClient, messages?: () => KnitMessagesInput | undefined) {
    render(() => (
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.test"
        serviceWorkerPath="/knit-sw.js"
        client={client}
        messages={messages?.()}
      >
        <SubscriptionButton targetType="site" targetId="site_1" />
      </KnitProvider>
    ));
    fireEvent.click(
      await waitFor(() => screen.getByRole("button", { name: "Get update notifications" })),
    );
  }

  const loadedSwitch = (name: string) =>
    waitFor(() => {
      const el = screen.getByRole("switch", { name }) as HTMLInputElement;
      expect(el.disabled).toBe(false);
      return el;
    });

  const expectOff = (el: HTMLInputElement) => {
    expect(el.checked).toBe(false);
    expect(el.getAttribute("aria-checked")).toBe("false");
  };

  it("keeps the switch off after a failed save", async () => {
    const { client } = makeClient({ onSave: failedSave });
    await openDialog(client);
    const email = await loadedSwitch("Email");
    fireEvent.click(email);
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expectOff(email);
  });

  it("keeps the switch off for a click while busy", async () => {
    const onSave = vi.fn(() => new Promise<Response>(() => {}));
    const { client } = makeClient({ onSave });
    await openDialog(client);
    const email = await loadedSwitch("Email");
    fireEvent.click(email);
    await waitFor(() => expect(email.getAttribute("aria-disabled")).toBe("true"));
    // Two ignored clicks: without the fix a single one would toggle the box back to off by itself
    fireEvent.click(email);
    fireEvent.click(email);
    expectOff(email);
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("keeps the push switch off when notification permission is denied", async () => {
    const reg = { pushManager: { getSubscription: vi.fn(async () => null) } };
    Object.defineProperty(window.navigator, "serviceWorker", {
      configurable: true,
      value: {
        getRegistrations: vi.fn(async () => []),
        getRegistration: vi.fn(async () => undefined),
        register: vi.fn(async () => reg),
      },
    });
    if (!("PushManager" in window)) {
      Object.defineProperty(window, "PushManager", { configurable: true, value: class {} });
    }
    const requestPermission = vi.fn(async () => "denied");
    Object.defineProperty(window, "Notification", {
      configurable: true,
      value: { permission: "default", requestPermission },
    });
    const { client, calls } = makeClient({ pushEnabled: true });
    await openDialog(client);
    const push = await loadedSwitch("Web Push");
    fireEvent.click(push);
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(requestPermission).toHaveBeenCalled();
    expectOff(push);
    expect(calls.some((c) => c.method !== "GET" && c.path.startsWith("/v1/subscriptions"))).toBe(
      false,
    );
  });

  it("follows a runtime change of the provider messages (button and dialog)", async () => {
    const { client } = makeClient({});
    const [messages, setMessages] = createSignal<KnitMessagesInput>();
    await openDialog(client, messages);
    await loadedSwitch("Email");
    setMessages({
      subscriptions: {
        triggerSite: "trigger-x",
        dialogTitle: "title-x",
        closeBackdropAriaLabel: "close-x",
        dialogLead: "lead-x",
        emailChannel: "email-x",
      },
    });
    await waitFor(() => expect(screen.getByRole("switch", { name: "email-x" })).toBeTruthy());
    expect(screen.getByText("title-x")).toBeTruthy();
    expect(screen.getByText("lead-x")).toBeTruthy();
    expect(screen.getByRole("button", { name: "close-x" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "trigger-x" })).toBeTruthy();
  });
});
