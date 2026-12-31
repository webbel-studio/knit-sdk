// @vitest-environment happy-dom
import { act, renderHook } from "@testing-library/react";
import {
  KnitClient,
  KnitError,
  type KnitSessionUser,
  type KnitSiteBootstrapResponse,
  KnitStore,
} from "@webbel/knit-core";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { KnitProvider, useKnitSession } from "../context/KnitProvider";
import { formatInquiryReceipt, useKnitInquiry } from "./useKnitInquiry";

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

function createWrapper(
  client: KnitClient,
  initialData: KnitSiteBootstrapResponse,
  locale?: string,
) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <KnitProvider
        publishableKey="pk_test"
        apiUrl="https://api.example.com"
        tokenStorage={null}
        client={client}
        initialData={initialData}
        locale={locale}
      >
        {children}
      </KnitProvider>
    );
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

describe("formatInquiryReceipt", () => {
  it("strips pst_ prefix and returns # + 8 uppercase chars", () => {
    expect(formatInquiryReceipt("pst_ab12cd34ef56")).toBe("#AB12CD34");
    expect(formatInquiryReceipt("custom9999")).toBe("#CUSTOM99");
  });
});

describe("useKnitInquiry", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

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

    const { result } = renderHook(
      () => useKnitInquiry({ space: "contact", threadUrlTemplate: "/en/contact/{id}" }),
      { wrapper: createWrapper(client, makeBootstrap(null), "ja") },
    );

    expect(result.current.mode).toBe("guest");

    act(() => {
      result.current.setDraft({
        name: "Alice",
        email: "alice@example.com",
        title: "Subject",
        body: "Hello world",
      });
    });

    await act(async () => {
      await result.current.submit();
    });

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
    expect(result.current.step).toBe("done");
    expect(result.current.result).toEqual({
      postId: "pst_ab12cd34ef56",
      receipt: "#AB12CD34",
      threadUrl: `${window.location.origin}/en/contact/pst_ab12cd34ef56`,
      email: "alice@example.com",
    });
    expect(result.current.draft).toEqual({ name: "", email: "", title: "", body: "" });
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

    const { result } = renderHook(() => useKnitInquiry({ space: "contact" }), {
      wrapper: createWrapper(client, makeBootstrap(null)),
    });

    act(() => {
      result.current.setDraft({
        name: "Alice",
        email: "alice@example.com",
        title: "Keep me",
        body: "Important text",
      });
    });

    await act(async () => {
      await result.current.submit();
    });

    expect(result.current.step).toBe("form");
    expect(result.current.error).toEqual({ code: "LOGIN_CANCELLED" });
    expect(result.current.draft.body).toBe("Important text");
    expect(postCalls).toHaveLength(0);
    expect(window.sessionStorage.getItem("knit:inquiry:v1:pk_test:contact:draft")).not.toBeNull();
  });

  it("keeps draft and stays signed in when post creation fails after auth, allowing retry", async () => {
    let postAttempts = 0;
    const client = new KnitClient({
      publishableKey: "pk_test",
      apiUrl: "https://api.example.com",
      tokenStorage: null,
      fetchImpl: async (input, init) => {
        if (String(input).endsWith("/v1/posts") && init?.method === "POST") {
          postAttempts += 1;
          if (postAttempts === 1) {
            return jsonResponse({ code: "PLAN_LIMIT_SPACES", message: "Locked" }, 403);
          }
          return makePostResponse("pst_retry123456");
        }
        return jsonResponse({ ok: true });
      },
    });
    const authedUser = makeUser();
    const loginSpy = vi
      .spyOn(KnitStore.prototype, "loginWithPopup")
      .mockImplementation(async function (this: KnitStore) {
        this.setSessionUser(authedUser);
        return authedUser;
      });

    const { result } = renderHook(() => useKnitInquiry({ space: "contact" }), {
      wrapper: createWrapper(client, makeBootstrap(null)),
    });

    act(() => {
      result.current.setDraft({
        name: "Alice",
        email: "alice@example.com",
        title: "",
        body: "Retry me",
      });
    });

    await act(async () => {
      await result.current.submit();
    });

    expect(loginSpy).toHaveBeenCalledTimes(1);
    expect(result.current.step).toBe("form");
    expect(result.current.error).toEqual({ code: "PLAN_LIMIT_SPACES", status: 403 });
    expect(result.current.draft.body).toBe("Retry me");

    // Retry while signed in should not open popup again
    await act(async () => {
      await result.current.submit();
    });

    expect(loginSpy).toHaveBeenCalledTimes(1);
    expect(result.current.step).toBe("done");
    expect(result.current.result?.receipt).toBe("#RETRY123");
  });

  it("applies name to profile only when applyNameToProfile is true and account has default name", async () => {
    const profileCalls: unknown[] = [];
    const postCalls: unknown[] = [];
    const client = new KnitClient({
      publishableKey: "pk_test",
      apiUrl: "https://api.example.com",
      tokenStorage: null,
      fetchImpl: async (input, init) => {
        const url = String(input);
        if (url.endsWith("/v1/me/profile") && init?.method === "PATCH") {
          profileCalls.push(JSON.parse(String(init.body)));
          return jsonResponse({ user: makeUser({ name: "Alice Display" }) });
        }
        if (url.endsWith("/v1/posts") && init?.method === "POST") {
          postCalls.push(JSON.parse(String(init.body)));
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

    const { result } = renderHook(
      () => ({
        inquiry: useKnitInquiry({ space: "contact", applyNameToProfile: true }),
        session: useKnitSession(),
      }),
      { wrapper: createWrapper(client, makeBootstrap(null)) },
    );

    act(() => {
      result.current.inquiry.setDraft({
        name: "Alice Display",
        email: "alice@example.com",
        title: "",
        body: "Hello",
      });
    });

    await act(async () => {
      await result.current.inquiry.submit();
    });

    expect(profileCalls).toEqual([{ name: "Alice Display" }]);
    expect(postCalls).toHaveLength(1);
    expect(result.current.session.user?.name).toBe("Alice Display");
  });

  it("does not overwrite a customized display name even when applyNameToProfile is true", async () => {
    const profileCalls: unknown[] = [];
    const postCalls: unknown[] = [];
    const client = new KnitClient({
      publishableKey: "pk_test",
      apiUrl: "https://api.example.com",
      tokenStorage: null,
      fetchImpl: async (input, init) => {
        const url = String(input);
        if (url.endsWith("/v1/me/profile") && init?.method === "PATCH") {
          profileCalls.push(JSON.parse(String(init.body)));
          return jsonResponse({ user: makeUser() });
        }
        if (url.endsWith("/v1/posts") && init?.method === "POST") {
          postCalls.push(JSON.parse(String(init.body)));
          return makePostResponse();
        }
        return jsonResponse({ ok: true });
      },
    });
    const authedUser = makeUser({ name: "Existing Custom Name", email: "alice@example.com" });
    vi.spyOn(KnitStore.prototype, "loginWithPopup").mockImplementation(async function (
      this: KnitStore,
    ) {
      this.setSessionUser(authedUser);
      return authedUser;
    });

    const { result } = renderHook(
      () => useKnitInquiry({ space: "contact", applyNameToProfile: true }),
      { wrapper: createWrapper(client, makeBootstrap(null)) },
    );

    act(() => {
      result.current.setDraft({
        name: "Different Form Name",
        email: "alice@example.com",
        title: "",
        body: "Hello",
      });
    });

    await act(async () => {
      await result.current.submit();
    });

    expect(profileCalls).toHaveLength(0);
    expect(postCalls).toHaveLength(1);
  });

  it("submits directly without popup when already signed in", async () => {
    const signedInUser = makeUser({ name: "Alice", email: "alice@example.com" });
    const postCalls: unknown[] = [];
    const client = new KnitClient({
      publishableKey: "pk_test",
      apiUrl: "https://api.example.com",
      tokenStorage: null,
      fetchImpl: async (input, init) => {
        if (String(input).endsWith("/v1/posts") && init?.method === "POST") {
          postCalls.push(JSON.parse(String(init.body)));
          return makePostResponse();
        }
        return jsonResponse({ ok: true });
      },
    });
    const loginSpy = vi.spyOn(KnitStore.prototype, "loginWithPopup");

    const { result } = renderHook(() => useKnitInquiry({ space: "contact" }), {
      wrapper: createWrapper(client, makeBootstrap(signedInUser)),
    });

    expect(result.current.mode).toBe("signedIn");
    act(() => {
      result.current.setDraft({ body: "Signed in inquiry" });
    });

    await act(async () => {
      await result.current.submit();
    });

    expect(loginSpy).not.toHaveBeenCalled();
    expect(postCalls).toHaveLength(1);
    expect(result.current.step).toBe("done");
    expect(result.current.result?.email).toBe("alice@example.com");
  });

  it("ignores concurrent submit calls while a submission is in flight", async () => {
    let resolvePost!: (res: Response) => void;
    let postCalls = 0;
    const client = new KnitClient({
      publishableKey: "pk_test",
      apiUrl: "https://api.example.com",
      tokenStorage: null,
      fetchImpl: async (input, init) => {
        if (String(input).endsWith("/v1/posts") && init?.method === "POST") {
          postCalls += 1;
          return new Promise<Response>((resolve) => {
            resolvePost = resolve;
          });
        }
        return jsonResponse({ ok: true });
      },
    });
    const signedInUser = makeUser({ name: "Alice", email: "alice@example.com" });
    const { result } = renderHook(() => useKnitInquiry({ space: "contact" }), {
      wrapper: createWrapper(client, makeBootstrap(signedInUser)),
    });

    act(() => {
      result.current.setDraft({ body: "Double submit test" });
    });

    let firstPromise!: Promise<void>;
    let secondPromise!: Promise<void>;
    act(() => {
      firstPromise = result.current.submit();
      secondPromise = result.current.submit();
    });

    expect(postCalls).toBe(1);
    await act(async () => {
      resolvePost(makePostResponse("pst_once123456"));
      await Promise.all([firstPromise, secondPromise]);
    });

    expect(postCalls).toBe(1);
    expect(result.current.step).toBe("done");
    expect(result.current.busy).toBe(false);
  });

  it("rejects invalid email format before opening login popup", async () => {
    const client = new KnitClient({
      publishableKey: "pk_test",
      apiUrl: "https://api.example.com",
      tokenStorage: null,
      fetchImpl: async () => jsonResponse({ ok: true }),
    });
    const loginSpy = vi.spyOn(KnitStore.prototype, "loginWithPopup");

    const { result } = renderHook(() => useKnitInquiry({ space: "contact" }), {
      wrapper: createWrapper(client, makeBootstrap(null)),
    });

    act(() => {
      result.current.setDraft({
        name: "Alice",
        email: "not-an-email",
        body: "Hello",
      });
    });

    await act(async () => {
      await result.current.submit();
    });

    expect(loginSpy).not.toHaveBeenCalled();
    expect(result.current.error).toEqual({ code: "VALIDATION_ERROR" });
  });

  it("preserves status and retryAfterSeconds from KnitRequestError", async () => {
    const client = new KnitClient({
      publishableKey: "pk_test",
      apiUrl: "https://api.example.com",
      tokenStorage: null,
      fetchImpl: async (input, init) => {
        if (String(input).endsWith("/v1/posts") && init?.method === "POST") {
          return new Response(
            JSON.stringify({ code: "RATE_LIMIT_EXCEEDED", message: "Too many requests" }),
            {
              status: 429,
              headers: {
                "Content-Type": "application/json",
                "Retry-After": "42",
              },
            },
          );
        }
        return jsonResponse({ ok: true });
      },
    });
    const signedInUser = makeUser({ name: "Alice", email: "alice@example.com" });
    const { result } = renderHook(() => useKnitInquiry({ space: "contact" }), {
      wrapper: createWrapper(client, makeBootstrap(signedInUser)),
    });

    act(() => {
      result.current.setDraft({ body: "Rate limit test" });
    });

    await act(async () => {
      await result.current.submit();
    });

    expect(result.current.error).toEqual({
      code: "RATE_LIMIT_EXCEEDED",
      status: 429,
      retryAfterSeconds: 42,
    });
  });
});
