import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
// @vitest-environment happy-dom
import { type KnitActivePost, KnitClient } from "@webbel/knit-core";
import { saveReplyDraft } from "@webbel/knit-core";
import { REPLY_POST_TYPE, rootPostType } from "@webbel/knit-ui-shared/testing";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider, useKnitSession } from "../context/KnitProvider";
import { Composer } from "../primitives/Composer";
import { type KnitComposerSubmitPayload, useKnitComposer } from "./useKnitComposer";

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
});

const DEVLOG = rootPostType("devlog", {
  fields: [
    { key: "version", label: "Version", kind: "text", required: true },
    { key: "pinned", label: "Pinned", kind: "boolean", required: false, default: false },
  ],
});
const ANSWER = {
  ...REPLY_POST_TYPE,
  key: "answer",
  fields: [{ key: "accepted", label: "Accepted", kind: "boolean" as const, required: false }],
};

const POLL = rootPostType("poll", {
  fields: [
    { key: "agreed", label: "Agreed", kind: "boolean", required: true },
    { key: "level", label: "Level", kind: "select", required: false, options: ["a", "b"] },
    { key: "score", label: "Score", kind: "number", required: false },
    {
      key: "tier",
      label: "Tier",
      kind: "select",
      required: true,
      options: ["a", "b"],
      default: "a",
    },
  ],
});

function setup(createStatus = 200) {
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
        session: { user: { id: "u1", name: "U", role: "member" }, role: "member" },
      });
    }
    if (path === "/v1/spaces") {
      return json({
        spaces: [
          {
            key: "dev-log",
            name: "Dev log",
            rootType: DEVLOG,
            replyTypes: [REPLY_POST_TYPE, ANSWER],
            defaultReplyType: REPLY_POST_TYPE,
          },
          {
            key: "poll",
            name: "Poll",
            rootType: POLL,
            replyTypes: [REPLY_POST_TYPE],
            defaultReplyType: REPLY_POST_TYPE,
          },
        ],
      });
    }
    if (path === "/v1/posts" && createStatus !== 200) {
      return new Response(
        JSON.stringify({ code: "VALIDATION_ERROR", message: "fields.version is required" }),
        { status: createStatus, headers: { "Content-Type": "application/json" } },
      );
    }
    return json({ ok: true, items: [], collections: [], tags: [] });
  });
  return new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
}

function renderWithSession(client: KnitClient, node: React.ReactNode) {
  function AfterSession() {
    const { user } = useKnitSession();
    return user ? <>{node}</> : null;
  }
  render(
    <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
      <AfterSession />
    </KnitProvider>,
  );
}

