import { cleanup, render, screen } from "@testing-library/react";
import { KNIT_DEFAULT_STYLES } from "@webbel/knit-ui-shared";
import { afterEach, describe, expect, it } from "vitest";

afterEach(() => {
  cleanup();
});

describe("Knit default font inheritance (real browser)", () => {
  it("inherits the host font in components and form controls, and follows --knit-font-sans when set", () => {
    const { container } = render(
      <div data-testid="host" style={{ fontFamily: "HostFont, serif" }}>
        {/* Same CSS text KnitDefaultStyles injects (injection itself is covered by styles.test.tsx) */}
        <style>{KNIT_DEFAULT_STYLES}</style>
        <div className="knit-root">
          <p data-testid="body-text">Body</p>
          <button type="button" className="knit-btn">
            Button
          </button>
          <input className="knit-input" aria-label="Name" />
          <select className="knit-input" aria-label="Choice">
            <option>One</option>
          </select>
          <textarea className="knit-textarea" aria-label="Markdown" />
          {/* No knit class of their own: covered as descendants of .knit-root.
              (.knit-input already had font: inherit before this change) */}
          <input data-testid="plain-input" aria-label="Plain" />
          <select data-testid="plain-select" aria-label="Plain choice">
            <option>One</option>
          </select>
          <button type="button" className="host-wrap knit-btn" data-testid="multi-class-button">
            Multi-class
          </button>
        </div>
        <div className="knit-notif">
          <button type="button" className="knit-notif-bell">
            Bell
          </button>
        </div>
        <div className="my-knit-layout">
          <button type="button" data-testid="host-button">
            Host button
          </button>
        </div>
      </div>,
    );
    const fontOf = (selector: string) => {
      const element = container.querySelector(selector);
      if (!element) throw new Error(`expected ${selector}`);
      return getComputedStyle(element).fontFamily;
    };
    const sansSelectors = [
      ".knit-root",
      "[data-testid='body-text']",
      ".knit-btn",
      "input.knit-input",
      "select.knit-input",
      ".knit-notif",
      ".knit-notif-bell",
      "[data-testid='plain-input']",
      "[data-testid='plain-select']",
      "[data-testid='multi-class-button']",
    ];

    for (const selector of sansSelectors) expect(fontOf(selector)).toBe("HostFont, serif");

    // Monospaced text keeps the system monospace stack instead of inheriting
    expect(fontOf(".knit-textarea")).toContain("monospace");
    expect(fontOf(".knit-textarea")).not.toContain("HostFont");

    // A host class that merely contains "knit-" is not a Knit component
    expect(fontOf("[data-testid='host-button']")).not.toBe("HostFont, serif");

    screen.getByTestId("host").style.setProperty("--knit-font-sans", "ChosenFont, serif");
    for (const selector of sansSelectors) expect(fontOf(selector)).toBe("ChosenFont, serif");
    expect(fontOf(".knit-textarea")).not.toContain("ChosenFont");
  });
});
