import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent, within } from "storybook/test";
import { SAMPLE_COLLECTIONS } from "../stories/mockKnitApi";
import { KnitCollectionPicker, type KnitCollectionPickerProps } from "./KnitCollectionPicker";

function ControlledCollectionPicker(props: KnitCollectionPickerProps) {
  const [value, setValue] = useState(props.value);
  return (
    <div className="knit-root" style={{ maxWidth: 520, minHeight: 280 }}>
      <KnitCollectionPicker
        {...props}
        value={value}
        onChange={(next) => {
          setValue(next);
          props.onChange(next);
        }}
      />
    </div>
  );
}

const meta: Meta<typeof KnitCollectionPicker> = {
  title: "Components/KnitCollectionPicker",
  component: KnitCollectionPicker,
  tags: ["autodocs"],
  render: (args) => <ControlledCollectionPicker {...args} />,
};

export default meta;
type Story = StoryObj<typeof KnitCollectionPicker>;

export const Interactive: Story = {
  args: {
    value: "default",
    availableCollections: SAMPLE_COLLECTIONS,
    onChange: fn(),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const combobox = canvas.getByRole("combobox", { name: "Collection" });

    // Focus and pick an existing collection from the candidate popover
    await userEvent.click(combobox);
    await userEvent.click(canvas.getByRole("option", { name: /news\/release/ }));
    await expect(args.onChange).toHaveBeenLastCalledWith("news/release");

    // Then type a sub-level by hand and click the popover's "Create new ..." option to confirm
    await userEvent.click(combobox);
    await userEvent.type(combobox, "2026");
    await userEvent.click(canvas.getByRole("option", { name: /New.*news\/release\/2026.*Create/ }));
    await expect(args.onChange).toHaveBeenLastCalledWith("news/release/2026");

    // Remove a level to go back to the parent
    await userEvent.click(canvas.getByRole("button", { name: "Remove segment 2026" }));
    await expect(args.onChange).toHaveBeenLastCalledWith("news/release");

    // Narrow with incremental search and pick an existing path
    await userEvent.click(combobox);
    await userEvent.type(combobox, "devlog/ui");
    await userEvent.click(canvas.getByRole("option", { name: /^devlog\/ui\s/ }));
    await expect(args.onChange).toHaveBeenLastCalledWith("devlog/ui");

    // Clear button returns to default (unset)
    await userEvent.click(canvas.getByRole("button", { name: "Clear collection" }));
    await expect(args.onChange).toHaveBeenLastCalledWith("default");
  },
};

export const KeyboardAndPopover: Story = {
  args: {
    value: "default",
    availableCollections: SAMPLE_COLLECTIONS,
    onChange: fn(),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const combobox = canvas.getByRole("combobox", { name: "Collection" });

    // Open and close with the chevron button
    await userEvent.click(canvas.getByRole("button", { name: "Open suggestions" }));
    await expect(canvas.getByRole("listbox", { name: "Collection suggestions" })).toBeVisible();

    // ArrowDown twice (root -> news/release) + Enter to select
    await userEvent.keyboard("{ArrowDown}{ArrowDown}{Enter}");
    await expect(args.onChange).toHaveBeenLastCalledWith("news/release");
    await expect(canvas.queryByRole("listbox")).toBeNull();

    // Backspace on empty input removes the last level (release), going back to news
    await userEvent.click(combobox);
    await userEvent.keyboard("{Backspace}");
    await expect(args.onChange).toHaveBeenLastCalledWith("news");

    // Escape closes the popover
    await expect(canvas.getByRole("listbox")).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect(canvas.queryByRole("listbox")).toBeNull();

    // Reopen and close with an outside click
    await userEvent.click(combobox);
    await expect(canvas.getByRole("listbox")).toBeVisible();
    await userEvent.click(canvasElement);
    await expect(canvas.queryByRole("listbox")).toBeNull();
  },
};

export const LockedPrefix: Story = {
  args: {
    value: "news/release/v1",
    lockedPrefix: "news",
    availableCollections: SAMPLE_COLLECTIONS,
    onChange: fn(),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const combobox = canvas.getByRole("combobox", { name: "Collection" });

    // The locked parent level news has no delete button
    await expect(canvas.queryByRole("button", { name: "Remove segment news" })).toBeNull();

    // The popover has no unset (root) option
    await userEvent.click(combobox);
    await expect(canvas.queryByRole("option", { name: /Unset \\(Root\\)/ })).toBeNull();

    // Removing sub-level v1 goes back to news/release
    await userEvent.click(canvas.getByRole("button", { name: "Remove segment v1" }));
    await expect(args.onChange).toHaveBeenLastCalledWith("news/release");

    // Clear button goes back to the locked parent news, not default
    await userEvent.click(canvas.getByRole("button", { name: "Clear collection" }));
    await expect(args.onChange).toHaveBeenLastCalledWith("news");
  },
};

export const ReadOnly: Story = {
  args: {
    value: "news/release",
    readOnly: true,
    availableCollections: SAMPLE_COLLECTIONS,
    onChange: fn(),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Locked")).toBeVisible();
    await expect(canvas.queryByRole("combobox")).toBeNull();
  },
};
