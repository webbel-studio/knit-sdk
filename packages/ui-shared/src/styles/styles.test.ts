import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { KNIT_DEFAULT_STYLES } from "./knitCssText";

const __dirname = dirname(fileURLToPath(import.meta.url));

describe("Knit default styles", () => {
  it("keeps knitCssText.ts strictly in sync with knit.css", () => {
    const rawCss = readFileSync(resolve(__dirname, "./knit.css"), "utf8");
    expect(KNIT_DEFAULT_STYLES).toBe(rawCss);
    expect(rawCss).not.toContain("@layer");
    expect(rawCss).toContain(":where(:root)");
  });
});
