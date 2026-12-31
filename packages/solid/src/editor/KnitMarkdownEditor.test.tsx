import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import { createSignal } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnitMarkdownEditor } from "./KnitMarkdownEditor";

// Ported from packages/editor KnitMarkdownEditor.test.tsx (same scenarios).
// Solid differences: render takes a function, state is a signal, there is no
// rerender/act, and focus leaving the editor is observed via focusout.

afterEach(() => {
  cleanup();
});

function Harness(props: {
  initialValue?: string;
  defaultEditingPreview?: boolean;
  onUploadImages?: (files: File[]) => Promise<Array<{ url: string; alt?: string }>>;
  onImageClick?: (src: string, alt?: string) => void;
}) {
  const [val, setVal] = createSignal(props.initialValue ?? "# Heading\n\nParagraph text");
  return (
    <div>
      <input type="text" aria-label="External input" />
      <KnitMarkdownEditor
        value={val()}
        onChange={setVal}
        maxHeight={300}
        defaultEditingPreview={props.defaultEditingPreview ?? true}
        onUploadImages={props.onUploadImages}
        onImageClick={props.onImageClick}
        renderPreview={(md) => <div data-testid="preview-block">{md}</div>}
      />
    </div>
  );
}

describe("KnitMarkdownEditor", () => {
  it("renders editing preview by default (preserving syntax symbols) and switches clicked block to textarea", () => {
    const { container } = render(() => <Harness />);
    const previews = container.querySelectorAll("[data-knit-preview-text='true']");
    expect(previews).toHaveLength(2);
    expect(previews[0]?.textContent).toBe("# Heading");
    expect(previews[0]?.className).toContain("knit-md-style-h1");
    expect(screen.queryByRole("textbox", { name: "Markdown editor" })).toBeNull();

    const target = previews[1];
    if (!target) throw new Error("expected preview block");
    fireEvent.click(target);
    const textarea = screen.getByRole("textbox", {
      name: "Markdown editor",
    }) as HTMLTextAreaElement;
    expect(textarea.value).toBe("Paragraph text");
    expect(container.querySelectorAll("[data-knit-preview-text='true']")).toHaveLength(1);
  });

  it("keeps fenced code block backticks inside the code preview when editing preview is ON", () => {
    const { container } = render(() => <Harness initialValue={"```\nhoge\n```"} />);
    const preview = container.querySelector("[data-knit-preview-text='true']");
    expect(preview?.className).toContain("knit-md-style-code");
    expect(preview?.textContent).toBe("```\nhoge\n```");
  });

  it("renders raw markdown line and thumbnail image preview for image blocks in editing preview", () => {
    const { container } = render(() => (
      <Harness initialValue="![sample](https://cdn.example.com/photo.png)" />
    ));
    const preview = container.querySelector("[data-knit-preview-text='true']");
    expect(preview?.textContent).toBe("![sample](https://cdn.example.com/photo.png)");
    const img = container.querySelector(".knit-md-inline-image-preview img") as HTMLImageElement;
    expect(img).toBeTruthy();
    expect(img.getAttribute("src")).toBe("https://cdn.example.com/photo.png");
    expect(img.getAttribute("alt")).toBe("sample");
  });

  it("calls onImageClick without switching to edit mode when clicking thumbnail in editing preview, and also works when block is active", () => {
    const onImageClick = vi.fn();
    const { container } = render(() => (
      <Harness
        initialValue="![sample](https://cdn.example.com/photo.png)"
        onImageClick={onImageClick}
      />
    ));

    // Clicking thumbnail in an inactive block calls onImageClick without entering edit mode
    const imgBtn = screen.getByRole("button", { name: "Expand sample" });
    fireEvent.mouseDown(imgBtn, { button: 0 });
    fireEvent.click(imgBtn);
    expect(onImageClick).toHaveBeenCalledTimes(1);
    expect(onImageClick).toHaveBeenCalledWith("https://cdn.example.com/photo.png", "sample");
    expect(screen.queryByRole("textbox", { name: "Markdown editor" })).toBeNull();

    // Clicking the image thumbnail still calls onImageClick after entering edit mode via the text line
    const preview = container.querySelector("[data-knit-preview-text='true']");
    if (!preview) throw new Error("expected preview text");
    fireEvent.click(preview);
    expect(screen.getByRole("textbox", { name: "Markdown editor" })).toBeTruthy();

    const activeImgBtn = screen.getByRole("button", { name: "Expand sample" });
    fireEvent.click(activeImgBtn);
    expect(onImageClick).toHaveBeenCalledTimes(2);
    expect(onImageClick).toHaveBeenLastCalledWith("https://cdn.example.com/photo.png", "sample");
  });

  it("applies matching heading style immediately while typing ## in the active textarea", () => {
    const { container } = render(() => <Harness initialValue="hello" />);
    const preview = container.querySelector("[data-knit-preview-text='true']");
    if (!preview) throw new Error("expected preview block");
    fireEvent.click(preview);

    const textarea = screen.getByRole("textbox", {
      name: "Markdown editor",
    }) as HTMLTextAreaElement;
    expect(textarea.className).toContain("knit-md-style-paragraph");

    fireEvent.input(textarea, { target: { value: "## " } });
    expect(textarea.className).toContain("knit-md-style-h2");
    expect(textarea.value).toBe("## ");

    fireEvent.input(textarea, { target: { value: "### Heading 3" } });
    expect(textarea.className).toContain("knit-md-style-h3");
  });

  it("returns all blocks to preview mode when focus leaves the editor", () => {
    const { container } = render(() => <Harness />);
    const previews = container.querySelectorAll("[data-knit-preview-text='true']");
    if (!previews[1]) throw new Error("expected preview block");
    fireEvent.click(previews[1]);

    const textarea = screen.getByRole("textbox", {
      name: "Markdown editor",
    }) as HTMLTextAreaElement;
    const outsideInput = screen.getByLabelText("External input");

    fireEvent.focusOut(textarea, { relatedTarget: outsideInput });
    expect(screen.queryByRole("textbox", { name: "Markdown editor" })).toBeNull();
    expect(container.querySelectorAll("[data-knit-preview-text='true']")).toHaveLength(2);
  });

  it("places caret at the clicked character offset when entering edit mode from preview", async () => {
    const { container } = render(() => <Harness initialValue="abcdefg" />);
    const preview = container.querySelector("[data-knit-preview-text='true']");
    const textNode = preview?.firstChild;
    if (!preview || !textNode) throw new Error("expected preview text node");

    const origCaretPos = (document as unknown as Record<string, unknown>).caretPositionFromPoint;
    (document as unknown as Record<string, unknown>).caretPositionFromPoint = () => ({
      offsetNode: textNode,
      offset: 3,
    });

    try {
      fireEvent.click(preview, { clientX: 40, clientY: 12 });
      const textarea = screen.getByRole("textbox", {
        name: "Markdown editor",
      }) as HTMLTextAreaElement;
      await vi.waitFor(() => {
        expect(textarea.selectionStart).toBe(3);
        expect(textarea.selectionEnd).toBe(3);
      });
    } finally {
      (document as unknown as Record<string, unknown>).caretPositionFromPoint = origCaretPos;
    }
  });

  it("toggles editing preview, live preview, and fullscreen without closing the ... menu", () => {
    const { container } = render(() => <Harness />);
    expect(container.querySelectorAll("[data-knit-preview-text='true']")).toHaveLength(2);
    expect(screen.queryAllByTestId("preview-block")).toHaveLength(0);

    // Editing preview OFF -> switches to renderPreview (final preview), menu stays open
    fireEvent.click(screen.getByRole("button", { name: "Editor menu" }));
    const editingToggle = screen.getByRole("menuitemcheckbox", { name: /Editing preview/ });
    expect(editingToggle.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(editingToggle);
    expect(screen.getAllByTestId("preview-block")).toHaveLength(2);
    expect(screen.getByRole("menu")).toBeTruthy();
    expect(
      screen
        .getByRole("menuitemcheckbox", { name: /Editing preview/ })
        .getAttribute("aria-checked"),
    ).toBe("false");

    // Without reopening, toggle live preview OFF -> switches to full raw source textarea, menu stays open
    const liveToggle = screen.getByRole("menuitemcheckbox", { name: /Live preview/ });
    expect(liveToggle.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(liveToggle);
    expect(screen.getByRole("menu")).toBeTruthy();
    expect(
      screen.getByRole("menuitemcheckbox", { name: /Live preview/ }).getAttribute("aria-checked"),
    ).toBe("false");

    // Turning fullscreen ON keeps the menu open
    const fullscreenToggle = screen.getByRole("menuitemcheckbox", { name: /Fullscreen/ });
    expect(fullscreenToggle.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(fullscreenToggle);
    expect(screen.getByRole("menu")).toBeTruthy();
    expect(
      screen.getByRole("menuitemcheckbox", { name: /Fullscreen/ }).getAttribute("aria-checked"),
    ).toBe("true");

    // Clicking outside closes the menu
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();

    const textarea = screen.getByRole("textbox", {
      name: "Markdown editor",
    }) as HTMLTextAreaElement;
    expect(textarea.value).toBe("# Heading\n\nParagraph text");
  });

  it("supports multi-block selection when dragging across blocks and deletes selected blocks", () => {
    const { container } = render(() => <Harness initialValue={"# H1\n\nPara 1\n\n> Quote 2"} />);
    const block0 = container.querySelector("[data-knit-block-index='0']");
    const block1 = container.querySelector("[data-knit-block-index='1']");
    if (!block0 || !block1) throw new Error("expected block elements");

    fireEvent.mouseDown(block0, { button: 0 });
    fireEvent.mouseEnter(block1);
    fireEvent.mouseUp(window);

    expect(screen.getByText(/2 blocks selected/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    const textarea = screen.getByRole("textbox", {
      name: "Markdown editor",
    }) as HTMLTextAreaElement;
    expect(textarea.value).toBe("> Quote 2");
  });

  it("does not render per-block edit buttons", () => {
    render(() => <Harness initialValue={"# H1\n\nPara 1"} />);
    expect(screen.queryByRole("button", { name: /Edit block/ })).toBeNull();
  });

  it("starts multi-block selection when dragging from an active editing block across another block", () => {
    const { container } = render(() => <Harness initialValue={"# H1\n\nPara 1\n\n> Quote 2"} />);
    const block0 = container.querySelector("[data-knit-block-index='0']");
    if (!block0) throw new Error("expected block 0");

    // Put block 0 into edit mode
    fireEvent.click(block0);
    const activeBlock = container.querySelector(
      ".knit-md-block-active[data-knit-block-index='0']",
    ) as HTMLElement | null;
    const block1 = container.querySelector("[data-knit-block-index='1']") as HTMLElement | null;
    const block2 = container.querySelector("[data-knit-block-index='2']") as HTMLElement | null;
    if (!activeBlock || !block1 || !block2) throw new Error("expected block elements");

    vi.spyOn(activeBlock, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 300, 40));
    vi.spyOn(block1, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 44, 300, 40));
    vi.spyOn(block2, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 88, 300, 40));

    // Start dragging from the active block into block 1
    fireEvent.mouseDown(activeBlock, { button: 0, clientX: 20, clientY: 16 });
    fireEvent.mouseMove(window, { clientX: 20, clientY: 60 });
    fireEvent.mouseUp(window);

    expect(screen.queryByRole("textbox", { name: "Markdown editor" })).toBeNull();
    expect(screen.getByText(/2 blocks selected/)).toBeTruthy();
  });

  it("keeps text editing active when dragging horizontally within the same active block", () => {
    const { container } = render(() => <Harness initialValue={"# H1\n\nPara 1"} />);
    const block0 = container.querySelector("[data-knit-block-index='0']");
    if (!block0) throw new Error("expected block 0");

    fireEvent.click(block0);
    const activeBlock = container.querySelector(
      ".knit-md-block-active[data-knit-block-index='0']",
    ) as HTMLElement | null;
    const block1 = container.querySelector("[data-knit-block-index='1']") as HTMLElement | null;
    if (!activeBlock || !block1) throw new Error("expected block elements");

    vi.spyOn(activeBlock, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 300, 40));
    vi.spyOn(block1, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 44, 300, 40));

    // Dragging horizontally more than 6px within the same block stays in edit mode without triggering multi-block selection
    fireEvent.mouseDown(activeBlock, { button: 0, clientX: 10, clientY: 16 });
    fireEvent.mouseMove(window, { clientX: 80, clientY: 18 });
    fireEvent.mouseUp(window);

    expect(screen.getByRole("textbox", { name: "Markdown editor" })).toBeTruthy();
    expect(screen.queryByText(/block(s)? selected/)).toBeNull();
  });

  it("reorders a single block after hold-and-drag and supports keyboard Undo/Redo", () => {
    vi.useFakeTimers();
    try {
      const { container } = render(() => <Harness initialValue={"# H1\n\nPara 1\n\n> Quote 2"} />);
      const getBlocks = () =>
        Array.from(container.querySelectorAll<HTMLElement>("[data-knit-block-index]"));

      const mockRects = () => {
        const els = getBlocks();
        els.forEach((el, i) => {
          vi.spyOn(el, "getBoundingClientRect").mockReturnValue(new DOMRect(0, i * 44, 300, 40));
        });
      };
      mockRects();

      const block0 = getBlocks()[0];
      if (!block0) throw new Error("expected block 0");

      // Long-press block 0 to grab it
      fireEvent.mouseDown(block0, { button: 0, clientX: 20, clientY: 16 });
      vi.advanceTimersByTime(300);

      expect(screen.getByText(/Moving 1 block/)).toBeTruthy();
      expect(getBlocks()[0]?.className).toContain("knit-md-block-grabbed");

      // Drag to the bottom and drop
      mockRects();
      fireEvent.mouseMove(window, { clientX: 20, clientY: 120 });
      expect(getBlocks()[2]?.className).toContain("knit-md-block-drop-after");

      fireEvent.mouseUp(window);
      const readTexts = () =>
        Array.from(container.querySelectorAll("[data-knit-preview-text='true']")).map(
          (el) => el.textContent,
        );
      expect(readTexts()).toEqual(["Para 1", "> Quote 2", "# H1"]);

      // Immediately after moving, Cmd+Z / Cmd+Shift+Z on the canvas performs Undo / Redo
      const canvas = container.querySelector(".knit-md-canvas") as HTMLElement | null;
      if (!canvas) throw new Error("expected canvas");
      fireEvent.keyDown(canvas, { key: "z", metaKey: true });
      expect(readTexts()).toEqual(["# H1", "Para 1", "> Quote 2"]);

      fireEvent.keyDown(canvas, { key: "z", metaKey: true, shiftKey: true });
      expect(readTexts()).toEqual(["Para 1", "> Quote 2", "# H1"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("cancels the pending hold confirmation when a mousemove past the threshold arrives first", () => {
    vi.useFakeTimers();
    try {
      const { container } = render(() => <Harness initialValue={"# H1\n\nPara 1\n\n> Quote 2"} />);
      const getBlocks = () =>
        Array.from(container.querySelectorAll<HTMLElement>("[data-knit-block-index]"));
      getBlocks().forEach((el, i) => {
        vi.spyOn(el, "getBoundingClientRect").mockReturnValue(new DOMRect(0, i * 44, 300, 40));
      });

      const block0 = getBlocks()[0];
      if (!block0) throw new Error("expected block 0");

      // Press and let the hold timer fire, then deliver a mousemove past the
      // threshold before the confirmation frame runs. The mousemove handler
      // cancels the pending frame, so the selection drag continues.
      fireEvent.mouseDown(block0, { button: 0, clientX: 20, clientY: 16 });
      vi.advanceTimersByTime(280);
      fireEvent.mouseMove(window, { clientX: 20, clientY: 60 });
      vi.advanceTimersByTime(100);

      expect(screen.queryByText(/Moving \d+ block/)).toBeNull();
      expect(screen.getByText(/2 blocks selected/)).toBeTruthy();
      fireEvent.mouseUp(window);
    } finally {
      vi.useRealTimers();
    }
  });

  it("reorders multiple selected blocks together after hold-and-drag and keeps selection on Escape cancel", () => {
    vi.useFakeTimers();
    try {
      const { container } = render(() => (
        <Harness initialValue={"# H1\n\nPara 1\n\n> Quote 2\n\n- List 3"} />
      ));
      const getBlocks = () =>
        Array.from(container.querySelectorAll<HTMLElement>("[data-knit-block-index]"));
      const mockRects = () => {
        getBlocks().forEach((el, i) => {
          vi.spyOn(el, "getBoundingClientRect").mockReturnValue(new DOMRect(0, i * 44, 300, 40));
        });
      };

      // Multi-select blocks 2..3
      const initialBlocks = getBlocks();
      if (!initialBlocks[2] || !initialBlocks[3]) throw new Error("expected blocks 2 and 3");
      fireEvent.mouseDown(initialBlocks[2], { button: 0, clientX: 20, clientY: 100 });
      fireEvent.mouseEnter(initialBlocks[3]);
      fireEvent.mouseUp(window);
      expect(screen.getByText(/2 blocks selected/)).toBeTruthy();

      // Long-press inside the selection (block 2) to grab both blocks -> cancelling with Esc on canvas preserves selection
      mockRects();
      const targetForCancel = getBlocks()[2];
      const canvas = container.querySelector(".knit-md-canvas") as HTMLElement | null;
      if (!targetForCancel || !canvas) throw new Error("expected block 2 and canvas");
      fireEvent.mouseDown(targetForCancel, { button: 0, clientX: 20, clientY: 100 });
      vi.advanceTimersByTime(300);
      expect(screen.getByText(/Moving 2 blocks/)).toBeTruthy();
      fireEvent.keyDown(canvas, { key: "Escape" });
      expect(screen.queryByText(/Moving \\d+ block/)).toBeNull();
      expect(screen.getByText(/2 blocks selected/)).toBeTruthy();

      // Long-press again and move to the top
      mockRects();
      const targetForMove = getBlocks()[2];
      if (!targetForMove) throw new Error("expected block 2");
      fireEvent.mouseDown(targetForMove, { button: 0, clientX: 20, clientY: 100 });
      vi.advanceTimersByTime(300);
      mockRects();
      fireEvent.mouseMove(window, { clientX: 20, clientY: 5 });
      fireEvent.mouseUp(window);

      const texts = Array.from(container.querySelectorAll("[data-knit-preview-text='true']")).map(
        (el) => el.textContent,
      );
      expect(texts).toEqual(["> Quote 2", "- List 3", "# H1", "Para 1"]);
      // Multi-block selection is preserved after moving
      expect(screen.getByText(/2 blocks selected/)).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it("uploads pasted images inline into markdown", async () => {
    const onUploadImages = vi.fn(async () => [
      { url: "https://cdn.example.com/pasted.png", alt: "pasted" },
    ]);
    const { container } = render(() => (
      <Harness initialValue="hello" onUploadImages={onUploadImages} />
    ));
    const preview = container.querySelector("[data-knit-preview-text='true']");
    if (!preview) throw new Error("expected preview block");
    fireEvent.click(preview);

    const textarea = screen.getByRole("textbox", {
      name: "Markdown editor",
    }) as HTMLTextAreaElement;
    const file = new File(["img"], "pasted.png", { type: "image/png" });
    fireEvent.paste(textarea, {
      clipboardData: { files: [file] },
    });

    await vi.waitFor(() => {
      expect(onUploadImages).toHaveBeenCalledTimes(1);
      expect(
        (screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement).value,
      ).toContain("![pasted](https://cdn.example.com/pasted.png)");
    });
  });

  it("allows pressing Enter at heading end to create a new block while keeping plain-text newlines in one paragraph block", () => {
    const { container } = render(() => <Harness initialValue="# Heading" />);
    const preview = container.querySelector("[data-knit-preview-text='true']");
    if (!preview) throw new Error("expected preview block");
    fireEvent.click(preview);
    const headingTextarea = screen.getByRole("textbox", {
      name: "Markdown editor",
    }) as HTMLTextAreaElement;
    expect(headingTextarea.value).toBe("# Heading");

    // Pressing Enter at the end of a heading turns it into preview and moves to a new block
    fireEvent.input(headingTextarea, { target: { value: "# Heading\n" } });
    expect(container.querySelector("[data-knit-preview-text='true']")?.textContent).toBe(
      "# Heading",
    );
    const nextTextarea = screen.getByRole("textbox", {
      name: "Markdown editor",
    }) as HTMLTextAreaElement;
    expect(nextTextarea.value).toBe("");

    // In the new plain-text block, pressing Enter once or twice keeps everything in the same block
    fireEvent.input(nextTextarea, { target: { value: "Body 1\n" } });
    expect(
      (screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement).value,
    ).toBe("Body 1\n");

    fireEvent.input(screen.getByRole("textbox", { name: "Markdown editor" }), {
      target: { value: "Body 1\n\nBody 2" },
    });
    expect(container.querySelectorAll("[data-knit-preview-text='true']")).toHaveLength(1);
    expect(
      (screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement).value,
    ).toBe("Body 1\n\nBody 2");

    // Typing heading syntax inside plain text splits it into a separate block
    const ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    const nextVal = "Body 1\n\n## Subheading";
    ta.setSelectionRange(nextVal.length, nextVal.length);
    fireEvent.input(ta, {
      target: { value: nextVal, selectionStart: nextVal.length, selectionEnd: nextVal.length },
    });
    expect(container.querySelectorAll("[data-knit-preview-text='true']")).toHaveLength(2);
    expect(
      (screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement).value,
    ).toBe("## Subheading");
  });

  it("exits an empty list item into a new empty block even when another block follows", () => {
    const initial = "1. aaa\n2. fgrae\\\n3. \n# Heading\nBody";
    const { container } = render(() => <Harness initialValue={initial} />);
    const previews = container.querySelectorAll("[data-knit-preview-text='true']");
    expect(previews.length).toBeGreaterThanOrEqual(2);

    // Activate the list block and press Enter at the empty trailing item "3. "
    const listPreview = previews[0];
    if (!listPreview) throw new Error("expected list preview block");
    fireEvent.click(listPreview);

    const listTextarea = screen.getByRole("textbox", {
      name: "Markdown editor",
    }) as HTMLTextAreaElement;
    expect(listTextarea.value).toBe("1. aaa\n2. fgrae\\\n3. ");
    listTextarea.setSelectionRange(listTextarea.value.length, listTextarea.value.length);
    fireEvent.keyDown(listTextarea, { key: "Enter" });

    // Opens and focuses a new empty block between the list and "# Heading" instead of jumping back to item 2
    const nextTextarea = screen.getByRole("textbox", {
      name: "Markdown editor",
    }) as HTMLTextAreaElement;
    expect(nextTextarea.value).toBe("");

    // Typing commits the new block
    fireEvent.input(nextTextarea, { target: { value: "New paragraph" } });
    expect(
      (screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement).value,
    ).toBe("New paragraph");
    expect(container.querySelectorAll("[data-knit-preview-text='true']")[0]?.textContent).toBe(
      "1. aaa\n2. fgrae\\",
    );
  });

  it("does not split a multi-line paragraph block when pressing Enter at the start of the second line", () => {
    const initial = "aaa\nbbb\n\n# Heading";
    const { container } = render(() => <Harness initialValue={initial} />);
    const firstBlock = container.querySelector("[data-knit-preview-text='true']");
    if (!firstBlock) throw new Error("expected first block");
    fireEvent.click(firstBlock);

    let ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("aaa\nbbb");

    // Pressing Enter at the start of line 2 (offset 4) inserts a blank line in the same block without splitting
    ta.setSelectionRange(4, 4);
    fireEvent.select(ta);
    ta.setSelectionRange(5, 5);
    fireEvent.input(ta, {
      target: { value: "aaa\n\nbbb", selectionStart: 5, selectionEnd: 5 },
    });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("aaa\n\nbbb");
    expect(ta.selectionStart).toBe(5);
    expect(container.querySelectorAll("[data-knit-block-index]")).toHaveLength(2);

    // Pressing Enter again still keeps it in the same block
    ta.setSelectionRange(6, 6);
    fireEvent.input(ta, {
      target: { value: "aaa\n\n\nbbb", selectionStart: 6, selectionEnd: 6 },
    });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("aaa\n\n\nbbb");
    expect(ta.selectionStart).toBe(6);
    expect(container.querySelectorAll("[data-knit-block-index]")).toHaveLength(2);
  });

  it("allows repeated Enter at paragraph and heading end even when followed by another block with a single newline", () => {
    const initial = "g\n# gaergr\n## sub";
    const { container } = render(() => <Harness initialValue={initial} />);
    const previews = container.querySelectorAll("[data-knit-preview-text='true']");

    // Pressing Enter at the end of plain text "g" (followed by "\n# gaergr") adds a newline within the same paragraph block
    fireEvent.click(previews[0] as Element);
    let ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    ta.setSelectionRange(2, 2);
    fireEvent.input(ta, { target: { value: "g\n", selectionStart: 2, selectionEnd: 2 } });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("g\n");
    expect(ta.selectionStart).toBe(2);

    // Pressing Enter again keeps adding newlines within the paragraph block
    ta.setSelectionRange(3, 3);
    fireEvent.input(ta, { target: { value: "g\n\n", selectionStart: 3, selectionEnd: 3 } });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("g\n\n");
    expect(ta.selectionStart).toBe(3);

    // Pressing Enter at the end of heading "# gaergr" (followed by "\n## sub") immediately opens a new empty block
    const headingPreview = Array.from(
      container.querySelectorAll("[data-knit-preview-text='true']"),
    ).find((el) => el.textContent === "# gaergr");
    if (!headingPreview) throw new Error("expected heading preview");
    fireEvent.click(headingPreview);
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("# gaergr");
    ta.setSelectionRange(9, 9);
    fireEvent.input(ta, { target: { value: "# gaergr\n", selectionStart: 9, selectionEnd: 9 } });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("");
  });

  it("restores both active block and caret position accurately on Undo and Redo", () => {
    const initial = "# title";
    const { container } = render(() => <Harness initialValue={initial} />);
    const firstBlock = container.querySelector("[data-knit-preview-text='true']");
    if (!firstBlock) throw new Error("expected first block");
    fireEvent.click(firstBlock);

    // Press Enter at the end of "# title" (offset 7) -> moves to a new empty block (offset 0)
    let ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    ta.setSelectionRange(7, 7);
    fireEvent.select(ta);
    ta.setSelectionRange(8, 8);
    fireEvent.input(ta, { target: { value: "# title\n", selectionStart: 8, selectionEnd: 8 } });

    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("");
    expect(ta.selectionStart).toBe(0);

    // Type "X" in the new block -> "X" (offset 1)
    ta.setSelectionRange(1, 1);
    fireEvent.input(ta, { target: { value: "X", selectionStart: 1, selectionEnd: 1 } });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("X");
    expect(ta.selectionStart).toBe(1);

    // 1st Undo: returns to offset 0 of the empty block
    fireEvent.keyDown(ta, { key: "z", metaKey: true });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("");
    expect(ta.selectionStart).toBe(0);

    // 2nd Undo: returns to the end (offset 7) of the original "# title" block
    fireEvent.keyDown(ta, { key: "z", metaKey: true });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("# title");
    expect(ta.selectionStart).toBe(7);

    // Redo: returns to offset 0 of the empty block again
    fireEvent.keyDown(ta, { key: "z", metaKey: true, shiftKey: true });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("");
    expect(ta.selectionStart).toBe(0);
  });

  it("keeps a single editable empty block between two structural blocks and converts it to paragraph on input", () => {
    // Multiple blank lines between structural blocks: [# H1, empty, ## H2]
    const initial = "# H1\n\n\n\n## H2";
    const { container } = render(() => <Harness initialValue={initial} />);
    const blocksBefore = container.querySelectorAll("[data-knit-block-index]");
    expect(blocksBefore).toHaveLength(3);

    // Click the middle empty block and type into it
    const middleEmpty = blocksBefore[1]?.querySelector("[data-knit-preview-text='true']");
    if (!middleEmpty) throw new Error("expected middle empty block");
    fireEvent.click(middleEmpty);

    const ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("");
    ta.setSelectionRange(5, 5);
    fireEvent.input(ta, { target: { value: "hello", selectionStart: 5, selectionEnd: 5 } });

    const blocksAfter = container.querySelectorAll("[data-knit-block-index]");
    expect(blocksAfter).toHaveLength(3);
    expect(
      (screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement).value,
    ).toBe("hello");
    expect(blocksAfter[2]?.querySelector("[data-knit-preview-text='true']")?.textContent).toBe(
      "## H2",
    );
  });

  it("does not nest <form> or trigger outer form submission when inserting links, and rejects unsafe URLs", () => {
    const onOuterSubmit = vi.fn((e: SubmitEvent) => e.preventDefault());
    const { container } = render(() => (
      <form onSubmit={onOuterSubmit}>
        <Harness initialValue="hello" />
      </form>
    ));
    const preview = container.querySelector("[data-knit-preview-text='true']");
    if (!preview) throw new Error("expected preview block");
    fireEvent.click(preview);
    fireEvent.click(screen.getByRole("button", { name: "Insert link" }));

    const urlInput = screen.getByLabelText("Link URL") as HTMLInputElement;
    const labelInput = screen.getByLabelText("Link display text") as HTMLInputElement;

    // Unsafe scheme is rejected and outer form is not submitted
    fireEvent.input(urlInput, { target: { value: "javascript:alert(1)" } });
    fireEvent.keyDown(urlInput, { key: "Enter" });
    expect(onOuterSubmit).not.toHaveBeenCalled();
    expect(screen.getByText(/Enter a URL starting with/)).toBeTruthy();

    // Inserting a valid URL with Enter does not submit the outer form either
    fireEvent.input(labelInput, { target: { value: "Docs" } });
    fireEvent.input(urlInput, { target: { value: "https://example.com" } });
    fireEvent.keyDown(urlInput, { key: "Enter" });
    expect(onOuterSubmit).not.toHaveBeenCalled();
    expect(
      (screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement).value,
    ).toContain("[Docs](https://example.com)");
  });

  it("supports undo and redo without losing the redo stack", () => {
    const { container } = render(() => <Harness initialValue="step1" />);
    const preview = container.querySelector("[data-knit-preview-text='true']");
    if (!preview) throw new Error("expected preview block");
    fireEvent.click(preview);
    const textarea = screen.getByRole("textbox", {
      name: "Markdown editor",
    }) as HTMLTextAreaElement;

    fireEvent.input(textarea, { target: { value: "step2" } });
    expect(
      (screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement).value,
    ).toBe("step2");

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(
      (screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement).value,
    ).toBe("step1");

    const redoBtn = screen.getByRole("button", { name: "Redo" }) as HTMLButtonElement;
    expect(redoBtn.disabled).toBe(false);
    fireEvent.click(redoBtn);
    expect(
      (screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement).value,
    ).toBe("step2");
  });

  it("applies fixed height when autoResize is false", () => {
    const { container } = render(() => (
      <KnitMarkdownEditor
        value="fixed"
        onChange={() => {}}
        height={240}
        autoResize={false}
        renderPreview={(md) => <div>{md}</div>}
      />
    ));
    const canvas = container.querySelector(".knit-md-canvas") as HTMLElement | null;
    expect(canvas?.style.height).toBe("240px");
    expect(canvas?.style.maxHeight).toBe("");
  });

  it("moves to next block start on ArrowRight at block end and previous block end on ArrowLeft at block start", () => {
    const { container } = render(() => (
      <Harness initialValue={"# Heading\n\nParagraph text\n\n> End"} />
    ));
    const previews = container.querySelectorAll("[data-knit-preview-text='true']");
    fireEvent.click(previews[0] as Element);

    let ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("# Heading");

    // Does not move across blocks when a text selection is active
    ta.setSelectionRange(2, ta.value.length);
    fireEvent.keyDown(ta, { key: "ArrowRight" });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("# Heading");

    // ArrowRight at the end moves to the start of the next block
    ta.setSelectionRange(ta.value.length, ta.value.length);
    fireEvent.keyDown(ta, { key: "ArrowRight" });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("Paragraph text");
    expect(ta.selectionStart).toBe(0);
    expect(ta.selectionEnd).toBe(0);

    // ArrowLeft at the start moves back to the end of the previous block
    fireEvent.keyDown(ta, { key: "ArrowLeft" });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("# Heading");
    expect(ta.selectionStart).toBe("# Heading".length);
    expect(ta.selectionEnd).toBe("# Heading".length);
  });

  it("preserves horizontal position across heading, paragraph, and empty blocks on ArrowUp and ArrowDown", () => {
    // Blocks: [0: "## abcdefghi", 1: "", 2: "# Heading title", 3: "12345678\n90abcdef"]
    const initial = "## abcdefghi\n\n\n# Heading title\n\n12345678\n90abcdef";
    const { container } = render(() => <Harness initialValue={initial} />);
    const blocks = container.querySelectorAll("[data-knit-block-index]");
    expect(blocks).toHaveLength(4);

    // Start moving down from column 5 of block 0 ("## abcdefghi")
    const block0 = blocks[0]?.querySelector("[data-knit-preview-text='true']");
    fireEvent.click(block0 as Element);
    let ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("## abcdefghi");
    ta.setSelectionRange(5, 5);

    // 1st ArrowDown -> empty block (offset 0)
    fireEvent.keyDown(ta, { key: "ArrowDown" });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("");
    expect(ta.selectionStart).toBe(0);

    // 2nd ArrowDown -> preserves original horizontal position (col 5) in heading block
    fireEvent.keyDown(ta, { key: "ArrowDown" });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("# Heading title");
    expect(ta.selectionStart).toBe(5);

    // 3rd ArrowDown -> lands on col 5 of the first line of the multi-line block
    fireEvent.keyDown(ta, { key: "ArrowDown" });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("12345678\n90abcdef");
    expect(ta.selectionStart).toBe(5);

    // Repeated ArrowUp from col 5 of line 1 preserves col 5 back to block 0 across the empty block
    ta.setSelectionRange(5, 5);
    fireEvent.keyDown(ta, { key: "ArrowUp" });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("# Heading title");
    expect(ta.selectionStart).toBe(5);

    fireEvent.keyDown(ta, { key: "ArrowUp" });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("");
    expect(ta.selectionStart).toBe(0);

    fireEvent.keyDown(ta, { key: "ArrowUp" });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("## abcdefghi");
    expect(ta.selectionStart).toBe(5);
  });

  it("lands at column 0 when pressing ArrowUp from an empty block instead of jumping to line end", () => {
    const initial = "# abcdefghi\n\n\n## next";
    const { container } = render(() => <Harness initialValue={initial} />);
    const blocks = container.querySelectorAll("[data-knit-block-index]");
    expect(blocks).toHaveLength(3);

    // Click the empty block (index 1) to start editing
    const emptyBlock = blocks[1]?.querySelector("[data-knit-preview-text='true']");
    fireEvent.click(emptyBlock as Element);
    let ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("");
    expect(ta.selectionStart).toBe(0);

    // ArrowUp from an empty block lands at the start (offset 0) of the block above
    fireEvent.keyDown(ta, { key: "ArrowUp" });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("# abcdefghi");
    expect(ta.selectionStart).toBe(0);
  });

  it("resets preferred vertical column after horizontal movement", () => {
    const initial = "abcdefghij\n\n> 1234567890";
    const { container } = render(() => <Harness initialValue={initial} />);
    const previews = container.querySelectorAll("[data-knit-preview-text='true']");
    fireEvent.click(previews[0] as Element);

    let ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    ta.setSelectionRange(6, 6);
    fireEvent.keyDown(ta, { key: "ArrowDown" });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("> 1234567890");
    expect(ta.selectionStart).toBe(6);

    // Moving horizontally with ArrowLeft then pressing ArrowUp uses the new column (2)
    ta.setSelectionRange(2, 2);
    fireEvent.keyDown(ta, { key: "ArrowLeft" });
    fireEvent.keyDown(ta, { key: "ArrowUp" });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("abcdefghij");
    expect(ta.selectionStart).toBe(2);
  });

  it("matches visual X position when moving between paragraph and larger heading block", () => {
    const initial = "abcdefghij\n\n# Heading";
    const { container } = render(() => <Harness initialValue={initial} />);
    const previews = container.querySelectorAll("[data-knit-preview-text='true']");
    fireEvent.click(previews[0] as Element);

    let ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    ta.setSelectionRange(6, 6);

    // Mock layout with 10px per character for paragraphs and 20px per character for headings (knit-md-style-h1)
    const rectSpy = vi
      .spyOn(HTMLTextAreaElement.prototype, "getBoundingClientRect")
      .mockReturnValue(new DOMRect(100, 0, 400, 24));
    const origCreateRange = document.createRange.bind(document);
    const rangeSpy = vi.spyOn(document, "createRange").mockImplementation(() => {
      const range = origCreateRange();
      let startNode: Node | null = null;
      let startOff = 0;
      const origSetStart = range.setStart.bind(range);
      range.setStart = (node: Node, offset: number) => {
        startNode = node;
        startOff = offset;
        origSetStart(node, offset);
      };
      range.getClientRects = () => {
        const parentEl = startNode?.parentElement;
        const charWidth = parentEl?.className.includes("knit-md-style-h1") ? 20 : 10;
        const x = 100 + startOff * charWidth;
        const rect = new DOMRect(x, 0, charWidth, 24);
        return {
          0: rect,
          length: 1,
          item: (i: number) => (i === 0 ? rect : null),
          [Symbol.iterator]: function* () {
            yield rect;
          },
        } as unknown as DOMRectList;
      };
      return range;
    });

    try {
      // ArrowDown from paragraph offset 6 (X = 160px) lands at heading offset 3 (X = 160px at 20px/char)
      fireEvent.keyDown(ta, { key: "ArrowDown" });
      ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
      expect(ta.value).toBe("# Heading");
      expect(ta.selectionStart).toBe(3);

      // ArrowUp returns accurately to paragraph offset 6 (X = 160px)
      fireEvent.keyDown(ta, { key: "ArrowUp" });
      ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
      expect(ta.value).toBe("abcdefghij");
      expect(ta.selectionStart).toBe(6);
    } finally {
      rectSpy.mockRestore();
      rangeSpy.mockRestore();
    }
  });

  it("does not jump blocks when text is selected on ArrowUp/ArrowDown or shrinking selection with Shift+Arrow", () => {
    const initial = "# block0\n\nline1\nline2\n\n> block2";
    const { container } = render(() => <Harness initialValue={initial} />);
    const previews = container.querySelectorAll("[data-knit-preview-text='true']");
    fireEvent.click(previews[1] as Element);

    let ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("line1\nline2");

    // Without Shift: ArrowUp / ArrowDown does not jump across blocks while text is selected
    ta.setSelectionRange(0, 4);
    fireEvent.keyDown(ta, { key: "ArrowUp" });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("line1\nline2");

    ta.setSelectionRange(6, 11);
    fireEvent.keyDown(ta, { key: "ArrowDown" });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("line1\nline2");

    // Shift+ArrowUp: shrinking a forward selection from line 1 to line 2 does not enter multi-block selection
    ta.setSelectionRange(2, 9, "forward");
    fireEvent.keyDown(ta, { key: "ArrowUp", shiftKey: true });
    expect(screen.queryByText(/block(s)? selected/)).toBeNull();
    expect(
      (screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement).value,
    ).toBe("line1\nline2");

    // Shift+ArrowDown: shrinking a backward selection from line 2 to line 1 does not enter multi-block selection either
    ta.setSelectionRange(2, 9, "backward");
    fireEvent.keyDown(ta, { key: "ArrowDown", shiftKey: true });
    expect(screen.queryByText(/block(s)? selected/)).toBeNull();
  });

  it("resets preferred vertical position after Undo and on textarea mouseDown", () => {
    const initial = "abcdefghij\n\n> 1234567890";
    const { container } = render(() => <Harness initialValue={initial} />);
    const previews = container.querySelectorAll("[data-knit-preview-text='true']");
    fireEvent.click(previews[0] as Element);

    let ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    // Edit to push a history entry (caret at col 1)
    ta.setSelectionRange(1, 1);
    fireEvent.input(ta, { target: { value: "Xbcdefghij", selectionStart: 1, selectionEnd: 1 } });

    // ArrowDown from col 8 so preferredNavRef remembers col 8
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    ta.setSelectionRange(8, 8);
    fireEvent.keyDown(ta, { key: "ArrowDown" });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("> 1234567890");
    expect(ta.selectionStart).toBe(8);

    // Undo returns to block 0 offset 1 -> preferredNavRef is reset, so the next ArrowDown lands at col 1
    fireEvent.keyDown(ta, { key: "z", metaKey: true });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("abcdefghij");
    ta.setSelectionRange(1, 1);
    fireEvent.keyDown(ta, { key: "ArrowDown" });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("> 1234567890");
    expect(ta.selectionStart).toBe(1);

    // mouseDown also resets preferredNavRef
    ta.setSelectionRange(7, 7);
    fireEvent.mouseDown(ta);
    fireEvent.keyDown(ta, { key: "ArrowUp" });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("abcdefghij");
    expect(ta.selectionStart).toBe(7);
  });

  it("applies slash heading on first line of a paragraph after a block without inserting a leading blank line or losing the trailing blank space", () => {
    const initial = "# Existing heading\n\nPara 1\n\nLine 2";
    const { container } = render(() => <Harness initialValue={initial} />);
    const previews = container.querySelectorAll("[data-knit-preview-text='true']");
    expect(previews).toHaveLength(2);
    fireEvent.click(previews[1] as Element);

    let ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("Para 1\n\nLine 2");

    // Replace line 1 with "/h1" to open the slash menu
    ta.setSelectionRange(3, 3);
    fireEvent.input(ta, {
      target: { value: "/h1\n\nLine 2", selectionStart: 3, selectionEnd: 3 },
    });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;

    // Verify slash menu is visible and press Enter to apply Heading 1
    expect(screen.getByRole("menu", { name: "Insert block menu" })).toBeTruthy();
    fireEvent.keyDown(ta, { key: "Enter" });

    // No extra empty block is inserted before; 3 blocks remain (existing heading / new heading / Line 2)
    const blockEls = container.querySelectorAll("[data-knit-block-index]");
    expect(blockEls).toHaveLength(3);
    // The new heading is active with the caret at the end of "# " (offset 2)
    const activeTa = screen.getByRole("textbox", {
      name: "Markdown editor",
    }) as HTMLTextAreaElement;
    expect(activeTa.value).toBe("# ");
    expect(activeTa.selectionStart).toBe(2);
    expect(activeTa.selectionEnd).toBe(2);
    // The trailing "\n\n" separator after the new heading is preserved as a visual blank-after class
    expect(blockEls[1]?.className).toContain("knit-md-block-blank-after");
    expect(blockEls[2]?.querySelector("[data-knit-preview-text='true']")?.textContent).toBe(
      "Line 2",
    );
  });

  it("does not leave trailing newlines or spawn an empty block when merging the last block via Backspace", () => {
    const initial = "# Heading\n\nLast paragraph";
    const { container } = render(() => <Harness initialValue={initial} />);
    const previews = container.querySelectorAll("[data-knit-preview-text='true']");
    fireEvent.click(previews[1] as Element);

    const ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("Last paragraph");
    ta.setSelectionRange(0, 0);
    fireEvent.keyDown(ta, { key: "Backspace" });

    const mergedTa = screen.getByRole("textbox", {
      name: "Markdown editor",
    }) as HTMLTextAreaElement;
    expect(mergedTa.value).toBe("# HeadingLast paragraph");
    expect(container.querySelectorAll("[data-knit-block-index]")).toHaveLength(1);
  });

  it("handles keyboard shortcuts (Cmd/Ctrl+B/I/E/K, Tab/Shift+Tab, Escape)", () => {
    const { container } = render(() => <Harness initialValue="hello world" />);
    const preview = container.querySelector("[data-knit-preview-text='true']");
    if (!preview) throw new Error("expected preview");
    fireEvent.click(preview);

    let ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    ta.setSelectionRange(6, 11);
    fireEvent.keyDown(ta, { key: "b", metaKey: true });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("hello **world**");

    // Apply italic and code to the selection
    ta.setSelectionRange(0, 5);
    fireEvent.keyDown(ta, { key: "i", ctrlKey: true });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("*hello* **world**");

    ta.setSelectionRange(1, 6);
    fireEvent.keyDown(ta, { key: "e", metaKey: true });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("*`hello`* **world**");

    // Cmd+K opens the link popover, and Cancel closes it
    fireEvent.keyDown(ta, { key: "k", metaKey: true });
    expect(screen.getByLabelText("Link URL")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByLabelText("Link URL")).toBeNull();

    // Tab / Shift+Tab indents and outdents
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    fireEvent.input(ta, { target: { value: "- item" } });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    ta.setSelectionRange(0, 6);
    fireEvent.keyDown(ta, { key: "Tab" });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("  - item");

    ta.setSelectionRange(0, 8);
    fireEvent.keyDown(ta, { key: "Tab", shiftKey: true });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("- item");

    // Escape exits edit mode and returns to preview
    fireEvent.keyDown(ta, { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: "Markdown editor" })).toBeNull();
  });

  it("ignores Enter, Tab, Arrow, Backspace, Escape, and slash confirmation while IME is composing", () => {
    const { container } = render(() => <Harness initialValue={"# Heading\n\n- item"} />);
    const previews = container.querySelectorAll("[data-knit-preview-text='true']");
    fireEvent.click(previews[1] as Element);

    const ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("- item");

    const dispatchComposingKey = (key: string) => {
      const ev = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
      Object.defineProperty(ev, "isComposing", { value: true });
      ta.dispatchEvent(ev);
    };

    // Confirming IME composition with Enter at the end of a list does not trigger Smart Enter
    ta.setSelectionRange(6, 6);
    dispatchComposingKey("Enter");
    expect(ta.value).toBe("- item");

    // Tab does not indent while composing
    dispatchComposingKey("Tab");
    expect(ta.value).toBe("- item");

    // Backspace / ArrowUp / ArrowLeft at start does not merge with or move to the previous block
    ta.setSelectionRange(0, 0);
    dispatchComposingKey("Backspace");
    dispatchComposingKey("ArrowUp");
    dispatchComposingKey("ArrowLeft");
    expect(
      (screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement).value,
    ).toBe("- item");

    // Escape does not exit edit mode while composing
    dispatchComposingKey("Escape");
    expect(screen.getByRole("textbox", { name: "Markdown editor" })).toBeTruthy();

    // Even when the slash menu is open, Enter / Tab during IME composition does not confirm the command
    ta.setSelectionRange(3, 3);
    fireEvent.input(ta, { target: { value: "/h1", selectionStart: 3, selectionEnd: 3 } });
    expect(screen.getByRole("menu", { name: "Insert block menu" })).toBeTruthy();
    dispatchComposingKey("Enter");
    dispatchComposingKey("Tab");
    expect(
      (screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement).value,
    ).toBe("/h1");
    expect(screen.getByRole("menu", { name: "Insert block menu" })).toBeTruthy();
  });

  it("navigates slash menu with Arrow keys/Tab/Escape, triggers link/image actions, and hides image command without onUploadImages", () => {
    const onUploadImages = vi.fn(async () => []);
    const [upload, setUpload] = createSignal<
      ((files: File[]) => Promise<Array<{ url: string; alt?: string }>>) | undefined
    >(onUploadImages);
    const { container } = render(() => <Harness initialValue="" onUploadImages={upload()} />);
    const preview = container.querySelector("[data-knit-preview-text='true']");
    fireEvent.click(preview as Element);

    let ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    ta.setSelectionRange(1, 1);
    fireEvent.input(ta, { target: { value: "/", selectionStart: 1, selectionEnd: 1 } });

    const menu = screen.getByRole("menu", { name: "Insert block menu" });
    const items = menu.querySelectorAll("[role='menuitem']");
    expect(items.length).toBeGreaterThan(5);
    expect(items[0]?.className).toContain("knit-md-slash-item-active");
    expect(menu.textContent).toContain("Insert image");

    // ArrowUp wraps to the end, ArrowDown wraps back to the start
    fireEvent.keyDown(ta, { key: "ArrowUp" });
    expect(
      screen.getByRole("menu", { name: "Insert block menu" }).querySelectorAll("[role='menuitem']")[
        items.length - 1
      ]?.className,
    ).toContain("knit-md-slash-item-active");

    fireEvent.keyDown(ta, { key: "ArrowDown" });
    expect(
      screen
        .getByRole("menu", { name: "Insert block menu" })
        .querySelectorAll("[role='menuitem']")[0]?.className,
    ).toContain("knit-md-slash-item-active");

    // Escape closes the menu, and further input reopens it
    fireEvent.keyDown(ta, { key: "Escape" });
    expect(screen.queryByRole("menu", { name: "Insert block menu" })).toBeNull();

    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    ta.setSelectionRange(5, 5);
    fireEvent.input(ta, { target: { value: "/link", selectionStart: 5, selectionEnd: 5 } });
    expect(screen.getByRole("menu", { name: "Insert block menu" })).toBeTruthy();

    // Tab confirms /link -> opens the link popover
    fireEvent.keyDown(ta, { key: "Tab" });
    expect(screen.getByLabelText("Link URL")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    // Selecting /image triggers click() on the hidden file input
    const fileInput = container.querySelector("input[type='file']") as HTMLInputElement | null;
    if (!fileInput) throw new Error("expected hidden file input");
    const clickSpy = vi.spyOn(fileInput, "click").mockImplementation(() => {});
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    ta.setSelectionRange(6, 6);
    fireEvent.input(ta, { target: { value: "/image", selectionStart: 6, selectionEnd: 6 } });
    fireEvent.keyDown(ta, { key: "Enter" });
    expect(clickSpy).toHaveBeenCalledTimes(1);
    clickSpy.mockRestore();

    // "Insert image" is hidden when onUploadImages is not provided
    setUpload(undefined);
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    ta.setSelectionRange(1, 1);
    fireEvent.input(ta, { target: { value: "/", selectionStart: 1, selectionEnd: 1 } });
    expect(screen.getByRole("menu", { name: "Insert block menu" }).textContent).not.toContain(
      "Insert image",
    );
  });

  it("supports Shift+Arrow multi-block selection, copy, cut, and Escape clear via keyboard", async () => {
    const writeText = vi.fn(async () => {});
    const origClipboard = navigator.clipboard;
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    try {
      const { container } = render(() => <Harness initialValue={"# H1\n\nPara 1\n\n> Quote 2"} />);
      const previews = container.querySelectorAll("[data-knit-preview-text='true']");
      fireEvent.click(previews[0] as Element);

      const ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
      ta.setSelectionRange(ta.value.length, ta.value.length);

      // Shift+ArrowDown on the last line of block 0 enters multi-block selection for blocks 0..1
      fireEvent.keyDown(ta, { key: "ArrowDown", shiftKey: true });
      expect(screen.getByText(/2 blocks selected/)).toBeTruthy();

      const canvas = container.querySelector(".knit-md-canvas") as HTMLElement | null;
      if (!canvas) throw new Error("expected canvas");

      // Shift+ArrowDown extends to 3 blocks; Shift+ArrowUp shrinks back to 2 blocks
      fireEvent.keyDown(canvas, { key: "ArrowDown", shiftKey: true });
      expect(screen.getByText(/3 blocks selected/)).toBeTruthy();
      fireEvent.keyDown(canvas, { key: "ArrowUp", shiftKey: true });
      expect(screen.getByText(/2 blocks selected/)).toBeTruthy();

      // Cmd+C copies the selected Markdown text
      fireEvent.keyDown(canvas, { key: "c", metaKey: true });
      await vi.waitFor(() => {
        expect(writeText).toHaveBeenCalledWith("# H1\n\nPara 1");
      });

      // Escape clears the selection
      fireEvent.keyDown(canvas, { key: "Escape" });
      expect(screen.queryByText(/block(s)? selected/)).toBeNull();

      // Re-select and Cmd+X to cut (copy + delete)
      const nextPreviews = container.querySelectorAll("[data-knit-preview-text='true']");
      fireEvent.click(nextPreviews[0] as Element);
      const ta2 = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
      ta2.setSelectionRange(ta2.value.length, ta2.value.length);
      fireEvent.keyDown(ta2, { key: "ArrowDown", shiftKey: true });
      fireEvent.keyDown(canvas, { key: "x", metaKey: true });

      await vi.waitFor(() => {
        expect(
          (screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement).value,
        ).toBe("> Quote 2");
      });
    } finally {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: origClipboard,
      });
    }
  });

  it("handles image drag-and-drop, ignores non-image files, shows uploading status, and displays/clears upload errors", async () => {
    let resolveUpload: ((res: Array<{ url: string; alt?: string }>) => void) | null = null;
    const onUploadImages = vi.fn(
      () =>
        new Promise<Array<{ url: string; alt?: string }>>((resolve) => {
          resolveUpload = resolve;
        }),
    );

    const { container } = render(() => (
      <Harness initialValue="Body" onUploadImages={onUploadImages} />
    ));
    const root = container.querySelector(".knit-md-editor") as HTMLElement | null;
    if (!root) throw new Error("expected editor root");

    // Dropping non-image files alone is ignored
    const textFile = new File(["hello"], "note.txt", { type: "text/plain" });
    fireEvent.drop(root, { dataTransfer: { files: [textFile] } });
    expect(onUploadImages).not.toHaveBeenCalled();

    // Dropping 2 images + 1 non-image uploads only the 2 images and shows uploading status
    const img1 = new File(["1"], "a.png", { type: "image/png" });
    const img2 = new File(["2"], "b.jpg", { type: "image/jpeg" });
    fireEvent.drop(root, { dataTransfer: { files: [img1, textFile, img2] } });
    expect(onUploadImages).toHaveBeenCalledTimes(1);
    expect(onUploadImages).toHaveBeenCalledWith([img1, img2]);
    expect(screen.getByText("Uploading image...")).toBeTruthy();

    const resolve = resolveUpload as ((res: Array<{ url: string; alt?: string }>) => void) | null;
    resolve?.([
      { url: "https://cdn.example.com/a.png", alt: "A" },
      { url: "https://cdn.example.com/b.jpg", alt: "B" },
    ]);

    await vi.waitFor(() => {
      expect(screen.queryByText("Uploading image...")).toBeNull();
      const previewTexts = Array.from(
        container.querySelectorAll("[data-knit-preview-text='true']"),
      ).map((el) => el.textContent);
      expect(previewTexts).toContain("Body");
      expect(previewTexts).toContain("![A](https://cdn.example.com/a.png)");
      expect(
        (screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement).value,
      ).toContain("![B](https://cdn.example.com/b.jpg)");
    });

    // Shows an error message on upload failure and dismisses it via the close button
    onUploadImages.mockRejectedValueOnce(new Error("File size limit exceeded"));
    fireEvent.drop(root, { dataTransfer: { files: [img1] } });
    await vi.waitFor(() => {
      expect(screen.getByText("File size limit exceeded")).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("button", { name: "Dismiss upload error" }));
    expect(screen.queryByText("File size limit exceeded")).toBeNull();
  });

  it("applies toolbar formatting even when no block is active and blocks all edits in readOnly mode", () => {
    const onUploadImages = vi.fn(async () => [{ url: "https://cdn.example.com/x.png" }]);
    render(() => <Harness initialValue="Paragraph" />);

    // Clicking a toolbar button while inactive activates the last block and applies formatting
    fireEvent.click(screen.getByRole("button", { name: "Heading 2" }));
    const ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("## Paragraph");

    // In readOnly mode, clicks, toolbar actions, and drag-and-drop are all disabled
    cleanup();
    const { container } = render(() => (
      <KnitMarkdownEditor
        value="# Read-only"
        onChange={() => {}}
        readOnly
        onUploadImages={onUploadImages}
        renderPreview={(md) => <div>{md}</div>}
      />
    ));
    const preview = container.querySelector("[data-knit-preview-text='true']");
    fireEvent.click(preview as Element);
    expect(screen.queryByRole("textbox", { name: "Markdown editor" })).toBeNull();
    expect((screen.getByRole("button", { name: "Bold" }) as HTMLButtonElement).disabled).toBe(true);

    const root = container.querySelector(".knit-md-editor") as HTMLElement;
    const img = new File(["1"], "a.png", { type: "image/png" });
    fireEvent.drop(root, { dataTransfer: { files: [img] } });
    expect(onUploadImages).not.toHaveBeenCalled();
  });

  it("inserts link at end of last block when opened while inactive, pre-fills selection label, and restores focus on Escape", () => {
    const { container } = render(() => <Harness initialValue="# Doc" />);

    // Opening the link popover while inactive inserts at the end instead of the start
    fireEvent.click(screen.getByRole("button", { name: "Insert link" }));
    const urlInput = screen.getByLabelText("Link URL") as HTMLInputElement;
    const labelInput = screen.getByLabelText("Link display text") as HTMLInputElement;
    fireEvent.input(labelInput, { target: { value: "Ref" } });
    fireEvent.input(urlInput, { target: { value: "https://example.com" } });
    fireEvent.keyDown(urlInput, { key: "Enter" });

    let ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("# Doc[Ref](https://example.com)");

    // Pressing Cmd+K with text selected pre-fills the label, and Escape restores focus to the textarea
    ta.setSelectionRange(2, 5);
    fireEvent.keyDown(ta, { key: "k", metaKey: true });
    expect((screen.getByLabelText("Link display text") as HTMLInputElement).value).toBe("Doc");
    const urlInput2 = screen.getByLabelText("Link URL") as HTMLInputElement;
    fireEvent.keyDown(urlInput2, { key: "Escape" });
    expect(screen.queryByLabelText("Link URL")).toBeNull();
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(document.activeElement).toBe(ta);
    expect(container.querySelectorAll("[data-knit-block-index]")).toHaveLength(1);
  });

  it("maps click offset to raw markdown in rendered preview mode (editingPreview=false) and protects link/image clicks", async () => {
    const [raw] = ["## Heading"];
    const { container } = render(() => (
      <KnitMarkdownEditor
        value={raw}
        onChange={() => {}}
        defaultEditingPreview={false}
        renderPreview={() => (
          <div>
            <h2>Heading</h2>
            <a href="https://example.com" onClick={(e) => e.preventDefault()}>
              External link
            </a>
            <img src="https://cdn.example.com/a.png" alt="Figure" />
          </div>
        )}
      />
    ));

    // Clicking links or images inside rendered preview does not enter edit mode
    fireEvent.click(screen.getByText("External link"));
    expect(screen.queryByRole("textbox", { name: "Markdown editor" })).toBeNull();
    fireEvent.click(screen.getByRole("img", { name: "Figure" }));
    expect(screen.queryByRole("textbox", { name: "Markdown editor" })).toBeNull();

    // Clicking text maps back to the raw offset via mapRenderedOffsetToRawOffset
    const headingEl = screen.getByText("Heading");
    const textNode = headingEl.firstChild;
    if (!textNode) throw new Error("expected text node");
    const origCaretPos = (document as unknown as Record<string, unknown>).caretPositionFromPoint;
    (document as unknown as Record<string, unknown>).caretPositionFromPoint = () => ({
      offsetNode: textNode,
      offset: 1,
    });
    try {
      const block0 = container.querySelector("[data-knit-block-index='0']") as HTMLElement;
      fireEvent.click(block0, { clientX: 20, clientY: 12 });
      const ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
      await vi.waitFor(() => {
        expect(ta.selectionStart).toBe(4);
      });
    } finally {
      (document as unknown as Record<string, unknown>).caretPositionFromPoint = origCaretPos;
    }
  });

  it("supports full editing operations in raw source mode (livePreview=false)", () => {
    function RawHarness() {
      const [val, setVal] = createSignal("hello");
      return (
        <KnitMarkdownEditor
          value={val()}
          onChange={setVal}
          defaultLivePreview={false}
          renderPreview={(md) => <div>{md}</div>}
        />
      );
    }
    render(() => <RawHarness />);

    let ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("hello");

    // Apply bold via toolbar
    ta.setSelectionRange(0, 5);
    fireEvent.click(screen.getByRole("button", { name: "Bold" }));
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("**hello**");

    // Slash command + Smart Enter + Tab
    ta.setSelectionRange(13, 13);
    fireEvent.input(ta, {
      target: { value: "**hello**\n/ul", selectionStart: 13, selectionEnd: 13 },
    });
    expect(screen.getByRole("menu", { name: "Insert block menu" })).toBeTruthy();
    fireEvent.keyDown(ta, { key: "Enter" });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("**hello**\n- ");

    fireEvent.input(ta, {
      target: { value: "**hello**\n- item", selectionStart: 16, selectionEnd: 16 },
    });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    ta.setSelectionRange(16, 16);
    fireEvent.keyDown(ta, { key: "Enter" });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("**hello**\n- item\n- ");

    // Undo reverts the previous Smart Enter
    fireEvent.keyDown(ta, { key: "z", metaKey: true });
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("**hello**\n- item");
  });

  it("does not intercept plain text paste and splits multi-line pasted markdown cleanly", () => {
    const onUploadImages = vi.fn(async () => []);
    const { container } = render(() => (
      <Harness initialValue="start" onUploadImages={onUploadImages} />
    ));
    fireEvent.click(container.querySelector("[data-knit-preview-text='true']") as Element);

    let ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    const pasteEvent = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(pasteEvent, "clipboardData", { value: { files: [] } });
    const notCancelled = ta.dispatchEvent(pasteEvent);
    expect(notCancelled).toBe(true);
    expect(onUploadImages).not.toHaveBeenCalled();

    // onChange after pasting multi-line Markdown splits blocks cleanly and focuses the last block
    const pasted = "start\n\n# Heading\n\nend";
    ta.setSelectionRange(pasted.length, pasted.length);
    fireEvent.input(ta, {
      target: { value: pasted, selectionStart: pasted.length, selectionEnd: pasted.length },
    });
    expect(container.querySelectorAll("[data-knit-block-index]")).toHaveLength(3);
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("end");
  });

  it("does not trigger smart Enter inside code blocks and protects code/hr/image blocks on Backspace merge", () => {
    const initial = "```md\n- list inside code\n```\n\nBody";
    const { container } = render(() => <Harness initialValue={initial} />);
    const previews = container.querySelectorAll("[data-knit-preview-text='true']");
    expect(previews).toHaveLength(2);

    // Pressing Enter at the end of `- list inside code` inside a code block does not trigger Smart Enter
    fireEvent.click(previews[0] as Element);
    let ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    const lineEnd = "```md\n- list inside code".length;
    ta.setSelectionRange(lineEnd, lineEnd);
    const ev = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    const notPrevented = ta.dispatchEvent(ev);
    expect(notPrevented).toBe(true);
    expect(ta.value).toBe("```md\n- list inside code\n```");

    // Pressing Backspace at the start of a paragraph right after a code block moves focus to the code block without breaking its closing fence
    const nextPreview = container.querySelectorAll("[data-knit-preview-text='true']")[0];
    fireEvent.click(nextPreview as Element);
    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("Body");
    ta.setSelectionRange(0, 0);
    fireEvent.keyDown(ta, { key: "Backspace" });

    ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    expect(ta.value).toBe("```md\n- list inside code\n```");
    expect(container.querySelectorAll("[data-knit-block-index]")).toHaveLength(2);
  });

  it("handles empty editor boundary keys safely and syncs when value is updated externally", () => {
    const [externalValue, setExternalValue] = createSignal("");
    const { container } = render(() => (
      <KnitMarkdownEditor
        value={externalValue()}
        onChange={() => {}}
        renderPreview={(md) => <div>{md}</div>}
      />
    ));
    fireEvent.click(container.querySelector("[data-knit-preview-text='true']") as Element);
    const ta = screen.getByRole("textbox", { name: "Markdown editor" }) as HTMLTextAreaElement;
    ta.setSelectionRange(0, 0);
    fireEvent.keyDown(ta, { key: "Backspace" });
    fireEvent.keyDown(ta, { key: "ArrowUp" });
    fireEvent.keyDown(ta, { key: "ArrowDown" });
    expect(ta.value).toBe("");

    // Shrinking externally from multiple blocks to 1 block syncs display and stats without crashing
    setExternalValue("# A\n\nB\n\n> C");
    expect(container.querySelectorAll("[data-knit-block-index]")).toHaveLength(3);

    setExternalValue("one");
    expect(container.querySelectorAll("[data-knit-block-index]")).toHaveLength(1);
    expect(screen.getByText("3 chars · 1 line")).toBeTruthy();
  });

  it("supports partial messages overrides while falling back to English defaults", () => {
    const { container } = render(() => (
      <KnitMarkdownEditor
        value=""
        onChange={() => {}}
        renderPreview={(md) => <div>{md}</div>}
        messages={{
          placeholder: "日本語プレースホルダー",
          toolbar: { bold: "太字カスタム" },
          stats: (c, l) => `${c}文字・${l}行`,
        }}
      />
    ));

    expect(screen.getByText("日本語プレースホルダー")).toBeTruthy();
    expect(screen.getByRole("button", { name: "太字カスタム" })).toBeTruthy();
    // Unspecified keys fall back to English defaults
    expect(screen.getByRole("button", { name: "Italic" })).toBeTruthy();
    expect(screen.getByText("0文字・1行")).toBeTruthy();
    expect(container.querySelector("[data-knit-preview-text='true']")?.textContent).toBe(
      "日本語プレースホルダー",
    );
  });

  it("lays message layers over each other, later ones winning, skipping false layers", () => {
    render(() => (
      <KnitMarkdownEditor
        value=""
        onChange={() => {}}
        renderPreview={(md) => <div>{md}</div>}
        messages={[
          { toolbar: { bold: "太字", italic: "斜体" } },
          false,
          undefined,
          { toolbar: { bold: "強調" } },
        ]}
      />
    ));

    expect(screen.getByRole("button", { name: "強調" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "斜体" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Strikethrough" })).toBeTruthy();
  });

  it("ignores undefined keys in messages, prioritizes explicit props, and applies slash/insert overrides", () => {
    function Harness() {
      const [val, setVal] = createSignal("");
      return (
        <KnitMarkdownEditor
          value={val()}
          onChange={setVal}
          renderPreview={(md) => <div>{md}</div>}
          placeholder="Explicit placeholder"
          ariaLabel="Explicit aria label"
          messages={{
            placeholder: "From messages",
            ariaLabel: undefined,
            stats: undefined,
            toolbar: { bold: undefined },
            slashCommands: {
              table: { label: "表を挿入", description: "カスタム表", keywords: ["hyou"] },
            },
            insertDefaults: {
              bold: "強調テキスト",
            },
          }}
        />
      );
    }
    const { container } = render(() => <Harness />);

    expect(screen.getByText("Explicit placeholder")).toBeTruthy();
    expect(screen.getByText("0 chars · 1 line")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Bold" })).toBeTruthy();

    fireEvent.click(container.querySelector("[data-knit-preview-text='true']") as Element);
    const ta = screen.getByRole("textbox", { name: "Explicit aria label" }) as HTMLTextAreaElement;
    fireEvent.click(screen.getByRole("button", { name: "Bold" }));
    expect(ta.value).toBe("**強調テキスト**");

    // Translated slash command label and custom keywords are searchable
    fireEvent.input(ta, { target: { value: "/hyou" } });
    ta.setSelectionRange(5, 5);
    fireEvent.select(ta);
    expect(screen.getByText("表を挿入")).toBeTruthy();
  });
});
