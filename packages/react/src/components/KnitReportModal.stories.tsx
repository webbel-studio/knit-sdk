import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { SAMPLE_COMMENT_3, StoryKnitProvider } from "../stories/mockKnitApi";
import { KnitReportModal } from "./KnitReportModal";

const meta: Meta<typeof KnitReportModal> = {
  title: "Components/KnitReportModal",
  component: KnitReportModal,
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
type Story = StoryObj<typeof KnitReportModal>;

const targetComment = SAMPLE_COMMENT_3;

export const SubmitReportSuccess: Story = {
  decorators: [
    (Story) => (
      <StoryKnitProvider mode="member">
        <Story />
      </StoryKnitProvider>
    ),
  ],
  args: {
    comment: targetComment,
    onClose: fn(),
    onReported: fn(),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("dialog", { name: "Report comment" })).toBeVisible();

    // Switch the report reason, enter details and submit
    await userEvent.click(canvas.getByLabelText(/Harassment or abuse/));
    const detailInput = canvas.getByPlaceholderText("Provide any extra context or details...");
    await userEvent.type(detailInput, "Additional details for test report");
    await userEvent.click(canvas.getByRole("button", { name: "Submit report" }));

    await waitFor(() => {
      expect(canvas.getByText("Report submitted.")).toBeVisible();
    });
    await expect(args.onReported).toHaveBeenCalledTimes(1);
  },
};

export const AlreadyReportedError: Story = {
  decorators: [
    (Story) => (
      <StoryKnitProvider mode="member" mockOptions={{ reportErrorMode: "already_reported" }}>
        <Story />
      </StoryKnitProvider>
    ),
  ],
  args: {
    comment: targetComment,
    onClose: fn(),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Submit report" }));
    await waitFor(() => {
      expect(canvas.getByText("You have already reported this comment.")).toBeVisible();
    });
  },
};

export const RateLimitedError: Story = {
  decorators: [
    (Story) => (
      <StoryKnitProvider mode="member" mockOptions={{ reportErrorMode: "rate_limit" }}>
        <Story />
      </StoryKnitProvider>
    ),
  ],
  args: {
    comment: targetComment,
    onClose: fn(),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Submit report" }));
    await waitFor(() => {
      expect(canvas.getByText(/30 seconds/)).toBeVisible();
    });
  },
};
