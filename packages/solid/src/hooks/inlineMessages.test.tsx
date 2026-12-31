import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
// @vitest-environment happy-dom
import { KnitClient } from "@webbel/knit-core";
import { createSignal } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import { useKnitAudience } from "./useKnitAudience";
import { useKnitNotifications } from "./useKnitNotifications";

afterEach(cleanup);

/** When an integrating site passes `messages={{ ... }}` inline, it becomes a new object whenever the parent updates */
function setup(Probe: () => null) {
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
          user: { id: "own", name: "Own", role: "owner", canManageSite: true },
          role: "owner",
        },
      });
    }
    if (path === "/v1/audience") return json({ members: [] });
    if (path === "/v1/audience/candidates") return json({ candidates: [] });
    if (path === "/v1/notifications") return json({ items: [], nextCursor: null, unreadCount: 0 });
    return json({ ok: true });
  });
  const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
  function Parent() {
    const [n, setN] = createSignal(0);
    return (
      <KnitProvider
        publishableKey="pk"
        apiUrl="https://api.example.com"
        client={client}
        messages={{ common: { close: `close-${n()}` } }}
      >
        <button type="button" onClick={() => setN((v) => v + 1)}>
          rerender
        </button>
        <Probe />
      </KnitProvider>
    );
  }
  render(() => <Parent />);
  const calls = (path: string) =>
    fetchImpl.mock.calls.filter(([input]) => String(input).includes(path)).length;
  return { calls };
}

describe("hooks do not refetch when the parent updates inline messages", () => {
  it("useKnitAudience", async () => {
    const { calls } = setup(() => {
      useKnitAudience();
      return null;
    });
    await waitFor(() => expect(calls("/v1/audience/candidates")).toBe(1));
    const before = fetchTotal(calls);
    fireEvent.click(screen.getByRole("button", { name: "rerender" }));
    fireEvent.click(screen.getByRole("button", { name: "rerender" }));
    await new Promise((r) => setTimeout(r, 400));
    expect(fetchTotal(calls)).toBe(before);
  });

  it("useKnitNotifications", async () => {
    const { calls } = setup(() => {
      useKnitNotifications({ pollIntervalMs: 0 });
      return null;
    });
    await waitFor(() => expect(calls("/v1/notifications")).toBe(1));
    fireEvent.click(screen.getByRole("button", { name: "rerender" }));
    fireEvent.click(screen.getByRole("button", { name: "rerender" }));
    await new Promise((r) => setTimeout(r, 200));
    expect(calls("/v1/notifications")).toBe(1);
  });
});

function fetchTotal(calls: (path: string) => number) {
  return calls("/v1/audience");
}
