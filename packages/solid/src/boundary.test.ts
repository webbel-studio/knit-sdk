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

const allFiles = collectTsFiles(srcRoot);

describe("@webbel/knit-solid boundaries", () => {
  it("never imports React, @webbel/knit-react, or the editor root entry", () => {
    for (const file of allFiles) {
      const source = readFileSync(file, "utf8");
      expect(source, `${file} must not import React`).not.toMatch(
        /from\s+["'](?:react|react-dom)(?:\/[^"']*)?["']/,
      );
      expect(source, `${file} must not import @webbel/knit-react`).not.toMatch(
        /from\s+["']@webbel\/knit-react(?:\/[^"']*)?["']/,
      );
      expect(source, `${file} must import @webbel/knit-editor/core, not the root`).not.toMatch(
        /from\s+["']@webbel\/knit-editor(?:\/(?!core(?:["']|\/))[^"']*)?["']/,
      );
    }
  });

  it("Layer 1 (root, context, hooks, primitives, editor) never imports Layer 2 (ui)", () => {
    const layer1Files = allFiles.filter(
      (file) =>
        !file.includes(`${join(srcRoot, "ui")}/`) &&
        !file.includes(`${join(srcRoot, "components")}/`),
    );
    // KnitMarkdown lives in components/ but is Layer 1 (exported from the root).
    layer1Files.push(join(srcRoot, "components/KnitMarkdown.tsx"));
    for (const file of layer1Files) {
      const source = readFileSync(file, "utf8");
      expect(source, `${file} (Layer 1) must not import Layer 2 (ui)`).not.toMatch(
        /from\s+["'][^"']*\/ui(?:\/index)?["']/,
      );
      // Direct imports of Layer 2 components are just as forbidden; the only
      // allowed components/ import from Layer 1 is KnitMarkdown.
      for (const match of source.matchAll(/from\s+["']([^"']*\/components\/[^"']+)["']/g)) {
        expect(match[1], `${file} (Layer 1) must not import Layer 2 components`).toMatch(
          /\/components\/KnitMarkdown$/,
        );
      }
      expect(source, `${file} (Layer 1) must not pull in the default UI stylesheet`).not.toMatch(
        /KNIT_DEFAULT_STYLES|knitCssText/,
      );
    }
  });

  it("never destructures props in a component signature (loses Solid reactivity)", () => {
    for (const file of allFiles) {
      const source = readFileSync(file, "utf8");
      expect(source, `${file} must not destructure props`).not.toMatch(
        /function\s+\w+\s*\(\s*\{[^}]*\}\s*(?::\s*[\w<>[\]| ]+)?\)/,
      );
    }
  });
});
