import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent, within } from "storybook/test";
import { KnitMarkdownEditor, type KnitMarkdownEditorProps } from "./KnitMarkdownEditor";

function ControlledEditor(props: Omit<KnitMarkdownEditorProps, "renderPreview">) {
  const [value, setValue] = useState(props.value);
  return (
    <div style={{ maxWidth: 720 }}>
      <KnitMarkdownEditor
        {...props}
        value={value}
        onChange={(next) => {
          setValue(next);
          props.onChange(next);
        }}
        renderPreview={(md) => (
          <div
            data-testid="editor-preview"
            style={{
              padding: "6px 10px",
              borderRadius: 6,
              border: "1px dashed rgba(128, 128, 128, 0.45)",
              background: "rgba(128, 128, 128, 0.08)",
            }}
          >
            <div style={{ fontSize: 11, opacity: 0.7, marginBottom: 4 }}>
              renderPreview slot (rendered by KnitMarkdown etc. in production)
            </div>
            <div style={{ whiteSpace: "pre-wrap" }}>{md}</div>
          </div>
        )}
      />
    </div>
  );
}

const meta: Meta<typeof KnitMarkdownEditor> = {
  title: "Editor/KnitMarkdownEditor",
  component: KnitMarkdownEditor,
  tags: ["autodocs"],
  render: (args) => <ControlledEditor {...args} />,
};

export default meta;
type Story = StoryObj<typeof KnitMarkdownEditor>;

const SAFE_HTTPS_IMAGE_URL = "https://example.com/knit-editor-image.png";

export const FullVariant: Story = {
  args: {
    value: "# Sample Heading\n\nEdit **Markdown** in real time.",
    variant: "full",
    minHeight: 200,
    placeholder: "Write in Markdown...",
    onChange: fn(),
    onUploadImages: fn(async () => [{ url: SAFE_HTTPS_IMAGE_URL, alt: "uploaded" }]),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    // Click the editing preview block to activate the textarea
    const headingText = canvas.getByText("Sample Heading");
    const blockEl = headingText.closest("[data-knit-preview-text='true']") ?? headingText;
    await userEvent.click(blockEl);

    const textarea = canvas.getByRole("textbox", { name: "Markdown editor" });
    await userEvent.type(textarea, " updated");
    await expect(args.onChange).toHaveBeenCalled();
  },
};

export const CompactVariant: Story = {
  args: {
    value: "",
    variant: "compact",
    minHeight: 110,
    placeholder: "Write a comment...",
    onChange: fn(),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const placeholder = canvas.getByText("Write a comment...");
    const blockEl = placeholder.parentElement;
    if (!blockEl) throw new Error("Input block element not found");
    await userEvent.click(blockEl);

    const textarea = canvas.getByRole("textbox", { name: "Markdown editor" });
    await userEvent.type(textarea, "Compact editor input test");
    await expect(args.onChange).toHaveBeenLastCalledWith("Compact editor input test");
  },
};

export const ToolbarFormatting: Story = {
  args: {
    value: "Select text to apply formatting",
    variant: "full",
    minHeight: 180,
    defaultLivePreview: false,
    onChange: fn(),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const textarea = canvas.getByRole("textbox", { name: "Markdown editor" });
    await userEvent.click(textarea);
    await userEvent.click(canvas.getByRole("button", { name: "Bold" }));
    await expect(args.onChange).toHaveBeenCalled();
  },
};

export const ImagePreviewAndClick: Story = {
  args: {
    value: `![Inline editor image](${SAFE_HTTPS_IMAGE_URL})`,
    variant: "full",
    minHeight: 180,
    onChange: fn(),
    onImageClick: fn(),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const img = canvas.getByRole("img", { name: "Inline editor image" });
    await userEvent.click(img);
    await expect(args.onImageClick).toHaveBeenCalledWith(
      SAFE_HTTPS_IMAGE_URL,
      "Inline editor image",
    );
  },
};

