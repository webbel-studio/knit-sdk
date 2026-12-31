import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { KnitClient } from "@webbel/knit-core";
import { DEFAULT_KNIT_MESSAGES } from "@webbel/knit-ui-shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import { SubscriptionButton } from "./SubscriptionButton";

vi.mock("./SubscriptionDialog", () => {
  throw new Error("Failed to fetch dynamically imported module");
});

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("SubscriptionButton lazy chunk failure fallback (Solid)", () => {
  it("shows load-failed fallback and reload button inside the dialog without crashing the host", async () => {
    const client = new KnitClient({
      apiUrl: "https://api.example.test",
      publishableKey: "pk_test",
      tokenStorage: null,
      fetchImpl: (async (input: RequestInfo | URL) =>
        new Response(
          JSON.stringify(
            String(input).includes("/v1/site")
              ? {
                  site: {
                    id: "site_1",
                    name: "My Site",
                    plan: "personal",
                    subscriptions: { enabled: true, allowSite: true },
                  },
                  spaces: [],
                  postTypes: [],
                  session: { user: { id: "u1", name: "Reader", isBlocked: false }, role: "reader" },
                }
              : { items: [] },
          ),
          { status: 200, headers: { "Content-Type": "application/json" } },
        )) as typeof fetch,
    });

    render(() => (
      <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.test" client={client}>
        <p>host app content</p>
        <SubscriptionButton targetType="site" targetId="site_1" />
      </KnitProvider>
    ));

    const trigger = await waitFor(() =>
      screen.getByRole("button", { name: "Get update notifications" }),
    );
    fireEvent.click(trigger);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(DEFAULT_KNIT_MESSAGES.common.loadFailed);
    expect(screen.getByRole("button", { name: DEFAULT_KNIT_MESSAGES.common.reload })).toBeTruthy();
    expect(screen.getByText("host app content")).toBeTruthy();
  });
});
