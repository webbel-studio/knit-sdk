// Build for @webbel/knit-solid. Solid compiles JSX differently for the browser (dom), the server
// (ssr) and hydration, so a single precompiled bundle cannot serve every consumer. We therefore
// ship the same sources in several shapes and let the export conditions pick one:
//
//   dist/source/**         TypeScript removed, JSX preserved ("solid" condition; consumers that
//                          run vite-plugin-solid / SolidStart compile it themselves)
//   dist/esm/browser/**    babel-preset-solid { generate: "dom", hydratable: true }
//   dist/esm/server/**     babel-preset-solid { generate: "ssr", hydratable: true }
//   dist/esm/server-only/server/**  the "./server" entry (no JSX, plain TypeScript removal)
//   dist/types/**          declarations from tsc
//   dist/styles.css        the stylesheet
//
// Every pass is one output file per input file (no bundling), so lazy import() targets stay
// separate files, as in @webbel/knit-react.
//
// Relative import specifiers are rewritten from the *source tree* (not from dist), so Node and
// bundlers can resolve them without an extension search:
//   - dist/source keeps JSX files as .jsx and plain files as .js, so "./Foo" becomes "./Foo.jsx"
//     when src/Foo.tsx exists and "./Foo.js" when src/Foo.ts exists. This keeps the .jsx files
//     recognisable to vite-plugin-solid, which decides what to compile by extension.
//   - the precompiled outputs contain only plain JavaScript, so everything ends in .js.
//
// The stylesheet's source of truth is ../ui-shared/src/styles/knit.css (@webbel/knit-ui-shared).
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { transformAsync } from "@babel/core";
import presetTypescript from "@babel/preset-typescript";
import presetSolid from "babel-preset-solid";

const pkgDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const srcDir = path.join(pkgDir, "src");
const distDir = path.join(pkgDir, "dist");
const EXCLUDE_DIRS = new Set(["stories", "testing"]);
const SERVER_DIR = path.join(srcDir, "server");
const TEST_OR_STORY = /\.(?:test|stories)\.tsx?$/;

