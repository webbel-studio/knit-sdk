import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import {
  SAMPLE_COLLECTIONS,
  SAMPLE_POSTS,
  SAMPLE_TAGS,
  StoryKnitProvider,
  createBootstrap,
} from "../stories/mockKnitApi";
import { KnitPostList } from "./KnitPostList";

const meta: Meta<typeof KnitPostList> = {
  title: "Components/KnitPostList",
  component: KnitPostList,
  tags: ["autodocs"],
  args: { space: "default" },
};

export default meta;
type Story = StoryObj<typeof KnitPostList>;

const initialPostsResponse = {
  items: SAMPLE_POSTS,
  nextCursor: null,
  hasMore: false,
};

const initialCollectionsResponse = {
  collections: SAMPLE_COLLECTIONS,
  tags: SAMPLE_TAGS,
};

export const OwnerView: Story = {
  decorators: [
    (Story) => (
      <StoryKnitProvider mode="owner">
        <Story />
      </StoryKnitProvider>
    ),
  ],
  args: {
    initialPosts: initialPostsResponse,
    initialCollections: initialCollectionsResponse,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Owner toolbar and post list are shown
    await expect(canvas.getByText("Owner")).toBeVisible();
    await expect(canvas.getByText("Released Knit v0.1")).toBeVisible();

    // Open and close the new post form
    await userEvent.click(canvas.getByRole("button", { name: "+ New post" }));
    await expect(await canvas.findByPlaceholderText("Title (optional)")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Cancel" }));
    await expect(canvas.queryByPlaceholderText("Title (optional)")).toBeNull();

    // Tag filter and clear
    await userEvent.click(canvas.getByRole("button", { name: "#architecture" }));
    await waitFor(() => {
      expect(canvas.getByText("Tag filter:")).toBeVisible();
    });
    await expect(canvas.getByText("Headless Hooks design notes")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "#architecture ×" }));
    await waitFor(() => {
      expect(canvas.getByText("Released Knit v0.1")).toBeVisible();
    });
  },
};

export const GuestView: Story = {
  decorators: [
    (Story) => (
      <StoryKnitProvider mode="guest">
        <Story />
      </StoryKnitProvider>
    ),
  ],
  args: {
    initialPosts: {
      items: SAMPLE_POSTS.filter((p) => p.status === "published"),
      nextCursor: null,
      hasMore: false,
    },
    initialCollections: initialCollectionsResponse,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: "Sign in" })).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "+ New post" })).toBeNull();
    await expect(canvas.getByText("Released Knit v0.1")).toBeVisible();
    await expect(canvas.getByText("Powered by Knit")).toBeVisible();
  },
};

/** Cards show excerpts and link to the post page */
export const ExcerptList: Story = {
  decorators: GuestView.decorators,
  args: { ...GuestView.args, bodyDisplay: "excerpt", postBasePath: "/posts" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Released Knit v0.1" })).toHaveAttribute(
      "href",
      "/posts/knit-v0-1-release",
    );
    await expect(canvas.queryByRole("link", { name: "official site" })).toBeNull();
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
          <Story />
        </StoryKnitProvider>
      );
    },
  ],
  args: GuestView.args,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Released Knit v0.1")).toBeVisible();
    await expect(canvas.queryByText("Powered by Knit")).toBeNull();
  },
};

export const CollectionPrefixFilter: Story = {
  decorators: [
    (Story) => (
      <StoryKnitProvider mode="owner">
        <Story />
      </StoryKnitProvider>
    ),
  ],
  args: {
    collectionPrefix: "news",
    initialPosts: {
      items: SAMPLE_POSTS.filter((p) => p.collection.startsWith("news")),
      nextCursor: null,
      hasMore: false,
    },
    initialCollections: initialCollectionsResponse,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("news/*")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "All in news" })).toBeVisible();
  },
};

const fixedCollectionPosts = SAMPLE_POSTS.filter((p) => p.collection === "news/release");
const fixedCollectionArgs = {
  collection: "news/release",
  initialPosts: {
    items: fixedCollectionPosts,
    nextCursor: null,
    hasMore: false,
  },
  initialCollections: initialCollectionsResponse,
};

// A fixed collection is the same for every post, so it is not shown on cards, only to the owner in the toolbar
export const FixedCollectionOwner: Story = {
  decorators: [
    (Story) => (
      <StoryKnitProvider mode="owner" mockOptions={{ posts: fixedCollectionPosts }}>
        <Story />
      </StoryKnitProvider>
    ),
  ],
  args: fixedCollectionArgs,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Released Knit v0.1")).toBeVisible();
    const badges = canvasElement.querySelectorAll(".knit-badge-collection");
    await expect(badges).toHaveLength(1);
    await expect(badges[0]?.closest(".knit-toolbar")).not.toBeNull();
    await expect(badges[0]).toHaveTextContent("news/release");
  },
};

export const FixedCollectionReader: Story = {
  decorators: [
    (Story) => (
      <StoryKnitProvider mode="guest" mockOptions={{ posts: fixedCollectionPosts }}>
        <Story />
      </StoryKnitProvider>
    ),
  ],
  args: fixedCollectionArgs,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Released Knit v0.1")).toBeVisible();
    await expect(canvasElement.querySelectorAll(".knit-badge-collection")).toHaveLength(0);
  },
};

export const EmptyOwner: Story = {
  decorators: [
    (Story) => (
      <StoryKnitProvider mode="owner" mockOptions={{ posts: [] }}>
        <Story />
      </StoryKnitProvider>
    ),
  ],
  args: {
    initialPosts: {
      items: [],
      nextCursor: null,
      hasMore: false,
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Create first post" }));
    await expect(await canvas.findByPlaceholderText("Title (optional)")).toBeVisible();
  },
};
