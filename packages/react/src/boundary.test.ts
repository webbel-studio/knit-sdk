import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const srcRoot = __dirname;
const repoRoot = resolve(srcRoot, "../../..");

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

function stripTypeOnlyImports(source: string): string {
  return source
    .replace(/^\s*import\s+type\s+[\s\S]*?from\s+["'][^"']+["'];?/gm, "")
    .replace(/^\s*export\s+type\s+[\s\S]*?from\s+["'][^"']+["'];?/gm, "");
}

describe("OSS & @webbel/knit-react bundle boundaries", () => {
  it("never imports (runtime or type-only) @webbel/knit-react/ui components, customization slots, KnitDefaultStyles, or knitCssText from Layer 1 (@webbel/knit-react core, @webbel/knit-react/next, or @webbel/knit-react/primitives)", () => {
    const layer1Files = [
      join(srcRoot, "index.ts"),
      ...collectTsFiles(join(srcRoot, "hooks")),
      ...collectTsFiles(join(srcRoot, "context")),
      ...collectTsFiles(join(srcRoot, "utils")),
      ...collectTsFiles(join(srcRoot, "next")),
      ...collectTsFiles(join(srcRoot, "primitives")),
      join(srcRoot, "components/KnitMarkdown.tsx"),
    ];

    const layer2ComponentNames = collectTsFiles(join(srcRoot, "components"))
      .map((file) => file.slice(file.lastIndexOf("/") + 1).replace(/\.tsx?$/, ""))
      .filter((name) => name !== "KnitMarkdown");

    const forbiddenLayer2Imports = [
      /from\s+["'][^"']*\/knitCssText["']/,
      /KNIT_DEFAULT_STYLES/,
      /(?:from|import)\s+["'][^"']*\/knit\.css["']/,
      /from\s+["'][^"']*\/ui(?:\/index)?["']/,
      /from\s+["'][^"']*\/components\/(?!KnitMarkdown["'])/,
      ...layer2ComponentNames.map((name) => new RegExp(`from\\s+["'][^"']*\\/${name}["']`)),
    ];

    for (const file of layer1Files) {
      const source = readFileSync(file, "utf8");
      for (const pattern of forbiddenLayer2Imports) {
        expect(
          source,
          `${file} (Layer 1) must not import ${pattern} (Layer 2 / @webbel/knit-react/ui), including type-only imports`,
        ).not.toMatch(pattern);
      }
    }
  });

  it("never runtime-imports @webbel/knit-editor from @webbel/knit-react core or @webbel/knit-react/next", () => {
    const coreFiles = [
      join(srcRoot, "index.ts"),
      ...collectTsFiles(join(srcRoot, "hooks")),
      ...collectTsFiles(join(srcRoot, "context")),
      ...collectTsFiles(join(srcRoot, "utils")),
      ...collectTsFiles(join(srcRoot, "next")),
      join(srcRoot, "components/KnitMarkdown.tsx"),
    ];

    for (const file of coreFiles) {
      const runtimeSource = stripTypeOnlyImports(readFileSync(file, "utf8"));
      expect(runtimeSource, `${file} must not runtime-import @webbel/knit-editor`).not.toMatch(
        /from\s+["']@webbel\/knit-editor["']/,
      );
    }
  });

  it("keeps packages/editor independent from @webbel/knit-core, @webbel/knit-react, and apps/*", () => {
    const editorFiles = collectTsFiles(join(repoRoot, "packages/editor/src"));
    for (const file of editorFiles) {
      const content = readFileSync(file, "utf8");
      expect(
        content,
        `${file} must not depend on @webbel/knit-core, @webbel/knit-react, or apps/*`,
      ).not.toMatch(
        /from\s+["'](?:@webbel\/knit-core|@webbel\/knit-react|@webbel\/knit-ui-shared|@webbel\/knit-solid|[^"']*apps\/)/,
      );
    }
  });

  it("never imports apps/* from packages/core or packages/react", () => {
    const packageFiles = [
      ...collectTsFiles(join(repoRoot, "packages/core/src")),
      ...collectTsFiles(join(repoRoot, "packages/react/src")),
    ];

    for (const file of packageFiles) {
      const content = readFileSync(file, "utf8");
      expect(content, `${file} must not depend on apps/*`).not.toMatch(/from\s+["'][^"']*apps\//);
    }
  });
});
