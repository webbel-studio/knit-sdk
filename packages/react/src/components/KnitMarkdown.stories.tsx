import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { KnitDefaultStyles } from "./KnitDefaultStyles";
import { KnitMarkdown } from "./KnitMarkdown";

const meta: Meta<typeof KnitMarkdown> = {
  title: "Components/KnitMarkdown",
  component: KnitMarkdown,
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div className="knit-root">
        <KnitDefaultStyles />
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof KnitMarkdown>;

export const RichContent: Story = {
  args: {
    content: [
      "# Knit Markdown Renderer",
      "",
      "Single line breaks also",
      "wrap naturally as `<br>`.",
      "",
      "- **Bold** / *Italic* / ~~Strikethrough~~",
      "- [External link](https://knit.example)",
      "- Inline code: `npm install @webbel/knit-react`",
      "",
      "> Blockquotes also support GFM.",
      "",
      "| Feature | Status |",
      "| --- | --- |",
      "| XSS sanitization | Enabled |",
      "| GFM tables | Enabled |",
    ].join("\n"),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Knit Markdown Renderer" })).toBeVisible();

    const externalLink = canvas.getByRole("link", { name: "External link" });
    await expect(externalLink).toHaveAttribute("target", "_blank");
    await expect(externalLink).toHaveAttribute("rel", "noopener noreferrer");

    await expect(canvas.getByRole("table")).toBeVisible();
    await expect(canvasElement.querySelector("br")).not.toBeNull();
  },
};

export const XssSanitization: Story = {
  args: {
    content: [
      "Safe text",
      "",
      "<script>window.__xss = true;</script>",
      "",
      '<img src="https://images.invalid/x.png" onerror="window.__xss = true" />',
      "",
      "[Dangerous link](javascript:alert(1))",
    ].join("\n"),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Safe text")).toBeVisible();
    await expect(canvasElement.querySelector("script")).toBeNull();

    const link = canvas.getByText("Dangerous link").closest("a");
    await expect(link?.getAttribute("href")).toBeNull();
  },
};

const SAFE_HTTPS_IMAGE_URL = "https://images.invalid/knit-preview.png";

export const ImageClickLightbox: Story = {
  args: {
    content: `Click the image to enlarge.\n\n![Preview image](${SAFE_HTTPS_IMAGE_URL})`,
    onImageClick: fn(),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const img = canvas.getByRole("img", { name: "Preview image" });
    await userEvent.click(img);
    await expect(args.onImageClick).toHaveBeenCalledWith(SAFE_HTTPS_IMAGE_URL, "Preview image");
  },
};

export const CustomComponents: Story = {
  args: {
    content: "## Custom heading\n\n`custom-code` replacement example",
    components: {
      h2: ({ children }) => (
        <h2 data-testid="custom-h2" style={{ color: "#2563eb" }}>
          ★ {children}
        </h2>
      ),
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const customHeading = canvas.getByTestId("custom-h2");
    await expect(customHeading).toHaveTextContent("★ Custom heading");
  },
};
