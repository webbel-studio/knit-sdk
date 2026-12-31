import { playwright } from "@vitest/browser-playwright";
import solid from "vite-plugin-solid";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [solid()],
  resolve: {
    // Use Solid's browser/development builds (the server build has no reactivity)
    conditions: ["development", "browser"],
  },
  test: {
    name: "browser-solid",
    // Browser mode runs in Chromium; this only stops Vitest from looking for jsdom
    environment: "node",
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
    server: { deps: { inline: [/solid-js/, /@solidjs\/testing-library/] } },
  },
});
