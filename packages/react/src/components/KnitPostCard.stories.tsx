import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { SAMPLE_POST_DRAFT, SAMPLE_POST_PRIMARY } from "../stories/mockKnitApi";
import { KnitEmptyState, KnitPostCard } from "./KnitPostList";

const meta: Meta<typeof KnitPostCard> = {
  title: "Components/KnitPostCard",
  component: KnitPostCard,
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div className="knit-root" style={{ maxWidth: 720 }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof KnitPostCard>;

const publishedPost = SAMPLE_POST_PRIMARY;
const draftPost = SAMPLE_POST_DRAFT;

export const PublishedOwnerCard: Story = {
  args: {
    post: publishedPost,
    postHref: `/posts/${publishedPost.slug}`,
    isOwner: true,
    onEdit: fn(),
    onDelete: fn(),
    onToggleStatus: fn(),
    onImageClick: fn(),
    onTagClick: fn(),
    onCollectionClick: fn(),
    onAuthorClick: fn(),
    showCommentCount: true,
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Released Knit v0.1")).toBeVisible();
    await expect(canvas.getByText("3 comments")).toBeVisible();

    await userEvent.click(canvas.getByRole("button", { name: "#release" }));
    await expect(args.onTagClick).toHaveBeenCalledWith("release");

    await userEvent.click(canvas.getByRole("button", { name: "news/release" }));
    await expect(args.onCollectionClick).toHaveBeenCalledWith("news/release");

    // Owner actions live in the "⋯" menu
    await userEvent.click(canvas.getByRole("button", { name: "More actions" }));
    await userEvent.click(canvas.getByRole("menuitem", { name: "Edit" }));
    await expect(args.onEdit).toHaveBeenCalledWith(publishedPost);

    await userEvent.click(canvas.getByRole("button", { name: "More actions" }));
    await userEvent.click(canvas.getByRole("menuitem", { name: "Unpublish" }));
    await expect(args.onToggleStatus).toHaveBeenCalledWith(publishedPost);
  },
};

export const DraftCard: Story = {
  args: {
    post: draftPost,
    isOwner: true,
    onToggleStatus: fn(),
    onEdit: fn(),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Draft")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "More actions" }));
    await userEvent.click(canvas.getByRole("menuitem", { name: "Publish" }));
    await expect(args.onToggleStatus).toHaveBeenCalledWith(draftPost);
  },
};

export const ExcerptFromBody: Story = {
  args: {
    post: { ...publishedPost, attachments: [] },
    postHref: `/posts/${publishedPost.slug}`,
    isOwner: false,
    bodyDisplay: "excerpt",
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/We have released Knit v0\.1/)).toBeVisible();
    await expect(canvas.getByRole("link", { name: /Read more/ })).toBeVisible();
  },
};

export const ExcerptShortLength: Story = {
  args: { ...ExcerptFromBody.args, excerptLength: 40 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/^We have released.*…$/)).toBeVisible();
  },
};

export const ExcerptWrittenByAdmin: Story = {
  args: {
    ...ExcerptFromBody.args,
    post: { ...publishedPost, excerpt: "A summary written by the admin." },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("A summary written by the admin.")).toBeVisible();
  },
};

export const ExcerptWithBodyImage: Story = {
  args: {
    ...ExcerptFromBody.args,
    post: {
      ...publishedPost,
      attachments: [],
      // Body images must be http(s) or relative: the `data:` sample images are not rendered
      body: "A post with a picture.\n\n![Screenshot](https://images.invalid/knit-preview.png)",
    },
    onImageClick: fn(),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Screenshot" }));
    await expect(args.onImageClick).toHaveBeenCalled();
  },
};

export const EmptyStateOwner: Story = {
  render: () => {
    const onCreateClick = fn();
    return <KnitEmptyState isOwner onCreateClick={onCreateClick} />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("No posts yet")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Create first post" })).toBeVisible();
  },
};

export const EmptyStateGuest: Story = {
  render: () => <KnitEmptyState isOwner={false} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("No published posts yet.")).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Create first post" })).toBeNull();
  },
};
