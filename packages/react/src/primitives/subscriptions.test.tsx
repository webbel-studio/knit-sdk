import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
// @vitest-environment happy-dom
import { type KnitActivePost, KnitClient, type KnitSubscription } from "@webbel/knit-core";
import { type ReactNode, StrictMode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { KnitPostDetail } from "../components/KnitPostDetail";
import { KnitPostList } from "../components/KnitPostList";
import { KnitSubscriptionButton } from "../components/KnitSubscriptions";
import { KnitProvider, useKnitAuth } from "../context/KnitProvider";
import { SubscriptionButton } from "./SubscriptionButton";
import { SubscriptionList } from "./SubscriptionList";

// The dialog content is lazy: its first on-demand transform must not count against waitFor's 1s.
beforeAll(async () => {
  await import("./SubscriptionDialog");
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.unstubAllGlobals();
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

function setup(options: {
  plan?: "free" | "personal" | "pro";
  signedIn?: boolean;
  allowSite?: boolean;
  items?: KnitSubscription[];
  failPut?: boolean;
  putGate?: Promise<void>;
  pushSite?: boolean;
  isBlocked?: boolean;
  userId?: string;
  /** While `true`, GET /v1/subscriptions fails. Can be flipped during a test */
  server?: { failList?: boolean; failRegister?: boolean };
  listGate?: Promise<void>;
}) {
  const {
    plan = "personal",
    signedIn = true,
    allowSite = true,
    items = [],
    failPut = false,
    putGate,
    pushSite = false,
    isBlocked = false,
    userId = "u1",
    server = {},
    listGate,
  } = options;
  let currentItems = [...items];
  const calls: { method: string; path: string; body?: unknown }[] = [];

  const json = (body: unknown) =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });

  let sessionEnded = false;
  const serverError = () =>
    new Response(JSON.stringify({ error: { code: "INTERNAL" } }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const path = url.replace(/^https?:\/\/[^/]+/, "").split("?")[0] ?? "";
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({ method, path, body });

    if (path === "/v1/auth/logout") sessionEnded = true;
    if (path.startsWith("/v1/site")) {
      return json({
        site: {
          id: "site_1",
          name: "My Site",
          plan,
          subscriptions: {
            enabled: plan !== "free",
            allowSite,
            allowSpace: true,
            allowOwnPost: true,
            allowOtherPost: true,
          },
          push: pushSite
            ? {
                enabled: true,
                vapidPublicKey:
                  "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U",
              }
            : { enabled: false, vapidPublicKey: null },
        },
        spaces: [
          {
            id: "sp_1",
            key: "general",
            name: "General",
            rootType: "post",
            replyTypes: ["comment"],
            defaultReplyType: "comment",
            readableBy: "public",
            writableBy: "signedIn",
            lockedMode: "hide",
            defaultReplyPolicy: "open",
            maxReplyDepth: 1,
            allowSubscription: true,
          },
        ],
        postTypes: [],
        session:
          signedIn && !sessionEnded
            ? {
                user: {
                  id: userId,
                  name: "Reader",
                  handle: "reader",
                  image: null,
                  bio: "",
                  websiteUrl: null,
                  isDeleted: false,
                  email: "reader@example.com",
                  role: "reader",
                  canManageSite: false,
                  isBlocked,
                },
                role: "reader",
              }
            : { user: null, role: null },
      });
    }

    if (path === "/v1/subscriptions" && method === "GET") {
      if (listGate) await listGate;
      if (server.failList) return serverError();
      return json({ items: currentItems });
    }

    if (path === "/v1/push-subscriptions" && method === "POST") {
      return server.failRegister ? serverError() : json({ ok: true });
    }

    if (path === "/v1/subscriptions" && method === "PUT") {
      if (putGate) await putGate;
      if (failPut) return serverError();
      const existing = currentItems.find(
        (item) => item.targetType === body.targetType && item.targetId === body.targetId,
      );
      const sub: KnitSubscription = {
        id: existing?.id ?? "sub_new",
        siteId: "site_1",
        targetType: body.targetType,
        targetId: body.targetId,
        emailEnabled: body.emailEnabled,
        pushEnabled: body.pushEnabled,
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
        targetTitle: "My Site",
        targetSpaceKey: null,
      };
      currentItems = [sub];
      return json({ subscription: sub });
    }

    if (path.startsWith("/v1/subscriptions/") && method === "DELETE") {
      const id = path.split("/").pop();
      currentItems = currentItems.filter((item) => item.id !== id);
      return json({ ok: true, id });
    }

    if (path === "/v1/notifications/preferences" && method === "GET") {
      return json({
        items: [],
        muted: { inApp: false, email: false },
        subscriptions: { autoSubscribeOwnPost: true, emailEnabled: true, pushEnabled: false },
      });
    }

    if (path === "/v1/spaces" && method === "GET") {
      return json({
        spaces: [
          {
            id: "sp_1",
            key: "general",
            name: "General",
            rootType: "post",
            replyTypes: ["comment"],
            defaultReplyType: "comment",
            readableBy: "public",
            writableBy: "signedIn",
            lockedMode: "hide",
            defaultReplyPolicy: "open",
            maxReplyDepth: 1,
            allowSubscription: true,
          },
        ],
      });
    }
    if (path === "/v1/posts" && method === "GET") {
      return json({ items: [], nextCursor: null, hasMore: false });
    }
    if (path === "/v1/collections") {
      return json({ collections: [] });
    }

    return json({});
  });

  const client = new KnitClient({
    apiUrl: "https://api.example.test",
    publishableKey: "pk_test",
    fetchImpl: fetchMock as unknown as typeof fetch,
  });

  return { client, calls };
}

const ENDPOINT = "https://push.example.test/device-1";

/** A browser that supports Web Push; `register()` + `pushManager.subscribe()` register this device */
function stubPushBrowser({ permission = "granted" }: { permission?: NotificationPermission } = {}) {
  let subscription: unknown = null;
  const registration = {
    active: {
      scriptURL: new URL("/knit-sw.js", window.location.origin).href,
      state: "activated",
    },
    pushManager: {
      getSubscription: async () => subscription,
      subscribe: async () => {
        subscription = {
          endpoint: ENDPOINT,
          getKey: () => new Uint8Array([1, 2, 3]).buffer,
          unsubscribe: async () => true,
        };
        return subscription;
      },
    },
  };
  vi.stubGlobal("PushManager", class {});
  vi.stubGlobal("Notification", { permission, requestPermission: async () => permission });
  Object.defineProperty(window.navigator, "serviceWorker", {
    configurable: true,
    value: {
      getRegistrations: async () => [registration],
      getRegistration: async () => registration,
      register: async () => registration,
    },
  });
}

function renderButton(client: KnitClient, extra?: ReactNode) {
  return render(
    <KnitProvider
      publishableKey="pk_test"
      apiUrl="https://api.example.test"
      client={client}
      serviceWorkerPath="/knit-sw.js"
    >
      <div data-testid="host">
        <SubscriptionButton targetType="site" targetId="site_1" />
      </div>
      {extra}
    </KnitProvider>,
  );
}

async function openDialog(view: ReturnType<typeof render>, name = "Get update notifications") {
  fireEvent.click(await waitFor(() => view.getByRole("button", { name })));
  await waitFor(() => expect(view.getByRole("switch", { name: "Email" })).toBeTruthy());
}

const switchOf = (view: ReturnType<typeof render>, name: string) =>
  view.getByRole("switch", { name }) as HTMLInputElement;

/** Waits until the list has been fetched and the switches can be used */
const loaded = (view: ReturnType<typeof render>) =>
  waitFor(() => expect(switchOf(view, "Email").disabled).toBe(false));

const writes = (calls: { method: string; path: string }[]) =>
  calls.filter((c) => c.method !== "GET" && c.path.startsWith("/v1/subscriptions"));

describe("SubscriptionButton & SubscriptionList", () => {
  it("hides SubscriptionButton on free plan", async () => {
    const { client } = setup({ plan: "free" });
    const { container } = render(
      <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.test" client={client}>
        <SubscriptionButton targetType="site" targetId="site_1" />
      </KnitProvider>,
    );
    await waitFor(() => {
      expect(container.querySelector(".knit-sub-control")).toBeNull();
    });
  });

  it("hides site SubscriptionButton when allowSite is false", async () => {
    const { client } = setup({ plan: "personal", allowSite: false });
    const { container } = render(
      <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.test" client={client}>
        <SubscriptionButton targetType="site" targetId="site_1" />
      </KnitProvider>,
    );
    await waitFor(() => {
      expect(container.querySelector(".knit-sub-control")).toBeNull();
    });
  });

  it("opens the switch dialog from the icon-only trigger and subscribes via the email switch", async () => {
    const { client, calls } = setup({ plan: "personal", items: [] });
    const { getByRole, getByText, queryByRole } = render(
      <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.test" client={client}>
        <SubscriptionButton targetType="site" targetId="site_1" />
      </KnitProvider>,
    );

    const btn = await waitFor(() => getByRole("button", { name: "Get update notifications" }));
    // Icon only: the label lives in aria-label, not in visible text.
    expect(btn.textContent).toBe("");
    // It opens a dialog, so it is not a toggle button.
    expect(btn.getAttribute("aria-pressed")).toBeNull();
    expect(queryByRole("dialog")).toBeNull();
    fireEvent.click(btn);

    // The switches live in a dialog, not expanded inline next to the trigger.
    await waitFor(() =>
      expect(getByRole("dialog", { name: "Get update notifications" })).toBeTruthy(),
    );
    expect(getByText("Get update notifications", { selector: "h3" })).toBeTruthy();
    await waitFor(() => expect(getByRole("switch", { name: "Email" })).toBeTruthy());
    expect(
      getByText("Your display name and avatar will be visible to the site administrators."),
    ).toBeTruthy();
    const emailSwitch = getByRole("switch", { name: "Email" });
    expect(emailSwitch.getAttribute("aria-checked")).toBe("false");
    // No Web Push row without serviceWorkerPath / push enabled on the site.
    expect(queryByRole("switch", { name: "Web Push" })).toBeNull();
    await waitFor(() => expect((emailSwitch as HTMLInputElement).disabled).toBe(false));
    fireEvent.click(emailSwitch);

    await waitFor(() => {
      expect(
        calls.some(
          (c) =>
            c.method === "PUT" &&
            c.path === "/v1/subscriptions" &&
            (c.body as { targetType?: string })?.targetType === "site",
        ),
      ).toBe(true);
    });
    // The same dialog stays open after subscribing, now showing the switch on.
    await waitFor(() =>
      expect(getByRole("switch", { name: "Email" }).getAttribute("aria-checked")).toBe("true"),
    );
    expect(getByRole("dialog")).toBeTruthy();
    fireEvent.click(getByRole("button", { name: "Close subscription dialog" }));
    expect(queryByRole("dialog")).toBeNull();
    const activeBtn = getByRole("button", { name: "Getting update notifications" });
    expect(activeBtn.textContent).toBe("");
    expect(document.activeElement).toBe(activeBtn);
  });

  it("closes the subscribe dialog with the close button and with Escape without subscribing", async () => {
    const { client, calls } = setup({ plan: "personal", items: [] });
    const { getByRole, queryByRole } = render(
      <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.test" client={client}>
        <SubscriptionButton targetType="site" targetId="site_1" />
      </KnitProvider>,
    );

    const btn = await waitFor(() => getByRole("button", { name: "Get update notifications" }));
    fireEvent.click(btn);
    fireEvent.click(
      await waitFor(() => getByRole("button", { name: "Close subscription dialog" })),
    );
    expect(queryByRole("dialog")).toBeNull();

    fireEvent.click(getByRole("button", { name: "Get update notifications" }));
    await waitFor(() => expect(getByRole("dialog")).toBeTruthy());
    fireEvent.keyDown(getByRole("dialog"), { key: "Escape" });
    expect(queryByRole("dialog")).toBeNull();

    expect(calls.some((c) => c.method === "PUT")).toBe(false);
  });

  it("keeps channel switches inside the subscribed dialog and unsubscribes on the last one off", async () => {
    const { client, calls } = setup({
      plan: "personal",
      pushSite: true,
      items: [{ ...SUB_SITE, pushEnabled: true }],
    });
    // Make Web Push "available" (supported browser + serviceWorkerPath +
    // push enabled on the site) so the Push switch row renders.
    vi.stubGlobal("PushManager", class {});
    vi.stubGlobal("Notification", { permission: "granted" });
    Object.defineProperty(window.navigator, "serviceWorker", {
      configurable: true,
      value: {
        getRegistrations: async () => [],
        getRegistration: async () => undefined,
      },
    });
    const { getByRole, getByText, queryByRole } = render(
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.test"
        client={client}
        serviceWorkerPath="/knit-sw.js"
      >
        <SubscriptionButton targetType="site" targetId="site_1" />
      </KnitProvider>,
    );

    const trigger = await waitFor(() =>
      getByRole("button", { name: "Getting update notifications" }),
    );
    // Nothing but the icon trigger is shown before opening the dialog.
    expect(queryByRole("switch")).toBeNull();
    fireEvent.click(trigger);
    // Same dialog title as before subscribing.
    await waitFor(() =>
      expect(getByText("Get update notifications", { selector: "h3" })).toBeTruthy(),
    );
    expect(getByRole("switch", { name: "Email" }).getAttribute("aria-checked")).toBe("true");

    // Turning email off while push stays on updates the channels in place.
    fireEvent.click(getByRole("switch", { name: "Email" }));
    await waitFor(() => {
      expect(
        calls.some(
          (c) =>
            c.method === "PUT" &&
            (c.body as { emailEnabled?: boolean })?.emailEnabled === false &&
            (c.body as { pushEnabled?: boolean })?.pushEnabled === true,
        ),
      ).toBe(true);
    });
    expect(getByRole("dialog")).toBeTruthy();
    await waitFor(() =>
      expect(getByRole("switch", { name: "Email" }).getAttribute("aria-checked")).toBe("false"),
    );

    // Turning the last channel off unsubscribes immediately, without a
    // confirmation step, and the dialog stays open with both switches off.
    fireEvent.click(getByRole("switch", { name: "Web Push" }));
    await waitFor(() => {
      expect(
        calls.some((c) => c.method === "DELETE" && c.path === "/v1/subscriptions/sub_site_1"),
      ).toBe(true);
    });
    expect(getByRole("dialog")).toBeTruthy();
    await waitFor(() =>
      expect(getByRole("switch", { name: "Web Push" }).getAttribute("aria-checked")).toBe("false"),
    );

    // Turning a switch back on re-subscribes from the same dialog.
    fireEvent.click(getByRole("switch", { name: "Email" }));
    await waitFor(() =>
      expect(getByRole("switch", { name: "Email" }).getAttribute("aria-checked")).toBe("true"),
    );
    fireEvent.click(getByRole("button", { name: "Close subscription dialog" }));
    expect(queryByRole("dialog")).toBeNull();
    expect(getByRole("button", { name: "Getting update notifications" })).toBeTruthy();
  });

  it("asks confirmation before unsubscribing when turning off the last channel", async () => {
    const { client, calls } = setup({ plan: "personal", items: [SUB_SITE] });
    const { getByRole, getByText } = render(
      <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.test" client={client}>
        <SubscriptionList />
      </KnitProvider>,
    );

    await waitFor(() => getByText("My Site"));
    const emailCheckbox = getByRole("checkbox", { name: "Email" });
    fireEvent.click(emailCheckbox);

    const confirmBtn = await waitFor(() => getByRole("button", { name: "Unsubscribe" }));
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(
        calls.some((c) => c.method === "DELETE" && c.path === "/v1/subscriptions/sub_site_1"),
      ).toBe(true);
    });
  });

  it("shows Subscribe button when signed out on paid public targets and opens login on click", async () => {
    const { client } = setup({ plan: "personal", signedIn: false, items: [] });
    const openSpy = vi.spyOn(window, "open").mockReturnValue(null);
    const { getByRole, queryByRole } = render(
      <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.test" client={client}>
        <SubscriptionButton targetType="site" targetId="site_1" />
      </KnitProvider>,
    );

    const btn = await waitFor(() => getByRole("button", { name: "Get update notifications" }));
    fireEvent.click(btn);
    await waitFor(() => {
      expect(openSpy).toHaveBeenCalledTimes(1);
    });
    expect(queryByRole("dialog")).toBeNull();
    openSpy.mockRestore();
  });

  it("hides Web Push checkbox unless KnitProvider receives serviceWorkerPath", async () => {
    const { client } = setup({ plan: "personal", items: [SUB_SITE] });
    const withoutSw = render(
      <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.test" client={client}>
        <SubscriptionList />
      </KnitProvider>,
    );
    await waitFor(() => withoutSw.getByText("My Site"));
    expect(withoutSw.queryByRole("checkbox", { name: "Web Push" })).toBeNull();
  });

  it("labels the trigger by target type", async () => {
    const { client } = setup({ plan: "personal", items: [] });
    const { getByRole } = render(
      <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.test" client={client}>
        <SubscriptionButton targetType="space" targetId="sp_1" spaceKey="general" />
        <SubscriptionButton targetType="post" targetId="pst_1" postStatus="published" />
      </KnitProvider>,
    );
    await waitFor(() =>
      expect(getByRole("button", { name: "Get notifications for this space" })).toBeTruthy(),
    );
    expect(getByRole("button", { name: "Get notifications for this post" })).toBeTruthy();
  });

  it("PostList and PostDetail hide the subscribe button unless showSubscribe is passed", async () => {
    const post = {
      id: "pst_1",
      siteId: "site_1",
      space: "general",
      typeKey: "post",
      fields: {},
      parentId: null,
      rootId: null,
      authorId: "u2",
      author: {
        id: "u2",
        name: "Alice",
        handle: null,
        image: null,
        bio: "",
        websiteUrl: null,
        isDeleted: false,
      },
      title: "Hello",
      slug: "hello",
      body: "body",
      collection: "default",
      tags: [],
      attachments: [],
      status: "published",
      replyPolicy: "open",
      replyCount: 0,
      isDeleted: false,
      deletedBy: null,
      publishedAt: "2026-12-01T00:00:00.000Z",
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    } as KnitActivePost;

    const listDefault = setup({ plan: "personal", items: [] });
    const list = render(
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.test"
        client={listDefault.client}
      >
        <KnitPostList space="general" />
      </KnitProvider>,
    );
    await waitFor(() => expect(list.getByText("Reader")).toBeTruthy());
    expect(list.queryByRole("button", { name: /notifications/ })).toBeNull();
    list.unmount();

    const listOptIn = setup({ plan: "personal", items: [] });
    const listShown = render(
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.test"
        client={listOptIn.client}
      >
        <KnitPostList space="general" showSubscribe />
      </KnitProvider>,
    );
    await waitFor(() =>
      expect(
        listShown.getByRole("button", { name: "Get notifications for this space" }),
      ).toBeTruthy(),
    );
    listShown.unmount();

    const detailDefault = setup({ plan: "personal", items: [] });
    const detail = render(
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.test"
        client={detailDefault.client}
      >
        <KnitPostDetail initialPost={post} />
      </KnitProvider>,
    );
    await waitFor(() => expect(detail.getByText("Hello")).toBeTruthy());
    expect(detail.queryByRole("button", { name: /notifications/ })).toBeNull();
    detail.unmount();

    const detailOptIn = setup({ plan: "personal", items: [] });
    const detailShown = render(
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.test"
        client={detailOptIn.client}
      >
        <KnitPostDetail initialPost={post} showSubscribe />
      </KnitProvider>,
    );
    await waitFor(() =>
      expect(
        detailShown.getByRole("button", { name: "Get notifications for this post" }),
      ).toBeTruthy(),
    );
  });

  it("closes the dialog by clicking the backdrop", async () => {
    const { client } = setup({ plan: "personal", items: [] });
    const { getByRole, queryByRole } = render(
      <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.test" client={client}>
        <SubscriptionButton targetType="site" targetId="site_1" />
      </KnitProvider>,
    );
    fireEvent.click(await waitFor(() => getByRole("button", { name: "Get update notifications" })));
    const dialog = await waitFor(() => getByRole("dialog"));
    fireEvent.pointerDown(dialog);
    fireEvent.click(dialog);
    expect(queryByRole("dialog")).toBeNull();
  });

  it("keeps the dialog open and shows the error when subscribing fails", async () => {
    const { client } = setup({ plan: "personal", items: [], failPut: true });
    const { getByRole, getByText } = render(
      <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.test" client={client}>
        <SubscriptionButton targetType="site" targetId="site_1" />
      </KnitProvider>,
    );
    fireEvent.click(await waitFor(() => getByRole("button", { name: "Get update notifications" })));
    await waitFor(() =>
      expect((getByRole("switch", { name: "Email" }) as HTMLInputElement).disabled).toBe(false),
    );
    fireEvent.click(getByRole("switch", { name: "Email" }));
    await waitFor(() => expect(getByText(/Failed|failed/)).toBeTruthy());
    expect(getByRole("dialog")).toBeTruthy();
    // The switch reflects the stored state, so a failed subscribe leaves it off.
    expect(getByRole("switch", { name: "Email" }).getAttribute("aria-checked")).toBe("false");
    // Closing afterwards still leaves the error visible next to the trigger.
    fireEvent.click(getByRole("button", { name: "Close subscription dialog" }));
    expect(getByText(/Failed|failed/)).toBeTruthy();
  });

  it("shows the Web Push switch when push is on but unavailable here, so it can be turned off", async () => {
    const { client, calls } = setup({
      plan: "personal",
      items: [{ ...SUB_SITE, pushEnabled: true }],
    });
    const { getByRole } = render(
      <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.test" client={client}>
        <SubscriptionButton targetType="site" targetId="site_1" />
      </KnitProvider>,
    );
    fireEvent.click(
      await waitFor(() => getByRole("button", { name: "Getting update notifications" })),
    );
    const pushSwitch = await waitFor(() => getByRole("switch", { name: "Web Push" }));
    expect(pushSwitch.getAttribute("aria-checked")).toBe("true");
    // happy-dom has no PushManager: say why there is nothing to register here.
    await waitFor(() =>
      expect(document.body.textContent).toContain("This browser can't receive it"),
    );
    expect(document.body.textContent).not.toContain("Not registered on this device");
    fireEvent.click(getByRole("switch", { name: "Email" }));
    await waitFor(() =>
      expect(getByRole("switch", { name: "Email" }).getAttribute("aria-checked")).toBe("false"),
    );
    fireEvent.click(getByRole("switch", { name: "Web Push" }));
    await waitFor(() => {
      expect(
        calls.some((c) => c.method === "DELETE" && c.path === "/v1/subscriptions/sub_site_1"),
      ).toBe(true);
    });
  });

  it("shows the same error again when a retry fails the same way", async () => {
    const { client } = setup({ plan: "personal", items: [], failPut: true });
    const { getByRole, getByText, queryByText } = render(
      <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.test" client={client}>
        <SubscriptionButton targetType="site" targetId="site_1" />
      </KnitProvider>,
    );
    fireEvent.click(await waitFor(() => getByRole("button", { name: "Get update notifications" })));
    await waitFor(() =>
      expect((getByRole("switch", { name: "Email" }) as HTMLInputElement).disabled).toBe(false),
    );
    fireEvent.click(getByRole("switch", { name: "Email" }));
    await waitFor(() => expect(getByText(/Failed|failed/)).toBeTruthy());
    fireEvent.click(getByRole("button", { name: "Close subscription dialog" }));
    // Reopening does not present the stale error as a new result...
    fireEvent.click(getByRole("button", { name: "Get update notifications" }));
    await waitFor(() => expect(getByRole("switch", { name: "Email" })).toBeTruthy());
    expect(queryByText(/Failed|failed/)).toBeNull();
    // ...but retrying and failing with the same message shows it again.
    fireEvent.click(getByRole("switch", { name: "Email" }));
    await waitFor(() => expect(getByText(/Failed|failed/)).toBeTruthy());
  });

  it("closes while a request is in flight, and shows its failure next to the bell", async () => {
    let releasePut: () => void = () => {};
    const putGate = new Promise<void>((resolve) => {
      releasePut = resolve;
    });
    const { client } = setup({ putGate, failPut: true });
    for (const close of ["escape", "button", "backdrop"] as const) {
      const view = renderButton(client);
      await openDialog(view);
      if (close === "escape") {
        await loaded(view);
        fireEvent.click(switchOf(view, "Email"));
        // Busy switches stay focusable (aria-disabled only) and ignore further clicks.
        expect(switchOf(view, "Email").getAttribute("aria-disabled")).toBe("true");
        expect(switchOf(view, "Email").disabled).toBe(false);
        fireEvent.keyDown(view.getByRole("dialog"), { key: "Escape" });
      } else if (close === "button") {
        fireEvent.click(view.getByRole("button", { name: "Close subscription dialog" }));
      } else {
        const dialog = view.getByRole("dialog");
        fireEvent.pointerDown(dialog);
        fireEvent.click(dialog);
      }
      expect(view.queryByRole("dialog")).toBeNull();
      expect(document.activeElement?.getAttribute("aria-haspopup")).toBe("dialog");
      if (close === "escape") {
        releasePut();
        await waitFor(() => expect(view.getByRole("alert").textContent).toMatch(/Failed/));
      }
      view.unmount();
    }
  });

  it("does not close on a drag that ends outside the panel", async () => {
    const { client } = setup({});
    const view = renderButton(client);
    await openDialog(view);
    const dialog = view.getByRole("dialog");
    fireEvent.pointerDown(view.getByText("Email"));
    fireEvent.click(dialog);
    expect(view.queryByRole("dialog")).toBeTruthy();
  });

  it("stays open in Strict Mode, where effects run twice", async () => {
    const { client } = setup({});
    const view = render(
      <StrictMode>
        <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.test" client={client}>
          <SubscriptionButton targetType="site" targetId="site_1" />
        </KnitProvider>
      </StrictMode>,
    );
    await openDialog(view);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect((view.getByRole("dialog") as HTMLDialogElement).open).toBe(true);
  });

  it("keeps the switches disabled until the subscription is known, so nothing is overwritten", async () => {
    let releaseList: () => void = () => {};
    const listGate = new Promise<void>((resolve) => {
      releaseList = resolve;
    });
    const { client, calls } = setup({ items: [{ ...SUB_SITE, pushEnabled: true }], listGate });
    const view = renderButton(client);
    await openDialog(view);
    expect(view.getByText("Loading...")).toBeTruthy();
    expect(switchOf(view, "Email").disabled).toBe(true);
    fireEvent.click(switchOf(view, "Email"));
    expect(writes(calls)).toEqual([]);
    releaseList();
    await loaded(view);
    expect(switchOf(view, "Email").checked).toBe(true);
    expect(switchOf(view, "Web Push").checked).toBe(true);
    expect(view.queryByText("Loading...")).toBeNull();
  });

  it("explains a failure to load inside the dialog and can fetch again", async () => {
    const server = { failList: true };
    const { client, calls } = setup({ items: [SUB_SITE], server });
    const view = renderButton(client);
    await waitFor(() => expect(view.getByRole("alert")).toBeTruthy());
    await openDialog(view);
    expect(view.getByRole("alert").textContent).toBe("Failed to load subscriptions.");
    expect(switchOf(view, "Email").disabled).toBe(true);
    fireEvent.click(switchOf(view, "Email"));
    expect(writes(calls)).toEqual([]);

    server.failList = false;
    fireEvent.click(view.getByRole("button", { name: "Try again" }));
    await loaded(view);
    expect(switchOf(view, "Email").checked).toBe(true);
    expect(view.queryByRole("alert")).toBeNull();
  });

  it.each([
    ["paused by the administrator", { allowSite: false }],
    ["a blocked user", { isBlocked: true }],
  ])(
    "%s with both channels on: switches are read-only and only the unsubscribe button removes it",
    async (_, options) => {
      const { client, calls } = setup({
        ...options,
        pushSite: true,
        items: [{ ...SUB_SITE, pushEnabled: true }],
      });
      stubPushBrowser();
      const view = renderButton(client);
      await openDialog(view, "Getting update notifications");
      await waitFor(() => expect(view.getByText("Paused by site administrator")).toBeTruthy());

      for (const name of ["Email", "Web Push"]) {
        expect(switchOf(view, name).checked).toBe(true);
        expect(switchOf(view, name).disabled).toBe(true);
        fireEvent.click(switchOf(view, name));
      }
      // Registering this device would turn something on, so it is not offered either.
      expect(view.queryByRole("button", { name: "Also receive on this device" })).toBeNull();
      expect(writes(calls)).toEqual([]);

      fireEvent.click(view.getByRole("button", { name: "Unsubscribe" }));
      await waitFor(() =>
        expect(writes(calls)).toMatchObject([
          { method: "DELETE", path: "/v1/subscriptions/sub_site_1" },
        ]),
      );
      // Nothing left to manage: the bell is gone and the focus stays where it was on the page.
      await waitFor(() => expect(view.queryByRole("dialog")).toBeNull());
      await waitFor(() => expect(document.activeElement).toBe(view.getByTestId("host")));
    },
  );

  it("turning Web Push on creates the subscription and registers this device", async () => {
    const { client, calls } = setup({ pushSite: true });
    stubPushBrowser();
    const view = renderButton(client);
    await openDialog(view);
    await loaded(view);
    fireEvent.click(switchOf(view, "Web Push"));
    await waitFor(() => expect(switchOf(view, "Web Push").checked).toBe(true));
    expect(calls.filter((c) => c.method !== "GET").map((c) => c.path)).toEqual([
      "/v1/push-subscriptions",
      "/v1/subscriptions",
    ]);
    expect(writes(calls)).toMatchObject([{ body: { emailEnabled: false, pushEnabled: true } }]);
    expect(view.getByText("This device is registered")).toBeTruthy();
  });

  it("turning Web Push on adds the channel to an email subscription", async () => {
    const { client, calls } = setup({ pushSite: true, items: [SUB_SITE] });
    stubPushBrowser();
    const view = renderButton(client);
    await openDialog(view, "Getting update notifications");
    await loaded(view);
    fireEvent.click(switchOf(view, "Web Push"));
    await waitFor(() => expect(switchOf(view, "Web Push").checked).toBe(true));
    expect(writes(calls)).toMatchObject([{ body: { emailEnabled: true, pushEnabled: true } }]);
  });

  it("registers this device for Web Push without changing the subscription", async () => {
    const { client, calls } = setup({
      pushSite: true,
      items: [{ ...SUB_SITE, pushEnabled: true }],
    });
    stubPushBrowser();
    const view = renderButton(client);
    await openDialog(view, "Getting update notifications");
    await waitFor(() => expect(view.getByText("Not registered on this device")).toBeTruthy());
    fireEvent.click(view.getByRole("button", { name: "Also receive on this device" }));
    await waitFor(() => expect(view.getByText("This device is registered")).toBeTruthy());
    expect(view.queryByRole("button", { name: "Also receive on this device" })).toBeNull();
    expect(calls.some((c) => c.path === "/v1/push-subscriptions")).toBe(true);
    expect(writes(calls)).toEqual([]);
    // The button is gone, and the focus stays in the dialog.
    expect(view.getByRole("dialog").contains(document.activeElement)).toBe(true);
    expect(switchOf(view, "Web Push").checked).toBe(true);
  });

  it.each([
    ["permission is denied", "denied" as const, false, /blocked/i],
    ["registration fails", "granted" as const, true, /Web Push/],
  ])(
    "keeps the stored state when the Web Push %s, and shows that error over an older one",
    async (_, permission, failRegister, message) => {
      const { client, calls } = setup({
        pushSite: true,
        failPut: true,
        server: { failRegister },
      });
      stubPushBrowser({ permission });
      const view = renderButton(client);
      await openDialog(view);
      await loaded(view);
      // An earlier failure of the subscription itself
      fireEvent.click(switchOf(view, "Email"));
      await waitFor(() => expect(view.getByRole("alert")).toBeTruthy());
      const older = view.getByRole("alert").textContent;

      fireEvent.click(switchOf(view, "Web Push"));
      await waitFor(() => expect(view.getByRole("alert").textContent).toMatch(message));
      expect(view.getByRole("alert").textContent).not.toBe(older);
      expect(switchOf(view, "Web Push").checked).toBe(false);
      expect(writes(calls)).toHaveLength(1);
    },
  );

  it("closes the dialog on sign-out and returns the focus to the bell", async () => {
    const { client } = setup({ items: [SUB_SITE] });
    function SignOut() {
      const { logout } = useKnitAuth();
      return (
        <button type="button" onClick={() => void logout()}>
          sign out
        </button>
      );
    }
    const view = renderButton(client, <SignOut />);
    await openDialog(view, "Getting update notifications");
    fireEvent.click(view.getByRole("button", { name: "sign out" }));
    await waitFor(() => expect(view.queryByRole("dialog")).toBeNull());
    await waitFor(() =>
      expect(document.activeElement).toBe(
        view.getByRole("button", { name: "Get update notifications" }),
      ),
    );
  });

  it("shows the device as registered but the channel off when saving the channel fails", async () => {
    const { client } = setup({ pushSite: true, failPut: true });
    stubPushBrowser();
    const view = renderButton(client);
    await openDialog(view);
    await loaded(view);
    fireEvent.click(switchOf(view, "Web Push"));
    await waitFor(() => expect(view.getByRole("alert").textContent).toMatch(/Failed/));
    expect(view.getByText("This device is registered")).toBeTruthy();
    expect(switchOf(view, "Web Push").checked).toBe(false);
  });

  it("shows this device as registered only for the account that registered it last", async () => {
    stubPushBrowser();
    const items = [{ ...SUB_SITE, pushEnabled: true }];
    const open = async (userId: string) => {
      const { client } = setup({ pushSite: true, userId, items });
      const view = renderButton(client);
      await openDialog(view, "Getting update notifications");
      await waitFor(() =>
        expect(view.getByText(/^(Enabled|Not registered) on this device$/)).toBeTruthy(),
      );
      return view;
    };
    const register = async (view: ReturnType<typeof render>) => {
      fireEvent.click(view.getByRole("button", { name: "Also receive on this device" }));
      await waitFor(() => expect(view.getByText("This device is registered")).toBeTruthy());
      view.unmount();
    };

    await register(await open("u1"));
    await register(await open("u2")); // the endpoint now belongs to u2
    const again = await open("u1");
    expect(again.getByText("Not registered on this device")).toBeTruthy();
    await register(again);
  });

  it("does not show a device as registered once the permission is gone", async () => {
    stubPushBrowser();
    const items = [{ ...SUB_SITE, pushEnabled: true }];
    const first = renderButton(setup({ pushSite: true, items }).client);
    await openDialog(first, "Getting update notifications");
    fireEvent.click(
      await waitFor(() => first.getByRole("button", { name: "Also receive on this device" })),
    );
    await waitFor(() => expect(first.getByText("This device is registered")).toBeTruthy());
    first.unmount();

    vi.stubGlobal("Notification", { permission: "default" });
    const second = renderButton(setup({ pushSite: true, items }).client);
    await openDialog(second, "Getting update notifications");
    await waitFor(() => expect(second.getByText("Not registered on this device")).toBeTruthy());
  });

  it("keeps the focus on the page when the standalone default button removes itself", async () => {
    const { client } = setup({ allowSite: false, items: [SUB_SITE] });
    const view = render(
      <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.test" client={client}>
        <div data-testid="host">
          <KnitSubscriptionButton targetType="site" targetId="site_1" />
        </div>
      </KnitProvider>,
    );
    await openDialog(view, "Getting update notifications");
    fireEvent.click(await waitFor(() => view.getByRole("button", { name: "Unsubscribe" })));
    await waitFor(() => expect(view.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(view.getByTestId("host")));
  });
});
