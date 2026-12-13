import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** OSS boundary: the CLI depends only on @webbel/knit-core, yaml and Node built-ins */
const SRC = import.meta.dirname;

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sources(full);
    return name.endsWith(".ts") && !name.endsWith(".test.ts") ? [full] : [];
  });
}

describe("packages/cli boundary", () => {
  it("imports nothing but core, yaml, node: and its own files", () => {
    const bad: string[] = [];
    for (const file of sources(SRC)) {
      const text = readFileSync(file, "utf8");
      for (const match of text.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) {
        const spec = match[1] as string;
        const ok =
          spec.startsWith("./") ||
          spec.startsWith("../") ||
          spec.startsWith("node:") ||
          spec === "yaml" ||
          spec === "@webbel/knit-core" ||
          spec.startsWith("@webbel/knit-core/");
        if (!ok) bad.push(`${path.relative(SRC, file)}: ${spec}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("declares only those dependencies", () => {
    const pkg = JSON.parse(readFileSync(path.join(SRC, "..", "package.json"), "utf8")) as {
      dependencies: Record<string, string>;
    };
    expect(Object.keys(pkg.dependencies).sort()).toEqual(["@webbel/knit-core", "yaml"]);
  });
});
