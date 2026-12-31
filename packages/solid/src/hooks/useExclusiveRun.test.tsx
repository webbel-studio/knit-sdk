import { cleanup, render, waitFor } from "@solidjs/testing-library";
// @vitest-environment happy-dom
import { KnitClient } from "@webbel/knit-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import { useKnitAudience } from "./useKnitAudience";

afterEach(cleanup);

describe("headless actions are exclusive even when called twice before a re-render", () => {
  it("useKnitAudience sends one request for two calls in the same tick", async () => {
    const json = (body: unknown) =>
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    let adds = 0;
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const url = new URL(String(input), "http://x");
      const path = url.pathname.replace("/api/knit", "");
      if (path === "/v1/site") {
        return json({
          site: { id: "s", name: "S", iconUrl: null },
          session: {
            user: { id: "own", name: "Own", role: "owner", canManageSite: true },
            role: "owner",
          },
        });
      }
      if (path === "/v1/audience" && init?.method === "POST") {
        adds++;
        await new Promise((r) => setTimeout(r, 30));
        return json({ ok: true });
      }
      if (path === "/v1/audience") return json({ members: [] });
      if (path === "/v1/audience/candidates") return json({ candidates: [] });
      return json({ ok: true });
    });
    const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
    const holder: { api: ReturnType<typeof useKnitAudience> | null } = { api: null };
    function Probe() {
      holder.api = useKnitAudience();
      return null;
    }
    render(() => (
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
        <Probe />
      </KnitProvider>
    ));
    await waitFor(() => expect(holder.api?.members).not.toBeNull());
    // Call twice in the same tick before a re-render
    const results = await Promise.all([holder.api?.addMember("u1"), holder.api?.addMember("u1")]);
    expect(adds).toBe(1);
    expect(results.filter(Boolean)).toHaveLength(1);
  });
});
