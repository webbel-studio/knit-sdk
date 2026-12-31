import { defineConfig } from "vitest/config";

export default defineConfig({
  esbuild: { jsx: "automatic" },
  test: {
    maxWorkers: 3,
    projects: [
      {
        // The existing settings (React JSX runtime) for every package except Solid,
        // whose JSX compiles differently and runs under its own config.
        extends: true,
        test: {
          name: "default",
          exclude: ["**/node_modules/**", "**/dist/**", "**/*.browser.test.*", "packages/solid/**"],
          testTimeout: 15_000,
        },
      },
      "packages/solid/vitest.config.ts",
    ],
  },
});
