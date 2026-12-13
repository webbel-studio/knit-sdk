import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { SAMPLE_IMAGE_URL } from "../stories/mockKnitApi";
import { KnitImageLightbox } from "./KnitImageLightbox";

const meta: Meta<typeof KnitImageLightbox> = {
  title: "Components/KnitImageLightbox",
  component: KnitImageLightbox,
  tags: ["autodocs"],
  parameters: {
    layout: "fullscreen",
    docs: {
      story: {
        inline: false,
        iframeHeight: 480,
      },
    },
  },
};

export default meta;
type Story = StoryObj<typeof KnitImageLightbox>;

export const WithCaption: Story = {
  args: {
    src: SAMPLE_IMAGE_URL,
    alt: "Knit architecture preview",
    onClose: fn(),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("dialog", { name: "Image preview" })).toBeVisible();
    await expect(canvas.getByText("Knit architecture preview")).toBeVisible();

    await userEvent.click(canvas.getByRole("button", { name: "Close" }));
    await expect(args.onClose).toHaveBeenCalledTimes(1);
  },
};

export const CloseWithEscapeKey: Story = {
  args: {
    src: SAMPLE_IMAGE_URL,
    alt: "Close with Escape key test",
    onClose: fn(),
  },
  play: async ({ args }) => {
    await userEvent.keyboard("{Escape}");
    await expect(args.onClose).toHaveBeenCalledTimes(1);
  },
};

export const WithoutCaption: Story = {
  args: {
    src: SAMPLE_IMAGE_URL,
    onClose: fn(),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvasElement.querySelector(".knit-lightbox-caption")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Close preview" }));
    await expect(args.onClose).toHaveBeenCalledTimes(1);
  },
};
