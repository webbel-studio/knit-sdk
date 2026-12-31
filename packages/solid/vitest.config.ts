import solid from "vite-plugin-solid";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [solid()],
  resolve: {
    // Use Solid's browser/development builds under happy-dom (the server build has no reactivity)
    conditions: ["development", "browser"],
  },
  test: {
    name: "solid",
    environment: "happy-dom",
    include: ["src/**/*.test.{ts,tsx}"],
    exclude: ["src/**/*.browser.test.{ts,tsx}"],
    // solid-js and its testing library must be transformed so the conditions above apply
    server: { deps: { inline: [/solid-js/, /@solidjs\/testing-library/] } },
    testTimeout: 15_000,
  },
});
