export type MarkdownBlockType =
  | "heading"
  | "code"
  | "table"
  | "blockquote"
  | "list"
  | "hr"
  | "image"
  | "paragraph"
  | "empty";

export interface MarkdownBlock {
  id: string;
  index: number;
  type: MarkdownBlockType;
  /** Raw Markdown text of the block (the newline separator to the next block is kept in separatorAfter) */
  raw: string;
  /** Start character offset in the original Markdown string */
  startOffset: number;
  /** End character offset in the original Markdown string */
  endOffset: number;
  /** Separator string to the next block ("\n" / "\n\n" etc.) */
  separatorAfter: string;
  /** 0-indexed start line */
  startLine: number;
  /** 0-indexed end line */
  endLine: number;
}

const HEADING_RE = /^[ \t]{0,3}#{1,6}(?:[ \t]+|$)/;
const HR_RE = /^[ \t]{0,3}(?:(\*[ \t]*){3,}|(-[ \t]*){3,}|(_[ \t]*){3,})[ \t]*$/;
const FENCE_OPEN_RE = /^[ \t]{0,3}(`{3,}|~{3,})/;
const BLOCKQUOTE_RE = /^[ \t]{0,3}>/;
const LIST_RE = /^[ \t]{0,3}(?:[-*+]|\d+[.)])[ \t]+/;
const IMAGE_ONLY_RE = /^[ \t]*!\[[^\]]*\]\([^)\n]+\)[ \t]*$/;
const TABLE_SEP_RE = /^[ \t]*\|?(?:[ \t]*:?-{1,}:?[ \t]*\|)+[ \t]*:?-{1,}:?[ \t]*\|?[ \t]*$/;

function isTableRow(line: string): boolean {
  return line.includes("|") && line.trim().length > 0;
}

function isListContinuation(line: string): boolean {
  return LIST_RE.test(line) || /^[ \t]{2,}\S/.test(line);
}

function startsSpecialBlock(lines: readonly string[], index: number): boolean {
  const line = lines[index] ?? "";
  return (
    FENCE_OPEN_RE.test(line) ||
    HEADING_RE.test(line) ||
    HR_RE.test(line) ||
    IMAGE_ONLY_RE.test(line) ||
    BLOCKQUOTE_RE.test(line) ||
    LIST_RE.test(line) ||
    (isTableRow(line) && index + 1 < lines.length && TABLE_SEP_RE.test(lines[index + 1] ?? ""))
  );
}

/**
 * Splits a Markdown string into blocks, fully losslessly.
 * For any string (\r\n is normalized to \n),
 * `joinMarkdownBlocks(parseMarkdownBlocks(md)) === md.replace(/\r\n?/g, "\n")` holds.
 *
 * - Structural blocks (heading, code, table, quote, list, horizontal rule, image) become individual blocks.
 * - Plain text between structural blocks (and at the start and end) becomes one `paragraph` block, even if it contains blank lines (`\n\n` or more).
 * - The standard single blank line (`\n\n`) next to a structural block is kept as `separatorAfter`. Newlines right after a structural block and extra blank lines between structural blocks become one editable `empty` block.
 */
export function parseMarkdownBlocks(markdown: string): MarkdownBlock[] {
  const normalized = markdown.replace(/\r\n?/g, "\n");
  if (normalized.length === 0) {
    return [
      {
        id: "block-0",
        index: 0,
        type: "empty",
        raw: "",
        startOffset: 0,
        endOffset: 0,
        separatorAfter: "",
        startLine: 0,
        endLine: 0,
      },
    ];
  }

  const lines = normalized.split("\n");
  const lineOffsets: number[] = [];
  let offset = 0;
  for (const line of lines) {
    lineOffsets.push(offset);
    offset += line.length + 1;
  }

  const rawSegments: Array<{
    type: MarkdownBlockType;
    startLine: number;
    endLine: number;
    raw: string;
    startOffset: number;
    endOffset: number;
  }> = [];

  const pushSegment = (type: MarkdownBlockType, startLine: number, endLine: number) => {
    const raw = lines.slice(startLine, endLine + 1).join("\n");
    const startOffset = lineOffsets[startLine] ?? 0;
    const endOffset = startOffset + raw.length;
    rawSegments.push({
      type,
      startLine,
      endLine,
      raw,
      startOffset,
      endOffset,
    });
  };

  let i = 0;

  // When it starts with a blank line
  if ((lines[0] ?? "").trim() === "") {
    let firstNonEmpty = 0;
    while (firstNonEmpty < lines.length && (lines[firstNonEmpty] ?? "").trim() === "") {
      firstNonEmpty++;
    }
    if (firstNonEmpty === lines.length) {
      // All lines are blank (e.g. "\n", "\n\n")
      return [
        {
          id: "block-0",
          index: 0,
          type: "empty",
          raw: normalized,
          startOffset: 0,
          endOffset: normalized.length,
          separatorAfter: "",
          startLine: 0,
          endLine: lines.length - 1,
        },
      ];
    }
    if (startsSpecialBlock(lines, firstNonEmpty)) {
      // If a structural block follows, give the last blank line to the separator ("\n\n") and merge the leading blank lines into one empty block
      const endIdx =
        firstNonEmpty >= 2 && lines[firstNonEmpty - 1] === ""
          ? firstNonEmpty - 2
          : firstNonEmpty - 1;
      pushSegment("empty", 0, endIdx);
      i = firstNonEmpty;
    }
    // If plain text follows, leave i = 0 and let the plain block absorb them
  }

  while (i < lines.length) {
    const line = lines[i] ?? "";

    // Blank lines right after a structural block (the separator string is computed losslessly by the later slice)
    if (rawSegments.length > 0 && line.trim() === "") {
      let nextNonEmpty = i;
      while (nextNonEmpty < lines.length && (lines[nextNonEmpty] ?? "").trim() === "") {
        nextNonEmpty++;
      }
      const emptyCount = nextNonEmpty - i;

      if (nextNonEmpty === lines.length) {
        // If it ends with blank lines, give the first blank line to the separator ("\n\n") and merge the rest into one empty block
        const startIdx = emptyCount >= 2 && lines[i] === "" ? i + 1 : i;
        pushSegment("empty", startIdx, lines.length - 1);
        i = lines.length;
        continue;
      }

      if (!startsSpecialBlock(lines, nextNonEmpty)) {
        // If plain text follows, give only the first blank line to the separator ("\n\n") with the structural block,
        // and parse any extra blank lines as one plain block starting from there
        const paraStart = lines[i] === "" ? i + 1 : i;
        if (paraStart === nextNonEmpty) {
          i = nextNonEmpty;
          continue;
        }
        let endLine = paraStart;
        let scan = paraStart + 1;
        while (scan < lines.length && !startsSpecialBlock(lines, scan)) {
          endLine = scan;
          scan++;
        }
        if (scan < lines.length && endLine > paraStart && lines[endLine] === "") {
          endLine--;
        }
        pushSegment("paragraph", paraStart, endLine);
        i = scan;
        continue;
      }

      if (emptyCount >= 2) {
        // Two or more blank lines between structural blocks become one editable empty block
        const startIdx = lines[i] === "" ? i + 1 : i;
        const endIdx =
          emptyCount >= 3 && lines[nextNonEmpty - 1] === "" ? nextNonEmpty - 2 : nextNonEmpty - 1;
        pushSegment("empty", startIdx, endIdx);
      }
      i = nextNonEmpty;
      continue;
    }

    const startLine = i;
    let endLine = i;
    let type: MarkdownBlockType = "paragraph";

    const fenceMatch = line.match(FENCE_OPEN_RE);
    if (fenceMatch?.[1]) {
      type = "code";
      const fenceChar = fenceMatch[1][0] as "`" | "~";
      const fenceLen = fenceMatch[1].length;
      i++;
      while (i < lines.length) {
        const cur = lines[i] ?? "";
        const closeMatch = cur.match(/^[ \t]{0,3}(`{3,}|~{3,})[ \t]*$/);
        if (closeMatch?.[1] && closeMatch[1][0] === fenceChar && closeMatch[1].length >= fenceLen) {
          endLine = i;
          i++;
          break;
        }
        endLine = i;
        i++;
      }
    } else if (HEADING_RE.test(line)) {
      type = "heading";
      endLine = i;
      i++;
    } else if (HR_RE.test(line)) {
      type = "hr";
      endLine = i;
      i++;
    } else if (IMAGE_ONLY_RE.test(line)) {
      type = "image";
      endLine = i;
      i++;
    } else if (isTableRow(line) && i + 1 < lines.length && TABLE_SEP_RE.test(lines[i + 1] ?? "")) {
      type = "table";
      i += 2;
      endLine = i - 1;
      while (i < lines.length && isTableRow(lines[i] ?? "")) {
        endLine = i;
        i++;
      }
    } else if (BLOCKQUOTE_RE.test(line)) {
      type = "blockquote";
      endLine = i;
      i++;
      while (i < lines.length && BLOCKQUOTE_RE.test(lines[i] ?? "")) {
        endLine = i;
        i++;
      }
    } else if (LIST_RE.test(line)) {
      type = "list";
      endLine = i;
      i++;
      while (i < lines.length) {
        const cur = lines[i] ?? "";
        if (cur.trim() === "" || !isListContinuation(cur)) break;
        endLine = i;
        i++;
      }
    } else {
      type = "paragraph";
      endLine = i;
      i++;
      while (i < lines.length) {
        if (startsSpecialBlock(lines, i)) {
          break;
        }
        endLine = i;
        i++;
      }
      // If a structural block follows and the previous line is blank, give exactly one line to the standard block separator ("\n\n")
      if (i < lines.length && endLine > startLine && lines[endLine] === "") {
        endLine--;
      }
    }

    // If a list or quote is followed only by a single trailing newline,
    // include that trailing blank line in the block raw so one Enter continues within the block.
    // Enter right after a heading, image, horizontal rule, code or table moves to a new empty block immediately.
    if ((type === "list" || type === "blockquote") && i === lines.length - 1 && lines[i] === "") {
      endLine = i;
      i++;
    }

    pushSegment(type, startLine, endLine);
  }

  return rawSegments.map((seg, idx) => {
    const nextSeg = rawSegments[idx + 1];
    const separatorAfter = nextSeg
      ? normalized.slice(seg.endOffset, nextSeg.startOffset)
      : normalized.slice(seg.endOffset);
    return {
      id: `block-${idx}`,
      index: idx,
      type: seg.type,
      raw: seg.raw,
      startOffset: seg.startOffset,
      endOffset: seg.endOffset,
      separatorAfter,
      startLine: seg.startLine,
      endLine: seg.endLine,
    };
  });
}

export function joinMarkdownBlocks(blocks: readonly MarkdownBlock[]): string {
  return blocks.map((block) => `${block.raw}${block.separatorAfter}`).join("");
}

/**
 * Updates the raw of the given block and returns the joined Markdown string.
 */
export function updateBlockRaw(
  blocks: readonly MarkdownBlock[],
  blockIndex: number,
  nextRaw: string,
): string {
  return blocks
    .map((block, idx) => {
      if (idx !== blockIndex) return `${block.raw}${block.separatorAfter}`;
      return `${nextRaw}${block.separatorAfter}`;
    })
    .join("");
}

/**
 * Deletes the blocks in [fromIndex, toIndex] (both inclusive).
 */
export function removeBlockRange(
  blocks: readonly MarkdownBlock[],
  fromIndex: number,
  toIndex: number,
): { markdown: string; nextActiveIndex: number } {
  const start = Math.max(0, Math.min(fromIndex, toIndex));
  const end = Math.min(blocks.length - 1, Math.max(fromIndex, toIndex));
  const remaining = blocks.filter((_, idx) => idx < start || idx > end);
  if (remaining.length === 0) {
    return { markdown: "", nextActiveIndex: 0 };
  }
  const normalized = remaining
    .map((b, idx) => {
      const sep = idx < remaining.length - 1 ? b.separatorAfter || "\n\n" : "";
      return `${b.raw}${sep}`;
    })
    .join("");
  return {
    markdown: normalized,
    nextActiveIndex: Math.min(start, remaining.length - 1),
  };
}

/**
 * Joins the original Markdown of the selected blocks and returns it (for clipboard copy).
 */
export function extractBlockRangeMarkdown(
  blocks: readonly MarkdownBlock[],
  fromIndex: number,
  toIndex: number,
): string {
  const start = Math.max(0, Math.min(fromIndex, toIndex));
  const end = Math.min(blocks.length - 1, Math.max(fromIndex, toIndex));
  return blocks
    .slice(start, end + 1)
    .map((b) => b.raw)
    .join("\n\n");
}

/**
 * Returns the Markdown with the blocks in [fromIndex, toIndex] (both inclusive)
 * moved to the insertion slot targetIndex (0 to blocks.length).
 */
export function moveBlockRange(
  blocks: readonly MarkdownBlock[],
  fromIndex: number,
  toIndex: number,
  targetIndex: number,
): { markdown: string; nextRange: { start: number; end: number }; moved: boolean } {
  if (blocks.length === 0) {
    return { markdown: "", nextRange: { start: 0, end: 0 }, moved: false };
  }
  const start = Math.max(0, Math.min(fromIndex, toIndex));
  const end = Math.min(blocks.length - 1, Math.max(fromIndex, toIndex));
  const clampedTarget = Math.max(0, Math.min(blocks.length, targetIndex));

  // If the position is unchanged, return as-is
  if (clampedTarget >= start && clampedTarget <= end + 1) {
    return {
      markdown: joinMarkdownBlocks(blocks),
      nextRange: { start, end },
      moved: false,
    };
  }

  const moving = blocks.slice(start, end + 1);
  const remaining = [...blocks.slice(0, start), ...blocks.slice(end + 1)];
  const insertAt = clampedTarget > end ? clampedTarget - moving.length : clampedTarget;
  const reordered = [...remaining.slice(0, insertAt), ...moving, ...remaining.slice(insertAt)];

  const markdown = reordered
    .map((b, idx) => {
      const isLast = idx === reordered.length - 1;
      // Normalize because a trailing single newline left on a block moved away from the end would multiply empty blocks
      const raw = !isLast && b.type !== "empty" ? b.raw.replace(/\n+$/, "") : b.raw;
      // Adjacent to another block with a single "\n" separator would merge paragraphs, so guarantee at least "\n\n"
      const sep = isLast ? "" : b.separatorAfter.length >= 2 ? b.separatorAfter : "\n\n";
      return `${raw}${sep}`;
    })
    .join("");

  return {
    markdown,
    nextRange: { start: insertAt, end: insertAt + moving.length - 1 },
    moved: true,
  };
}
