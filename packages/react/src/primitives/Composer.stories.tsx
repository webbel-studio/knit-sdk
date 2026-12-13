import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { StoryKnitProvider } from "../stories/mockKnitApi";
import { Composer } from "./Composer";

const meta: Meta = {
  title: "Primitives/Composer",
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj;

export const MinimalCustomReply: Story = {
  render: () => {
    const onSubmit = fn(async () => undefined);
    return (
      <StoryKnitProvider mode="guest">
        <div style={{ maxWidth: 640 }}>
          <Composer.Root parentId="post_1" space="default" persistDraft onSubmit={onSubmit}>
            <Composer.Editor variant="compact" placeholder="Write a reply..." />
            <Composer.Error />
            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}>
              <Composer.Submit>
                {({ isAuthenticated, isSubmitting, isAuthenticating }) =>
                  isAuthenticated
                    ? isSubmitting
                      ? "Sending..."
                      : "Reply"
                    : isAuthenticating
                      ? "Signing in..."
                      : "Sign in to reply"
                }
              </Composer.Submit>
            </div>
          </Composer.Root>
        </div>
      </StoryKnitProvider>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: "Sign in to reply" })).toBeVisible();
    await expect(canvas.queryByText("Your draft will be preserved after signing in")).toBeNull();
  },
};

const DEVLOG_FIELDS = [
  { key: "version", label: "Version", kind: "text" as const, required: true },
  {
    key: "stage",
    label: "Stage",
    kind: "select" as const,
    required: false,
    options: ["alpha", "beta"],
  },
  { key: "build", label: "Build", kind: "number" as const, required: false },
  { key: "pinned", label: "Pinned", kind: "boolean" as const, required: false, default: true },
  { key: "releasedOn", label: "Released on", kind: "date" as const, required: false },
  { key: "notes", label: "Notes", kind: "longText" as const, required: false },
];

/** Example of an integrating site laying out a post type's user-defined fields with `Composer.Field` */
export const UserDefinedFields: Story = {
  render: () => {
    const onSaved = fn();
    return (
      <StoryKnitProvider mode="owner" mockOptions={{ rootTypeFields: DEVLOG_FIELDS }}>
        <div style={{ maxWidth: 640, display: "grid", gap: 8 }}>
          <Composer.Root space="default" onSaved={onSaved} data-testid="composer">
            <Composer.TitleInput placeholder="Title" aria-label="Title" />
            {DEVLOG_FIELDS.map((field) => (
              <div key={field.key} style={{ display: "flex", gap: 8 }}>
                <label htmlFor={`field-${field.key}`}>{field.label}</label>
                <Composer.Field id={`field-${field.key}`} name={field.key} />
              </div>
            ))}
            <Composer.Field name="missing" aria-label="Missing" />
            <Composer.Field name="version">
              {({ value }) => <output data-testid="version-preview">{String(value ?? "")}</output>}
            </Composer.Field>
            <Composer.Editor variant="compact" placeholder="Body" />
            <Composer.Error />
            <Composer.Submit>Publish</Composer.Submit>
          </Composer.Root>
        </div>
      </StoryKnitProvider>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const version = await canvas.findByRole("textbox", { name: "Version" });
    await expect(version).toBeRequired();
    await expect(canvas.getByRole("combobox", { name: "Stage" })).toBeVisible();
    await expect(canvas.getByRole("spinbutton", { name: "Build" })).toBeVisible();
    // Pre-populated with its default value (default: true)
    await expect(canvas.getByRole("checkbox", { name: "Pinned" })).toBeChecked();
    await expect(canvas.getByLabelText("Released on")).toHaveAttribute("type", "date");
    await expect(canvas.getByRole("textbox", { name: "Notes" }).tagName).toBe("TEXTAREA");
    // Keys not defined on the type render nothing
    await expect(canvas.queryByLabelText("Missing")).toBeNull();

    await userEvent.type(version, "1.2.0");
    await userEvent.selectOptions(canvas.getByRole("combobox", { name: "Stage" }), "beta");
    await userEvent.type(canvas.getByRole("spinbutton", { name: "Build" }), "42");
    await expect(canvas.getByTestId("version-preview")).toHaveTextContent("1.2.0");
  },
};
