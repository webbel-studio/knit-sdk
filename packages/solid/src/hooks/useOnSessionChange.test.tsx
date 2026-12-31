import { cleanup, render, waitFor } from "@solidjs/testing-library";
// @vitest-environment happy-dom
import { KnitClient, type KnitSessionUser } from "@webbel/knit-core";
import { createSignal } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitProvider, useKnitAuth } from "../context/KnitProvider";
import { useOnSessionChange } from "./useOnSessionChange";

afterEach(cleanup);

const user = (id: string, isBlocked = false, canManageSite = false) =>
  ({ id, name: id, role: "member", isBlocked, canManageSite }) as unknown as KnitSessionUser;

function setup(initial: KnitSessionUser | null) {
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
        session: initial ? { user: initial, role: "member" } : { user: null, role: "guest" },
      });
    }
    return json({ ok: true });
  });
  const client = new KnitClient({ bffBasePath: "/api/knit", fetchImpl });
  const onChange = vi.fn();
  const [tag, setTag] = createSignal("a");
  let setUser: (u: KnitSessionUser | null) => void = () => {};
  function Probe() {
    // The callback reads the signal when it runs, so it always sees the latest value
    useOnSessionChange(() => onChange(tag()));
    setUser = useKnitAuth().setSessionUser;
    return null;
  }
  render(() => (
    <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
      <Probe />
    </KnitProvider>
  ));
  // Wait for the initial session bootstrap (/v1/site) to settle before interacting
  const settled = () => new Promise<void>((r) => setTimeout(r, 30));
  return {
    settled,
    onChange,
    setTag,
    setUser: (u: KnitSessionUser | null) => setUser(u),
  };
}

describe("useOnSessionChange", () => {
  it("fires once on login, logout, user switch and block, and not on mount or unrelated updates", async () => {
    const { onChange, setTag, setUser, settled } = setup(null);
    await settled();
    // Do not fire right after mount (before session settles) or on unrelated updates
    setTag("a");
    expect(onChange).not.toHaveBeenCalled();

    setUser(user("u1"));
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1)); // login
    setUser(user("u1"));
    expect(onChange).toHaveBeenCalledTimes(1); // do not fire on an update for the same user
    setUser(user("u2"));
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(2)); // user switch
    setUser(user("u2", true));
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(3)); // blocked
    setUser(null);
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(4)); // logout
  });

  it("calls the latest callback without rerunning when only the callback's inputs change", async () => {
    const { onChange, setTag, setUser, settled } = setup(null);
    await settled();
    setTag("b");
    expect(onChange).not.toHaveBeenCalled();
    setUser(user("u1"));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith("b"));
  });

  it("fires when the same user is promoted or demoted (the site management permission changes)", async () => {
    const { onChange, setUser, settled } = setup(null);
    await settled();
    setUser(user("u1"));
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    setUser(user("u1", false, true)); // promoted
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(2));
    setUser(user("u1", false, false)); // demoted / removed
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(3));
  });
});
