import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
  SAMPLE_COMMENT_1,
  SAMPLE_COMMENT_2,
  SAMPLE_DELETED_COMMENT,
  SAMPLE_POST_PRIMARY,
  StoryKnitProvider,
  createBootstrap,
} from "../stories/mockKnitApi";
import { KnitThreadItem, KnitThreadSection } from "./KnitThreadSection";

const meta: Meta<typeof KnitThreadSection> = {
  title: "Components/KnitThreadSection",
  component: KnitThreadSection,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof KnitThreadSection>;

const activePost = SAMPLE_POST_PRIMARY;
const closedPost = { ...activePost, replyPolicy: "closed" as const };

export const MemberThreadedComments: Story = {
  decorators: [
    (Story) => (
      <StoryKnitProvider mode="member">
        <div style={{ maxWidth: 720 }}>
          <Story />
        </div>
      </StoryKnitProvider>
    ),
  ],
  args: {
    post: activePost,
    onReplyCountChange: fn(),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Wait for existing comments and nested replies to render asynchronously
    await waitFor(() => {
      expect(canvas.getByText("Headless Hooks")).toBeVisible();
    });
    await expect(canvas.getByText("Comments (3)")).toBeVisible();
    await expect(canvas.getByText(/Please try it out and share your feedback/)).toBeVisible();

    // Post a new comment (click the preview block to activate the editor)
    const placeholderEl = canvas.getByText(/Write a comment/);
    const blockEl = placeholderEl.parentElement;
    if (!blockEl) throw new Error("Comment input block element not found");
    await userEvent.click(blockEl);
    const textarea = canvas.getByRole("textbox", { name: "Markdown editor" });
    await userEvent.type(textarea, "New comment from Storybook!");
    await userEvent.click(canvas.getByRole("button", { name: "Post comment" }));

    await waitFor(() => {
      expect(canvas.getByText("Comment posted.")).toBeVisible();
    });
    await expect(canvas.getByText("New comment from Storybook!")).toBeVisible();

    // Open the report modal for another user's comment, then close it
    // Comment actions live in each comment's "⋯" menu; the newest one is our own (no Report), so find one that has it
    let reportItem: HTMLElement | null = null;
    for (const menuButton of canvas.getAllByRole("button", { name: "More actions" })) {
      await userEvent.click(menuButton);
      reportItem = canvas.queryByRole("menuitem", { name: "Report" });
      if (reportItem) break;
      await userEvent.click(menuButton);
    }
    if (!reportItem) throw new Error("Report action not found");
    await userEvent.click(reportItem);
    await expect(await canvas.findByRole("dialog", { name: "Report comment" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Cancel" }));
    await expect(canvas.queryByRole("dialog", { name: "Report comment" })).toBeNull();
  },
};

export const GuestView: Story = {
  decorators: [
    (Story) => (
      <StoryKnitProvider mode="guest">
        <div style={{ maxWidth: 720 }}>
          <Story />
        </div>
      </StoryKnitProvider>
    ),
  ],
  args: {
    post: activePost,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => {
      expect(canvas.getByText("Comments (3)")).toBeVisible();
    });
    await expect(canvas.getByRole("button", { name: "Sign in to comment" })).toBeVisible();
    await expect(canvas.getByText("Powered by Knit")).toBeVisible();
  },
};

/** Paid-plan site: the credit is hidden when the server returns branding.required = false */
export const BrandingNotRequired: Story = {
  decorators: [
    (Story) => {
      const bootstrap = createBootstrap("guest");
      return (
        <StoryKnitProvider
          mode="guest"
          mockOptions={{
            bootstrap: { ...bootstrap, site: { ...bootstrap.site, branding: { required: false } } },
          }}
        >
          <div style={{ maxWidth: 720 }}>
            <Story />
          </div>
        </StoryKnitProvider>
      );
    },
  ],
  args: {
    post: activePost,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => {
      expect(canvas.getByText("Comments (3)")).toBeVisible();
    });
    await expect(canvas.queryByText("Powered by Knit")).toBeNull();
  },
};

export const CommentsClosed: Story = {
  decorators: [
    (Story) => (
      <StoryKnitProvider mode="member">
        <div style={{ maxWidth: 720 }}>
          <Story />
        </div>
      </StoryKnitProvider>
    ),
  ],
  args: {
    post: closedPost,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Comments are closed for this post.")).toBeVisible();
  },
};

export const BlockedUserComposer: Story = {
  decorators: [
    (Story) => (
      <StoryKnitProvider mode="blocked">
        <div style={{ maxWidth: 720 }}>
          <Story />
        </div>
      </StoryKnitProvider>
    ),
  ],
  args: {
    post: activePost,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText("You are restricted from posting or editing comments on this site."),
    ).toBeVisible();
  },
};

export const ThreadItemVariants: Story = {
  render: () => {
    const onReply = fn();
    const onEdit = fn();
    const onDelete = fn();
    const onReport = fn();
    return (
      <div className="knit-root" style={{ maxWidth: 720, display: "grid", gap: 12 }}>
        <KnitThreadItem
          post={SAMPLE_COMMENT_1}
          depth={0}
          maxDepth={1}
          canReply
          canEdit
          canDelete
          canReport={false}
          canBlockAuthor={false}
          onReply={onReply}
          onEdit={onEdit}
          onDelete={onDelete}
        />
        <KnitThreadItem
          post={SAMPLE_COMMENT_2}
          depth={1}
          maxDepth={1}
          canReply={false}
          canEdit={false}
          canDelete={false}
          canReport
          canBlockAuthor={false}
          onReport={onReport}
        />
        <KnitThreadItem
          post={SAMPLE_DELETED_COMMENT}
          depth={0}
          maxDepth={1}
          canReply={false}
          canEdit={false}
          canDelete={false}
          canReport={false}
          canBlockAuthor={false}
        />
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("[Deleted comment]")).toBeVisible();
    await expect(canvas.getByText("Edited")).toBeVisible();
  },
};
