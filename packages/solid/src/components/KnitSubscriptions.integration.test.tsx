// @vitest-environment happy-dom
import { cleanup, fireEvent, render, waitFor } from "@solidjs/testing-library";
import { type KnitActivePost, KnitClient } from "@webbel/knit-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import { SiteAdmin } from "../primitives/SiteAdmin";
import { KnitOwnerSettings } from "./KnitOwnerPanel";
import { KnitPostDetail } from "./KnitPostDetail";
import { KnitPostList } from "./KnitPostList";

afterEach(cleanup);

const AUTHOR = {
  id: "u1",
  name: "Alice",
  handle: null,
  image: null,
  bio: "",
  websiteUrl: null,
  isDeleted: false,
};

function makePost(over: Partial<KnitActivePost> = {}): KnitActivePost {
  return {
    id: "pst_1",
    siteId: "site_1",
    space: "general",
    typeKey: "post",
    fields: {},
    parentId: null,
    rootId: null,
    authorId: "u1",
    author: AUTHOR,
    title: "Hello",
    slug: "hello",
    body: "body",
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
    ...over,
  } as KnitActivePost;
}

const SPACES = [
  {
    id: "sp_1",
    key: "general",
    name: "General",
    rootType: "post",
    replyTypes: ["comment"],
    defaultReplyType: "comment",
    readableBy: "public",
    writableBy: "admins",
    lockedMode: "hide",
    defaultReplyPolicy: "open",
    maxReplyDepth: 1,
    allowSubscription: true,
  },
];

function setup(options: { plan?: "free" | "personal"; owner?: boolean; post?: KnitActivePost }) {
  const { plan = "personal", owner = false, post = makePost() } = options;
  const calls: { method: string; path: string; body?: unknown }[] = [];
  const json = (body: unknown) =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const path = url.replace(/^https?:\/\/[^/]+/, "");
    const method = init?.method ?? "GET";
    calls.push({
      method,
      path,
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    });
    if (path.startsWith("/v1/site") && method === "GET") {
      return json({
        site: {
          id: "site_1",
          name: "My Site",
          plan,
          subscriptions: {
            enabled: plan !== "free",
            allowSite: true,
            allowSpace: true,
            allowOwnPost: true,
            allowOtherPost: true,
          },
          push: { enabled: false, vapidPublicKey: null },
        },
        spaces: SPACES,
        postTypes: [],
        session: {
          user: {
            id: owner ? "owner" : "u2",
            name: owner ? "Owner" : "Reader",
            handle: null,
            image: null,
            bio: "",
            websiteUrl: null,
            isDeleted: false,
            email: "x@example.com",
            role: owner ? "owner" : "reader",
            canManageSite: owner,
            isBlocked: false,
          },
          role: owner ? "owner" : "reader",
        },
      });
    }
    if (path === "/v1/spaces") return json({ spaces: SPACES });
    if (path === "/v1/site/settings" && method === "PATCH") return json({ site: {} });
    if (path.startsWith("/v1/admin/subscribers")) {
      return json({
        count: 1,
        subscribers: [{ userId: "u9", name: "Subby", handle: "subby", image: null }],
      });
    }
    if (path === "/v1/subscriptions" && method === "GET") return json({ items: [] });
    if (path.startsWith("/v1/posts?") || path === "/v1/posts") {
      return json({ items: [post], nextCursor: null, hasMore: false });
    }
    if (path.startsWith("/v1/posts/")) return json({ post });
    return json({});
  });
  const client = new KnitClient({
    apiUrl: "https://api.example.test",
    publishableKey: "pk_test",
    fetchImpl: fetchMock as unknown as typeof fetch,
  });
  return { client, calls };
}

function wrap(client: KnitClient, children: () => unknown) {
  return render(() => (
    <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.test" client={client}>
      {children() as never}
    </KnitProvider>
  ));
}

