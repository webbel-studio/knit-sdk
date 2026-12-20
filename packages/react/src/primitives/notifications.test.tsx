import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
// @vitest-environment happy-dom
import {
  KnitClient,
  type KnitNotification,
  type KnitNotificationPreference,
} from "@webbel/knit-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitNotificationBell } from "../components/KnitNotificationBell";
import { KnitNotificationSettings } from "../components/KnitNotificationSettings";
import { KnitProvider, useKnitAuth } from "../context/KnitProvider";
import { useKnitNotificationPreferences } from "../hooks/useKnitNotificationPreferences";
import { useKnitNotifications } from "../hooks/useKnitNotifications";
import { NotificationSettings } from "./NotificationSettings";
import { Notifications } from "./Notifications";

afterEach(() => {
  cleanup();
});

const NOTIFICATION: KnitNotification = {
  id: "ntf_1",
  kind: "reply_to_post",
  createdAt: "2026-11-22T10:00:00.000Z",
  readAt: null,
  actor: { id: "u2", name: "Old Name", handle: null, image: null, isDeleted: false },
  target: {
    postId: "p2",
    rootId: "p1",
    space: "default",
    rootSlug: "hello",
    rootTitle: "Hello",
    excerpt: "Nice",
  },
};

function setup(options: {
  inApp?: boolean;
  items?: KnitNotification[];
  preferences?: KnitNotificationPreference[];
}) {
  const calls: string[] = [];
  const json = (body: unknown) =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
    const url = new URL(String(input), "http://x");
    const path = url.pathname.replace("/api/knit", "");
    calls.push(`${init?.method ?? "GET"} ${path}`);
    if (path === "/v1/site") {
      return json({
        site: {
          id: "s",
          name: "S",
          iconUrl: null,
          notifications: { inApp: options.inApp ?? true },
        },
        session: { user: { id: "u1", name: "Me", role: "member" }, role: "member" },
      });
    }
    if (path === "/v1/notifications") {
      return json({ items: options.items ?? [NOTIFICATION], nextCursor: null, unreadCount: 1 });
    }
    if (path === "/v1/notifications/unread-count") return json({ unreadCount: 1 });
    if (path === "/v1/notifications/preferences") {
      return json({ items: options.preferences ?? [], muted: { inApp: false, email: false } });
    }
    return json({ ok: true });
  });
  const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
  const wrap = (children: React.ReactNode) => (
    <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
      {children}
    </KnitProvider>
  );
  return { calls, wrap };
}

const REPORT_EMAIL: KnitNotificationPreference = {
  kind: "report_received",
  channel: "email",
  default: true,
  effective: true,
  global: null,
  site: null,
};

describe("Notifications primitives", () => {
  it("builds a custom list and settings from the exported parts alone", async () => {
    const { wrap } = setup({ preferences: [REPORT_EMAIL] });
    const onNavigate = vi.fn();
    const view = render(
      wrap(
        <Notifications.Root>
          <Notifications.Trigger>open</Notifications.Trigger>
          <Notifications.Badge />
          <Notifications.Content>
            <Notifications.View name="list">
              <Notifications.ViewTrigger view="settings">settings</Notifications.ViewTrigger>
              <Notifications.List>
                {(n) => (
                  <Notifications.Item key={n.id} notification={n}>
                    <Notifications.ItemLink notification={n} href="/x" onNavigate={onNavigate}>
                      item
                    </Notifications.ItemLink>
                  </Notifications.Item>
                )}
              </Notifications.List>
            </Notifications.View>
            <Notifications.View name="settings">
              <NotificationSettings.Root>
                <NotificationSettings.Toggle
                  kind="report_received"
                  channel="email"
                  aria-label="reports"
                />
                <NotificationSettings.Toggle
                  kind="reply_to_post"
                  channel="email"
                  aria-label="replies"
                />
              </NotificationSettings.Root>
            </Notifications.View>
          </Notifications.Content>
        </Notifications.Root>,
      ),
    );
    fireEvent.click(await view.findByText("open"));
    const item = await view.findByText("item");

    // Opening in a new tab does not invoke onNavigate
    fireEvent.click(item, { metaKey: true });
    expect(onNavigate).not.toHaveBeenCalled();
    fireEvent.click(item);
    expect(onNavigate).toHaveBeenCalledTimes(1);

    fireEvent.click(view.getByText("open"));
    fireEvent.click(await view.findByText("settings"));
    await view.findByLabelText("reports");
    expect(view.queryByLabelText("replies")).toBeNull();
  });

  it("renders no bell and fetches no notifications when the site has no inbox", async () => {
    const { wrap, calls } = setup({ inApp: false, preferences: [REPORT_EMAIL] });
    const view = render(
      wrap(
        <>
          <KnitNotificationBell />
          <KnitNotificationSettings />
        </>,
      ),
    );
    // Settings can be rendered standalone (without the mute control)
    await view.findByLabelText("Reports (site admins) / Email");
    expect(view.queryByRole("button", { name: /Notifications/ })).toBeNull();
    expect(view.queryByText("Mute all notifications from this site")).toBeNull();
    expect(
      calls.filter((c) => c.includes("/v1/notifications") && !c.includes("preferences")),
    ).toEqual([]);
  });

  it("renders no settings for a reader who has nothing to change", async () => {
    const { wrap, calls } = setup({ inApp: false, preferences: [] });
    const view = render(wrap(<KnitNotificationSettings />));
    await waitFor(() => expect(calls).toContain("GET /v1/notifications/preferences"));
    await waitFor(() => expect(view.queryByText("Notification settings")).toBeNull());
  });

  it("shows a generic line for unknown kinds and the deleted-user name", async () => {
    const { wrap } = setup({
      items: [
        { ...NOTIFICATION, id: "a", kind: "from_the_future" as KnitNotification["kind"] },
        {
          ...NOTIFICATION,
          id: "b",
          actor: { id: "u2", name: "Deleted user", handle: null, image: null, isDeleted: true },
        },
      ],
    });
    const view = render(wrap(<KnitNotificationBell />));
    fireEvent.click(await view.findByRole("button", { name: /Notifications/ }));
    await view.findByText("You have a new notification");
    await view.findByText("Deleted user replied to your post");
  });
});

