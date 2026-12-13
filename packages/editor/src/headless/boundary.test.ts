import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const srcRoot = resolve(__dirname, "..");

function collectTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(fullPath));
    } else if (
      (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) &&
      !entry.name.includes(".test.")
    ) {
      results.push(fullPath);
    }
  }
  return results;
}

describe("@webbel/knit-editor boundary", () => {
  it("never depends on @webbel/knit-core, @webbel/knit-react, or apps/*", () => {
    const files = collectTsFiles(srcRoot);
    for (const file of files) {
      const content = readFileSync(file, "utf8");
      expect(content).not.toMatch(/from\s+["']@knit\/core/);
      expect(content).not.toMatch(/from\s+["']@knit\/react/);
      expect(content).not.toMatch(/from\s+["'][^"']*apps\//);
    }
  });

  it("never runtime-imports components or editorCssText from core or headless", () => {
    const layer1Files = [
      ...collectTsFiles(join(srcRoot, "core")),
      ...collectTsFiles(join(srcRoot, "headless")),
    ];
    for (const file of layer1Files) {
      const content = readFileSync(file, "utf8");
      expect(content).not.toMatch(/from\s+["'][^"']*\/editorCssText["']/);
      expect(content).not.toMatch(/from\s+["'][^"']*\/editor\.css["']/);
      expect(content).not.toMatch(/from\s+["'][^"']*\/components\//);
    }
  });
});
