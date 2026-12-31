import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { KnitClient } from "@webbel/knit-core";
import { KNIT_DEFAULT_STYLES } from "@webbel/knit-ui-shared";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { KnitProvider } from "../context/KnitProvider";
import { SubscriptionButton } from "../primitives/SubscriptionButton";

beforeAll(async () => {
  await import("../primitives/SubscriptionDialog");
});

afterEach(() => {
  cleanup();
});

/** Common host rules that target the same elements */
const HOST_CSS = `
  button { padding: 20px 40px; min-height: 30px; }
  input { width: 100%; padding: 12px; margin: 8px; }
  input[type="checkbox"] { appearance: auto; width: 13px; height: 13px; margin: 3px 3px 3px 4px; }
  dialog { padding: 40px; border: 5px solid red; }
  label { display: block; margin-bottom: 20px; }
`;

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

function renderButton(css: string, { root = true } = {}) {
  return render(
    <KnitProvider publishableKey="pk_test" apiUrl="https://api.example.test" client={client}>
      <style>{css}</style>
      {/* A transform turns this box into the containing block of position: fixed descendants */}
      <div
        className={root ? "knit-root" : undefined}
        style={{
          transform: "translateZ(0)",
          overflow: "hidden",
          width: 200,
          margin: 40,
          padding: 16,
        }}
      >
        <SubscriptionButton targetType="site" targetId="site_1" />
      </div>
      <button type="button">Behind the dialog</button>
    </KnitProvider>,
  );
}

async function openDialog() {
  const trigger = await waitFor(() =>
    screen.getByRole("button", { name: "Get update notifications" }),
  );
  await userEvent.click(trigger);
  const email = await waitFor(() => screen.getByRole("switch", { name: "Email" }));
  await waitFor(() => expect((email as HTMLInputElement).disabled).toBe(false));
  return { trigger, email: email as HTMLInputElement };
}

describe("Subscription dialog (real browser)", () => {
  it("keeps its shape under host styles and covers the page from inside a transformed box", async () => {
    await page.viewport(390, 700);
    renderButton(HOST_CSS + KNIT_DEFAULT_STYLES);
    const trigger = await waitFor(() =>
      screen.getByRole("button", { name: "Get update notifications" }),
    );
    // The padding of .knit-sub-trigger wins over .knit-btn-xs and the host
    expect(getComputedStyle(trigger).paddingLeft).toBe("5.6px");
    const box = trigger.getBoundingClientRect();
    expect(box.width).toBeLessThan(36);
    // ...while the tap target is 44px
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    for (const [dx, dy] of [
      [-21, 0],
      [21, 0],
      [0, -21],
      [0, 21],
    ] as const) {
      expect(document.elementFromPoint(x + dx, y + dy)).toBe(trigger);
    }

    const { email } = await openDialog();
    const toggle = email.getBoundingClientRect();
    expect([toggle.width, toggle.height]).toEqual([44, 24]);
    expect(getComputedStyle(email).appearance).toBe("none");
    const dialog = screen.getByRole("dialog").getBoundingClientRect();
    expect([dialog.left, dialog.top, dialog.width, dialog.height]).toEqual([0, 0, 390, 700]);
  });

  it("keeps the focus inside, and Escape returns it to the bell", async () => {
    renderButton(KNIT_DEFAULT_STYLES);
    const { trigger } = await openDialog();
    const dialog = screen.getByRole("dialog");
    const behind = screen.getByText("Behind the dialog");
    for (let i = 0; i < 6; i++) {
      await userEvent.tab();
      expect(document.activeElement).not.toBe(behind);
      expect(document.activeElement).not.toBe(trigger);
    }
    // The page behind is inert
    behind.focus();
    expect(
      dialog.contains(document.activeElement) || document.activeElement === document.body,
    ).toBe(true);
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it("closes on a click on the backdrop, not on the panel", async () => {
    await page.viewport(390, 700);
    renderButton(KNIT_DEFAULT_STYLES);
    await openDialog();
    await userEvent.click(screen.getByText(/new posts and replies/));
    expect(screen.queryByRole("dialog")).not.toBeNull();
    await userEvent.click(screen.getByRole("dialog"), { position: { x: 5, y: 5 } });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("shows the switches without any stylesheet", async () => {
    renderButton("");
    const { email } = await openDialog();
    const box = email.getBoundingClientRect();
    expect(box.width).toBeGreaterThan(0);
    expect(box.height).toBeGreaterThan(0);
    await userEvent.keyboard("{Escape}");
  });

  it("fits a narrow screen with styles.css but outside .knit-root", async () => {
    await page.viewport(320, 600);
    renderButton(KNIT_DEFAULT_STYLES, { root: false });
    await openDialog();
    const dialog = screen.getByRole("dialog").getBoundingClientRect();
    expect([dialog.left, dialog.top, dialog.width, dialog.height]).toEqual([0, 0, 320, 600]);
    const close = screen.getByRole("button", { name: "Close subscription dialog" });
    for (const element of [screen.getByRole("dialog").firstElementChild as Element, close]) {
      const box = element.getBoundingClientRect();
      expect(box.left).toBeGreaterThanOrEqual(16);
      expect(box.right).toBeLessThanOrEqual(304);
    }
  });

  it("has no padding of its own without a stylesheet, which would act as a backdrop", async () => {
    renderButton("", { root: false });
    await openDialog();
    expect(getComputedStyle(screen.getByRole("dialog")).padding).toBe("0px");
    await userEvent.click(screen.getByRole("dialog"), { position: { x: 6, y: 6 } });
    expect(screen.queryByRole("dialog")).not.toBeNull();
    await userEvent.keyboard("{Escape}");
  });
});
