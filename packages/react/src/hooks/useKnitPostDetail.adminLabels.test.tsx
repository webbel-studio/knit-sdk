import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
// @vitest-environment happy-dom
import { type KnitActivePost, KnitClient } from "@webbel/knit-core";
import { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider, useKnitAuth } from "../context/KnitProvider";
import { useKnitPostDetail } from "./useKnitPostDetail";

afterEach(cleanup);

const PUBLIC_POST = {
  id: "pst_1",
  siteId: "s",
  space: "default",
  typeKey: "post",
  fields: {},
  parentId: null,
  rootId: null,
  authorId: "u1",
  author: {
    id: "u1",
    name: "Owner",
    handle: null,
    image: null,
    bio: "",
    websiteUrl: null,
    isDeleted: false,
  },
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
  readableBy: "public",
} as KnitActivePost;

function setup(
  initial: KnitActivePost,
  options: { strict?: boolean; startAsReader?: boolean } = {},
) {
  let signedIn = true;
  let canManage = !options.startAsReader;
  const calls: string[] = [];
  const json = (body: unknown) =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (input) => {
    const url = new URL(String(input), "http://x");
    const path = url.pathname.replace("/api/knit", "");
    calls.push(path);
    if (path === "/v1/site") {
      return json({
        site: { id: "s", name: "S", iconUrl: null },
        session: signedIn
          ? {
              user: { id: "admin", name: "Admin", role: "owner", canManageSite: canManage },
              role: "owner",
            }
          : { user: null, role: "guest" },
      });
    }
    if (path === "/auth/logout") {
      signedIn = false;
      return json({ ok: true });
    }
    if (path === "/v1/posts/hello") {
      return json({ post: { ...PUBLIC_POST, adminLabels: ["open"] } });
    }
    return json({ ok: true });
  });
  const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
  function Detail() {
    const { post } = useKnitPostDetail({ initialPost: initial });
    const { logout, refresh } = useKnitAuth();
    return (
      <div>
        <p data-testid="labels">
          {post.adminLabels ? post.adminLabels.join(",") || "empty" : "none"}
        </p>
        <button type="button" onClick={() => void logout()}>
          logout
        </button>
        <button
          type="button"
          onClick={() => {
            signedIn = true;
            void refresh();
          }}
        >
          relogin
        </button>
        <button
          type="button"
          onClick={() => {
            canManage = false;
            void refresh();
          }}
        >
          demote
        </button>
        <button
          type="button"
          onClick={() => {
            canManage = true;
            void refresh();
          }}
        >
          promote
        </button>
      </div>
    );
  }
  const tree = (
    <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
      <Detail />
    </KnitProvider>
  );
  render(options.strict ? <StrictMode>{tree}</StrictMode> : tree);
  return calls;
}

describe("useKnitPostDetail and admin labels", () => {
  it("refetches a post that was fetched signed out when an admin opens it, so existing labels are visible", async () => {
    const calls = setup(PUBLIC_POST);
    await waitFor(() => expect(screen.getByTestId("labels").textContent).toBe("open"));
    expect(calls).toContain("/v1/posts/hello");
  });

  it("drops the labels from the screen when the admin signs out (also for public posts)", async () => {
    setup({ ...PUBLIC_POST, adminLabels: ["open"] });
    await waitFor(() => expect(screen.getByTestId("labels").textContent).toBe("open"));
    fireEvent.click(screen.getByRole("button", { name: "logout" }));
    await waitFor(() => expect(screen.getByTestId("labels").textContent).toBe("none"));
  });

  it("still refetches under StrictMode (the first effect run is canceled and must not use up the one-time refetch)", async () => {
    setup(PUBLIC_POST, { strict: true });
    await waitFor(() => expect(screen.getByTestId("labels").textContent).toBe("open"));
  });

  it("refetches again when the same admin signs out and back in", async () => {
    const calls = setup(PUBLIC_POST);
    await waitFor(() => expect(screen.getByTestId("labels").textContent).toBe("open"));
    fireEvent.click(screen.getByRole("button", { name: "logout" }));
    await waitFor(() => expect(screen.getByTestId("labels").textContent).toBe("none"));
    fireEvent.click(screen.getByRole("button", { name: "relogin" }));
    await waitFor(() => expect(screen.getByTestId("labels").textContent).toBe("open"));
    expect(calls.filter((c) => c === "/v1/posts/hello").length).toBeGreaterThanOrEqual(2);
  });

  it("drops the labels when the same user loses the management permission (demotion or removal)", async () => {
    setup(PUBLIC_POST);
    await waitFor(() => expect(screen.getByTestId("labels").textContent).toBe("open"));
    fireEvent.click(screen.getByRole("button", { name: "demote" }));
    await waitFor(() => expect(screen.getByTestId("labels").textContent).toBe("none"));
  });

  it("fetches the labels when the same user is promoted to a site admin", async () => {
    const calls = setup(PUBLIC_POST, { startAsReader: true });
    await new Promise((r) => setTimeout(r, 80));
    expect(screen.getByTestId("labels").textContent).toBe("none");
    expect(calls).not.toContain("/v1/posts/hello");
    fireEvent.click(screen.getByRole("button", { name: "promote" }));
    await waitFor(() => expect(screen.getByTestId("labels").textContent).toBe("open"));
  });
});