function collectSources(dir, out = []) {
  for (const entry of readdirSync(dir).sort()) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (EXCLUDE_DIRS.has(entry)) continue;
      collectSources(full, out);
    } else if (/\.tsx?$/.test(entry) && !entry.endsWith(".d.ts") && !TEST_OR_STORY.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

const allSources = collectSources(srcDir);
const isServerSource = (file) => file.startsWith(`${SERVER_DIR}${path.sep}`);
const uiSources = allSources.filter((file) => !isServerSource(file));
const serverSources = allSources.filter(isServerSource);

/** Output extension of a source file in dist/source (JSX stays JSX). */
const sourceExt = (file) => (file.endsWith(".tsx") ? ".jsx" : ".js");

/**
 * Finds what a relative specifier points at in src. Returns the file path (with the original
 * extension) or null for assets and bare names we should leave alone.
 */
function resolveInSrc(fromFile, spec) {
  if (/\.(?:js|jsx|mjs|cjs|json|css)$/.test(spec)) return null;
  const target = path.resolve(path.dirname(fromFile), spec);
  for (const candidate of [
    `${target}.ts`,
    `${target}.tsx`,
    path.join(target, "index.ts"),
    path.join(target, "index.tsx"),
  ]) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

/** Babel plugin: rewrite relative import/export/import() specifiers for the given output kind. */
function rewriteSpecifiers(kind) {
  const rewrite = (fromFile, spec) => {
    if (spec !== "." && spec !== ".." && !spec.startsWith("./") && !spec.startsWith("../"))
      return spec;
    const resolved = resolveInSrc(fromFile, spec);
    if (!resolved) return spec;
    const ext = kind === "source" ? sourceExt(resolved) : ".js";
    const isIndex = /[\\/]index\.tsx?$/.test(resolved) && !/[\\/]index$/.test(spec);
    const base = isIndex ? `${spec.replace(/\/$/, "")}/index` : spec;
    return `${base}${ext}`;
  };
  return ({ types: t }) => ({
    name: "knit-rewrite-relative-specifiers",
    visitor: {
      "ImportDeclaration|ExportAllDeclaration|ExportNamedDeclaration"(nodePath, state) {
        const source = nodePath.node.source;
        if (source) source.value = rewrite(state.filename, source.value);
      },
      CallExpression(nodePath, state) {
        const arg = nodePath.node.arguments[0];
        if (nodePath.node.callee.type === "Import" && t.isStringLiteral(arg)) {
          arg.value = rewrite(state.filename, arg.value);
        }
      },
    },
  });
}

function typescriptPreset() {
  // isTSX is decided per file by the extension; onlyRemoveTypeImports stays off so that imports
  // used only as types are dropped, matching tsc with isolatedModules.
  return [presetTypescript, { isTSX: false, allExtensions: false }];
}

/** The three pass definitions. `outRoot` is relative to dist. */
const PASSES = [
  {
    name: "source",
    outRoot: "source",
    files: uiSources,
    presets: () => [typescriptPreset()],
    outExt: sourceExt,
  },
  {
    name: "browser",
    outRoot: "esm/browser",
    files: uiSources,
    presets: () => [[presetSolid, { generate: "dom", hydratable: true }], typescriptPreset()],
    outExt: () => ".js",
  },
  {
    name: "server",
    outRoot: "esm/server",
    files: uiSources,
    presets: () => [[presetSolid, { generate: "ssr", hydratable: true }], typescriptPreset()],
    outExt: () => ".js",
  },
  {
    // "./server" holds no JSX, so it is plain JavaScript for every runtime.
    name: "server-only",
    outRoot: "esm/server-only/server",
    base: SERVER_DIR,
    files: serverSources,
    presets: () => [typescriptPreset()],
    outExt: () => ".js",
    kind: "esm",
  },
];

async function runPass(pass) {
  const base = pass.base ?? srcDir;
  for (const file of pass.files) {
    const rel = path.relative(base, file);
    const outFile = path.join(
      distDir,
      pass.outRoot,
      rel.replace(/\.tsx?$/, "") + pass.outExt(file),
    );
    mkdirSync(path.dirname(outFile), { recursive: true });
    const result = await transformAsync(readFileSync(file, "utf8"), {
      filename: file,
      configFile: false,
      babelrc: false,
      presets: pass.presets(),
      plugins: [rewriteSpecifiers(pass.kind ?? (pass.name === "source" ? "source" : "esm"))],
      sourceMaps: true,
      sourceFileName: path.relative(path.dirname(outFile), file),
      // Keep the source readable; consumers' bundlers minify.
      compact: false,
      comments: true,
    });
    if (!result?.code) throw new Error(`Babel produced no output for ${file}`);
    writeFileSync(outFile, `${result.code}\n//# sourceMappingURL=${path.basename(outFile)}.map\n`);
    writeFileSync(`${outFile}.map`, JSON.stringify(result.map));
  }
}

const cssSource = path.resolve(pkgDir, "../ui-shared/src/styles/knit.css");
if (!existsSync(cssSource)) throw new Error("../ui-shared/src/styles/knit.css is missing");

rmSync(distDir, { recursive: true, force: true });
for (const pass of PASSES) await runPass(pass);
copyFileSync(cssSource, path.join(distDir, "styles.css"));
const swSource = path.resolve(pkgDir, "../ui-shared/src/sw/knit-sw.js");
if (!existsSync(swSource)) throw new Error("../ui-shared/src/sw/knit-sw.js is missing");
copyFileSync(swSource, path.join(distDir, "knit-sw.js"));

execFileSync("npx", ["tsc", "-p", "tsconfig.build.json"], { cwd: pkgDir, stdio: "inherit" });

// Every export target in package.json must exist in dist; a wrong path would
// otherwise only fail for consumers, after publishing.
const manifest = JSON.parse(readFileSync(path.join(pkgDir, "package.json"), "utf8"));
const targets = new Set();
const collectTargets = (value) => {
  if (typeof value === "string") targets.add(value);
  else if (value && typeof value === "object") Object.values(value).forEach(collectTargets);
};
collectTargets(manifest.exports);
collectTargets(manifest.main);
collectTargets(manifest.types);
const missing = [...targets].filter((target) => !existsSync(path.join(pkgDir, target)));
if (missing.length > 0) {
  throw new Error(`package.json export targets missing from dist: ${missing.join(", ")}`);
}
