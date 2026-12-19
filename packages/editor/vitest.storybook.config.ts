import path from "node:path";
import { fileURLToPath } from "node:url";
import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import react from "@vitejs/plugin-react";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

const dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [
    react(),
    storybookTest({
      configDir: path.join(dirname, ".storybook"),
    }),
  ],
  test: {
    name: "storybook-editor",
    browser: {
      enabled: true,
      headless: true,
      // In cloud environments without the default Playwright browser, point KNIT_E2E_CHROMIUM_PATH at a Chromium binary. Unset keeps the default.
      provider: playwright(
        process.env.KNIT_E2E_CHROMIUM_PATH
          ? {
              launchOptions: {
                executablePath: process.env.KNIT_E2E_CHROMIUM_PATH,
                args: ["--no-sandbox"],
              },
            }
          : undefined,
      ),
      instances: [{ browser: "chromium" }],
    },
    setupFiles: [path.join(dirname, ".storybook/vitest.setup.ts")],
  },
});
