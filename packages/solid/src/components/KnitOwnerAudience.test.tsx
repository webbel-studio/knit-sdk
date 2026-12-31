import { cleanup, fireEvent, render, waitFor } from "@solidjs/testing-library";
import { KnitClient } from "@webbel/knit-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import { KnitOwnerAudience } from "./KnitOwnerAudience";

afterEach(cleanup);

const MEMBER = {
  userId: "u_alice",
  name: "Alice",
  handle: "alice",
  image: null,
  isDeleted: false,
  source: "manual",
  expiresAt: null,
  expired: false,
  createdAt: "2026-12-01T00:00:00.000Z",
};
const CANDIDATE = { userId: "u_bob", name: "Bob", handle: "bob", image: null };

function setup(
  options: { spaces?: { nonPublic: boolean }; role?: "owner" | "editor"; upgradeUrl?: string } = {},
) {
  const role = options.role ?? "owner";
  const calls: { method: string; path: string; body?: unknown }[] = [];
  let members = [MEMBER];
  let candidates = [CANDIDATE];
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
    const url = new URL(String(input), "http://x");
    const path = url.pathname.replace("/api/knit", "");
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, path, body });
    if (path === "/v1/site") {
      return json({
        site: {
          id: "s",
          name: "S",
          iconUrl: null,
          ...(options.spaces ? { spaces: options.spaces } : {}),
          ...(options.upgradeUrl ? { upgradeUrl: options.upgradeUrl } : {}),
        },
        session: {
          user: { id: "owner", name: "Owner", role, canManageSite: true },
          role,
        },
      });
    }
    if (path === "/v1/audience" && method === "GET") return json({ members });
    if (path === "/v1/audience/candidates") return json({ candidates });
    if (path === "/v1/audience" && method === "POST") {
      members = [...members, { ...MEMBER, userId: body.userId, name: "Bob" }];
      candidates = [];
      return json({ member: members[members.length - 1] }, 201);
    }
    if (path.startsWith("/v1/audience/") && method === "DELETE") {
      members = [];
      return json({ ok: true });
    }
    return json({ ok: true });
  });
  const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
  return { calls, client };
}

describe("KnitOwnerAudience", () => {
  it("lists members and candidates, adds a candidate and removes a member", async () => {
    const { calls, client } = setup();
    const { findByText, getByTestId, getByRole, queryByText } = render(() => (
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
        <KnitOwnerAudience />
      </KnitProvider>
    ));

    expect(await findByText("Alice")).toBeTruthy();
    expect(await findByText("Bob")).toBeTruthy();

    const candidates = getByTestId("knit-audience-candidates");
    fireEvent.click(candidates.querySelector("button") as HTMLButtonElement);
    await waitFor(() =>
      expect(calls.some((c) => c.method === "POST" && c.path === "/v1/audience")).toBe(true),
    );
    expect(calls.find((c) => c.method === "POST")?.body).toMatchObject({ userId: "u_bob" });

    const list = getByTestId("knit-audience-members");
    await waitFor(() => expect(list.querySelectorAll("li").length).toBe(2));
    // The add is still refreshing candidates here, so the remove buttons are disabled until it settles
    await waitFor(() =>
      expect((list.querySelector("button") as HTMLButtonElement).disabled).toBe(false),
    );
    fireEvent.click(list.querySelector("button") as HTMLButtonElement);
    await waitFor(() =>
      expect(calls.some((c) => c.method === "DELETE" && c.path === "/v1/audience/u_alice")).toBe(
        true,
      ),
    );
    await waitFor(() => expect(queryByText("Alice")).toBeNull());
    expect(getByRole("heading", { name: "Members" })).toBeTruthy();
  });
});

describe("KnitOwnerAudience on a plan without non-public spaces", () => {
  const renderLocked = (role: "owner" | "editor", upgradeUrl?: string) => {
    const { calls, client } = setup({ spaces: { nonPublic: false }, role, upgradeUrl });
    const view = render(() => (
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
        <KnitOwnerAudience />
      </KnitProvider>
    ));
    return { ...view, calls };
  };

  it("replaces the add form with an upgrade link for the owner, and keeps removal", async () => {
    const { findByText, findByRole, queryByTestId, queryByText, getByTestId } = renderLocked(
      "owner",
      "https://app.example.com/console/sites/s?tab=billing",
    );
    expect(await findByText("Members-only spaces are a paid feature")).toBeTruthy();
    const link = (await findByRole("link", { name: "See plans" })) as HTMLAnchorElement;
    expect(link.href).toBe("https://app.example.com/console/sites/s?tab=billing");
    expect(link.rel).toContain("noopener");
    // No way to add (pressing it would be a 403)
    expect(queryByTestId("knit-audience-candidates")).toBeNull();
    expect(queryByText("Add a member")).toBeNull();
    // Existing members can still be removed
    expect(await findByText("Alice")).toBeTruthy();
    expect(getByTestId("knit-audience-members").querySelector("button")).toBeTruthy();
  });

  it("asks an editor to contact the owner instead of showing a link", async () => {
    const { findByText, queryByRole } = renderLocked(
      "editor",
      "https://app.example.com/console/sites/s?tab=billing",
    );
    expect(await findByText("Ask the site owner to upgrade the plan.")).toBeTruthy();
    expect(queryByRole("link", { name: "See plans" })).toBeNull();
  });

  it("shows only the explanation to an owner when the server sends no upgradeUrl", async () => {
    const { findByText, queryByRole } = renderLocked("owner");
    expect(await findByText("Members-only spaces are a paid feature")).toBeTruthy();
    expect(queryByRole("link", { name: "See plans" })).toBeNull();
  });

  it("keeps the add form when the server does not send the flag (older servers)", async () => {
    const { calls, client } = setup();
    const { findByText } = render(() => (
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
        <KnitOwnerAudience />
      </KnitProvider>
    ));
    expect(await findByText("Add a member")).toBeTruthy();
    expect(calls.length).toBeGreaterThan(0);
  });
});
