import react from "@vitejs/plugin-react";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    name: "browser-editor",
    include: ["src/**/*.browser.test.{ts,tsx}"],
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
  },
});
