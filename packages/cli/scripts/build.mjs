import { execFileSync } from "node:child_process";
import {
  chmodSync,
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

function collectSources(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      collectSources(full, out);
    } else if (entry.endsWith(".ts") && !entry.endsWith(".test.ts")) {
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
  target: "es2022",
  sourcemap: true,
  // Embed version from package.json into src/main.ts (VERSION)
  define: {
    __KNIT_CLI_VERSION__: JSON.stringify(
      JSON.parse(readFileSync(path.join(pkgDir, "package.json"), "utf8")).version,
    ),
  },
});

addJsExtensions(distDir);

execFileSync("npx", ["tsc", "-p", "tsconfig.build.json"], {
  cwd: pkgDir,
  stdio: "inherit",
});

// Make bin.js executable (esbuild preserves the leading shebang)
chmodSync(path.join(distDir, "bin.js"), 0o755);
