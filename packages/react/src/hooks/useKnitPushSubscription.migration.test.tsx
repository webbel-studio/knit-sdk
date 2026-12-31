// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { KnitClient } from "@webbel/knit-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KnitProvider } from "../context/KnitProvider";
import { useKnitPushSubscription } from "./useKnitPushSubscription";

const ENDPOINT = "https://push.example.test/device-1";
const legacyKey = () => `knit_push_reg:site_1:user_1:${window.location.origin}`;
const currentKey = () => `knit_push_reg:${window.location.origin}`;
const getSubscription = vi.fn(async () => ({ endpoint: ENDPOINT }));

beforeEach(() => {
  const registration = {
    active: { scriptURL: new URL("/knit-sw.js", window.location.origin).href },
    pushManager: { getSubscription },
  };
  vi.stubGlobal("PushManager", class {});
  vi.stubGlobal("Notification", { permission: "granted" });
  Object.defineProperty(window.navigator, "serviceWorker", {
    configurable: true,
    value: {
      getRegistrations: async () => [registration],
      getRegistration: async () => registration,
    },
  });
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  getSubscription.mockClear();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(window.navigator, "serviceWorker");
});

async function renderStatus() {
  const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async () =>
    Response.json({
      site: { id: "site_1", name: "S", iconUrl: null },
      session: {
        user: { id: "user_1", name: "U", role: "member", canManageSite: false },
        role: "member",
      },
    }),
  );
  const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
  function Status() {
    const push = useKnitPushSubscription();
    // Checked before the site is loaded too, so wait for the site as well
    return (
      <output data-testid="status">
        {push.isChecked ? String(push.isSubscribed) : "checking"}
      </output>
    );
  }
  render(
    <KnitProvider
      publishableKey="pk"
      apiUrl="https://api.example.test"
      client={client}
      serviceWorkerPath="/knit-sw.js"
    >
      <Status />
    </KnitProvider>,
  );
  await waitFor(() => expect(fetchImpl).toHaveBeenCalled());
}

describe("useKnitPushSubscription with a record of the earlier format", () => {
  it("moves it to the current format when the endpoint matches", async () => {
    window.localStorage.setItem(legacyKey(), ENDPOINT);
    await renderStatus();
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("true"));
    expect(window.localStorage.getItem(currentKey())).toBe(
      JSON.stringify(["site_1", "user_1", ENDPOINT]),
    );
    expect(window.localStorage.getItem(legacyKey())).toBeNull();
  });

  it("leaves it alone when the endpoint differs", async () => {
    window.localStorage.setItem(legacyKey(), "https://push.example.test/old-device");
    const getItem = vi.spyOn(window.localStorage, "getItem");
    await renderStatus();
    await waitFor(() => expect(getItem).toHaveBeenCalledWith(legacyKey()));
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("false"));
    expect(window.localStorage.getItem(currentKey())).toBeNull();
    expect(window.localStorage.getItem(legacyKey())).toBe("https://push.example.test/old-device");
    getItem.mockRestore();
  });

  it("does not replace a record of the current format", async () => {
    const newer = JSON.stringify(["site_1", "user_2", ENDPOINT]);
    window.localStorage.setItem(currentKey(), newer);
    window.localStorage.setItem(legacyKey(), ENDPOINT);
    const getItem = vi.spyOn(window.localStorage, "getItem");
    await renderStatus();
    await waitFor(() => expect(getItem).toHaveBeenCalledWith(currentKey()));
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("false"));
    expect(window.localStorage.getItem(currentKey())).toBe(newer);
    getItem.mockRestore();
  });

  it("moves nothing when two accounts have a record of the endpoint", async () => {
    const otherKey = `knit_push_reg:site_1:user_2:${window.location.origin}`;
    window.localStorage.setItem(legacyKey(), ENDPOINT);
    window.localStorage.setItem(otherKey, ENDPOINT);
    const getItem = vi.spyOn(window.localStorage, "getItem");
    await renderStatus();
    await waitFor(() => expect(getItem).toHaveBeenCalledWith(otherKey));
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("false"));
    expect(window.localStorage.getItem(currentKey())).toBeNull();
    expect(window.localStorage.getItem(legacyKey())).toBe(ENDPOINT);
    expect(window.localStorage.getItem(otherKey)).toBe(ENDPOINT);
    getItem.mockRestore();
  });

  it("keeps the record while the permission is not granted", async () => {
    vi.stubGlobal("Notification", { permission: "default" });
    window.localStorage.setItem(legacyKey(), ENDPOINT);
    await renderStatus();
    // Asked for only once the user is known, which is when the record would be moved
    await waitFor(() => expect(getSubscription).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("false"));
    expect(window.localStorage.getItem(currentKey())).toBeNull();
    expect(window.localStorage.getItem(legacyKey())).toBe(ENDPOINT);
  });
});
