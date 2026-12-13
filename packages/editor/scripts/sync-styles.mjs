import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const stylesDir = resolve(__dirname, "../src/styles");
const cssPath = resolve(stylesDir, "editor.css");
const outPath = resolve(stylesDir, "editorCssText.ts");

const cssText = readFileSync(cssPath, "utf8");
const generated = `// AUTO-GENERATED from src/styles/editor.css — do not edit manually.
// Run \`npm run sync:styles --workspace=@webbel/knit-editor\` after editing editor.css.
export const KNIT_EDITOR_DEFAULT_STYLES: string = ${JSON.stringify(cssText)};
`;

writeFileSync(outPath, generated, "utf8");
process.stdout.write(`Synced ${outPath} (${cssText.length} chars)\n`);
