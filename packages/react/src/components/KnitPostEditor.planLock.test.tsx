import { cleanup, render, screen } from "@testing-library/react";
// @vitest-environment happy-dom
import { KnitClient } from "@webbel/knit-core";
import { spaceTypes } from "@webbel/knit-ui-shared/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import { KnitPostEditor } from "./KnitPostEditor";

afterEach(cleanup);

function renderEditor(options: { nonPublic: boolean; admin: boolean }) {
  const json = (body: unknown) =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (input) => {
    const path = new URL(String(input), "http://x").pathname.replace("/api/knit", "");
    if (path === "/v1/site") {
      return json({
        site: {
          id: "s",
          name: "S",
          iconUrl: null,
          spaces: { nonPublic: options.nonPublic },
          upgradeUrl: "https://knit.example.net/console/sites/s?tab=billing",
        },
        session: {
          user: {
            id: "u",
            name: "U",
            role: options.admin ? "owner" : "reader",
            canManageSite: options.admin,
          },
          role: options.admin ? "owner" : "reader",
        },
      });
    }
    if (path === "/v1/spaces") {
      return json({
        spaces: [
          {
            key: "contact",
            name: "Contact",
            ...spaceTypes({ title: "optional", slug: "optional" }),
            readableBy: "participants",
            writableBy: "members",
            lockedMode: "hide",
            defaultReplyPolicy: "open",
            maxReplyDepth: 1,
          },
        ],
      });
    }
    return json({ items: [], total: 0, collections: [], tags: [], pendingCount: 0 });
  });
  const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
  render(
    <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
      <KnitPostEditor space="contact" onSaved={() => {}} />
    </KnitProvider>,
  );
}

describe("a standalone KnitPostEditor in a space whose writes the plan has paused", () => {
  it("replaces the form with a short notice for a reader (no plan wording, no link)", async () => {
    renderEditor({ nonPublic: false, admin: false });
    expect(await screen.findByText("New posts and replies are paused in this space.")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "See plans" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Publish/ })).toBeNull();
  });

  it("explains the plan to an admin and still hides the form", async () => {
    renderEditor({ nonPublic: false, admin: true });
    expect(await screen.findByText("New posts and replies are paused")).toBeTruthy();
    expect(screen.getByRole("link", { name: "See plans" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Publish/ })).toBeNull();
  });

  it("shows the form on a plan that allows non-public spaces", async () => {
    renderEditor({ nonPublic: true, admin: false });
    expect(await screen.findByRole("button", { name: /Publish/ })).toBeTruthy();
  });
});