describe("useKnitComposer user-defined fields", () => {
  it("starts from the type's defaults, lets setField change values, and sends them on create", async () => {
    const payloads: KnitComposerSubmitPayload[] = [];
    function Editor() {
      const c = useKnitComposer({
        space: "dev-log",
        onSubmit: async (p) => {
          payloads.push(p);
          return undefined;
        },
      });
      return (
        <>
          <output data-testid="fields">{JSON.stringify(c.fields)}</output>
          <output data-testid="type">{c.typeKey ?? ""}</output>
          <button type="button" onClick={() => c.setField("version", "1.0")}>
            set
          </button>
          <button type="button" onClick={() => c.setBody("hello")}>
            body
          </button>
          <button type="button" onClick={() => void c.submit()}>
            save
          </button>
        </>
      );
    }
    renderWithSession(setup(), <Editor />);
    await waitFor(() => expect(screen.getByTestId("type").textContent).toBe("devlog"));
    expect(screen.getByTestId("fields").textContent).toBe('{"pinned":false}');
    fireEvent.click(screen.getByText("set"));
    fireEvent.click(screen.getByText("body"));
    fireEvent.click(screen.getByText("save"));
    await waitFor(() => expect(payloads).toHaveLength(1));
    expect(payloads[0]?.fields).toEqual({ pinned: false, version: "1.0" });
    expect(payloads[0]?.typeKey).toBeUndefined();
    // Resets back to the type's defaults after submit
    await waitFor(() => expect(screen.getByTestId("fields").textContent).toBe('{"pinned":false}'));
  });

  it("starts a required checkbox without a default as false, so it can be sent untouched", async () => {
    const payloads: KnitComposerSubmitPayload[] = [];
    function Editor() {
      const c = useKnitComposer({
        space: "poll",
        onSubmit: async (p) => {
          payloads.push(p);
          return undefined;
        },
      });
      return (
        <>
          <output data-testid="type">{c.typeKey ?? ""}</output>
          <button type="button" onClick={() => c.setBody("hello")}>
            body
          </button>
          <button type="button" onClick={() => void c.submit()}>
            save
          </button>
        </>
      );
    }
    renderWithSession(setup(), <Editor />);
    await waitFor(() => expect(screen.getByTestId("type").textContent).toBe("poll"));
    fireEvent.click(screen.getByText("body"));
    fireEvent.click(screen.getByText("save"));
    await waitFor(() => expect(payloads).toHaveLength(1));
    expect(payloads[0]?.fields).toEqual({ agreed: false, tier: "a" });
  });

  it("sends only the changed keys on edit, with null for a cleared value", async () => {
    const post = {
      id: "pst_1",
      space: "dev-log",
      parentId: null,
      typeKey: "devlog",
      fields: { version: "1.0", pinned: true },
      title: "t",
      slug: "t",
      body: "b",
      collection: "default",
      tags: [],
      attachments: [],
      replyPolicy: "open",
    } as unknown as KnitActivePost;
    const payloads: KnitComposerSubmitPayload[] = [];
    function Editor() {
      const c = useKnitComposer({
        initialPost: post,
        onSubmit: async (p) => {
          payloads.push(p);
          return post;
        },
      });
      return (
        <>
          <output data-testid="fields">{JSON.stringify(c.fields)}</output>
          <button type="button" onClick={() => c.setField("pinned", undefined)}>
            clear
          </button>
          <button type="button" onClick={() => void c.submit()}>
            save
          </button>
        </>
      );
    }
    renderWithSession(setup(), <Editor />);
    await screen.findByText("clear");
    expect(screen.getByTestId("fields").textContent).toBe('{"version":"1.0","pinned":true}');
    fireEvent.click(screen.getByText("clear"));
    expect(screen.getByTestId("fields").textContent).toBe('{"version":"1.0"}');
    fireEvent.click(screen.getByText("save"));
    await waitFor(() => expect(payloads).toHaveLength(1));
    expect(payloads[0]?.fields).toEqual({ pinned: null });
    expect(payloads[0]?.typeKey).toBeUndefined();
  });

  it("keeps edited fields when initialPost is a new object with the same id and updatedAt on every render", async () => {
    function Editor() {
      const [, setTick] = useState(0);
      // Pass a new object on every render
      const post = {
        id: "pst_1",
        space: "dev-log",
        parentId: null,
        typeKey: "devlog",
        fields: { version: "1.0" },
        title: "t",
        slug: "t",
        body: "b",
        collection: "default",
        tags: [],
        attachments: [],
        replyPolicy: "open",
        updatedAt: "2026-11-25T10:00:00.000Z",
      } as unknown as KnitActivePost;
      const c = useKnitComposer({ initialPost: post, onSubmit: async () => post });
      return (
        <>
          <output data-testid="fields">{JSON.stringify(c.fields)}</output>
          <button type="button" onClick={() => c.setField("version", "2.0")}>
            set
          </button>
          <button type="button" onClick={() => setTick((n) => n + 1)}>
            rerender
          </button>
        </>
      );
    }
    renderWithSession(setup(), <Editor />);
    await screen.findByText("set");
    fireEvent.click(screen.getByText("set"));
    fireEvent.click(screen.getByText("rerender"));
    fireEvent.click(screen.getByText("rerender"));
    await waitFor(() => expect(screen.getByTestId("fields").textContent).toBe('{"version":"2.0"}'));
  });

  it("uses the requested reply type when space is given, and sends typeKey", async () => {
    const payloads: KnitComposerSubmitPayload[] = [];
    function Reply() {
      const c = useKnitComposer({
        space: "dev-log",
        parentId: "pst_1",
        typeKey: "answer",
        onSubmit: async (p) => {
          payloads.push(p);
          return undefined;
        },
      });
      return (
        <>
          <output data-testid="type">{c.postType?.key ?? ""}</output>
          <button type="button" onClick={() => c.setField("accepted", true)}>
            accept
          </button>
          <button type="button" onClick={() => c.setBody("yes")}>
            body
          </button>
          <button type="button" onClick={() => void c.submit()}>
            save
          </button>
        </>
      );
    }
    renderWithSession(setup(), <Reply />);
    await waitFor(() => expect(screen.getByTestId("type").textContent).toBe("answer"));
    fireEvent.click(screen.getByText("accept"));
    fireEvent.click(screen.getByText("body"));
    fireEvent.click(screen.getByText("save"));
    await waitFor(() => expect(payloads).toHaveLength(1));
    expect(payloads[0]).toMatchObject({ typeKey: "answer", fields: { accepted: true } });
  });

  it("blocks submit with a translated message when a required field is empty, and shows the generic message for a server 400", async () => {
    const payloads: KnitComposerSubmitPayload[] = [];
    function Editor({ custom }: { custom: boolean }) {
      const c = useKnitComposer({
        space: "dev-log",
        ...(custom
          ? {
              onSubmit: async (p: KnitComposerSubmitPayload) => {
                payloads.push(p);
                return undefined;
              },
            }
          : {}),
      });
      return (
        <>
          <output data-testid="type">{c.typeKey ?? ""}</output>
          <output data-testid="error">{c.error ?? ""}</output>
          <button type="button" onClick={() => c.setBody("hello")}>
            body
          </button>
          <button type="button" onClick={() => void c.submit()}>
            save
          </button>
        </>
      );
    }
    renderWithSession(setup(), <Editor custom />);
    await waitFor(() => expect(screen.getByTestId("type").textContent).toBe("devlog"));
    fireEvent.click(screen.getByText("body"));
    fireEvent.click(screen.getByText("save"));
    await waitFor(() =>
      expect(screen.getByTestId("error").textContent).toBe("Please fill in the required fields."),
    );
    expect(payloads).toHaveLength(0);
    cleanup();

    // When the type definition is unavailable (postType is null), the server returns 400; do not expose the raw message
    const client = setup(400);
    function NoType() {
      const c = useKnitComposer({ space: "unknown-space" });
      return (
        <>
          <output data-testid="error">{c.error ?? ""}</output>
          <button type="button" onClick={() => c.setBody("hello")}>
            body
          </button>
          <button type="button" onClick={() => void c.submit()}>
            save
          </button>
        </>
      );
    }
    renderWithSession(client, <NoType />);
    fireEvent.click(await screen.findByText("body"));
    fireEvent.click(screen.getByText("save"));
    await waitFor(() => expect(screen.getByTestId("error").textContent).not.toBe(""));
    expect(screen.getByTestId("error").textContent).not.toContain("fields.version");
  });

  it("resets edited fields when typeKey changes and drops keys the type doesn't have", async () => {
    const payloads: KnitComposerSubmitPayload[] = [];
    function Reply() {
      const [typeKey, setTypeKey] = useState<string>("answer");
      const c = useKnitComposer({
        space: "dev-log",
        parentId: "pst_1",
        typeKey,
        onSubmit: async (p) => {
          payloads.push(p);
          return undefined;
        },
      });
      return (
        <>
          <output data-testid="type">{c.postType?.key ?? ""}</output>
          <output data-testid="fields">{JSON.stringify(c.fields)}</output>
          <button type="button" onClick={() => c.setField("accepted", true)}>
            accept
          </button>
          <button type="button" onClick={() => c.setField("bogus", 1)}>
            bogus
          </button>
          <button type="button" onClick={() => setTypeKey("reply")}>
            switch
          </button>
          <button type="button" onClick={() => c.setBody("yes")}>
            body
          </button>
          <button type="button" onClick={() => void c.submit()}>
            save
          </button>
        </>
      );
    }
    renderWithSession(setup(), <Reply />);
    await waitFor(() => expect(screen.getByTestId("type").textContent).toBe("answer"));
    fireEvent.click(screen.getByText("accept"));
    fireEvent.click(screen.getByText("bogus"));
    fireEvent.click(screen.getByText("body"));
    fireEvent.click(screen.getByText("save"));
    await waitFor(() => expect(payloads).toHaveLength(1));
    expect(payloads[0]?.fields).toEqual({ accepted: true });
    fireEvent.click(screen.getByText("accept"));
    fireEvent.click(screen.getByText("switch"));
    await waitFor(() => expect(screen.getByTestId("type").textContent).toBe("reply"));
    expect(screen.getByTestId("fields").textContent).toBe("{}");
  });

  it("after saving an edit, uses the server's fields and does not resend old values", async () => {
    const post = {
      id: "pst_1",
      space: "dev-log",
      parentId: null,
      typeKey: "devlog",
      fields: { version: "1.0" },
      title: "t",
      slug: "t",
      body: "b",
      collection: "default",
      tags: [],
      attachments: [],
      replyPolicy: "open",
    } as unknown as KnitActivePost;
    const payloads: KnitComposerSubmitPayload[] = [];
    function Editor() {
      const c = useKnitComposer({
        initialPost: post,
        onSubmit: async (p) => {
          payloads.push(p);
          // Another user had already updated version to 2.0
          return { ...post, fields: { version: "2.0", pinned: true } } as KnitActivePost;
        },
      });
      return (
        <>
          <output data-testid="fields">{JSON.stringify(c.fields)}</output>
          <button type="button" onClick={() => c.setField("pinned", true)}>
            pin
          </button>
          <button type="button" onClick={() => void c.submit()}>
            save
          </button>
        </>
      );
    }
    renderWithSession(setup(), <Editor />);
    fireEvent.click(await screen.findByText("pin"));
    fireEvent.click(screen.getByText("save"));
    await waitFor(() =>
      expect(screen.getByTestId("fields").textContent).toBe('{"version":"2.0","pinned":true}'),
    );
    fireEvent.click(screen.getByText("save"));
    await waitFor(() => expect(payloads).toHaveLength(2));
    expect(payloads[1]?.fields).toBeUndefined();
  });

  it("restores fields from the reply draft", async () => {
    saveReplyDraft("pst_1", {
      body: "draft",
      parentId: null,
      fields: { accepted: true },
      typeKey: "answer",
    });
    function Reply() {
      const c = useKnitComposer({ space: "dev-log", parentId: "pst_1", typeKey: "answer" });
      return (
        <>
          <output data-testid="fields">{JSON.stringify(c.fields)}</output>
          <output data-testid="body">{c.body}</output>
        </>
      );
    }
    renderWithSession(setup(), <Reply />);
    await waitFor(() => expect(screen.getByTestId("body").textContent).toBe("draft"));
    expect(screen.getByTestId("fields").textContent).toBe('{"accepted":true}');
  });

  it("does not restore fields from a draft written with another reply type (body is restored)", async () => {
    saveReplyDraft("pst_1", {
      body: "draft",
      parentId: null,
      fields: { accepted: true },
      typeKey: "otherAnswer",
    });
    function Reply() {
      const c = useKnitComposer({ space: "dev-log", parentId: "pst_1", typeKey: "answer" });
      return (
        <>
          <output data-testid="fields">{JSON.stringify(c.fields)}</output>
          <output data-testid="body">{c.body}</output>
        </>
      );
    }
    renderWithSession(setup(), <Reply />);
    await waitFor(() => expect(screen.getByTestId("body").textContent).toBe("draft"));
    expect(screen.getByTestId("fields").textContent).toBe("{}");
  });

  it("Composer.Field: a non-finite number shows an empty box instead of re-rendering forever", async () => {
    renderWithSession(
      setup(),
      <Composer.Root space="poll">
        <Composer.Field name="score" aria-label="Score" />
        <Composer.Field name="score">
          {({ setValue }) => (
            <button type="button" onClick={() => setValue(Number.NaN)}>
              nan
            </button>
          )}
        </Composer.Field>
      </Composer.Root>,
    );
    const box = (await screen.findByLabelText("Score")) as HTMLInputElement;
    fireEvent.click(screen.getByText("nan"));
    await waitFor(() => expect(box.value).toBe(""));
    fireEvent.change(box, { target: { value: "3" } });
    expect(box.value).toBe("3");
  });

  it("Composer.Field: -0 from the parent settles instead of re-rendering forever", async () => {
    renderWithSession(
      setup(),
      <Composer.Root space="poll">
        <Composer.Field name="score" aria-label="Score" />
        <Composer.Field name="score">
          {({ setValue }) => (
            <button type="button" onClick={() => setValue(-0)}>
              negzero
            </button>
          )}
        </Composer.Field>
      </Composer.Root>,
    );
    const box = (await screen.findByLabelText("Score")) as HTMLInputElement;
    fireEvent.click(screen.getByText("negzero"));
    await waitFor(() => expect(box.value).toBe("0"));
    fireEvent.change(box, { target: { value: "4" } });
    expect(box.value).toBe("4");
  });

  it("Composer.Field: a stored select value that is no longer an option shows as unselected", async () => {
    const post = {
      id: "pst_9",
      space: "poll",
      parentId: null,
      typeKey: "poll",
      fields: { agreed: true, level: "gone", tier: "gone" },
      title: "t",
      slug: "t",
      body: "b",
      collection: "default",
      tags: [],
      attachments: [],
      replyPolicy: "open",
    } as unknown as KnitActivePost;
    renderWithSession(
      setup(),
      <Composer.Root space="poll" initialPost={post}>
        <Composer.Field name="level" aria-label="Level" />
        <Composer.Field name="tier" aria-label="Tier" />
      </Composer.Root>,
    );
    const select = (await screen.findByLabelText("Level")) as HTMLSelectElement;
    expect(select.value).toBe("");
    expect([...select.options].map((o) => o.value)).toEqual(["", "a", "b"]);
    // Even for a required select, do not make it look like the first option ("a") is selected; show an unselected placeholder option
    const tier = screen.getByLabelText("Tier") as HTMLSelectElement;
    expect(tier.value).toBe("");
    expect([...tier.options].map((o) => o.value)).toEqual(["", "a", "b"]);
  });
});
