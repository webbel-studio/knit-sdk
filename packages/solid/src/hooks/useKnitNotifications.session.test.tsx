import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
// @vitest-environment happy-dom
import { KnitClient } from "@webbel/knit-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider, useKnitAuth } from "../context/KnitProvider";
import { useKnitNotifications } from "./useKnitNotifications";

afterEach(cleanup);

const note = (id: string, kind: string) => ({
  id,
  kind,
  createdAt: "2026-12-01T00:00:00.000Z",
  readAt: null,
  actor: null,
  target: null,
});

describe("useKnitNotifications when only the management permission changes", () => {
  it("drops the admin-only notifications at once when the same user is demoted", async () => {
    let canManage = true;
    const json = (body: unknown) =>
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const path = new URL(String(input), "http://x").pathname.replace("/api/knit", "");
      if (path === "/v1/site") {
        return json({
          site: { id: "s", name: "S", iconUrl: null },
          session: {
            user: { id: "ed", name: "Ed", role: "member", canManageSite: canManage },
            role: "member",
          },
        });
      }
      if (path === "/v1/notifications") {
        // The refetch response arrives with a delay
        if (!canManage) await new Promise((r) => setTimeout(r, 150));
        const items = canManage
          ? [note("n1", "reply_pending"), note("n2", "reply_to_post")]
          : [note("n2", "reply_to_post")];
        return json({ items, nextCursor: null, unreadCount: items.length });
      }
      return json({ ok: true });
    });
    const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
    function List() {
      const notifications = useKnitNotifications({ pollIntervalMs: 0 });
      const { refresh } = useKnitAuth();
      return (
        <div>
          <p data-testid="kinds">{notifications.items.map((i) => i.kind).join(",") || "none"}</p>
          <button
            type="button"
            onClick={() => {
              canManage = false;
              void refresh();
            }}
          >
            demote
          </button>
        </div>
      );
    }
    render(() => (
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
        <List />
      </KnitProvider>
    ));
    await waitFor(() =>
      expect(screen.getByTestId("kinds").textContent).toBe("reply_pending,reply_to_post"),
    );
    fireEvent.click(screen.getByRole("button", { name: "demote" }));
    // Admin-only notifications disappear without waiting for the refetch response
    await waitFor(() => expect(screen.getByTestId("kinds").textContent).toBe("none"));
    await waitFor(() => expect(screen.getByTestId("kinds").textContent).toBe("reply_to_post"));
  });
});
