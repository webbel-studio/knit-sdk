import { cleanup, render } from "@solidjs/testing-library";
import {
  KnitClient,
  KnitError,
  type KnitSessionUser,
  type KnitSiteBootstrapResponse,
  KnitStore,
} from "@webbel/knit-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import {
  type UseKnitInquiryOptions,
  type UseKnitInquiryResult,
  formatInquiryReceipt,
  useKnitInquiry,
} from "./useKnitInquiry";

function makeUser(overrides: Partial<KnitSessionUser> = {}): KnitSessionUser {
  return {
    id: "usr_alice",
    name: "alice",
    email: "alice@example.com",
    handle: null,
    image: null,
    bio: "",
    websiteUrl: null,
    isDeleted: false,
    role: "member",
    canManageSite: false,
    capabilities: [],
    isBlocked: false,
    isAudience: false,
    termsAcceptedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeBootstrap(user: KnitSessionUser | null = null): KnitSiteBootstrapResponse {
  return {
    site: {
      id: "site_test",
      name: "Test Site",
      iconUrl: null,
      branding: { required: false },
      notifications: { inApp: true },
      spaces: { nonPublic: true },
      approvalReplyPolicy: true,
    },
    session: {
      user,
      role: user?.role ?? "guest",
    },
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function makePostResponse(id = "pst_ab12cd34ef56") {
  return jsonResponse(
    {
      post: {
        id,
        slug: id,
        space: "contact",
        title: "Hello",
        body: "World",
        status: "published",
      },
    },
    201,
  );
}

function mountInquiry(
  client: KnitClient,
  initialData: KnitSiteBootstrapResponse,
  options: UseKnitInquiryOptions,
  locale?: string,
) {
  let hook!: UseKnitInquiryResult;
  function Probe() {
    hook = useKnitInquiry(options);
    return null;
  }
  render(() => (
    <KnitProvider
      publishableKey="pk_test"
      apiUrl="https://api.example.com"
      tokenStorage={null}
      client={client}
      initialData={initialData}
      locale={locale}
    >
      <Probe />
    </KnitProvider>
  ));
  return hook;
}

describe("formatInquiryReceipt", () => {
  it("strips pst_ prefix and returns # + 8 uppercase chars", () => {
    expect(formatInquiryReceipt("pst_ab12cd34ef56")).toBe("#AB12CD34");
    expect(formatInquiryReceipt("custom9999")).toBe("#CUSTOM99");
  });
});

describe("useKnitInquiry (Solid)", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(cleanup);

  it("authenticates guest with loginHint + email_otp and submits post, clearing draft", async () => {
    const postCalls: unknown[] = [];
    const client = new KnitClient({
      publishableKey: "pk_test",
      apiUrl: "https://api.example.com",
      tokenStorage: null,
      fetchImpl: async (input, init) => {
        const url = String(input);
        if (url.endsWith("/v1/posts") && init?.method === "POST") {
          postCalls.push(JSON.parse(String(init.body)));
          return makePostResponse();
        }
        return jsonResponse({ ok: true });
      },
    });
    const authedUser = makeUser({ name: "alice", email: "alice@example.com" });
    const loginSpy = vi
      .spyOn(KnitStore.prototype, "loginWithPopup")
      .mockImplementation(async function (this: KnitStore) {
        this.setSessionUser(authedUser);
        return authedUser;
      });

    const inquiry = mountInquiry(
      client,
      makeBootstrap(null),
      { space: "contact", threadUrlTemplate: "/en/contact/{id}" },
      "ja",
    );

    expect(inquiry.mode).toBe("guest");
    inquiry.setDraft({
      name: "Alice",
      email: "alice@example.com",
      title: "Subject",
      body: "Hello world",
    });

    await inquiry.submit();

    expect(loginSpy).toHaveBeenCalledWith({
      loginHint: "alice@example.com",
      authMethod: "email_otp",
      locale: "ja",
    });
    expect(postCalls).toHaveLength(1);
    expect(postCalls[0]).toMatchObject({
      space: "contact",
      title: "Subject",
      body: "Hello world",
      status: "published",
    });
    expect(inquiry.step).toBe("done");
    expect(inquiry.result).toEqual({
      postId: "pst_ab12cd34ef56",
      receipt: "#AB12CD34",
      threadUrl: `${window.location.origin}/en/contact/pst_ab12cd34ef56`,
      email: "alice@example.com",
    });
    expect(inquiry.draft).toEqual({ name: "", email: "", title: "", body: "" });
    expect(window.sessionStorage.getItem("knit:inquiry:v1:pk_test:contact:draft")).toBeNull();
  });

  it("keeps draft when login popup is cancelled", async () => {
    const postCalls: unknown[] = [];
    const client = new KnitClient({
      publishableKey: "pk_test",
      apiUrl: "https://api.example.com",
      tokenStorage: null,
      fetchImpl: async (input, init) => {
        if (String(input).endsWith("/v1/posts") && init?.method === "POST") {
          postCalls.push(init.body);
        }
        return jsonResponse({ ok: true });
      },
    });
    vi.spyOn(KnitStore.prototype, "loginWithPopup").mockRejectedValueOnce(
      new KnitError("LOGIN_CANCELLED", "Login was cancelled."),
    );

    const inquiry = mountInquiry(client, makeBootstrap(null), { space: "contact" });
    inquiry.setDraft({
      name: "Alice",
      email: "alice@example.com",
      title: "Subject",
      body: "Keep this",
    });

    await inquiry.submit();

    expect(postCalls).toHaveLength(0);
    expect(inquiry.error?.code).toBe("LOGIN_CANCELLED");
    expect(inquiry.step).toBe("form");
    expect(inquiry.draft.body).toBe("Keep this");
    expect(inquiry.busy).toBe(false);
  });

  it("submits directly when already signed in and supports startAnother", async () => {
    const postCalls: unknown[] = [];
    const client = new KnitClient({
      publishableKey: "pk_test",
      apiUrl: "https://api.example.com",
      tokenStorage: null,
      fetchImpl: async (input, init) => {
        if (String(input).endsWith("/v1/posts") && init?.method === "POST") {
          postCalls.push(JSON.parse(String(init.body)));
          return makePostResponse("pst_9988776655");
        }
        return jsonResponse({ ok: true });
      },
    });

    const user = makeUser({ name: "Bob", email: "bob@example.com" });
    const inquiry = mountInquiry(client, makeBootstrap(user), { space: "contact" });
    expect(inquiry.mode).toBe("signedIn");

    inquiry.setDraft({ body: "Signed in question" });
    await inquiry.submit();

    expect(postCalls).toHaveLength(1);
    expect(inquiry.step).toBe("done");
    expect(inquiry.result?.receipt).toBe("#99887766");

    inquiry.startAnother();
    expect(inquiry.step).toBe("form");
    expect(inquiry.result).toBeNull();
    expect(inquiry.draft).toEqual({ name: "", email: "", title: "", body: "" });
  });

  it("guards against double submission", async () => {
    let resolvePost!: (res: Response) => void;
    let calls = 0;
    const client = new KnitClient({
      publishableKey: "pk_test",
      apiUrl: "https://api.example.com",
      tokenStorage: null,
      fetchImpl: async (input, init) => {
        if (String(input).endsWith("/v1/posts") && init?.method === "POST") {
          calls += 1;
          return new Promise<Response>((resolve) => {
            resolvePost = resolve;
          });
        }
        return jsonResponse({ ok: true });
      },
    });
    const inquiry = mountInquiry(client, makeBootstrap(makeUser()), { space: "contact" });
    inquiry.setDraft({ body: "Once" });

    const p1 = inquiry.submit();
    const p2 = inquiry.submit();
    expect(calls).toBe(1);
    resolvePost(makePostResponse());
    await Promise.all([p1, p2]);
    expect(calls).toBe(1);
    expect(inquiry.step).toBe("done");
  });

  it("updates default email-derived display name when applyNameToProfile is true", async () => {
    const profilePatches: unknown[] = [];
    const client = new KnitClient({
      publishableKey: "pk_test",
      apiUrl: "https://api.example.com",
      tokenStorage: null,
      fetchImpl: async (input, init) => {
        const url = String(input);
        if (url.endsWith("/v1/me/profile") && init?.method === "PATCH") {
          const body = JSON.parse(String(init.body));
          profilePatches.push(body);
          return jsonResponse({ user: makeUser({ name: body.name, email: "alice@example.com" }) });
        }
        if (url.endsWith("/v1/posts") && init?.method === "POST") {
          return makePostResponse();
        }
        return jsonResponse({ ok: true });
      },
    });
    const authedUser = makeUser({ name: "alice", email: "alice@example.com" });
    vi.spyOn(KnitStore.prototype, "loginWithPopup").mockImplementation(async function (
      this: KnitStore,
    ) {
      this.setSessionUser(authedUser);
      return authedUser;
    });

    const inquiry = mountInquiry(client, makeBootstrap(null), {
      space: "contact",
      applyNameToProfile: true,
    });
    inquiry.setDraft({ name: "Alice Yamada", email: "alice@example.com", body: "Hi" });
    await inquiry.submit();

    expect(profilePatches).toEqual([{ name: "Alice Yamada" }]);
    expect(inquiry.step).toBe("done");
  });
});