describe("post detail subscribe button", () => {
  it("renders inside .knit-detail-subscribe for a published post when showSubscribe is set", async () => {
    const { client } = setup({});
    const { container } = wrap(client, () => (
      <KnitPostDetail initialPost={makePost()} showSubscribe />
    ));
    await waitFor(() =>
      expect(container.querySelector(".knit-detail-subscribe .knit-sub-control")).not.toBeNull(),
    );
  });

  it("is hidden by default, with showSubscribe={false}, for drafts and on the Free plan", async () => {
    const off = setup({});
    const a = wrap(off.client, () => <KnitPostDetail initialPost={makePost()} />);
    await a.findByText("Hello");
    expect(a.container.querySelector(".knit-detail-subscribe")).toBeNull();
    cleanup();

    const draft = setup({ owner: true, post: makePost({ status: "draft" }) });
    const b = wrap(draft.client, () => (
      <KnitPostDetail initialPost={makePost({ status: "draft" })} showSubscribe />
    ));
    await b.findByText("Hello");
    expect(b.container.querySelector(".knit-detail-subscribe")).toBeNull();
    cleanup();

    const free = setup({ plan: "free" });
    const c = wrap(free.client, () => <KnitPostDetail initialPost={makePost()} showSubscribe />);
    await c.findByText("Hello");
    await new Promise((r) => setTimeout(r, 50));
    expect(c.container.querySelector(".knit-sub-control")).toBeNull();
  });
});

describe("post list subscribe button", () => {
  it("shows a space subscribe button in the toolbar when showSubscribe is set and hides it by default", async () => {
    const on = setup({});
    const a = wrap(on.client, () => <KnitPostList space="general" showSubscribe />);
    await waitFor(() =>
      expect(a.container.querySelector(".knit-toolbar-actions .knit-sub-control")).not.toBeNull(),
    );
    cleanup();

    const off = setup({});
    const b = wrap(off.client, () => <KnitPostList space="general" />);
    await b.findByText("Hello");
    expect(b.container.querySelector(".knit-sub-control")).toBeNull();
  });

  it("shows no subscribe button on the Free plan", async () => {
    const { client } = setup({ plan: "free" });
    const { container, findByText } = wrap(client, () => (
      <KnitPostList space="general" showSubscribe />
    ));
    await findByText("Hello");
    await new Promise((r) => setTimeout(r, 50));
    expect(container.querySelector(".knit-sub-control")).toBeNull();
  });
});

describe("KnitOwnerSettings subscriptions", () => {
  it("lists subscribers and saves a toggle through updateSiteSettings", async () => {
    const { client, calls } = setup({ owner: true });
    const { findByText, container } = wrap(client, () => (
      <SiteAdmin.Root>
        <KnitOwnerSettings />
      </SiteAdmin.Root>
    ));
    expect(await findByText("Subby")).toBeTruthy();
    expect(container.querySelector(".knit-owner-subscribers-list")).not.toBeNull();

    const boxes = container.querySelectorAll<HTMLInputElement>(
      ".knit-owner-sub-toggles input[type=checkbox]",
    );
    expect(boxes.length).toBe(4);
    fireEvent.click(boxes[0] as HTMLInputElement);
    await waitFor(() =>
      expect(
        calls.some(
          (c) =>
            c.method === "PATCH" &&
            c.path === "/v1/site/settings" &&
            (c.body as Record<string, unknown>).allowSiteSubscription === false,
        ),
      ).toBe(true),
    );
  });

  it("disables the toggles and hides subscribers on the Free plan", async () => {
    const { client } = setup({ owner: true, plan: "free" });
    const { container, findByTestId } = wrap(client, () => (
      <SiteAdmin.Root>
        <KnitOwnerSettings />
      </SiteAdmin.Root>
    ));
    await findByTestId("knit-upgrade-notice");
    const boxes = container.querySelectorAll<HTMLInputElement>(".knit-owner-sub-toggles input");
    expect(Array.from(boxes).every((b) => b.disabled)).toBe(true);
    expect(container.querySelector(".knit-owner-subscribers")).toBeNull();
  });
});
