import { cleanup, render, screen, within } from "@testing-library/react";
// @vitest-environment happy-dom
import { KnitClient } from "@webbel/knit-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import { SiteAdmin } from "../primitives/SiteAdmin";
import { KnitOwnerSettings } from "./KnitOwnerPanel";
import { KnitUpgradeNotice } from "./KnitUpgradeNotice";

afterEach(cleanup);

const SPACE = {
  key: "club",
  name: "Club",
  titleMode: "optional",
  slugEnabled: true,
  readableBy: "public",
  writableBy: "admins",
  lockedMode: "hide",
  defaultReplyPolicy: "open",
  maxReplyDepth: 1,
};

function setup(site: Record<string, unknown>, space: Record<string, unknown> = SPACE) {
  const json = (body: unknown) =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (input) => {
    const path = new URL(String(input), "http://x").pathname.replace("/api/knit", "");
    if (path === "/v1/site") {
      return json({
        site: { id: "s", name: "S", iconUrl: null, ...site },
        session: {
          user: { id: "owner", name: "Owner", role: "owner", canManageSite: true },
          role: "owner",
        },
      });
    }
    if (path === "/v1/spaces") return json({ spaces: [space] });
    return json({ ok: true });
  });
  return new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
}

function renderSettings(site: Record<string, unknown>, space?: Record<string, unknown>) {
  return render(
    <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={setup(site, space)}>
      <SiteAdmin.Root>
        <KnitOwnerSettings />
      </SiteAdmin.Root>
    </KnitProvider>,
  );
}

describe("KnitOwnerSettings on a plan without non-public spaces", () => {
  it("shows the upgrade notice and locks the non-public choices of 'Who can read'", async () => {
    renderSettings({
      spaces: { nonPublic: false },
      upgradeUrl: "https://app.example.com/console/sites/s?tab=billing",
    });
    const select = (await screen.findByLabelText("Who can read")) as HTMLSelectElement;
    const options = Array.from(select.options);
    expect(options.find((o) => o.value === "public")?.disabled).toBe(false);
    for (const value of ["members", "participants"]) {
      const option = options.find((o) => o.value === value);
      expect(option?.disabled).toBe(true);
      expect(option?.textContent).toMatch(/paid plans/);
    }
    const notice = screen.getByTestId("knit-upgrade-notice");
    expect(within(notice).getByRole("link", { name: "See plans" })).toBeTruthy();
  });

  it("keeps the current value of a space that was made non-public before a downgrade", async () => {
    renderSettings({ spaces: { nonPublic: false } }, { ...SPACE, readableBy: "members" });
    const select = (await screen.findByLabelText("Who can read")) as HTMLSelectElement;
    expect(select.value).toBe("members");
    expect(
      select.options[Array.from(select.options).findIndex((o) => o.value === "members")],
    ).toMatchObject({
      disabled: false,
    });
    expect(Array.from(select.options).find((o) => o.value === "participants")?.disabled).toBe(true);
  });

  it("shows no lock when the plan allows it or the server sends no flag", async () => {
    renderSettings({ spaces: { nonPublic: true } });
    const select = (await screen.findByLabelText("Who can read")) as HTMLSelectElement;
    expect(Array.from(select.options).every((o) => !o.disabled)).toBe(true);
    expect(screen.queryByTestId("knit-upgrade-notice")).toBeNull();
    cleanup();

    renderSettings({});
    await screen.findByLabelText("Who can read");
    expect(screen.queryByTestId("knit-upgrade-notice")).toBeNull();
  });
});

describe("KnitUpgradeNotice", () => {
  it("renders its message", () => {
    const client = setup({});
    render(
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
        <KnitUpgradeNotice title="Locked">Upgrade to unlock.</KnitUpgradeNotice>
      </KnitProvider>,
    );
    expect(screen.getByText("Locked")).toBeTruthy();
    expect(screen.getByText("Upgrade to unlock.")).toBeTruthy();
  });
});
