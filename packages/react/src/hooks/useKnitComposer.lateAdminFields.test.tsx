// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { type KnitActivePost, KnitClient } from "@webbel/knit-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider, useKnitSession } from "../context/KnitProvider";
import { type KnitComposerSubmitPayload, useKnitComposer } from "./useKnitComposer";

afterEach(cleanup);

// Fetched via a non-admin path: neither excerpt nor adminLabels
const BARE = {
  id: "pst_1",
  siteId: "s",
  space: "default",
  parentId: null,
  rootId: null,
  authorId: "admin",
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

/** The same post, as an admin fetches it */
const FULL = { ...BARE, excerpt: "stored excerpt", adminLabels: ["stored"] } as KnitActivePost;

function renderEditor(mounted = BARE) {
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
  function Editor({ post }: { post: KnitActivePost }) {
    const c = useKnitComposer({
      initialPost: post,
      onSubmit: async (p) => {
        payloads.push(p);
        return post;
      },
    });
    return (
      <>
        <button
          type="button"
          onClick={() => {
            c.setExcerpt("typed");
            c.setAdminLabels("typed");
          }}
        >
          type
        </button>
        <output data-testid="inputs">{JSON.stringify([c.excerpt, c.adminLabels])}</output>
        <button
          type="button"
          onClick={() => {
            c.setExcerpt(`${c.excerpt}x`);
            c.setAdminLabels(`${c.adminLabels}x`);
          }}
        >
          append
        </button>
        <button
          type="button"
          onClick={() => {
            c.setExcerpt(c.excerpt.slice(0, -1));
            c.setAdminLabels(c.adminLabels.slice(0, -1));
          }}
        >
          backspace
        </button>
        <button
          type="button"
          onClick={() => {
            c.setExcerpt("");
            c.setAdminLabels("");
          }}
        >
          clear
        </button>
        <button type="button" onClick={() => void c.submit()}>
          save
        </button>
      </>
    );
  }
  function AfterSession({ post }: { post: KnitActivePost }) {
    return useKnitSession().user ? <Editor post={post} /> : null;
  }
  const tree = (post: KnitActivePost) => (
    <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
      <AfterSession post={post} />
    </KnitProvider>
  );
  const view = render(tree(mounted));
  const save = async () => {
    const count = payloads.length;
    fireEvent.click(screen.getByText("save"));
    await waitFor(() => expect(payloads).toHaveLength(count + 1));
    return payloads[count] as KnitComposerSubmitPayload;
  };
  const inputs = () => JSON.parse(screen.getByTestId("inputs").textContent ?? "") as string[];
  return { save, inputs, swap: (post = FULL) => view.rerender(tree(post)) };
}

describe("useKnitComposer when excerpt and admin labels arrive after mount", () => {
  it("fills the untouched inputs and does not send them", async () => {
    const { save, swap, inputs } = renderEditor();
    await waitFor(() => screen.getByText("save"));
    swap();
    expect(inputs()).toEqual(["stored excerpt", "stored"]);
    const payload = await save();
    expect(payload).not.toHaveProperty("excerpt");
    expect(payload).not.toHaveProperty("adminLabels");
  });

  it("does not overwrite what the user typed before the values arrived", async () => {
    const { save, swap, inputs } = renderEditor();
    await waitFor(() => screen.getByText("save"));
    fireEvent.click(screen.getByText("type"));
    swap();
    expect(inputs()).toEqual(["typed", "typed"]);
    const payload = await save();
    expect(payload.excerpt).toBe("typed");
    expect(payload.adminLabels).toEqual(["typed"]);
  });

  it("treats inputs emptied before the values arrived as untouched", async () => {
    const { save, swap, inputs } = renderEditor();
    await waitFor(() => screen.getByText("save"));
    fireEvent.click(screen.getByText("type"));
    fireEvent.click(screen.getByText("clear"));
    swap();
    expect(inputs()).toEqual(["stored excerpt", "stored"]);
    const payload = await save();
    expect(payload).not.toHaveProperty("excerpt");
    expect(payload).not.toHaveProperty("adminLabels");
  });

  it("keeps the stored values when the user adds a character and removes it", async () => {
    const { save, swap } = renderEditor();
    await waitFor(() => screen.getByText("save"));
    swap();
    fireEvent.click(screen.getByText("append"));
    fireEvent.click(screen.getByText("backspace"));
    const payload = await save();
    expect(payload.excerpt).toBe("stored excerpt");
    expect(payload.adminLabels).toEqual(["stored"]);
  });

  it("sends empty values when the user clears the inputs", async () => {
    const { save, swap } = renderEditor();
    await waitFor(() => screen.getByText("save"));
    swap();
    fireEvent.click(screen.getByText("clear"));
    const payload = await save();
    expect(payload.excerpt).toBeNull();
    expect(payload.adminLabels).toEqual([]);
  });

  it.each([
    ["excerpt", { ...BARE, excerpt: "mounted" }, ["mounted", "stored"]],
    ["admin labels", { ...BARE, adminLabels: ["mounted"] }, ["stored excerpt", "mounted"]],
  ])("fills only the other input when only %s is there at mount", async (_, post, expected) => {
    const { swap, inputs } = renderEditor(post as KnitActivePost);
    await waitFor(() => screen.getByText("save"));
    swap();
    expect(inputs()).toEqual(expected);
  });
});
