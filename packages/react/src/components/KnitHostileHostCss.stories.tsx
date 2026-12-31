import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { KnitDefaultStyles } from "./KnitDefaultStyles";

// Simulated events do not turn on the real :hover, and getComputedStyle hides :visited. `a:link` and
// `button:enabled` have the same specificity as `a:hover` / `a:visited` / `button:hover` and always match.
const HOSTILE_HOST_CSS = `
a, button, input, select, textarea, h2, dialog, pre, code {
  color: red;
  background: lime;
}
a:link, .host-content a, button:enabled, input[type="text"], textarea:enabled {
  color: red;
  background: lime;
  border-color: red;
  text-decoration: line-through;
}
`;

const AREA_OVERRIDE_CSS = `
.my-area .knit-btn-primary, .my-area .knit-filter-pill-active, .my-area .knit-input,
.my-area .knit-post-title-link {
  color: rgb(1, 2, 3);
  background: rgb(4, 5, 6);
}
`;

function HostileHostCssFixture() {
  return (
    <div className="knit-root my-area host-content" data-knit-theme="light">
      <KnitDefaultStyles />
      <style>{HOSTILE_HOST_CSS}</style>
      <div style={{ display: "flex", flexDirection: "column", gap: "1rem", alignItems: "start" }}>
        <a className="knit-btn knit-btn-primary" href="#plans">
          プランを見る
        </a>
        <button type="button" className="knit-btn knit-btn-primary">
          Publish
        </button>
        <button type="button" className="knit-btn knit-btn-secondary">
          Cancel
        </button>
        <button type="button" className="knit-btn knit-btn-danger">
          Delete
        </button>
        <button type="button" className="knit-link-btn">
          Reload
        </button>
        <button type="button" className="knit-filter-pill knit-filter-pill-active">
          Active filter
        </button>
        <h2 className="knit-post-title">
          <a className="knit-post-title-link" href="#post">
            サンプル投稿タイトル
          </a>
        </h2>
        <a className="knit-post-permalink" href="#detail">
          View
        </a>
        <a className="knit-post-comment-count knit-post-comment-link" href="#comments">
          3 comments
        </a>
        <a className="knit-notif-link" href="#notification">
          Notification
        </a>
        <div className="knit-markdown">
          <a href="#body">Body link</a>
        </div>
        <input className="knit-input" type="text" defaultValue="hello" aria-label="Sample input" />
        <textarea className="knit-textarea" defaultValue="hello" aria-label="Sample textarea" />
      </div>
    </div>
  );
}

const meta: Meta<typeof HostileHostCssFixture> = {
  title: "Styles/KnitHostileHostCss",
  component: HostileHostCssFixture,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof HostileHostCssFixture>;

const WHITE = "rgb(255, 255, 255)";
const FG = "rgb(17, 24, 39)";
const LINK = "rgb(37, 99, 235)";
const MUTED = "rgb(107, 114, 128)";
const BORDER = "rgb(229, 231, 235)";
const DANGER = "rgb(220, 38, 38)";

export const BeatsHostElementSelectors: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const styleOf = (role: string, name: string) =>
      getComputedStyle(canvas.getByRole(role, { name }));

    for (const primary of [
      styleOf("link", "プランを見る"),
      styleOf("button", "Publish"),
      styleOf("button", "Active filter"),
    ]) {
      await expect(primary.color).toBe(WHITE);
      await expect(primary.backgroundColor).toBe(FG);
    }

    const secondary = styleOf("button", "Cancel");
    await expect(secondary.color).toBe(FG);
    await expect(secondary.backgroundColor).toBe(WHITE);
    await expect(secondary.borderTopColor).toBe(BORDER);

    const danger = styleOf("button", "Delete");
    await expect(danger.color).toBe(WHITE);
    await expect(danger.backgroundColor).toBe(DANGER);
    await expect(danger.borderTopColor).toBe(DANGER);

    await expect(styleOf("button", "Reload").color).toBe(LINK);

    for (const [role, name, line] of [
      ["link", "プランを見る", "none"],
      ["button", "Publish", "none"],
      ["button", "Delete", "none"],
      ["button", "Cancel", "none"],
      ["link", "サンプル投稿タイトル", "none"],
      ["link", "View", "none"],
      ["link", "3 comments", "none"],
      ["link", "Notification", "none"],
      ["link", "Body link", "underline"],
      ["button", "Reload", "underline"],
    ] as const) {
      await expect(styleOf(role, name).textDecorationLine).toBe(line);
    }

    await expect(styleOf("heading", "サンプル投稿タイトル").color).toBe(FG);
    await expect(styleOf("link", "サンプル投稿タイトル").color).toBe(FG);
    await expect(styleOf("link", "View").color).toBe(LINK);
    await expect(styleOf("link", "3 comments").color).toBe(MUTED);
    await expect(styleOf("link", "Notification").color).toBe(FG);
    await expect(styleOf("link", "Body link").color).toBe(LINK);

    for (const field of [
      styleOf("textbox", "Sample input"),
      styleOf("textbox", "Sample textarea"),
    ]) {
      await expect(field.color).toBe(FG);
      await expect(field.backgroundColor).toBe(WHITE);
      await expect(field.borderTopColor).toBe(BORDER);
    }
  },
};

export const LosesToScopedOverrides: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // First in <head> is the weakest position: the override must win by specificity, not by order
    const style = document.createElement("style");
    style.textContent = `${AREA_OVERRIDE_CSS} .knit-btn { transition: none !important; }`;
    document.head.prepend(style);
    try {
      for (const el of [
        canvas.getByRole("link", { name: "プランを見る" }),
        canvas.getByRole("button", { name: "Active filter" }),
        canvas.getByRole("link", { name: "サンプル投稿タイトル" }),
        canvas.getByRole("textbox", { name: "Sample input" }),
      ]) {
        await expect(getComputedStyle(el).color).toBe("rgb(1, 2, 3)");
        await expect(getComputedStyle(el).backgroundColor).toBe("rgb(4, 5, 6)");
      }
    } finally {
      style.remove();
    }
  },
};

export const LightMarkersOnWrapper: Story = {
  render: () => (
    <div data-knit-theme="dark">
      <KnitDefaultStyles />
      <p className="knit-post-author">dark</p>
      <div className="light">
        <p className="knit-post-author">class</p>
      </div>
      <div data-theme="light">
        <p className="knit-post-author">data-theme</p>
      </div>
      <div data-knit-theme="light">
        <p className="knit-post-author">data-knit-theme</p>
      </div>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(getComputedStyle(canvas.getByText("dark")).color).toBe("rgb(229, 231, 235)");
    for (const name of ["class", "data-theme", "data-knit-theme"]) {
      await expect(getComputedStyle(canvas.getByText(name)).color).toBe(FG);
    }
  },
};