describe("notification hooks", () => {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  const session = (id: string) => ({
    site: { id: "s", name: "S", iconUrl: null },
    session: { user: { id, name: id, role: "member" as const }, role: "member" as const },
  });

  it("drops the previous user's list as soon as the user changes", async () => {
    let userId = "u1";
    let release: (() => void) | null = null;
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const path = new URL(String(input), "http://x").pathname;
      if (path.endsWith("/v1/site")) return json(session(userId));
      if (path.endsWith("/auth/logout")) return json({ ok: true });
      if (userId === "u2") {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      }
      return json({ items: [NOTIFICATION], nextCursor: null, unreadCount: 1 });
    });
    const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
    let refreshSession: () => Promise<unknown> = async () => {};
    function Probe() {
      const { items } = useKnitNotifications({ pollIntervalMs: 0 });
      const { refresh } = useKnitAuth();
      refreshSession = refresh;
      return <p>{items.length} items</p>;
    }
    const view = render(
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
        <Probe />
      </KnitProvider>,
    );
    await view.findByText("1 items");
    userId = "u2";
    await refreshSession();
    await view.findByText("0 items");
    await waitFor(() => expect(release).not.toBeNull());
  });

  it("reloads the saved settings when an update fails", async () => {
    let saved = false;
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const path = new URL(String(input), "http://x").pathname;
      if (path.endsWith("/v1/site")) return json(session("u1"));
      if (init?.method === "PUT") {
        // First update succeeds; second fails
        if (!saved) {
          saved = true;
          return json({
            items: [
              {
                kind: "reply_to_post",
                channel: "email",
                default: false,
                effective: true,
                global: null,
                site: true,
              },
            ],
          });
        }
        return json({ code: "INTERNAL_SERVER_ERROR", message: "boom" }, 500);
      }
      return json({
        items: [
          {
            kind: "reply_to_post",
            channel: "email",
            default: false,
            effective: saved,
            global: null,
            site: saved ? true : null,
          },
        ],
      });
    });
    const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
    function Probe() {
      const { preferences, error, setPreference } = useKnitNotificationPreferences();
      const effective = preferences?.items[0]?.effective;
      return (
        <>
          <button
            type="button"
            onClick={() => void setPreference("reply_to_post", "email", true, "site")}
          >
            enable
          </button>
          <p>email enabled: {String(effective)}</p>
          <p>{error}</p>
        </>
      );
    }
    const view = render(
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
        <Probe />
      </KnitProvider>,
    );
    await view.findByText("email enabled: false");
    fireEvent.click(view.getByText("enable"));
    await view.findByText("email enabled: true");
    fireEvent.click(view.getByText("enable"));
    await view.findByText("Failed to update notifications.");
    await view.findByText("email enabled: true");
  });
});
