// @vitest-environment happy-dom
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { KnitClient } from "@webbel/knit-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import { SubscriptionButton } from "./SubscriptionButton";

// The chunk of the dialog content is slow and then gone (a deploy, a dropped connection).
const chunk = vi.hoisted(() => {
  let fail: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    fail = resolve;
  });
  return { gate, fail: () => fail() };
});
vi.mock("./SubscriptionDialog", async () => {
  await chunk.gate;
  throw new Error("Failed to fetch dynamically imported module");
});

afterEach(cleanup);

const client = new KnitClient({
  apiUrl: "https://api.example.test",
  publishableKey: "pk_test",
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
      { headers: { "Content-Type": "application/json" } },
    )) as typeof fetch,
});

describe("SubscriptionButton when the dialog content cannot be loaded", () => {
  it("answers the click at once, then explains the failure without breaking the host app", async () => {
    // React reports errors caught by a boundary
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const view = render(
      <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.test" client={client}>
        <p>host content</p>
        <SubscriptionButton targetType="site" targetId="site_1" />
      </KnitProvider>,
    );
    fireEvent.click(
      await waitFor(() => view.getByRole("button", { name: "Get update notifications" })),
    );
    expect(view.getByRole("dialog", { name: "Get update notifications" })).toBeTruthy();
    expect(view.getByText("Loading...")).toBeTruthy();

    chunk.fail();
    await waitFor(() =>
      expect(view.getByRole("alert").textContent).toBe(
        "This couldn't be loaded. Reload the page and try again.",
      ),
    );
    expect(view.getByRole("button", { name: "Reload page" })).toBeTruthy();
    expect(view.getByText("host content")).toBeTruthy();
    fireEvent.click(view.getByRole("button", { name: "Close subscription dialog" }));
    expect(view.queryByRole("dialog")).toBeNull();
    consoleError.mockRestore();
  });
});
