import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { KnitClient, type KnitSessionUser } from "@webbel/knit-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider, useKnitAuth, useKnitSpaces } from "./KnitProvider";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function setup() {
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
          user: { id: "editor", name: "Editor", role: "member", canManageSite: canManage },
          role: "member",
        },
      });
    }
    if (path === "/v1/spaces") return json({ spaces: [] });
    return json({ ok: true });
  });
  const spacesCalls = () =>
    fetchImpl.mock.calls.filter(([input]) => String(input).endsWith("/v1/spaces")).length;
  function Probe() {
    useKnitSpaces();
    const { refresh } = useKnitAuth();
    return (
      <button
        type="button"
        onClick={() => {
          canManage = !canManage;
          void refresh();
        }}
      >
        toggle
      </button>
    );
  }
  render(() => (
    <KnitProvider
      publishableKey="pk"
      apiUrl="https://api.example.com"
      client={new KnitClient({ bffBasePath: "/api/knit", fetchImpl })}
      // Seeded so the only session changes are the ones the test makes (no initial refresh racing the toggle)
      initialData={{
        site: { id: "s", name: "S", iconUrl: null },
        session: {
          user: {
            id: "editor",
            name: "Editor",
            role: "member",
            canManageSite: true,
          } as KnitSessionUser,
          role: "member",
        },
      }}
    >
      <Probe />
    </KnitProvider>
  ));
  return { spacesCalls };
}

describe("KnitProvider spaces cache", () => {
  it("refetches the spaces when only the management permission changes (same user)", async () => {
    const { spacesCalls } = setup();
    await waitFor(() => expect(spacesCalls()).toBe(1));
    fireEvent.click(screen.getByRole("button", { name: "toggle" })); // Demote
    await waitFor(() => expect(spacesCalls()).toBe(2));
    fireEvent.click(screen.getByRole("button", { name: "toggle" })); // Promote
    await waitFor(() => expect(spacesCalls()).toBe(3));
  });
});
