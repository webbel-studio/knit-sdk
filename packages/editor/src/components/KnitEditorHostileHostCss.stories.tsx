import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { KnitMarkdownEditor } from "./KnitMarkdownEditor";

// Simulated events do not turn on the real :hover. `button:enabled` has the same specificity as
// `button:hover` and always matches.
const HOSTILE_HOST_CSS = `
button, input, textarea {
  color: red;
  background: lime;
}
button:enabled, input[type="text"], input[type="url"], textarea:enabled {
  color: red;
  background: lime;
  border-color: red;
}
`;

const AREA_OVERRIDE_CSS = `
.my-area .knit-md-tool-btn, .my-area .knit-md-link-btn-primary, .my-area .knit-md-link-input {
  color: rgb(1, 2, 3);
  background: rgb(4, 5, 6);
}
`;

const meta: Meta<typeof KnitMarkdownEditor> = {
  title: "Editor/KnitEditorHostileHostCss",
  component: KnitMarkdownEditor,
  args: { value: "", variant: "full", onChange: fn() },
  render: (args) => (
    <div className="my-area" data-knit-theme="light" style={{ maxWidth: 720 }}>
      <style>{HOSTILE_HOST_CSS}</style>
      <KnitMarkdownEditor {...args} />
    </div>
  ),
};

export default meta;
type Story = StoryObj<typeof KnitMarkdownEditor>;

const WHITE = "rgb(255, 255, 255)";
const FG = "rgb(17, 24, 39)";
const TRANSPARENT = "rgba(0, 0, 0, 0)";

async function openLinkPopover(canvasElement: HTMLElement) {
  await userEvent.click(within(canvasElement).getByRole("button", { name: /link/i }));
  const find = (selector: string) => {
    const el = canvasElement.querySelector<HTMLElement>(selector);
    if (!el) throw new Error(`Not found: ${selector}`);
    return el;
  };
  return {
    tool: find(".knit-md-tool-btn:enabled"),
    primary: find(".knit-md-link-btn-primary"),
    cancel: find(".knit-md-link-btn:not(.knit-md-link-btn-primary)"),
    input: find(".knit-md-link-input"),
  };
}

export const BeatsHostElementSelectors: Story = {
  play: async ({ canvasElement }) => {
    const { tool, primary, cancel, input } = await openLinkPopover(canvasElement);
    await expect(getComputedStyle(primary).color).toBe(WHITE);
    await expect(getComputedStyle(primary).backgroundColor).toBe(FG);
    for (const el of [cancel, input]) {
      await expect(getComputedStyle(el).color).toBe(FG);
      await expect(getComputedStyle(el).backgroundColor).toBe(WHITE);
      await expect(getComputedStyle(el).borderTopColor).toBe("rgb(229, 231, 235)");
    }
    await expect(getComputedStyle(tool).backgroundColor).toBe(TRANSPARENT);
    await expect(getComputedStyle(tool).color).toBe("rgb(107, 114, 128)");
  },
};

export const LosesToScopedOverrides: Story = {
  play: async ({ canvasElement }) => {
    // First in <head> is the weakest position: the override must win by specificity, not by order
    const style = document.createElement("style");
    style.textContent = `${AREA_OVERRIDE_CSS} .knit-md-tool-btn { transition: none !important; }`;
    document.head.prepend(style);
    try {
      const { tool, primary, input } = await openLinkPopover(canvasElement);
      for (const el of [tool, primary, input]) {
        await expect(getComputedStyle(el).color).toBe("rgb(1, 2, 3)");
        await expect(getComputedStyle(el).backgroundColor).toBe("rgb(4, 5, 6)");
      }
    } finally {
      style.remove();
    }
  },
};

export const TextareaBeatsHostElementSelectors: Story = {
  args: { value: "Body", defaultLivePreview: false },
  play: async ({ canvasElement }) => {
    const textarea = within(canvasElement).getByRole("textbox", { name: "Markdown editor" });
    await expect(getComputedStyle(textarea).color).toBe(FG);
    await expect(getComputedStyle(textarea).backgroundColor).toBe(TRANSPARENT);
  },
};

// No knit.css here: the editor alone has to go back to its light values, including the ones only it has
export const LightMarkerInsideDark: Story = {
  render: (args) => (
    <div data-knit-theme="dark">
      <KnitMarkdownEditor {...args} />
      {(["knit", "data-theme", "class"] as const).map((kind) => (
        <div
          key={kind}
          data-testid={kind}
          data-knit-theme={kind === "knit" ? "light" : undefined}
          data-theme={kind === "data-theme" ? "light" : undefined}
          className={kind === "class" ? "light" : undefined}
        >
          <KnitMarkdownEditor {...args} />
        </div>
      ))}
    </div>
  ),
  play: async ({ canvasElement }) => {
    const styleIn = (root: Element) => {
      const el = root.querySelector(".knit-md-editor");
      if (!el) throw new Error("Editor not found");
      return getComputedStyle(el);
    };
    const dark = styleIn(canvasElement);
    await expect(dark.backgroundColor).toBe("rgb(20, 23, 31)");
    for (const kind of ["knit", "data-theme", "class"]) {
      const light = styleIn(within(canvasElement).getByTestId(kind));
      await expect(light.backgroundColor).toBe(WHITE);
      await expect(light.color).toBe(FG);
      await expect(light.getPropertyValue("--knit-ed-preview-hover")).toBe(
        "rgba(17, 24, 39, 0.025)",
      );
    }
  },
};
