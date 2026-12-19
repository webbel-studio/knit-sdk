import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { SAMPLE_POST_PRIMARY, StoryKnitProvider } from "../stories/mockKnitApi";
import { KnitPostDetail } from "./KnitPostDetail";

const meta: Meta<typeof KnitPostDetail> = {
  title: "Components/KnitPostDetail",
  component: KnitPostDetail,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof KnitPostDetail>;

const mainPost = SAMPLE_POST_PRIMARY;

export const OwnerWithComments: Story = {
  decorators: [
    (Story) => (
      <StoryKnitProvider mode="owner">
        <Story />
      </StoryKnitProvider>
    ),
  ],
  args: {
    initialPost: mainPost,
    showThread: true,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Released Knit v0.1")).toBeVisible();
    // The detail view cannot filter by collection, so no badge is shown even to the owner (collection is news/release)
    await expect(canvasElement.querySelectorAll(".knit-badge-collection")).toHaveLength(0);

    // Switch to edit mode and cancel
    await userEvent.click(
      canvas.getAllByRole("button", { name: "More actions" })[0] as HTMLElement,
    );
    await userEvent.click(canvas.getByRole("menuitem", { name: "Edit" }));
    await expect(await canvas.findByText("Edit post")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Cancel" }));
    await expect(canvas.queryByText("Edit post")).toBeNull();

    // Check the toast with the draft toggle
    await userEvent.click(
      canvas.getAllByRole("button", { name: "More actions" })[0] as HTMLElement,
    );
    await userEvent.click(canvas.getByRole("menuitem", { name: "Unpublish" }));
    await waitFor(() => {
      expect(canvas.getByText("Moved back to draft.")).toBeVisible();
    });
  },
};

export const GuestWithLightboxAndProfile: Story = {
  decorators: [
    (Story) => (
      <StoryKnitProvider mode="guest">
        <Story />
      </StoryKnitProvider>
    ),
  ],
  args: {
    initialPost: mainPost,
    showThread: true,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: "Sign in" })).toBeVisible();

    // Click the attached image to open the lightbox, then close it
    const attachmentImg = canvas.getByRole("img", { name: "Knit preview image" });
    await userEvent.click(attachmentImg);
    await expect(canvas.getByRole("dialog", { name: "Image preview" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Close" }));
    await expect(canvas.queryByRole("dialog", { name: "Image preview" })).toBeNull();

    // Click the author name to open the profile modal
    const authorButtons = canvas.getAllByRole("button", { name: /Knit Owner/ });
    const firstAuthorButton = authorButtons[0];
    if (!firstAuthorButton) throw new Error("Author button not found");
    await userEvent.click(firstAuthorButton);
    await expect(await canvas.findByRole("dialog", { name: "User profile" })).toBeVisible();
  },
};
