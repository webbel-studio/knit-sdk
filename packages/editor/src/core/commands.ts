export interface TextSelection {
  start: number;
  end: number;
}

export interface TextEditResult {
  value: string;
  selection: TextSelection;
}

export type InlineFormatType = "bold" | "italic" | "strike" | "code";
export type BlockFormatType = "h1" | "h2" | "h3" | "ul" | "ol" | "task" | "quote";

const INLINE_MARKERS: Record<
  InlineFormatType,
  { prefix: string; suffix: string; placeholder: string }
> = {
  bold: { prefix: "**", suffix: "**", placeholder: "bold text" },
  italic: { prefix: "*", suffix: "*", placeholder: "italic text" },
  strike: { prefix: "~~", suffix: "~~", placeholder: "strikethrough" },
  code: { prefix: "`", suffix: "`", placeholder: "code" },
};

const BLOCK_PREFIXES: Record<BlockFormatType, string> = {
  h1: "# ",
  h2: "## ",
  h3: "### ",
  ul: "- ",
  ol: "1. ",
  task: "- [ ] ",
  quote: "> ",
};

/**
 * Toggles inline formatting for the selection or cursor position.
 */
export function applyInlineFormat(
  value: string,
  selection: TextSelection,
  format: InlineFormatType,
  placeholderOverride?: string,
): TextEditResult {
  const { prefix, suffix, placeholder: defaultPlaceholder } = INLINE_MARKERS[format];
  const placeholder = placeholderOverride ?? defaultPlaceholder;
  const start = Math.min(selection.start, selection.end);
  const end = Math.max(selection.start, selection.end);
  const selected = value.slice(start, end);

  const isBoldOnlyWrapper = (before: string, after: string) =>
    format === "italic" &&
    before.endsWith("**") &&
    after.startsWith("**") &&
    !(before.endsWith("***") && after.startsWith("***"));

  // If the outside of the selection is already wrapped in markers, remove them (italic on **bold** becomes ***bold***, not removal)
  if (
    start >= prefix.length &&
    value.slice(start - prefix.length, start) === prefix &&
    value.slice(end, end + suffix.length) === suffix &&
    !isBoldOnlyWrapper(value.slice(0, start), value.slice(end))
  ) {
    const nextValue =
      value.slice(0, start - prefix.length) + selected + value.slice(end + suffix.length);
    return {
      value: nextValue,
      selection: {
        start: start - prefix.length,
        end: end - prefix.length,
      },
    };
  }

  // If the selected text itself is wrapped in markers, remove them (italic on **bold** only is excluded)
  const isSelectedBoldOnly =
    format === "italic" &&
    selected.startsWith("**") &&
    selected.endsWith("**") &&
    !(selected.startsWith("***") && selected.endsWith("***"));
  if (
    selected.length >= prefix.length + suffix.length &&
    selected.startsWith(prefix) &&
    selected.endsWith(suffix) &&
    !isSelectedBoldOnly
  ) {
    const unwrapped = selected.slice(prefix.length, selected.length - suffix.length);
    const nextValue = value.slice(0, start) + unwrapped + value.slice(end);
    return {
      value: nextValue,
      selection: {
        start,
        end: start + unwrapped.length,
      },
    };
  }

  const content = selected.length > 0 ? selected : placeholder;
  const inserted = `${prefix}${content}${suffix}`;
  const nextValue = value.slice(0, start) + inserted + value.slice(end);
  return {
    value: nextValue,
    selection: {
      start: start + prefix.length,
      end: start + prefix.length + content.length,
    },
  };
}

export function getLineStart(value: string, pos: number): number {
  return pos > 0 ? value.lastIndexOf("\n", pos - 1) + 1 : 0;
}

function getLineBounds(
  value: string,
  start: number,
  end: number,
): {
  lineStart: number;
  lineEnd: number;
} {
  const lineStart = getLineStart(value, start);
  const effectiveEnd = end > start && value[end - 1] === "\n" ? end - 1 : end;
  const nextNewline = value.indexOf("\n", effectiveEnd);
  const lineEnd = nextNewline === -1 ? value.length : nextNewline;
  return { lineStart, lineEnd };
}

/**
 * Toggles or converts line-start block syntax (heading / list / task / quote) for the selected lines.
 */
