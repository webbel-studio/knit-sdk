import { act, cleanup, render, waitFor } from "@testing-library/react";
// @vitest-environment happy-dom
import { KnitClient, type KnitSessionUser } from "@webbel/knit-core";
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
  let setUser: (u: KnitSessionUser | null) => void = () => {};
  function Probe({ tag }: { tag: string }) {
    useOnSessionChange(() => onChange(tag));
    setUser = useKnitAuth().setSessionUser;
    return null;
  }
  const view = (tag: string) => (
    <KnitProvider publishableKey="pk" apiUrl="https://api.example.com" client={client}>
      <Probe tag={tag} />
    </KnitProvider>
  );
  const utils = render(view("a"));
  // Wait for the initial session bootstrap (/v1/site) to settle before interacting
  const settled = () => act(async () => void (await new Promise((r) => setTimeout(r, 30))));
  return {
    settled,
    onChange,
    utils,
    view,
    setUser: (u: KnitSessionUser | null) => act(() => setUser(u)),
  };
}

describe("useOnSessionChange", () => {
  it("fires once on login, logout, user switch and block, and not on mount or unrelated rerenders", async () => {
    const { onChange, utils, view, setUser, settled } = setup(null);
    await settled();
    // Do not fire right after mount (before session settles) or on unrelated re-renders
    utils.rerender(view("a"));
    expect(onChange).not.toHaveBeenCalled();

    await setUser(user("u1"));
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1)); // login
    await setUser(user("u1"));
    expect(onChange).toHaveBeenCalledTimes(1); // do not fire on an update for the same user
    await setUser(user("u2"));
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(2)); // user switch
    await setUser(user("u2", true));
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(3)); // blocked
    await setUser(null);
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(4)); // logout
  });

  it("calls the latest callback without rerunning when only the callback changes", async () => {
    const { onChange, utils, view, setUser, settled } = setup(null);
    await settled();
    utils.rerender(view("b"));
    expect(onChange).not.toHaveBeenCalled();
    await setUser(user("u1"));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith("b"));
  });

  it("fires when the same user is promoted or demoted (the site management permission changes)", async () => {
    const { onChange, setUser, settled } = setup(null);
    await settled();
    await setUser(user("u1"));
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    await setUser(user("u1", false, true)); // promoted
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(2));
    await setUser(user("u1", false, false)); // demoted / removed
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(3));
  });
});
