import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const srcRoot = dirname(fileURLToPath(import.meta.url));

function collectTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(fullPath));
    } else if (
      (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) &&
      !entry.name.includes(".test.") &&
      !entry.name.includes(".stories.")
    ) {
      results.push(fullPath);
    }
  }
  return results;
}

describe("@webbel/knit-ui-shared boundaries", () => {
  it("never imports a framework (react, react-dom, solid-js) or a framework package", () => {
    for (const file of collectTsFiles(srcRoot)) {
      const source = readFileSync(file, "utf8");
      expect(source, `${file} must stay framework-free`).not.toMatch(
        /from\s+["'](?:react|react-dom|solid-js)(?:\/[^"']*)?["']/,
      );
      expect(source, `${file} must not import a framework package`).not.toMatch(
        /from\s+["']@webbel\/knit-(?:react|solid)(?:\/[^"']*)?["']/,
      );
    }
  });

  it("imports the editor only through its framework-free /core and /locales/* entries", () => {
    for (const file of collectTsFiles(srcRoot)) {
      const source = readFileSync(file, "utf8");
      expect(
        source,
        `${file} must import @webbel/knit-editor/core or /locales/*, not the root`,
      ).not.toMatch(
        /from\s+["']@webbel\/knit-editor(?:\/(?!(?:core|locales)(?:["']|\/))[^"']*)?["']/,
      );
    }
  });
});
