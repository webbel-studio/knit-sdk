import type { Meta, StoryObj } from "@storybook/react-vite";
import type { KnitActivePost } from "@webbel/knit-core";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { Composer } from "../primitives/Composer";
import {
  SAMPLE_COLLECTIONS,
  SAMPLE_POSTS,
  SAMPLE_TAGS,
  StoryKnitProvider,
} from "../stories/mockKnitApi";
import { KnitPostEditor } from "./KnitPostEditor";

const meta: Meta<typeof KnitPostEditor> = {
  title: "Components/KnitPostEditor",
  component: KnitPostEditor,
  tags: ["autodocs"],
  decorators: [
    (Story, { parameters }) => (
      <StoryKnitProvider mode="owner" mockOptions={parameters.mockOptions}>
        <div style={{ maxWidth: 760 }}>
          <Story />
        </div>
      </StoryKnitProvider>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof KnitPostEditor>;

export const CreateNewPost: Story = {
  args: {
    space: "default",
    availableCollections: SAMPLE_COLLECTIONS,
    availableTags: SAMPLE_TAGS,
    onSaved: fn(),
    onCancel: fn(),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByText("New post")).toBeVisible();

    const titleInput = canvas.getByPlaceholderText("Title (optional)");
    await userEvent.type(titleInput, "Storybook Setup Guide");

    const slugInput = canvas.getByPlaceholderText(
      "Slug (optional, auto-generated if empty, e.g. my-first-post)",
    );
    await userEvent.type(slugInput, "storybook-guide");

    // Click the live preview block to activate the body editor
    const placeholderEl = canvas.getByText(/Write your post/);
    const blockEl = placeholderEl.parentElement;
    if (!blockEl) throw new Error("Body block element not found");
    await userEvent.click(blockEl);
    const bodyInput = canvas.getByRole("textbox", { name: "Markdown editor" });
    await userEvent.type(bodyInput, "Adding body test #storybook.");

    // Auto tags are shown and can be excluded and restored
    await waitFor(() => {
      expect(canvas.getByRole("button", { name: "Exclude auto tag storybook" })).toBeVisible();
    });
    await userEvent.click(canvas.getByRole("button", { name: "Exclude auto tag storybook" }));
    await userEvent.click(canvas.getByRole("button", { name: "+ Restore #storybook" }));

    // Add a tag manually
    const tagInput = canvas.getByPlaceholderText("Add tag (Enter)");
    await userEvent.type(tagInput, "testing{Enter}");
    await expect(canvas.getByRole("button", { name: "Remove tag testing" })).toBeVisible();

    // Save with the publish button
    await userEvent.click(canvas.getByRole("button", { name: "Publish" }));
    await waitFor(() => {
      expect(args.onSaved).toHaveBeenCalledTimes(1);
    });
  },
};

export const EditExistingPost: Story = {
  args: {
    initialPost: SAMPLE_POSTS[0],
    availableCollections: SAMPLE_COLLECTIONS,
    availableTags: SAMPLE_TAGS,
    onSaved: fn(),
    onCancel: fn(),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Edit post")).toBeVisible();
    await expect(canvas.getByDisplayValue("Released Knit v0.1")).toBeVisible();

    await userEvent.click(canvas.getByRole("button", { name: "Publish & update" }));
    await waitFor(() => {
      expect(args.onSaved).toHaveBeenCalledTimes(1);
    });
  },
};

export const LockedCollection: Story = {
  args: {
    lockedCollection: "news/release",
    availableCollections: SAMPLE_COLLECTIONS,
    availableTags: SAMPLE_TAGS,
    onSaved: fn(),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Locked")).toBeVisible();
    await expect(canvas.getByText("news")).toBeVisible();
    await expect(canvas.getByText("release")).toBeVisible();
  },
};

const VERSION_FIELD_PARAMETERS = {
  mockOptions: {
    rootTypeFields: [{ key: "version", label: "Version", kind: "text", required: false }],
  },
};

/** Add a user-defined post type field via `children` (create) */
export const ExtraFieldOnNewPost: Story = {
  parameters: VERSION_FIELD_PARAMETERS,
  args: {
    space: "default",
    onSaved: fn(),
    children: <Composer.Field name="version" aria-label="Version" className="knit-input" />,
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(await canvas.findByRole("textbox", { name: "Version" }), "1.2.0");
    // For an empty body, click the placeholder's parent block to enter edit mode
    const block = canvas.getByText(/Write your post/).parentElement;
    if (!block) throw new Error("Body block element not found");
    await userEvent.click(block);
    await userEvent.type(canvas.getByRole("textbox", { name: "Markdown editor" }), "Body");
    await userEvent.click(canvas.getByRole("button", { name: "Publish" }));
    await waitFor(() =>
      expect(args.onSaved).toHaveBeenCalledWith(
        expect.objectContaining({ fields: { version: "1.2.0" } }),
      ),
    );
  },
};

/** When editing, the field starts pre-populated with the post's value */
export const ExtraFieldOnEdit: Story = {
  parameters: VERSION_FIELD_PARAMETERS,
  args: {
    space: "default",
    initialPost: { ...(SAMPLE_POSTS[0] as KnitActivePost), fields: { version: "0.9.0" } },
    onSaved: fn(),
    children: <Composer.Field name="version" aria-label="Version" className="knit-input" />,
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const input = await canvas.findByRole("textbox", { name: "Version" });
    await expect(input).toHaveValue("0.9.0");
    await userEvent.clear(input);
    await userEvent.type(input, "1.0.0");
    await userEvent.click(canvas.getByRole("button", { name: "Publish & update" }));
    await waitFor(() =>
      expect(args.onSaved).toHaveBeenCalledWith(
        expect.objectContaining({ fields: { version: "1.0.0" } }),
      ),
    );
  },
};

/** Only the title and body show; the rest keep their presets or natural defaults */
export const TitleAndBodyOnly: Story = {
  args: {
    space: "default",
    visibleFields: ["title"],
    defaultValues: { replyPolicy: "closed" },
    showDraftButton: false,
    onSaved: fn(),
    onCancel: fn(),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByPlaceholderText("Title (optional)")).toBeVisible();
    await expect(
      canvas.queryByPlaceholderText("Slug (optional, auto-generated if empty, e.g. my-first-post)"),
    ).toBeNull();
    await expect(canvas.queryByText("Tags")).toBeNull();
    await expect(canvas.queryByText("Comments")).toBeNull();
    await expect(canvas.queryByRole("button", { name: "Save draft" })).toBeNull();
    await expect(canvas.getByRole("button", { name: "Publish" })).toBeVisible();
  },
};
