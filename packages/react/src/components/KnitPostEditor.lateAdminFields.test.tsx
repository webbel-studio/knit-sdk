// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { type KnitActivePost, KnitClient } from "@webbel/knit-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import { KnitPostEditor } from "./KnitPostEditor";

afterEach(cleanup);

const BARE = {
  id: "pst_1",
  siteId: "s",
  space: "default",
  parentId: null,
  rootId: null,
  authorId: "owner",
  title: "Hello",
  slug: "hello",
  body: "b",
  collection: "default",
  tags: [],
  attachments: [],
  status: "published",
  replyPolicy: "open",
  updatedAt: "2026-12-01T00:00:00.000Z",
} as unknown as KnitActivePost;

const FULL = { ...BARE, excerpt: "stored excerpt", adminLabels: ["stored"] } as KnitActivePost;

describe("KnitPostEditor when the post is replaced by one with excerpt and admin labels", () => {
  it("shows them in the inputs", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const path = new URL(String(input), "http://x").pathname.replace("/api/knit", "");
      if (path === "/v1/site") {
        return Response.json({
          site: { id: "s", name: "S", iconUrl: null },
          session: {
            user: { id: "owner", name: "Owner", role: "owner", canManageSite: true },
            role: "owner",
          },
        });
      }
      return Response.json({ ok: true, spaces: [], items: [], collections: [], tags: [] });
    });
    const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
    const tree = (post: KnitActivePost) => (
      <KnitProvider publishableKey="pk" apiUrl="https://api.example.test" client={client}>
        <KnitPostEditor initialPost={post} onSaved={() => {}} />
      </KnitProvider>
    );
    const view = render(tree(BARE));
    const excerpt = () => screen.getByLabelText("Excerpt");
    await waitFor(() => excerpt());
    view.rerender(tree(FULL));
    await waitFor(() => expect((excerpt() as HTMLTextAreaElement).value).toBe("stored excerpt"));
    expect(screen.getByDisplayValue("stored")).toBeTruthy();
  });
});
