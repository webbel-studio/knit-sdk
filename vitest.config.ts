import { defineConfig } from "vitest/config";

export default defineConfig({
  esbuild: { jsx: "automatic" },
  test: {
    exclude: ["**/node_modules/**", "**/dist/**", "**/*.browser.test.*"],
    maxWorkers: 3,
    testTimeout: 15_000,
  },
});
