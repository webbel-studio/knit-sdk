import type { Preview } from "@storybook/react-vite";

const preview: Preview = {
  parameters: {
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    a11y: {
      // Detect accessibility violations both in the Storybook UI and in Vitest runs
      test: "todo",
    },
    layout: "padded",
  },
};

export default preview;
