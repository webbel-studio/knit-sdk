import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
// @vitest-environment happy-dom
import { type KnitActivePost, KnitClient } from "@webbel/knit-core";
import { Show } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider, useKnitSession } from "../context/KnitProvider";
import { type KnitComposerSubmitPayload, useKnitComposer } from "./useKnitComposer";

afterEach(cleanup);

const POST = {
  id: "pst_1",
  siteId: "s",
  space: "default",
  parentId: null,
  rootId: null,
  authorId: "u1",
  author: {
    id: "u1",
    name: "O",
    handle: null,
    image: null,
    bio: "",
    websiteUrl: null,
    isDeleted: false,
  },
  title: "Hello",
  slug: "hello",
  body: "b",
  collection: "default",
  tags: [],
  attachments: [],
  status: "published",
  replyPolicy: "open",
  isDeleted: false,
  deletedBy: null,
  publishedAt: "2026-12-01T00:00:00.000Z",
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
} as unknown as KnitActivePost; // No adminLabels (fetched via a non-admin path)

describe("useKnitComposer when editing a post that came without admin labels", () => {
  it("does not send adminLabels for a separator-only input, so existing hidden labels are not wiped", async () => {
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
            user: { id: "admin", name: "Admin", role: "owner", canManageSite: true },
            role: "owner",
          },
        });
      }
      return json({ ok: true, spaces: [], items: [], collections: [], tags: [] });
    });
    const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
    const payloads: KnitComposerSubmitPayload[] = [];
    function Editor() {
      const c = useKnitComposer({
        initialPost: POST,
        onSubmit: async (p) => {
          payloads.push(p);
          return POST;
        },
      });
      return (
        <>
          <button type="button" onClick={() => c.setAdminLabels(", 、")}>
            type
          </button>
          <button type="button" onClick={() => void c.submit()}>
            save
          </button>
        </>
      );
    }
    function AfterSession() {
      const session = useKnitSession();
      return (
        <Show when={session.user && session.canManageSite}>
          <Editor />
        </Show>
      );
    }
    render(() => (
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
        <AfterSession />
      </KnitProvider>
    ));
    fireEvent.click(await screen.findByRole("button", { name: "type" }));
    fireEvent.click(screen.getByRole("button", { name: "save" }));
    await waitFor(() => expect(payloads).toHaveLength(1));
    expect(payloads[0] && "adminLabels" in payloads[0]).toBe(false);
  });
});