export function applyBlockFormat(
  value: string,
  selection: TextSelection,
  format: BlockFormatType,
): TextEditResult {
  const start = Math.min(selection.start, selection.end);
  const end = Math.max(selection.start, selection.end);
  const { lineStart, lineEnd } = getLineBounds(value, start, end);
  const blockText = value.slice(lineStart, lineEnd);
  const lines = blockText.split("\n");
  const targetPrefix = BLOCK_PREFIXES[format];

  // If every line already has the prefix, remove it
  const allMatch = lines.every((line) => {
    if (format === "ol") return /^\d+\.\s/.test(line);
    if (format === "ul") {
      return line.startsWith(targetPrefix) && !/^- \[[ xX]\]\s+/.test(line);
    }
    return line.startsWith(targetPrefix);
  });

  const transformedLines = lines.map((line, idx) => {
    const stripped = line.replace(/^(?:#{1,6}\s+|>\s+|- \[[ xX]\]\s+|[-*+]\s+|\d+\.\s+)/, "");
    if (allMatch) return stripped;
    if (format === "ol") return `${idx + 1}. ${stripped}`;
    return `${targetPrefix}${stripped}`;
  });

  const replacement = transformedLines.join("\n");
  const nextValue = value.slice(0, lineStart) + replacement + value.slice(lineEnd);

  if (start === end && lines.length === 1) {
    const delta = replacement.length - blockText.length;
    const nextPos = Math.max(lineStart, start + delta);
    return {
      value: nextValue,
      selection: { start: nextPos, end: nextPos },
    };
  }

  return {
    value: nextValue,
    selection: {
      start: lineStart,
      end: lineStart + replacement.length,
    },
  };
}

export function insertCodeBlock(value: string, selection: TextSelection): TextEditResult {
  const start = Math.min(selection.start, selection.end);
  const end = Math.max(selection.start, selection.end);
  const selected = value.slice(start, end);
  const inner = selected || "// code";
  const prefix = start > 0 && value[start - 1] !== "\n" ? "\n```\n" : "```\n";
  const suffix = end < value.length && value[end] !== "\n" ? "\n```\n" : "\n```";
  const inserted = `${prefix}${inner}${suffix}`;
  const nextValue = value.slice(0, start) + inserted + value.slice(end);
  return {
    value: nextValue,
    selection: {
      start: start + prefix.length,
      end: start + prefix.length + inner.length,
    },
  };
}

export function insertHorizontalRule(value: string, selection: TextSelection): TextEditResult {
  const start = Math.min(selection.start, selection.end);
  const end = Math.max(selection.start, selection.end);
  const before = start > 0 && value[start - 1] !== "\n" ? "\n\n" : "";
  const hasTrailingNewline = end < value.length && value[end] === "\n";
  const after = end < value.length ? (hasTrailingNewline ? "" : "\n\n") : "\n";
  const inserted = `${before}---${after}`;
  const nextValue = value.slice(0, start) + inserted + value.slice(end);
  const cursor = hasTrailingNewline ? start + inserted.length + 1 : start + inserted.length;
  return {
    value: nextValue,
    selection: { start: cursor, end: cursor },
  };
}

export function insertTableTemplate(
  value: string,
  selection: TextSelection,
  templateOverride?: string,
): TextEditResult {
  const start = Math.min(selection.start, selection.end);
  const end = Math.max(selection.start, selection.end);
  const before = start > 0 && value[start - 1] !== "\n" ? "\n\n" : "";
  const template =
    templateOverride ?? "| Header 1 | Header 2 |\n| --- | --- |\n| Cell 1 | Cell 2 |";
  const after = end < value.length && value[end] !== "\n" ? "\n\n" : "";
  const inserted = `${before}${template}${after}`;
  const nextValue = value.slice(0, start) + inserted + value.slice(end);
  const firstPipe = template.indexOf("| ");
  const secondPipe = firstPipe >= 0 ? template.indexOf(" |", firstPipe + 2) : -1;
  const selStart = start + before.length + (firstPipe >= 0 ? firstPipe + 2 : 0);
  const selEnd = secondPipe > firstPipe ? start + before.length + secondPipe : selStart;
  return {
    value: nextValue,
    selection: {
      start: selStart,
      end: selEnd,
    },
  };
}

export function insertMarkdownLink(
  value: string,
  selection: TextSelection,
  url: string,
  label?: string,
  defaultLabel = "link text",
): TextEditResult {
  const start = Math.min(selection.start, selection.end);
  const end = Math.max(selection.start, selection.end);
  const selected = value.slice(start, end);
  const linkLabel = (label ?? selected).trim() || defaultLabel;
  const inserted = `[${linkLabel}](${url.trim()})`;
  const nextValue = value.slice(0, start) + inserted + value.slice(end);
  const cursor = start + inserted.length;
  return {
    value: nextValue,
    selection: { start: cursor, end: cursor },
  };
}

export function insertTextAtCursor(
  value: string,
  selection: TextSelection,
  text: string,
): TextEditResult {
  const start = Math.min(selection.start, selection.end);
  const end = Math.max(selection.start, selection.end);
  const nextValue = value.slice(0, start) + text + value.slice(end);
  const cursor = start + text.length;
  return {
    value: nextValue,
    selection: { start: cursor, end: cursor },
  };
}

/**
 * Smart handling of Enter in lists (- / * / + / 1. / - [ ]) and quotes (>).
 * Returns null otherwise, leaving the browser's default newline.
 */
export function handleSmartEnter(value: string, selection: TextSelection): TextEditResult | null {
  if (selection.start !== selection.end) return null;
  const pos = selection.start;
  const lineStart = getLineStart(value, pos);
  const lineEndIdx = value.indexOf("\n", pos);
  const lineEnd = lineEndIdx === -1 ? value.length : lineEndIdx;
  const currentLine = value.slice(lineStart, lineEnd);

  // Check whether the cursor is at the end or in the middle of the line
  const beforeCursor = value.slice(lineStart, pos);

  const taskMatch = beforeCursor.match(/^([ \t]*)([-*+])\s+\[[ xX]\]\s+(.*)$/);
  if (taskMatch) {
    const [, indent, bullet, content] = taskMatch;
    if (!content && pos === lineEnd) {
      // Enter on an empty item exits the list
      const nextValue = value.slice(0, lineStart) + value.slice(lineEnd);
      return { value: nextValue, selection: { start: lineStart, end: lineStart } };
    }
    const prefix = `\n${indent ?? ""}${bullet ?? "-"} [ ] `;
    return insertTextAtCursor(value, selection, prefix);
  }

  const olMatch = beforeCursor.match(/^([ \t]*)(\d+)([.)])\s+(.*)$/);
  if (olMatch) {
    const [, indent, numStr, delim, content] = olMatch;
    if (!content && pos === lineEnd) {
      const nextValue = value.slice(0, lineStart) + value.slice(lineEnd);
      return { value: nextValue, selection: { start: lineStart, end: lineStart } };
    }
    const nextNum = Number(numStr) + 1;
    const prefix = `\n${indent ?? ""}${nextNum}${delim ?? "."} `;
    return insertTextAtCursor(value, selection, prefix);
  }

  const ulMatch = beforeCursor.match(/^([ \t]*)([-*+])\s+(.*)$/);
  if (ulMatch) {
    const [, indent, bullet, content] = ulMatch;
    if (!content && pos === lineEnd) {
      const nextValue = value.slice(0, lineStart) + value.slice(lineEnd);
      return { value: nextValue, selection: { start: lineStart, end: lineStart } };
    }
    const prefix = `\n${indent ?? ""}${bullet ?? "-"} `;
    return insertTextAtCursor(value, selection, prefix);
  }

  const quoteMatch = beforeCursor.match(/^([ \t]*>)\s?(.*)$/);
  if (quoteMatch && currentLine.trimStart().startsWith(">")) {
    const [, marker, content] = quoteMatch;
    if (!content && pos === lineEnd) {
      const nextValue = value.slice(0, lineStart) + value.slice(lineEnd);
      return { value: nextValue, selection: { start: lineStart, end: lineStart } };
    }
    const prefix = `\n${marker ?? ">"} `;
    return insertTextAtCursor(value, selection, prefix);
  }

  return null;
}

/**
 * Indent / outdent with Tab / Shift+Tab.
 */
export function handleIndent(
  value: string,
  selection: TextSelection,
  outdent: boolean,
): TextEditResult {
  const start = Math.min(selection.start, selection.end);
  const end = Math.max(selection.start, selection.end);
  const { lineStart, lineEnd } = getLineBounds(value, start, end);
  const blockText = value.slice(lineStart, lineEnd);
  const lines = blockText.split("\n");

  if (lines.length === 1 && start === end && !outdent) {
    return insertTextAtCursor(value, selection, "  ");
  }

  const nextLines = lines.map((line) => {
    if (outdent) {
      if (line.startsWith("  ")) return line.slice(2);
      if (line.startsWith("\t")) return line.slice(1);
      return line.replace(/^ /, "");
    }
    return `  ${line}`;
  });

  const replacement = nextLines.join("\n");
  const nextValue = value.slice(0, lineStart) + replacement + value.slice(lineEnd);
  return {
    value: nextValue,
    selection: {
      start: lineStart,
      end: lineStart + replacement.length,
    },
  };
}

export interface MarkdownStats {
  characters: number;
  lines: number;
}

export function getMarkdownStats(value: string): MarkdownStats {
  if (!value) return { characters: 0, lines: 1 };
  return {
    characters: value.length,
    lines: value.split(/\r\n?|\n/).length,
  };
}
