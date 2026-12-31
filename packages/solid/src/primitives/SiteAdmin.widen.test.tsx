import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
// @vitest-environment happy-dom
import { KnitClient } from "@webbel/knit-core";
import { spaceTypes } from "@webbel/knit-ui-shared/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider, useKnitAuth } from "../context/KnitProvider";
import { SiteAdmin } from "./SiteAdmin";

afterEach(cleanup);

const SPACE = {
  key: "inbox",
  name: "Inbox",
  ...spaceTypes({ slug: "none" }),
  readableBy: "participants",
  writableBy: "admins",
  lockedMode: "hide",
  defaultReplyPolicy: "open",
  maxReplyDepth: 1,
};

function setup(space: Record<string, unknown> = SPACE) {
  const patches: unknown[] = [];
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
    const url = new URL(String(input), "http://x");
    const path = url.pathname.replace("/api/knit", "");
    if (path === "/v1/site") {
      return json({
        site: { id: "s", name: "S", iconUrl: null },
        session: {
          user: { id: "owner", name: "Owner", role: "owner", canManageSite: true },
          role: "owner",
        },
      });
    }
    if (path === "/v1/spaces") return json({ spaces: [space] });
    if (path === "/v1/spaces/inbox/settings" && init?.method === "PATCH") {
      const body = JSON.parse(String(init.body));
      patches.push(body);
      if (!body.confirmWiden) {
        return json(
          {
            code: "SPACE_WIDEN_UNCONFIRMED",
            message: "confirm",
            details: {
              from: "participants",
              fromLockedMode: "hide",
              to: "public",
              lockedMode: "hide",
              postCount: 3,
              replyCount: 1,
            },
          },
          409,
        );
      }
      return json({ space: { ...SPACE, readableBy: "public" } });
    }
    return json({ ok: true });
  });
  const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
  return { patches, client };
}

