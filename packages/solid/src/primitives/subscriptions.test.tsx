// @vitest-environment happy-dom
import { cleanup, fireEvent, render, waitFor } from "@solidjs/testing-library";
import { KnitClient, type KnitSubscription } from "@webbel/knit-core";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import { SubscriptionButton } from "./SubscriptionButton";
import { SubscriptionList } from "./SubscriptionList";

// The dialog content is lazy: its first on-demand transform must not count against waitFor's 1s.
beforeAll(async () => {
  await import("./SubscriptionDialog");
});

afterEach(() => {
  cleanup();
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
}) {
  const { plan = "personal", signedIn = true, allowSite = true, items = [] } = options;
  let currentItems = [...items];
  const calls: { method: string; path: string; body?: unknown }[] = [];

  const json = (body: unknown) =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const path = url.replace(/^https?:\/\/[^/]+/, "");
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({ method, path, body });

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
          push: { enabled: false, vapidPublicKey: null },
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
        session: signedIn
          ? {
              user: {
                id: "u1",
                name: "Reader",
                handle: "reader",
                image: null,
                bio: "",
                websiteUrl: null,
                isDeleted: false,
                email: "reader@example.com",
                role: "reader",
                canManageSite: false,
                isBlocked: false,
              },
              role: "reader",
            }
          : { user: null, role: null },
      });
    }

    if (path === "/v1/subscriptions" && method === "GET") {
      return json({ items: currentItems });
    }

    if (path === "/v1/subscriptions" && method === "PUT") {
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
      currentItems = existing
        ? currentItems.map((item) => (item.id === existing.id ? sub : item))
        : [sub];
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

    return json({});
  });

  const client = new KnitClient({
    apiUrl: "https://api.example.test",
    publishableKey: "pk_test",
    fetchImpl: fetchMock as unknown as typeof fetch,
  });

  return { client, calls };
}

describe("SubscriptionButton & SubscriptionList", () => {
  it("hides SubscriptionButton on free plan", async () => {
    const { client } = setup({ plan: "free" });
    const { container } = render(() => (
      <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.test" client={client}>
        <SubscriptionButton targetType="site" targetId="site_1" />
      </KnitProvider>
    ));
    await waitFor(() => {
      expect(container.querySelector(".knit-sub-control")).toBeNull();
    });
  });

  it("hides site SubscriptionButton when allowSite is false", async () => {
    const { client } = setup({ plan: "personal", allowSite: false });
    const { container } = render(() => (
      <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.test" client={client}>
        <SubscriptionButton targetType="site" targetId="site_1" />
      </KnitProvider>
    ));
    await waitFor(() => {
      expect(container.querySelector(".knit-sub-control")).toBeNull();
    });
  });

  it("subscribes to site via dialog switch and shows privacy notice", async () => {
    const { client, calls } = setup({ plan: "personal", items: [] });
    const { getByRole, getByText } = render(() => (
      <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.test" client={client}>
        <SubscriptionButton targetType="site" targetId="site_1" />
      </KnitProvider>
    ));

    const btn = await waitFor(() => getByRole("button", { name: "Get update notifications" }));
    fireEvent.click(btn);
    const emailSwitch = await waitFor(() => getByRole("switch", { name: "Email" }));
    expect(
      getByText("Your display name and avatar will be visible to the site administrators."),
    ).toBeTruthy();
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
    await waitFor(() =>
      expect(getByRole("button", { name: "Getting update notifications" })).toBeTruthy(),
    );
  });

  it("asks confirmation before unsubscribing when turning off the last channel", async () => {
    const { client, calls } = setup({ plan: "personal", items: [SUB_SITE] });
    const { getByRole, getByText } = render(() => (
      <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.test" client={client}>
        <SubscriptionList />
      </KnitProvider>
    ));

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

  it("keeps the same row element (and focus) after a successful toggle", async () => {
    const { client, calls } = setup({
      plan: "personal",
      items: [{ ...SUB_SITE, emailEnabled: false }],
    });
    const { getByRole, getByText } = render(() => (
      <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.test" client={client}>
        <SubscriptionList />
      </KnitProvider>
    ));

    await waitFor(() => getByText("My Site"));
    const row = getByText("My Site").closest("li");
    const emailCheckbox = getByRole("checkbox", { name: "Email" }) as HTMLInputElement;
    emailCheckbox.focus();
    fireEvent.click(emailCheckbox);

    await waitFor(() => expect(calls.some((c) => c.method === "PUT")).toBe(true));
    await waitFor(() =>
      expect((getByRole("checkbox", { name: "Email" }) as HTMLInputElement).disabled).toBe(false),
    );
    expect(getByText("My Site").closest("li")).toBe(row);
    expect(getByRole("checkbox", { name: "Email" })).toBe(emailCheckbox);
    expect(emailCheckbox.isConnected).toBe(true);
    expect(emailCheckbox.checked).toBe(true);
    expect(document.activeElement).toBe(emailCheckbox);
  });

  it("shows bell button when signed out on paid public targets and opens login on click", async () => {
    const { client } = setup({ plan: "personal", signedIn: false, items: [] });
    const openSpy = vi.spyOn(window, "open").mockReturnValue(null);
    const { getByRole } = render(() => (
      <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.test" client={client}>
        <SubscriptionButton targetType="site" targetId="site_1" />
      </KnitProvider>
    ));

    const btn = await waitFor(() => getByRole("button", { name: "Get update notifications" }));
    fireEvent.click(btn);
    await waitFor(() => {
      expect(openSpy).toHaveBeenCalledTimes(1);
    });
    openSpy.mockRestore();
  });

  it("hides Web Push checkbox unless KnitProvider receives serviceWorkerPath", async () => {
    const { client } = setup({ plan: "personal", items: [SUB_SITE] });
    const withoutSw = render(() => (
      <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.test" client={client}>
        <SubscriptionList />
      </KnitProvider>
    ));
    await waitFor(() => withoutSw.getByText("My Site"));
    expect(withoutSw.queryByRole("checkbox", { name: "Web Push" })).toBeNull();
  });
});
