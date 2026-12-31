import { cleanup, render, renderHook, screen } from "@solidjs/testing-library";
import { createSignal } from "solid-js";
import { afterEach, describe, expect, it } from "vitest";
import { KnitEditorDefaultStyles } from "./KnitEditorDefaultStyles";
import { KnitMarkdownEditor } from "./KnitMarkdownEditor";
import { createKnitMarkdownEditor, useKnitMarkdownEditor } from "./createKnitMarkdownEditor";

afterEach(() => {
  cleanup();
  for (const el of document.head.querySelectorAll("style[data-knit-editor-styles]")) {
    el.remove();
  }
});

describe("createKnitMarkdownEditor", () => {
  it("accepts accessor options and exposes reactive getter state", () => {
    const [value, setValue] = createSignal("# One\n\n> Two");
    const { result: editor } = renderHook(() =>
      createKnitMarkdownEditor(() => ({ value: value(), onChange: setValue })),
    );

    expect(editor.blocks.map((b) => b.raw)).toEqual(["# One", "> Two"]);
    expect(editor.livePreview).toBe(true);
    expect(editor.canUndo).toBe(false);

    // External value change is reflected through the getters and history.
    setValue("# One\n\n> Two\n\n- Three");
    expect(editor.blocks).toHaveLength(3);
    expect(editor.canUndo).toBe(true);

    editor.undo();
    expect(value()).toBe("# One\n\n> Two");
    expect(editor.canRedo).toBe(true);

    editor.toggleLivePreview();
    expect(editor.livePreview).toBe(false);
  });

  it("accepts plain-object options under the useKnitMarkdownEditor name", () => {
    const [value, setValue] = createSignal("hello");
    const { result: editor } = renderHook(() =>
      useKnitMarkdownEditor({ value: value(), onChange: setValue }),
    );
    expect(editor.stats.characters).toBe(5);
    expect(editor.activeBlockIndex).toBeNull();
  });
});

describe("KnitMarkdownEditor (Solid surface)", () => {
  it("merges class and className onto the editor root", () => {
    const { container } = render(() => (
      <KnitMarkdownEditor
        value="x"
        onChange={() => {}}
        class="from-class"
        className="from-class-name"
        renderPreview={(md) => <div>{md}</div>}
      />
    ));
    const root = container.querySelector(".knit-md-editor");
    expect(root?.className).toContain("from-class");
    expect(root?.className).toContain("from-class-name");
  });

  it("shows only the tools of the variant", () => {
    render(() => (
      <KnitMarkdownEditor
        value="x"
        onChange={() => {}}
        variant="compact"
        renderPreview={(md) => <div>{md}</div>}
      />
    ));
    expect(screen.getByRole("button", { name: "Bold" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Heading 1" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Insert table" })).toBeNull();
  });
});

describe("KnitEditorDefaultStyles", () => {
  it("injects the editor stylesheet once, with the nonce", () => {
    render(() => (
      <>
        <KnitEditorDefaultStyles styleNonce="test-nonce" />
        <KnitEditorDefaultStyles styleNonce="test-nonce" />
      </>
    ));
    const styles = document.head.querySelectorAll("style[data-knit-editor-styles]");
    expect(styles).toHaveLength(1);
    expect(styles[0]?.getAttribute("nonce")).toBe("test-nonce");
    expect(styles[0]?.textContent).toContain(".knit-md-editor");
  });

  it("injects nothing when injectStyles is false", () => {
    render(() => <KnitEditorDefaultStyles injectStyles={false} />);
    expect(document.head.querySelector("style[data-knit-editor-styles]")).toBeNull();
  });
});
