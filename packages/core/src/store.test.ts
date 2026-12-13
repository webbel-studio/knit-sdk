import { describe, expect, it, vi } from "vitest";
import { KnitStore } from "./store";

describe("KnitStore", () => {
  it("selects Direct mode when bffBasePath is omitted and BFF mode when provided", () => {
    const directStore = new KnitStore({
      publishableKey: "pk_dev_123",
      apiUrl: "https://api.knit.example",
      tokenStorage: null,
    });
    expect(directStore.client.mode).toBe("direct");
    expect(directStore.authBaseUrl).toBe("https://api.knit.example");

    const bffStore = new KnitStore({
      publishableKey: "pk_dev_123",
      apiUrl: "https://api.knit.example",
      bffBasePath: "/api/knit",
    });
    expect(bffStore.client.mode).toBe("bff");
  });

  it("resets store session state to guest when client receives X-Knit-Session-Expired", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ items: [], total: 0, page: 1, pageSize: 10, hasMore: false }), {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "X-Knit-Session-Expired": "1",
        },
      }),
    );

    const store = new KnitStore({
      publishableKey: "pk_dev_123",
      apiUrl: "https://api.knit.example",
      tokenStorage: null,
      initialData: {
        site: { id: "site_example", name: "Example", iconUrl: null },
        session: {
          role: "owner",
          user: {
            id: "u1",
            name: "Owner",
            email: "owner@example.com",
            handle: "owner",
            image: null,
            bio: "",
            websiteUrl: null,
            isDeleted: false,
            role: "owner",
            canManageSite: true,
            capabilities: [
              "content",
              "content-others",
              "moderate",
              "audience",
              "space-settings",
              "schema",
              "site-security",
            ],
            isBlocked: false,
            termsAcceptedAt: null,
          },
        },
      },
    });

    // Verify the equivalent onSessionExpired behavior directly instead of swapping the internal client's fetchImpl
    const originalFetch = globalThis.fetch;
    globalThis.fetch = mockFetch;
    try {
      expect(store.getState().role).toBe("owner");
      await store.client.listPosts({ space: "default" });
      expect(store.getState().user).toBeNull();
      expect(store.getState().role).toBe("guest");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
