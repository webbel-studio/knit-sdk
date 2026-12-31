import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
// @vitest-environment happy-dom
import { type KnitActivePost, KnitClient } from "@webbel/knit-core";
import { spaceTypes } from "@webbel/knit-ui-shared/testing";
import { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider, useKnitAuth, useKnitSpaces } from "../context/KnitProvider";
import { useKnitPostDetail } from "./useKnitPostDetail";

afterEach(cleanup);

const POST = {
  id: "pst_1",
  siteId: "s",
  space: "club",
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
  title: "Members news",
  slug: "news",
  body: "SECRET BODY",
  collection: "default",
  tags: [],
  attachments: [],
  status: "published",
  replyPolicy: "closed",
  isDeleted: false,
  deletedBy: null,
  publishedAt: "2026-12-01T00:00:00.000Z",
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
} as KnitActivePost;

/** History of rendered bodies (to verify it was briefly hidden without waiting for async completion) */
const bodyHistory: string[] = [];
let fetchSpy: ReturnType<typeof vi.fn<typeof fetch>>;
const fetchCalls = (path: string) =>
  fetchSpy.mock.calls.filter(([input]) => String(input).includes(path)).length;

function setup(readableBy: "members" | "public", options: { spacesFail?: boolean } = {}) {
  let signedIn = true;
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (input) => {
    const path = new URL(String(input), "http://x").pathname.replace("/api/knit", "");
    if (path === "/v1/site") {
      return json({
        site: { id: "s", name: "S", iconUrl: null },
        session: signedIn
          ? { user: { id: "member", name: "Member", role: "member" }, role: "member" }
          : { user: null, role: "guest" },
      });
    }
    if (path === "/v1/spaces") {
      if (options.spacesFail) return json({ code: "INTERNAL", message: "x" }, 500);
      return json({
        spaces: [
          {
            key: "club",
            name: "Club",
            ...spaceTypes(),
            readableBy,
            writableBy: "admins",
            defaultReplyPolicy: "closed",
            maxReplyDepth: 1,
          },
        ],
      });
    }
    if (path === "/auth/logout") {
      signedIn = false;
      return json({ ok: true });
    }
    if (path === "/v1/posts/pst_1") {
      // Just like real network traffic, the response arrives after re-render
      await new Promise((r) => setTimeout(r, 20));
      return signedIn || readableBy === "public"
        ? json({ post: POST })
        : json({ code: "SPACE_NOT_FOUND", message: "Space not found." }, 404);
    }
    return json({ ok: true });
  });
  fetchSpy = fetchImpl;
  const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
  bodyHistory.length = 0;
  function Detail() {
    const { post } = useKnitPostDetail({ initialPost: POST });
    const { logout } = useKnitAuth();
    const spaceReadableBy = useKnitSpaces().getSpace("club")?.readableBy;
    const shown = post.body || "empty";
    useEffect(() => {
      bodyHistory.push(shown);
    }, [shown]);
    return (
      <div>
        <p data-testid="body">{post.body || "empty"}</p>
        <p data-testid="space">{spaceReadableBy ?? "unknown"}</p>
        <p data-testid="title">{post.title ?? "no-title"}</p>
        <p data-testid="author">{post.author.name || "no-name"}</p>
        <button type="button" onClick={() => void logout()}>
          logout
        </button>
      </div>
    );
  }
  render(
    <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
      <Detail />
    </KnitProvider>,
  );
}

describe("useKnitPostDetail when the session changes", () => {
  it("does not leave a members-only post on screen after logout (the API answers 404)", async () => {
    setup("members");
    // Wait until space settings (readableBy) are loaded before logging out
    await waitFor(() => expect(screen.getByTestId("space").textContent).toBe("members"));
    expect(screen.getByTestId("body").textContent).toBe("SECRET BODY");
    fireEvent.click(screen.getByRole("button", { name: "logout" }));
    await waitFor(() => expect(screen.getByTestId("body").textContent).toBe("empty"));
    expect(screen.getByTestId("title").textContent).toBe("no-title");
    expect(screen.getByTestId("author").textContent).toBe("no-name");
    await new Promise((r) => setTimeout(r, 80));
    expect(screen.getByTestId("body").textContent).toBe("empty");
  });

  it("keeps a public post on screen after logout", async () => {
    setup("public");
    // Wait until space settings (readableBy) are loaded before logging out
    await waitFor(() => expect(screen.getByTestId("space").textContent).toBe("public"));
    fireEvent.click(screen.getByRole("button", { name: "logout" }));
    await new Promise((r) => setTimeout(r, 80));
    expect(screen.getByTestId("body").textContent).toBe("SECRET BODY");
  });

  it("fails safe when the spaces settings could not be loaded: hides a members-only post after logout", async () => {
    setup("members", { spacesFail: true });
    await new Promise((r) => setTimeout(r, 100));
    expect(screen.getByTestId("body").textContent).toBe("SECRET BODY");
    fireEvent.click(screen.getByRole("button", { name: "logout" }));
    await waitFor(() => expect(screen.getByTestId("body").textContent).toBe("empty"));
    await new Promise((r) => setTimeout(r, 80));
    expect(screen.getByTestId("body").textContent).toBe("empty");
  });

  it("with unknown settings, a public post is hidden briefly and comes back after the refetch", async () => {
    setup("public", { spacesFail: true });
    await new Promise((r) => setTimeout(r, 100));
    const callsBefore = fetchCalls("/v1/posts/pst_1");
    fireEvent.click(screen.getByRole("button", { name: "logout" }));
    // Verify via history that the body was briefly hidden and then restored by the refetch (checking only the current display would not prove it since the body is visible initially)
    await waitFor(() => expect(bodyHistory).toContain("empty"));
    await waitFor(() => expect(bodyHistory.at(-1)).toBe("SECRET BODY"));
    expect(fetchCalls("/v1/posts/pst_1")).toBeGreaterThan(callsBefore);
    // The refetch must look the post up by ID, not as a slug
    const refetchUrl = String(
      fetchSpy.mock.calls
        .filter(([input]) => String(input).includes("/v1/posts/pst_1"))
        .at(-1)?.[0],
    );
    expect(new URL(refetchUrl, "http://x").searchParams.get("by")).toBe("id");
  });
});
