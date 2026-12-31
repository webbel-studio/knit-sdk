// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { type KnitActivePost, KnitClient } from "@webbel/knit-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider, useKnitAuth } from "../context/KnitProvider";
import { type KnitComposerSubmitPayload, useKnitComposer } from "../hooks/useKnitComposer";
import { Composer, useComposerContext } from "./Composer";

let signedIn = true;

afterEach(() => {
  signedIn = true;
  cleanup();
  vi.restoreAllMocks();
});

const post = (id: string, over: Record<string, unknown> = {}) =>
  ({
    id,
    space: "default",
    typeKey: "post",
    fields: {},
    parentId: null,
    title: `title ${id}`,
    slug: id,
    body: `body ${id}`,
    collection: "news",
    tags: ["kept"],
    attachments: [{ id: `med_${id}`, url: "https://media.example.com/a.png" }],
    status: "published",
    replyPolicy: "open",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...over,
  }) as unknown as KnitActivePost;

const LOCKED = post("a", { locked: true, body: "", tags: [], attachments: [] });

const client = new KnitClient({
  bffBasePath: "/api/knit",
  fetchImpl: async (input) => {
    if (String(input).includes("/auth/logout")) signedIn = false;
    return Response.json({
      ok: true,
      site: { id: "s", name: "S", iconUrl: null, spaces: { nonPublic: true } },
      session: signedIn
        ? { user: { id: "u", name: "U", role: "owner" }, role: "owner" }
        : { user: null, role: "guest" },
      spaces: [],
      collections: [],
      tags: [],
    });
  },
});

const wrap = (children: React.ReactNode) => (
  <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
    {children}
  </KnitProvider>
);

interface Props {
  initialPost: KnitActivePost | null;
  initialBody?: string;
}

/** `Composer.Root` and the hook used directly, each with a button that saves what the inputs hold */
function setup(kind: "root" | "hook") {
  const payloads: KnitComposerSubmitPayload[] = [];
  const onSubmit = async (payload: KnitComposerSubmitPayload) => {
    payloads.push(payload);
    return undefined;
  };
  function Form({ composer }: { composer: ReturnType<typeof useKnitComposer> }) {
    const { logout } = useKnitAuth();
    return (
      <div>
        <button type="button" onClick={() => void logout()}>
          logout
        </button>
        <textarea
          aria-label="body"
          value={composer.body}
          onChange={(e) => composer.setBody(e.target.value)}
        />
        <button type="button" onClick={() => void composer.submit()}>
          {composer.isAuthenticated ? "save" : "loading"}
        </button>
        <p>{composer.error ?? "no error"}</p>
      </div>
    );
  }
  function FromContext() {
    return <Form composer={useComposerContext()} />;
  }
  function Hook(props: Props) {
    return <Form composer={useKnitComposer({ ...props, onSubmit })} />;
  }
  const element = (props: Props) =>
    wrap(
      kind === "hook" ? (
        <Hook {...props} />
      ) : (
        <Composer.Root {...props} initialAttachments={[]} onSubmit={onSubmit}>
          <FromContext />
        </Composer.Root>
      ),
    );
  return { payloads, element };
}

const bodyValue = () => (screen.getByLabelText("body") as HTMLTextAreaElement).value;
const type = (value: string) =>
  fireEvent.change(screen.getByLabelText("body"), { target: { value } });
const save = async () => fireEvent.click(await screen.findByRole("button", { name: "save" }));

describe("Composer.Root when the edit target changes", () => {
  it.each([
    ["arrives after the first render", null],
    ["is swapped for another post", post("a")],
    ["becomes readable after being locked", post("b", { locked: true, body: "" })],
  ])("fills the inputs from a post that %s", async (_, first) => {
    const { payloads, element } = setup("root");
    const view = render(element({ initialPost: first }));
    view.rerender(element({ initialPost: post("b") }));
    expect(bodyValue()).toBe("body b");
    await save();
    await waitFor(() => expect(payloads.length).toBe(1));
    expect(payloads[0]).toMatchObject({ body: "body b", title: "title b", tags: ["kept"] });
    expect(payloads[0]?.attachments.map((a) => a.id)).toEqual(["med_b"]);
  });

  it("refuses to save while the post is locked, and keeps typed text when it is readable again", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { payloads, element } = setup("root");
    const view = render(element({ initialPost: post("a") }));
    type("typed");
    view.rerender(element({ initialPost: LOCKED }));
    expect(bodyValue()).toBe("typed");
    await save();
    expect(screen.queryByText("no error")).toBeNull();
    expect(payloads).toEqual([]);
    view.rerender(element({ initialPost: post("a") }));
    expect(bodyValue()).toBe("typed");
    await save();
    await waitFor(() => expect(payloads.length).toBe(1));
    expect(payloads[0]).toMatchObject({ body: "typed", tags: ["kept"] });
  });

  it("does not keep what was typed once the user who typed it signs out", async () => {
    const { element } = setup("root");
    render(element({ initialPost: post("a") }));
    await screen.findByRole("button", { name: "save" });
    type("typed");
    fireEvent.click(screen.getByRole("button", { name: "logout" }));
    await waitFor(() => expect(bodyValue()).toBe("body a"));
  });
});

describe("saving with inputs that do not hold the post's values", () => {
  it.each([
    ["the post arrived late", null, post("a")],
    ["the post was swapped", post("a"), post("b")],
    ["the post was locked and is now readable", LOCKED, post("a")],
    ["the post is locked", LOCKED, LOCKED],
  ])("useKnitComposer refuses when %s", async (_, first, next) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { payloads, element } = setup("hook");
    const view = render(element({ initialPost: first }));
    view.rerender(element({ initialPost: next }));
    type("typed");
    await save();
    expect(screen.queryByText("no error")).toBeNull();
    expect(warn).toHaveBeenCalled();
    expect(payloads).toEqual([]);
  });

  it.each(["root", "hook"] as const)(
    "ignores initialBody and initialAttachments when editing (%s)",
    async (kind) => {
      const { payloads, element } = setup(kind);
      render(element({ initialPost: post("a"), initialBody: "preset" }));
      expect(bodyValue()).toBe("body a");
      await save();
      await waitFor(() => expect(payloads.length).toBe(1));
      expect(payloads[0]?.attachments.map((a) => a.id)).toEqual(["med_a"]);
    },
  );
});