export const DisabledState: Story = {
  args: {
    value: "Editor state while submitting or disabled",
    variant: "compact",
    disabled: true,
    onChange: fn(),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Editor state while submitting or disabled")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Bold" })).toBeDisabled();
  },
};

export const ReadOnlyState: Story = {
  args: {
    value: "# Read-Only Document\n\nThis document is view-only and cannot be edited.",
    variant: "full",
    readOnly: true,
    minHeight: 160,
    onChange: fn(),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const heading = canvas.getByText("Read-Only Document");
    await userEvent.click(heading);
    await expect(canvas.queryByRole("textbox", { name: "Markdown editor" })).toBeNull();
    await expect(canvas.getByRole("button", { name: "Bold" })).toBeDisabled();
  },
};

export const SlashMenuAndLink: Story = {
  args: {
    value: "",
    variant: "full",
    minHeight: 200,
    placeholder: "Type / to insert a block...",
    onChange: fn(),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const placeholder = canvas.getByText("Type / to insert a block...");
    await userEvent.click(placeholder.parentElement ?? placeholder);

    const textarea = canvas.getByRole("textbox", { name: "Markdown editor" });
    await userEvent.type(textarea, "/h2");
    await expect(canvas.getByRole("menu", { name: "Insert block menu" })).toBeVisible();
    await userEvent.keyboard("{Enter}");
    await userEvent.type(textarea, "Slash heading ");

    await userEvent.click(canvas.getByRole("button", { name: "Insert link" }));
    const labelInput = canvas.getByLabelText("Link display text");
    const urlInput = canvas.getByLabelText("Link URL");
    await userEvent.type(labelInput, "Docs");
    await userEvent.clear(urlInput);
    await userEvent.type(urlInput, "https://example.com");
    await userEvent.click(canvas.getByRole("button", { name: "Insert" }));
    await expect(args.onChange).toHaveBeenLastCalledWith(
      "## Slash heading [Docs](https://example.com)",
    );
  },
};

const toolbarButtons = (canvasElement: HTMLElement) =>
  [...canvasElement.querySelectorAll(".knit-md-toolbar-group .knit-md-tool-btn")].map((b) =>
    b.getAttribute("aria-label"),
  );
const separatorCount = (canvasElement: HTMLElement) =>
  canvasElement.querySelectorAll(".knit-md-toolbar-group .knit-md-tool-sep").length;

export const CompactShowsUndoRedo: Story = {
  args: { value: "", variant: "compact", onChange: fn() },
  play: async ({ canvasElement }) => {
    const labels = toolbarButtons(canvasElement);
    await expect(labels).toContain("Undo");
    await expect(labels).toContain("Redo");
    await expect(labels).not.toContain("Heading 1");
  },
};

export const VariantAddRemove: Story = {
  args: {
    value: "",
    variant: { base: "compact", add: ["heading", "table"], remove: ["quote"] },
    onChange: fn(),
  },
  play: async ({ canvasElement }) => {
    const labels = toolbarButtons(canvasElement);
    await expect(labels).toContain("Heading 1");
    await expect(labels).toContain("Heading 3");
    await expect(labels).toContain("Table");
    await expect(labels).not.toContain("Quote");
  },
};

export const VariantExactTools: Story = {
  args: { value: "", variant: ["bold", "link"], onChange: fn() },
  play: async ({ canvasElement }) => {
    await expect(toolbarButtons(canvasElement)).toEqual(["Bold", "Insert link"]);
    // Exactly one separator between the text group and the insert group
    await expect(separatorCount(canvasElement)).toBe(1);
  },
};

export const VariantNoTools: Story = {
  args: { value: "", variant: [], onChange: fn() },
  play: async ({ canvasElement }) => {
    await expect(toolbarButtons(canvasElement)).toEqual([]);
    await expect(separatorCount(canvasElement)).toBe(0);
  },
};
