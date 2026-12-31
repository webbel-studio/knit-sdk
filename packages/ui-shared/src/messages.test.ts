import { describe, expect, it } from "vitest";
import { formatDate } from "./format";
import { mergeKnitMessages } from "./messages";

describe("mergeKnitMessages", () => {
  it("preserves unspecified nested fields in mergeKnitMessages and formats dates by locale", () => {
    const merged = mergeKnitMessages({
      moderation: { actionLabels: { dismiss: "却下" } },
    });
    expect(merged.moderation.actionLabels.dismiss).toBe("却下");
    expect(merged.moderation.actionLabels.delete_comment).toBe("Delete comment");

    const enDate = formatDate("2026-05-01T12:34:00Z", "en-US");
    const jaDate = formatDate("2026-05-01T12:34:00Z", "ja-JP");
    expect(enDate).not.toBe(jaDate);

    // Partial overrides containing undefined values do not overwrite defaults
    const safeMerged = mergeKnitMessages({
      common: { login: undefined },
      comments: { title: undefined },
      editor: { stats: undefined, toolbar: { bold: undefined } },
    });
    expect(safeMerged.common.login).toBe("Sign in");
    expect(safeMerged.comments.title(3)).toBe("Comments (3)");
    expect(safeMerged.editor.stats(2, 1)).toBe("2 chars · 1 line");
    expect(safeMerged.editor.toolbar.bold).toBe("Bold");
  });
});
