import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const pkgDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const srcDir = path.join(pkgDir, "src");
const distDir = path.join(pkgDir, "dist");
const EXCLUDE_DIRS = new Set(["stories", "testing"]);

function collectSources(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (EXCLUDE_DIRS.has(entry)) continue;
      collectSources(full, out);
    } else if (
      (entry.endsWith(".ts") || entry.endsWith(".tsx")) &&
      !entry.endsWith(".test.ts") &&
      !entry.endsWith(".test.tsx") &&
      !entry.endsWith(".stories.ts") &&
      !entry.endsWith(".stories.tsx")
    ) {
      out.push(full);
    }
  }
  return out;
}

function addJsExtensions(dir) {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      addJsExtensions(full);
    } else if (entry.endsWith(".js")) {
      const raw = readFileSync(full, "utf8");
      const next = raw.replace(
        /((?:from|import)\s*\(?\s*["'])(\.\.?\/[^"']+)(["'])/g,
        (match, pre, spec, post) => {
          if (/\.(?:js|mjs|cjs|json|css)$/.test(spec)) return match;
          const target = path.resolve(path.dirname(full), spec);
          if (existsSync(`${target}.js`)) return `${pre}${spec}.js${post}`;
          if (existsSync(path.join(target, "index.js"))) return `${pre}${spec}/index.js${post}`;
          return match;
        },
      );
      if (next !== raw) writeFileSync(full, next, "utf8");
    }
  }
}

rmSync(distDir, { recursive: true, force: true });

await build({
  absWorkingDir: pkgDir,
  entryPoints: collectSources(srcDir),
  outdir: "dist",
  outbase: "src",
  bundle: false,
  format: "esm",
  jsx: "automatic",
  target: "es2022",
  sourcemap: true,
});

addJsExtensions(distDir);
// The stylesheet and the Service Worker live in @webbel/knit-ui-shared (built before this package).
copyFileSync(
  path.join(pkgDir, "../ui-shared/src/styles/knit.css"),
  path.join(distDir, "styles.css"),
);
copyFileSync(path.join(pkgDir, "../ui-shared/src/sw/knit-sw.js"), path.join(distDir, "knit-sw.js"));

execFileSync("npx", ["tsc", "-p", "tsconfig.build.json"], {
  cwd: pkgDir,
  stdio: "inherit",
});
