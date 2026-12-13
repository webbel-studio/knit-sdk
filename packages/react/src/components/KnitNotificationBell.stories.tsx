import type { Meta, StoryObj } from "@storybook/react-vite";
import { StrictMode } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { StoryKnitProvider } from "../stories/mockKnitApi";
import { KnitNotificationBell } from "./KnitNotificationBell";
import { KnitNotificationSettings } from "./KnitNotificationSettings";

const meta: Meta<typeof KnitNotificationBell> = {
  title: "Components/KnitNotificationBell",
  component: KnitNotificationBell,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <StoryKnitProvider mode="member">
        <div style={{ display: "flex", justifyContent: "flex-end", padding: 16, minHeight: 480 }}>
          <Story />
        </div>
      </StoryKnitProvider>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof KnitNotificationBell>;

export const ListAndMarkRead: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const badge = await canvas.findByTestId("knit-notification-badge");
    await expect(badge).toHaveTextContent("2");
    await userEvent.click(canvas.getByRole("button", { name: /Notifications/ }));
    await canvas.findByText("Taro Yamada replied to your post");
    await expect(canvas.getByText("This post is no longer available.")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Mark all as read" }));
    await waitFor(() =>
      expect(canvas.queryByTestId("knit-notification-badge")).not.toBeInTheDocument(),
    );
  },
};

export const Settings: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: /Notifications/ }));
    await userEvent.click(await canvas.findByRole("button", { name: "Settings" }));
    const emailToggle = await canvas.findByLabelText("Replies to your posts / Email");
    await expect(emailToggle).not.toBeChecked();
    await userEvent.click(emailToggle);
    await waitFor(() => expect(emailToggle).toBeChecked());
  },
};

export const AllSitesScopeAndReset: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: /Notifications/ }));
    await userEvent.click(await canvas.findByRole("button", { name: "Settings" }));
    const toggle = () => canvas.getByLabelText("Replies to your posts / Email");
    const scope = await canvas.findByLabelText("Apply to");
    // Turning it on for this site only does not change the all-sites view, which shows the all-sites value (off by default if unset)
    await userEvent.click(toggle());
    await waitFor(() => expect(toggle()).toBeChecked());
    await userEvent.selectOptions(scope, "global");
    await expect(toggle()).not.toBeChecked();
    await userEvent.selectOptions(scope, "site");
    await userEvent.click(canvas.getByRole("button", { name: "Use the all-sites settings here" }));
    await waitFor(() => expect(toggle()).not.toBeChecked());
  },
};

/** The panel stays on screen even when the bell is near the left edge */
export const PanelStaysInViewport: Story = {
  decorators: [
    (Story) => (
      // Check in Strict Mode, where the ref is attached twice, as in a host site's dev mode
      <StrictMode>
        <div style={{ position: "fixed", top: 16, left: 24 }}>
          <Story />
        </div>
      </StrictMode>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: /Notifications/ }));
    const panel = await canvas.findByRole("region", { name: "Notifications" });
    await waitFor(() => {
      const rect = panel.getBoundingClientRect();
      expect(rect.left).toBeGreaterThanOrEqual(0);
      expect(rect.right).toBeLessThanOrEqual(document.documentElement.clientWidth);
    });
  },
};

/** Settings placed standalone outside the bell (e.g. an admin page of a site without a bell) */
export const StandaloneSettings: Story = {
  render: () => <KnitNotificationSettings />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Notification settings")).toBeInTheDocument();
    await expect(canvasElement.querySelector(".knit-notif-settings.knit-root")).not.toBeNull();
  },
};
