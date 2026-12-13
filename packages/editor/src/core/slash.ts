import {
  type TextEditResult,
  type TextSelection,
  applyBlockFormat,
  getLineStart,
  insertCodeBlock,
  insertHorizontalRule,
  insertTableTemplate,
} from "./commands";

export type SlashCommandAction =
  | "h1"
  | "h2"
  | "h3"
  | "ul"
  | "ol"
  | "task"
  | "quote"
  | "code"
  | "table"
  | "hr"
  | "image"
  | "link";

export interface SlashCommandItem {
  id: SlashCommandAction;
  label: string;
  description: string;
  keywords: readonly string[];
  shortcutHint?: string;
}

export const KNIT_SLASH_COMMANDS: readonly SlashCommandItem[] = [
  {
    id: "h1",
    label: "Heading 1",
    description: "Insert large heading (# )",
    keywords: ["h1", "heading", "title"],
    shortcutHint: "#",
  },
  {
    id: "h2",
    label: "Heading 2",
    description: "Insert medium heading (## )",
    keywords: ["h2", "heading"],
    shortcutHint: "##",
  },
  {
    id: "h3",
    label: "Heading 3",
    description: "Insert small heading (### )",
    keywords: ["h3", "heading"],
    shortcutHint: "###",
  },
  {
    id: "ul",
    label: "Bulleted list",
    description: "Start a bulleted list (- )",
    keywords: ["ul", "list", "bullet"],
    shortcutHint: "-",
  },
  {
    id: "ol",
    label: "Numbered list",
    description: "Start a numbered list (1. )",
    keywords: ["ol", "numbered", "list"],
    shortcutHint: "1.",
  },
  {
    id: "task",
    label: "Task list",
    description: "Start a checklist (- [ ] )",
    keywords: ["task", "todo", "checkbox"],
    shortcutHint: "[]",
  },
  {
    id: "quote",
    label: "Quote",
    description: "Insert a blockquote (> )",
    keywords: ["quote", "blockquote"],
    shortcutHint: ">",
  },
  {
    id: "code",
    label: "Code block",
    description: "Insert a multi-line code block",
    keywords: ["code", "fence", "pre"],
    shortcutHint: "```",
  },
  {
    id: "table",
    label: "Table",
    description: "Insert a Markdown table",
    keywords: ["table", "grid"],
  },
  {
    id: "hr",
    label: "Divider",
    description: "Insert a horizontal rule (---)",
    keywords: ["hr", "divider", "line"],
    shortcutHint: "---",
  },
  {
    id: "image",
    label: "Insert image",
    description: "Upload and insert an image",
    keywords: ["image", "img", "photo", "upload"],
  },
  {
    id: "link",
    label: "Insert link",
    description: "Insert a link with URL and text",
    keywords: ["link", "url", "a"],
  },
];

export interface SlashQueryMatch {
  query: string;
  /** Start offset of the slash `/` */
  startOffset: number;
  /** End offset of the cursor */
  endOffset: number;
}

/**
 * Detects a `/query` pattern at the start of a line.
 */
export function detectSlashQuery(value: string, selection: TextSelection): SlashQueryMatch | null {
  if (selection.start !== selection.end) return null;
  const cursor = selection.start;
  const lineStart = getLineStart(value, cursor);
  const beforeCursor = value.slice(lineStart, cursor);
  const match = beforeCursor.match(/^[ \t]*\/([a-zA-Z0-9_-]*)$/);
  if (!match) return null;
  const slashPos = lineStart + beforeCursor.indexOf("/");
  return {
    query: match[1] ?? "",
    startOffset: slashPos,
    endOffset: cursor,
  };
}

export function filterSlashCommands(
  query: string,
  options?: { allowImage?: boolean; commands?: readonly SlashCommandItem[] },
): SlashCommandItem[] {
  const q = query.trim().toLowerCase();
  const source = options?.commands ?? KNIT_SLASH_COMMANDS;
  return source.filter((item) => {
    if (options?.allowImage === false && item.id === "image") return false;
    if (!q) return true;
    return (
      item.id.includes(q) ||
      item.label.toLowerCase().includes(q) ||
      item.keywords.some((kw) => kw.toLowerCase().includes(q))
    );
  });
}

/**
 * Removes `/query` and applies the given slash command.
 * For `image` / `link`, only the result of removing `/query` is returned, and the UI opens the file picker / popover.
 */
export function applySlashCommand(
  value: string,
  match: SlashQueryMatch,
  action: SlashCommandAction,
  options?: { tableTemplate?: string },
): TextEditResult {
  const withoutSlash = value.slice(0, match.startOffset) + value.slice(match.endOffset);
  const selection: TextSelection = { start: match.startOffset, end: match.startOffset };

  switch (action) {
    case "h1":
    case "h2":
    case "h3":
    case "ul":
    case "ol":
    case "task":
    case "quote":
      return applyBlockFormat(withoutSlash, selection, action);
    case "code":
      return insertCodeBlock(withoutSlash, selection);
    case "table":
      return insertTableTemplate(withoutSlash, selection, options?.tableTemplate);
    case "hr":
      return insertHorizontalRule(withoutSlash, selection);
    case "image":
    case "link":
      return { value: withoutSlash, selection };
  }
}
