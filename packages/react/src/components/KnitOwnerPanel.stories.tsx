import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { OwnerPanel } from "../primitives/OwnerPanel";
import { SiteAdmin } from "../primitives/SiteAdmin";
import { StoryKnitProvider } from "../stories/mockKnitApi";
import { KnitOwnerModeration } from "./KnitOwnerModeration";
import { KnitOwnerPanel } from "./KnitOwnerPanel";

const meta: Meta<typeof KnitOwnerPanel> = {
  title: "Components/KnitOwnerPanel",
  component: KnitOwnerPanel,
  tags: ["autodocs"],
  parameters: {
    layout: "fullscreen",
    docs: { story: { inline: false, iframeHeight: 600 } },
  },
};

export default meta;
type Story = StoryObj<typeof KnitOwnerPanel>;

function Harness({ onModerationChanged }: { onModerationChanged?: () => void }) {
  return (
    <StoryKnitProvider mode="owner">
      <SiteAdmin.Root>
        <div style={{ padding: 16 }}>
          <OwnerPanel.Trigger className="knit-btn knit-btn-secondary knit-btn-sm">
            Open panel
          </OwnerPanel.Trigger>
        </div>
        <KnitOwnerPanel onModerationChanged={onModerationChanged} />
      </SiteAdmin.Root>
    </StoryKnitProvider>
  );
}

export const ApprovePendingReply: Story = {
  render: (args) => <Harness onModerationChanged={args.onModerationChanged} />,
  args: { onModerationChanged: fn() },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "Open panel" }));
    await userEvent.click(await canvas.findByRole("button", { name: /^Moderation/ }));

    await waitFor(() => {
      expect(canvas.getByText(/This comment is pending approval/)).toBeVisible();
    });
    await userEvent.click(canvas.getByRole("button", { name: "Approve" }));
    await waitFor(() => {
      expect(canvas.getByText("Comment approved.")).toBeVisible();
    });
    await expect(args.onModerationChanged).toHaveBeenCalled();
  },
};

export const SpaceSettings: Story = {
  render: (args) => <Harness onModerationChanged={args.onModerationChanged} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "Open panel" }));
    const select = await canvas.findByLabelText("Default reply policy");
    await userEvent.selectOptions(select, "approval");
    await waitFor(() => {
      expect(canvas.getByText("Space settings saved.")).toBeVisible();
    });
  },
};

export const NotificationSettingsTab: Story = {
  render: () => <Harness />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "Open panel" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Notifications" }));
    const email = await canvas.findByLabelText("Replies to your posts / Email");
    await expect(email).not.toBeChecked();
    await userEvent.click(email);
    await waitFor(() => expect(email).toBeChecked());
  },
};

export const ModerationOnly: StoryObj<typeof KnitOwnerModeration> = {
  render: (args) => (
    <StoryKnitProvider mode="owner">
      <SiteAdmin.Root>
        <KnitOwnerModeration {...args} />
      </SiteAdmin.Root>
    </StoryKnitProvider>
  ),
  args: { initialTab: "blocks", onModerationChanged: fn() },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => {
      expect(canvas.getByText("Blocked User")).toBeVisible();
    });
    await userEvent.click(canvas.getByRole("button", { name: "Unblock" }));
    await waitFor(() => {
      expect(canvas.getByText("Unblocked Blocked User.")).toBeVisible();
    });
    await expect(args.onModerationChanged).toHaveBeenCalled();
  },
};
