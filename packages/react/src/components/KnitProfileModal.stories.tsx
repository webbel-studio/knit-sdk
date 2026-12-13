import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
  DELETED_USER_PROFILE,
  MEMBER_USER,
  OTHER_USER_PROFILE,
  StoryKnitProvider,
} from "../stories/mockKnitApi";
import { KnitProfileModal } from "./KnitProfileModal";

const meta: Meta<typeof KnitProfileModal> = {
  title: "Components/KnitProfileModal",
  component: KnitProfileModal,
  tags: ["autodocs"],
  parameters: {
    layout: "fullscreen",
    docs: {
      story: {
        inline: false,
        iframeHeight: 560,
      },
    },
  },
};

export default meta;
type Story = StoryObj<typeof KnitProfileModal>;

export const SelfProfileEditAndDangerZone: Story = {
  decorators: [
    (Story) => (
      <StoryKnitProvider mode="member">
        <Story />
      </StoryKnitProvider>
    ),
  ],
  args: {
    userId: MEMBER_USER.id,
    initialProfile: MEMBER_USER,
    onClose: fn(),
    onProfileUpdated: fn(),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Taro Yamada")).toBeVisible();

    // Switch to edit mode, change the display name and save
    await userEvent.click(canvas.getByRole("button", { name: "Edit profile" }));
    const nameInput = canvas.getByLabelText("Display name *");
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, "Taro Updated");
    await userEvent.click(canvas.getByRole("button", { name: "Save profile" }));

    await waitFor(() => {
      expect(canvas.getByText("Profile updated.")).toBeVisible();
    });
    await expect(args.onProfileUpdated).toHaveBeenCalledTimes(1);

    // Check that the checkbox in the account deletion confirmation is linked
    await userEvent.click(canvas.getByRole("button", { name: "Delete account..." }));
    const deleteBtn = canvas.getByRole("button", { name: "Delete account" });
    await expect(deleteBtn).toBeDisabled();
    await userEvent.click(canvas.getByLabelText("I understand this action cannot be undone"));
    await expect(deleteBtn).toBeEnabled();
  },
};

export const OwnerViewingOtherUser: Story = {
  decorators: [
    (Story) => (
      <StoryKnitProvider mode="owner">
        <Story />
      </StoryKnitProvider>
    ),
  ],
  args: {
    userId: OTHER_USER_PROFILE.id,
    initialProfile: OTHER_USER_PROFILE,
    onClose: fn(),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Hanako Sato")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Block on this site" })).toBeVisible();
  },
};

export const DeletedUser: Story = {
  decorators: [
    (Story) => (
      <StoryKnitProvider mode="guest">
        <Story />
      </StoryKnitProvider>
    ),
  ],
  args: {
    userId: DELETED_USER_PROFILE.id,
    initialProfile: DELETED_USER_PROFILE,
    onClose: fn(),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Deleted")).toBeVisible();
  },
};
