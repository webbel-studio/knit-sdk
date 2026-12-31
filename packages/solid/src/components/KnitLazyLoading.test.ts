import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// UI that is part of the first render (such as the comment editor of an open thread) must NOT be lazy:
// the server HTML and the client's first render would differ (hydration mismatch).
// Read-only pages must not download the editor, owner panel, profile modal or report modal on first load.
// These are loaded with import(); a static import would bring them back into the initial bundle.
const CASES: [file: string, specifiers: string[]][] = [
  ["./KnitPostList.tsx", ["./KnitPostEditor", "./KnitOwnerPanel", "./KnitProfileModal"]],
  ["./KnitPostDetail.tsx", ["./KnitPostEditor", "./KnitOwnerPanel", "./KnitProfileModal"]],
  ["./KnitThreadSection.tsx", ["./KnitProfileModal", "./KnitReportModal"]],
  ["../primitives/SubscriptionButton.tsx", ["./SubscriptionDialog"]],
];

describe("lazy loading of editor-side components", () => {
  for (const [file, specifiers] of CASES) {
    const source = readFileSync(new URL(file, import.meta.url), "utf8");
    it.each(specifiers)(`${file} loads %s with import() only`, (specifier) => {
      const escaped = specifier.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      // A re-export (`export { X } from`) brings the static dependency back too
      expect(source).not.toMatch(
        new RegExp(`^(?:import|export) (?!type )[^;]*from "${escaped}";`, "m"),
      );
      expect(source).toContain(`import("${specifier}")`);
    });
  }
});