describe("SiteAdmin.WidenConfirm", () => {
  it("shows the counts and who will see the posts after a 409, and resends with confirmWiden", async () => {
    const { patches, client } = setup();
    render(() => (
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
        <SiteAdmin.Root>
          <SiteAdmin.ReadableBySelect space="inbox" aria-label="who-can-read" />
          <SiteAdmin.WidenConfirm />
        </SiteAdmin.Root>
      </KnitProvider>
    ));
    const select = await screen.findByLabelText("who-can-read");
    fireEvent.change(select, { target: { value: "public" } });

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain("3 posts and 1 reply");
    expect(dialog.textContent).toContain("everyone, including signed-out visitors");
    expect(dialog.textContent).toContain("(inbox)");
    expect((patches[0] as { confirmWiden?: boolean }).confirmWiden).toBeUndefined();

    fireEvent.click(screen.getByRole("button", { name: "Make visible" }));
    await waitFor(() => expect(patches).toHaveLength(2));
    // Resend with the state captured when confirmation was shown (the API rejects if another admin changed it in the meantime)
    expect(patches[1]).toMatchObject({
      readableBy: "public",
      confirmWiden: true,
      confirmedFrom: { readableBy: "participants", lockedMode: "hide" },
    });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("drops the pending confirmation when the user cancels", async () => {
    const { patches, client } = setup();
    render(() => (
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
        <SiteAdmin.Root>
          <SiteAdmin.ReadableBySelect space="inbox" aria-label="who-can-read" />
          <SiteAdmin.WidenConfirm />
        </SiteAdmin.Root>
      </KnitProvider>
    ));
    fireEvent.change(await screen.findByLabelText("who-can-read"), { target: { value: "public" } });
    await screen.findByRole("alertdialog");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(patches).toHaveLength(1);
  });
});

describe("SiteAdmin.WritableBySelect", () => {
  it("does not let a members-only space be made writable by every signed-in reader", async () => {
    const { client } = setup({
      ...SPACE,
      key: "inbox",
      readableBy: "members",
      writableBy: "members",
    });
    render(() => (
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
        <SiteAdmin.Root>
          <SiteAdmin.WritableBySelect space="inbox" aria-label="who-can-write" />
        </SiteAdmin.Root>
      </KnitProvider>
    ));
    const select = await screen.findByLabelText("who-can-write");
    const option = (v: string) =>
      Array.from(select.querySelectorAll("option")).find((o) => o.value === v);
    expect(option("signedIn")?.disabled).toBe(true);
    expect(option("members")?.disabled).toBe(false);
  });
});

describe("SiteAdmin.WidenConfirm focus", () => {
  it("moves the focus to the confirmation, so keyboard and screen-reader users notice it", async () => {
    const { client } = setup();
    render(() => (
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
        <SiteAdmin.Root>
          <SiteAdmin.ReadableBySelect space="inbox" aria-label="who-can-read" />
          <SiteAdmin.WidenConfirm />
        </SiteAdmin.Root>
      </KnitProvider>
    ));
    const select = await screen.findByLabelText("who-can-read");
    select.focus();
    fireEvent.change(select, { target: { value: "public" } });
    const dialog = await screen.findByRole("alertdialog");
    await waitFor(() => expect(document.activeElement).toBe(dialog));
  });
});

describe("SiteAdmin.WidenConfirm across sessions", () => {
  it("drops a pending widen confirmation when the session changes, so the next person cannot confirm it", async () => {
    const { patches, client } = setup();
    function Logout() {
      const { setSessionUser } = useKnitAuth();
      return (
        <button type="button" onClick={() => setSessionUser(null)}>
          logout
        </button>
      );
    }
    render(() => (
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
        <SiteAdmin.Root>
          <SiteAdmin.ReadableBySelect space="inbox" aria-label="who-can-read" />
          <SiteAdmin.WidenConfirm />
          <Logout />
        </SiteAdmin.Root>
      </KnitProvider>
    ));
    fireEvent.change(await screen.findByLabelText("who-can-read"), { target: { value: "public" } });
    await screen.findByRole("alertdialog");
    fireEvent.click(screen.getByRole("button", { name: "logout" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(patches).toHaveLength(1);
  });
});

describe("SiteAdmin.ReadableBySelect on a signedIn-writable space", () => {
  it("sends writableBy: members together when the space is made members-only (otherwise the API refuses)", async () => {
    const { patches, client } = setup({
      ...SPACE,
      readableBy: "public",
      writableBy: "signedIn",
    });
    render(() => (
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
        <SiteAdmin.Root>
          <SiteAdmin.ReadableBySelect space="inbox" aria-label="who-can-read" />
        </SiteAdmin.Root>
      </KnitProvider>
    ));
    fireEvent.change(await screen.findByLabelText("who-can-read"), {
      target: { value: "members" },
    });
    await waitFor(() => expect(patches).toHaveLength(1));
    expect(patches[0]).toMatchObject({ readableBy: "members", writableBy: "members" });
  });
});

describe("SiteAdmin when the session changes while a change is in flight", () => {
  it("ignores the late 409 of the previous admin's request, so no confirmation appears for the next session", async () => {
    // Use a fetch that delays the response
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      });
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const path = new URL(String(input), "http://x").pathname.replace("/api/knit", "");
      if (path === "/v1/site") {
        return json({
          site: { id: "s", name: "S", iconUrl: null },
          session: {
            user: { id: "owner", name: "Owner", role: "owner", canManageSite: true },
            role: "owner",
          },
        });
      }
      if (path === "/v1/spaces") return json({ spaces: [SPACE] });
      if (path === "/v1/spaces/inbox/settings" && init?.method === "PATCH") {
        await new Promise((r) => setTimeout(r, 80));
        return json(
          {
            code: "SPACE_WIDEN_UNCONFIRMED",
            message: "confirm",
            details: { from: "participants", to: "public", postCount: 3, replyCount: 1 },
          },
          409,
        );
      }
      return json({ ok: true });
    });
    const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
    function Logout() {
      const { setSessionUser } = useKnitAuth();
      return (
        <button type="button" onClick={() => setSessionUser(null)}>
          logout
        </button>
      );
    }
    render(() => (
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
        <SiteAdmin.Root>
          <SiteAdmin.ReadableBySelect space="inbox" aria-label="who-can-read" />
          <SiteAdmin.WidenConfirm />
          <Logout />
        </SiteAdmin.Root>
      </KnitProvider>
    ));
    fireEvent.change(await screen.findByLabelText("who-can-read"), { target: { value: "public" } });
    // Log out while the request is in flight
    fireEvent.click(screen.getByRole("button", { name: "logout" }));
    await new Promise((r) => setTimeout(r, 200));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});
