import { cleanup, render, screen } from "@solidjs/testing-library";
import { createSignal } from "solid-js";
import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { KnitMarkdownEditor } from "./KnitMarkdownEditor";

// Ported from packages/editor KnitMarkdownEditor.browser.test.tsx (same scenarios).
// Runs under vitest browser mode with real Chromium, like the editor package:
// a packages/solid vitest.browser.config.ts (solid plugin + playwright provider,
// include src/**/*.browser.test.{ts,tsx}) plus an exclude in vitest.config.ts
// are the wiring this file needs; it must not run under happy-dom.

afterEach(() => {
  cleanup();
});

function BrowserHarness(props: { initialValue?: string; width?: number }) {
  const [value, setValue] = createSignal(props.initialValue ?? "");
  return (
    <div style={{ width: `${props.width ?? 640}px`, padding: "24px" }}>
      <KnitMarkdownEditor
        value={value()}
        onChange={setValue}
        minHeight={200}
        maxHeight={420}
        placeholder="Write in Markdown..."
        renderPreview={(md) => <div data-testid="rendered-preview">{md}</div>}
      />
      <pre data-testid="raw-markdown-output">{value()}</pre>
    </div>
  );
}

describe("KnitMarkdownEditor (real browser UX)", () => {
  it("restores caret accurately to the clicked character offset using real Range coordinates", async () => {
    const { container } = render(() => <BrowserHarness initialValue="abcdefghijklmno" />);
    const preview = container.querySelector<HTMLElement>("[data-knit-preview-text='true']");
    const textNode = preview?.firstChild;
    if (!preview || !textNode) throw new Error("expected preview text node");

    // Obtain actual coordinates of the 6th character (index 5..6) via Range for environment-independent click testing
    const range = document.createRange();
    range.setStart(textNode, 5);
    range.setEnd(textNode, 6);
    const charRect = range.getBoundingClientRect();
    const clickX = Math.round(charRect.left + charRect.width / 2);
    const clickY = Math.round(charRect.top + charRect.height / 2);

    preview.dispatchEvent(
      new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        clientX: clickX,
        clientY: clickY,
      }),
    );

    const textarea = (await screen.findByRole("textbox", {
      name: "Markdown editor",
    })) as HTMLTextAreaElement;

    await expect.poll(() => textarea.selectionStart).toBeGreaterThanOrEqual(4);
    expect(textarea.selectionStart).toBeLessThanOrEqual(7);
  });

  it("preserves visual X alignment across different font sizes and emoji/Japanese text on ArrowDown and ArrowUp", async () => {
    const initial = "0123456789abcdefghij\n\n# 見出しタイトル文字列\n\n> 😀あいうえおかきくけこ";
    const { container } = render(() => <BrowserHarness initialValue={initial} />);
    const previews = container.querySelectorAll<HTMLElement>("[data-knit-preview-text='true']");
    await userEvent.click(previews[0] as HTMLElement);

    let ta = (await screen.findByRole("textbox", {
      name: "Markdown editor",
    })) as HTMLTextAreaElement;
    expect(ta.value).toBe("0123456789abcdefghij");

    // Move down from character 12 in the paragraph -> H1 has a larger font, so it lands at an offset smaller than 12
    ta.setSelectionRange(12, 12);
    await userEvent.keyboard("{ArrowDown}");

    await expect
      .poll(
        () =>
          (screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement).value,
      )
      .toBe("# 見出しタイトル文字列");

    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.selectionStart).toBeGreaterThan(0);
    expect(ta.selectionStart).toBeLessThan(12);

    // Moving further down into the emoji + full-width blockquote should not land in the middle of a surrogate pair
    await userEvent.keyboard("{ArrowDown}");
    await expect
      .poll(
        () =>
          (screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement).value,
      )
      .toBe("> 😀あいうえおかきくけこ");

    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    // In "> 😀", 😀 spans index 2..4 (index 3 is inside a surrogate pair and must never be landed on)
    expect(ta.selectionStart).not.toBe(3);

    // Two ArrowUp presses return near character 12 of the original paragraph
    await userEvent.keyboard("{ArrowUp}");
    await expect
      .poll(
        () =>
          (screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement).value,
      )
      .toBe("# 見出しタイトル文字列");

    await userEvent.keyboard("{ArrowUp}");
    await expect
      .poll(
        () =>
          (screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement).value,
      )
      .toBe("0123456789abcdefghij");

    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(Math.abs(ta.selectionStart - 12)).toBeLessThanOrEqual(2);
  });

  it("stays inside a soft-wrapped paragraph on ArrowDown until reaching the last visual line", async () => {
    const longLine =
      "This is a long paragraph that wraps across multiple visual lines in a narrow container, ensuring ArrowDown stays inside the block.";
    const { container } = render(() => (
      <BrowserHarness initialValue={`${longLine}\n\n> Next block`} width={260} />
    ));
    const previews = container.querySelectorAll<HTMLElement>("[data-knit-preview-text='true']");
    await userEvent.click(previews[0] as HTMLElement);

    let ta = (await screen.findByRole("textbox", {
      name: "Markdown editor",
    })) as HTMLTextAreaElement;
    expect(ta.value).toBe(longLine);

    // ArrowDown on the first visual line (offset 2) stays inside the same block
    ta.setSelectionRange(2, 2);
    await userEvent.keyboard("{ArrowDown}");
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe(longLine);

    // ArrowDown on the last visual line (end) moves to the next block
    ta.setSelectionRange(longLine.length, longLine.length);
    await userEvent.keyboard("{ArrowDown}");
    await expect
      .poll(
        () =>
          (screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement).value,
      )
      .toBe("> Next block");
  });

  it("supports end-to-end keyboard authoring: heading -> Enter -> slash list -> smart Enter -> exit -> Backspace merge -> multi-step Undo/Redo", async () => {
    const { container } = render(() => <BrowserHarness initialValue="" />);
    const block0 = container.querySelector<HTMLElement>("[data-knit-block-index='0']");
    if (!block0) throw new Error("expected block 0");
    await userEvent.click(block0);

    let ta = (await screen.findByRole("textbox", {
      name: "Markdown editor",
    })) as HTMLTextAreaElement;

    // Type a heading and press Enter to move to a new block
    await userEvent.type(ta, "# Title{Enter}");
    await expect
      .poll(
        () =>
          (screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement).value,
      )
      .toBe("");

    // Start a bullet list via slash command /ul
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    await userEvent.type(ta, "/ul");
    await screen.findByRole("menu", { name: "Insert block menu" });
    await userEvent.keyboard("{Enter}");

    await expect
      .poll(
        () =>
          (screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement).value,
      )
      .toBe("- ");

    // Type 2 list items, then press Enter on the empty 3rd item to exit the list
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    await userEvent.type(ta, "Item 1{Enter}Item 2{Enter}{Enter}");
    await expect
      .poll(
        () =>
          (screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement).value,
      )
      .toBe("");

    // Type a paragraph in the new block
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    await userEvent.type(ta, "Summary");
    const beforeMerge = "# Title\n- Item 1\n- Item 2\n\nSummary";
    expect(screen.getByTestId("raw-markdown-output").textContent).toBe(beforeMerge);

    // Backspace at the start of the paragraph merges it with the previous list block
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    ta.setSelectionRange(0, 0);
    await userEvent.keyboard("{Backspace}");

    const afterMerge = "# Title\n- Item 1\n- Item 2Summary";
    await expect.poll(() => screen.getByTestId("raw-markdown-output").textContent).toBe(afterMerge);

    // Undo restores the exact pre-merge state, and Redo reapplies the merge
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    await expect
      .poll(() => screen.getByTestId("raw-markdown-output").textContent)
      .toBe(beforeMerge);

    await userEvent.click(screen.getByRole("button", { name: "Redo" }));
    await expect.poll(() => screen.getByTestId("raw-markdown-output").textContent).toBe(afterMerge);
  });

  it("supports keyboard-only link insertion with auto-focus and Escape focus restoration", async () => {
    const { container } = render(() => <BrowserHarness initialValue="Docs" />);
    await userEvent.click(
      container.querySelector("[data-knit-preview-text='true']") as HTMLElement,
    );

    const ta = (await screen.findByRole("textbox", {
      name: "Markdown editor",
    })) as HTMLTextAreaElement;
    ta.setSelectionRange(0, 4);

    // Opening via the toolbar auto-focuses the URL input so the user can type and press Enter to insert
    await userEvent.click(screen.getByRole("button", { name: "Insert link" }));
    const urlInput = (await screen.findByLabelText("Link URL")) as HTMLInputElement;
    await expect.poll(() => document.activeElement).toBe(urlInput);

    // Closing with Escape restores focus to the textarea
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => screen.queryByLabelText("Link URL")).toBeNull();
    await expect
      .poll(() => document.activeElement)
      .toBe(screen.getByRole("textbox", { name: "Markdown editor" }));

    // Reopen, type a URL, and press Enter to confirm
    await userEvent.click(screen.getByRole("button", { name: "Insert link" }));
    const urlInput2 = (await screen.findByLabelText("Link URL")) as HTMLInputElement;
    await userEvent.clear(urlInput2);
    await userEvent.type(urlInput2, "https://knit.example.com{Enter}");

    await expect
      .poll(() => screen.getByTestId("raw-markdown-output").textContent)
      .toBe("[Docs](https://knit.example.com)");
  });

  it("reorders blocks via real pointer hold-and-drag, supports Escape cancel, and restores order on Undo", async () => {
    const { container } = render(() => (
      <BrowserHarness initialValue={"# First\n\nSecond paragraph\n\n> Third quote"} />
    ));

    const blocks = container.querySelectorAll<HTMLElement>("[data-knit-block-index]");
    expect(blocks).toHaveLength(3);

    const block0 = blocks[0] as HTMLElement;
    const block2 = blocks[2] as HTMLElement;
    const rect0 = block0.getBoundingClientRect();
    const rect2 = block2.getBoundingClientRect();

    // 1. Hold to start dragging, then cancel with Escape -> order remains unchanged
    block0.dispatchEvent(
      new MouseEvent("mousedown", {
        bubbles: true,
        cancelable: true,
        button: 0,
        clientX: rect0.left + 20,
        clientY: rect0.top + rect0.height / 2,
      }),
    );
    await screen.findByText(/Moving 1 block/);
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => screen.queryByText(/Moving \\d+ block/)).toBeNull();
    expect(screen.getByTestId("raw-markdown-output").textContent).toBe(
      "# First\n\nSecond paragraph\n\n> Third quote",
    );

    // 2. Hold again and drag-and-drop to the bottom -> order changes
    block0.dispatchEvent(
      new MouseEvent("mousedown", {
        bubbles: true,
        cancelable: true,
        button: 0,
        clientX: rect0.left + 20,
        clientY: rect0.top + rect0.height / 2,
      }),
    );
    await screen.findByText(/Moving 1 block/);

    window.dispatchEvent(
      new MouseEvent("mousemove", {
        bubbles: true,
        clientX: rect2.left + 20,
        clientY: rect2.bottom - 2,
      }),
    );
    window.dispatchEvent(
      new MouseEvent("mouseup", {
        bubbles: true,
        clientX: rect2.left + 20,
        clientY: rect2.bottom - 2,
      }),
    );

    await expect
      .poll(() => screen.getByTestId("raw-markdown-output").textContent)
      .toBe("Second paragraph\n\n> Third quote\n\n# First");

    // Undo restores the original order
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    await expect
      .poll(() => screen.getByTestId("raw-markdown-output").textContent)
      .toBe("# First\n\nSecond paragraph\n\n> Third quote");
  });

  it("inherits the host font, including toolbar buttons, and follows --knit-font-sans when set", async () => {
    const { container } = render(() => (
      <div data-testid="host" style={{ "font-family": "HostFont, serif" }}>
        <BrowserHarness initialValue="Body" />
      </div>
    ));
    const fontOf = (selector: string) => {
      const element = container.querySelector(selector);
      if (!element) throw new Error(`expected ${selector}`);
      return getComputedStyle(element).fontFamily;
    };
    const selectors = [".knit-md-editor", "[data-knit-preview-text='true']", ".knit-md-tool-btn"];

    for (const selector of selectors) expect(fontOf(selector)).toBe("HostFont, serif");

    // The editing textarea and the link URL input are form controls too
    await userEvent.click(
      container.querySelector("[data-knit-preview-text='true']") as HTMLElement,
    );
    const textarea = (await screen.findByRole("textbox", {
      name: "Markdown editor",
    })) as HTMLTextAreaElement;
    textarea.setSelectionRange(0, 4);
    expect(fontOf(".knit-md-textarea")).toBe("HostFont, serif");

    await userEvent.click(screen.getByRole("button", { name: "Insert link" }));
    await screen.findByLabelText("Link URL");
    expect(fontOf(".knit-md-link-input")).toBe("HostFont, serif");

    screen.getByTestId("host").style.setProperty("--knit-font-sans", "ChosenFont, serif");
    // The preview text is replaced by the textarea while editing, so it drops out here
    const editingSelectors = [
      ".knit-md-editor",
      ".knit-md-tool-btn",
      ".knit-md-textarea",
      ".knit-md-link-input",
    ];
    for (const selector of editingSelectors) expect(fontOf(selector)).toBe("ChosenFont, serif");
  });
});
