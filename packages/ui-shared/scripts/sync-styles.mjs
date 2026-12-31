import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const stylesDir = resolve(__dirname, "../src/styles");
const cssPath = resolve(stylesDir, "knit.css");
const outPath = resolve(stylesDir, "knitCssText.ts");

const cssText = readFileSync(cssPath, "utf8");
const generated = `// AUTO-GENERATED from src/styles/knit.css — do not edit manually.
// Run \`npm run sync:styles --workspace=@webbel/knit-ui-shared\` after editing knit.css.
export const KNIT_DEFAULT_STYLES: string = ${JSON.stringify(cssText)};
`;

writeFileSync(outPath, generated, "utf8");
process.stdout.write(`Synced ${outPath} (${cssText.length} chars)\n`);
