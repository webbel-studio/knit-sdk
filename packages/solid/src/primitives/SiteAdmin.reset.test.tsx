import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
// @vitest-environment happy-dom
import { KnitClient } from "@webbel/knit-core";
import { spaceTypes } from "@webbel/knit-ui-shared/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import { SiteAdmin } from "./SiteAdmin";

afterEach(cleanup);

const SPACE = {
  key: "inbox",
  name: "Inbox",
  ...spaceTypes({ slug: "none" }),
  readableBy: "members",
  writableBy: "admins",
  lockedMode: "hide",
  defaultReplyPolicy: "open",
  maxReplyDepth: 1,
};

/** The first PATCH gets `status`; a PATCH with `confirmWiden` succeeds and makes the space public */
function setup(status: 500 | 409) {
  const patches: unknown[] = [];
  const json = (body: unknown, code = 200) =>
    new Response(JSON.stringify(body), {
      status: code,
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
      const body = JSON.parse(String(init.body));
      patches.push(body);
      if (body.confirmWiden) return json({ space: { ...SPACE, readableBy: "public" } });
      if (status === 500) return json({ code: "INTERNAL", message: "boom" }, 500);
      return json(
        {
          code: "SPACE_WIDEN_UNCONFIRMED",
          message: "confirm",
          details: {
            from: "members",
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
    return json({ ok: true });
  });
  return { patches, client: new KnitClient({ bffBasePath: "/api/knit", fetchImpl }) };
}

function renderSelects(client: KnitClient) {
  render(() => (
    <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
      <SiteAdmin.Root>
        <SiteAdmin.DefaultReplyPolicySelect space="inbox" aria-label="defaultReplyPolicy" />
        <SiteAdmin.MaxReplyDepthSelect space="inbox" aria-label="maxReplyDepth" />
        <SiteAdmin.ReadableBySelect space="inbox" aria-label="readableBy" />
        <SiteAdmin.WritableBySelect space="inbox" aria-label="writableBy" />
        <SiteAdmin.LockedModeSelect space="inbox" aria-label="lockedMode" />
        <SiteAdmin.WidenConfirm />
        <SiteAdmin.Error />
      </SiteAdmin.Root>
    </KnitProvider>
  ));
}

const selectOf = async (name: string) => (await screen.findByLabelText(name)) as HTMLSelectElement;

describe("SiteAdmin space selects after a save that was not applied", () => {
  it.each([
    ["defaultReplyPolicy", "closed", "open"],
    ["maxReplyDepth", "2", "1"],
    ["readableBy", "public", "members"],
    ["writableBy", "members", "admins"],
    ["lockedMode", "headline", "hide"],
  ])("%s returns to the saved value after a 500", async (name, next, saved) => {
    const { patches, client } = setup(500);
    renderSelects(client);
    const select = await selectOf(name);
    fireEvent.change(select, { target: { value: next } });
    expect(select.value).toBe(next);
    await screen.findByRole("alert");
    expect(patches).toHaveLength(1);
    await waitFor(() => expect(select.value).toBe(saved));
  });

  it("readableBy stays on the saved value after a 409 and Cancel", async () => {
    const { client } = setup(409);
    renderSelects(client);
    const select = await selectOf("readableBy");
    fireEvent.change(select, { target: { value: "public" } });
    await screen.findByRole("alertdialog");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(select.value).toBe("members");
  });

  it("readableBy shows the new value after the widening is confirmed", async () => {
    const { client } = setup(409);
    renderSelects(client);
    const select = await selectOf("readableBy");
    fireEvent.change(select, { target: { value: "public" } });
    await screen.findByRole("alertdialog");
    await waitFor(() => expect(select.value).toBe("members"));
    fireEvent.click(screen.getByRole("button", { name: "Make visible" }));
    await waitFor(() => expect(select.value).toBe("public"));
  });
});
