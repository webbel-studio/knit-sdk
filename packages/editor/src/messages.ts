import type { SlashCommandAction } from "./core/slash";

export interface KnitEditorSlashCommandMessage {
  label: string;
  description: string;
  keywords?: readonly string[];
}

export interface KnitEditorMessages {
  placeholder: string;
  ariaLabel: string;
  toolbarAriaLabel: string;
  toolbar: {
    undo: string;
    undoTitle: string;
    redo: string;
    redoTitle: string;
    h1: string;
    h2: string;
    h3: string;
    bold: string;
    boldTitle: string;
    italic: string;
    italicTitle: string;
    strike: string;
    inlineCode: string;
    inlineCodeTitle: string;
    bulletList: string;
    orderedList: string;
    taskList: string;
    quote: string;
    codeBlock: string;
    table: string;
    horizontalRule: string;
    link: string;
    linkTitle: string;
    image: string;
    imageTitle: string;
    moreMenu: string;
    moreMenuTitle: string;
  };
  menu: {
    livePreview: string;
    editingPreview: string;
    fullscreen: string;
  };
  linkPopover: {
    ariaLabel: string;
    labelPlaceholder: string;
    labelAriaLabel: string;
    urlPlaceholder: string;
    urlAriaLabel: string;
    submit: string;
    cancel: string;
    invalidUrl: string;
  };
  slashMenuAriaLabel: string;
  slashCommands: Record<SlashCommandAction, KnitEditorSlashCommandMessage>;
  insertDefaults: {
    bold: string;
    italic: string;
    strike: string;
    code: string;
    linkLabel: string;
    table: string;
  };
  dropOverlay: string;
  uploadErrorDismissAriaLabel: string;
  uploadFailed: string;
  uploading: string;
  imageExpandAriaLabel: (alt: string) => string;
  draggingBlocks: (count: number) => string;
  selectedBlocks: (count: number) => string;
  selectionActions: {
    copy: string;
    cut: string;
    delete: string;
    clear: string;
  };
  stats: (characters: number, lines: number) => string;
}

export type KnitEditorMessagesOverride = {
  placeholder?: string;
  ariaLabel?: string;
  toolbarAriaLabel?: string;
  toolbar?: Partial<KnitEditorMessages["toolbar"]>;
  menu?: Partial<KnitEditorMessages["menu"]>;
  linkPopover?: Partial<KnitEditorMessages["linkPopover"]>;
  slashMenuAriaLabel?: string;
  slashCommands?: Partial<Record<SlashCommandAction, Partial<KnitEditorSlashCommandMessage>>>;
  insertDefaults?: Partial<KnitEditorMessages["insertDefaults"]>;
  dropOverlay?: string;
  uploadErrorDismissAriaLabel?: string;
  uploadFailed?: string;
  uploading?: string;
  imageExpandAriaLabel?: (alt: string) => string;
  draggingBlocks?: (count: number) => string;
  selectedBlocks?: (count: number) => string;
  selectionActions?: Partial<KnitEditorMessages["selectionActions"]>;
  stats?: (characters: number, lines: number) => string;
};

export const DEFAULT_KNIT_EDITOR_MESSAGES: KnitEditorMessages = {
  placeholder: "Type text... (/ for commands)",
  ariaLabel: "Markdown editor",
  toolbarAriaLabel: "Markdown formatting toolbar",
  toolbar: {
    undo: "Undo",
    undoTitle: "Undo (Cmd/Ctrl+Z)",
    redo: "Redo",
    redoTitle: "Redo (Cmd/Ctrl+Shift+Z)",
    h1: "Heading 1",
    h2: "Heading 2",
    h3: "Heading 3",
    bold: "Bold",
    boldTitle: "Bold (Cmd/Ctrl+B)",
    italic: "Italic",
    italicTitle: "Italic (Cmd/Ctrl+I)",
    strike: "Strikethrough",
    inlineCode: "Inline code",
    inlineCodeTitle: "Inline code (Cmd/Ctrl+E)",
    bulletList: "Bulleted list",
    orderedList: "Numbered list",
    taskList: "Task list",
    quote: "Quote",
    codeBlock: "Code block",
    table: "Table",
    horizontalRule: "Divider",
    link: "Insert link",
    linkTitle: "Insert link (Cmd/Ctrl+K)",
    image: "Insert image",
    imageTitle: "Upload and insert image",
    moreMenu: "Editor menu",
    moreMenuTitle: "Display & editor settings",
  },
  menu: {
    livePreview: "Live preview",
    editingPreview: "Editing preview",
    fullscreen: "Fullscreen",
  },
  linkPopover: {
    ariaLabel: "Insert link",
    labelPlaceholder: "Display text (optional)",
    labelAriaLabel: "Link display text",
    urlPlaceholder: "https://example.com",
    urlAriaLabel: "Link URL",
    submit: "Insert",
    cancel: "Cancel",
    invalidUrl: "Enter a URL starting with http://, https://, mailto:, /, or #.",
  },
  slashMenuAriaLabel: "Insert block menu",
  slashCommands: {
    h1: {
      label: "Heading 1",
      description: "Insert large heading (# )",
      keywords: ["h1", "heading", "title"],
    },
    h2: {
      label: "Heading 2",
      description: "Insert medium heading (## )",
      keywords: ["h2", "heading"],
    },
    h3: {
      label: "Heading 3",
      description: "Insert small heading (### )",
      keywords: ["h3", "heading"],
    },
    ul: {
      label: "Bulleted list",
      description: "Start a bulleted list (- )",
      keywords: ["ul", "list", "bullet"],
    },
    ol: {
      label: "Numbered list",
      description: "Start a numbered list (1. )",
      keywords: ["ol", "numbered", "list"],
    },
    task: {
      label: "Task list",
      description: "Start a checklist (- [ ] )",
      keywords: ["task", "todo", "checkbox"],
    },
    quote: {
      label: "Quote",
      description: "Insert a blockquote (> )",
      keywords: ["quote", "blockquote"],
    },
    code: {
      label: "Code block",
      description: "Insert a multi-line code block",
      keywords: ["code", "fence", "pre"],
    },
    table: {
      label: "Table",
      description: "Insert a Markdown table",
      keywords: ["table", "grid"],
    },
    hr: {
      label: "Divider",
      description: "Insert a horizontal rule (---)",
      keywords: ["hr", "divider", "line"],
    },
    image: {
      label: "Insert image",
      description: "Upload and insert an image",
      keywords: ["image", "img", "photo", "upload"],
    },
    link: {
      label: "Insert link",
      description: "Insert a link with URL and text",
      keywords: ["link", "url", "a"],
    },
  },
  insertDefaults: {
    bold: "bold text",
    italic: "italic text",
    strike: "strikethrough",
    code: "code",
    linkLabel: "link text",
    table: "| Header 1 | Header 2 |\n| --- | --- |\n| Cell 1 | Cell 2 |",
  },
  dropOverlay: "Drop images here to insert",
  uploadErrorDismissAriaLabel: "Dismiss upload error",
  uploadFailed: "Failed to upload image.",
  uploading: "Uploading image...",
  imageExpandAriaLabel: (alt: string) => `Expand ${alt}`,
  draggingBlocks: (count: number) =>
    `Moving ${count} ${count === 1 ? "block" : "blocks"} — drag up or down to place (Esc to cancel)`,
  selectedBlocks: (count: number) =>
    `${count} ${count === 1 ? "block" : "blocks"} selected (hold to move)`,
  selectionActions: {
    copy: "Copy",
    cut: "Cut",
    delete: "Delete",
    clear: "Clear (Esc)",
  },
  stats: (characters: number, lines: number) =>
    `${characters} ${characters === 1 ? "char" : "chars"} · ${lines} ${lines === 1 ? "line" : "lines"}`,
};

function mergeDefined<T extends object>(base: T, overrides?: Partial<T>): T {
  if (!overrides) return base;
  const result = { ...base };
  for (const key of Object.keys(overrides) as Array<keyof T>) {
    const val = overrides[key];
    if (val !== undefined) {
      result[key] = val as T[keyof T];
    }
  }
  return result;
}

export function mergeEditorMessages(
  overrides?: KnitEditorMessagesOverride,
  base: KnitEditorMessages = DEFAULT_KNIT_EDITOR_MESSAGES,
): KnitEditorMessages {
  if (!overrides) return base;

  const slashCommands = { ...base.slashCommands };
  if (overrides.slashCommands) {
    for (const key of Object.keys(overrides.slashCommands) as SlashCommandAction[]) {
      const override = overrides.slashCommands[key];
      if (!override) continue;
      slashCommands[key] = mergeDefined(base.slashCommands[key], override);
    }
  }

  return {
    ...mergeDefined(base, {
      placeholder: overrides.placeholder,
      ariaLabel: overrides.ariaLabel,
      toolbarAriaLabel: overrides.toolbarAriaLabel,
      slashMenuAriaLabel: overrides.slashMenuAriaLabel,
      dropOverlay: overrides.dropOverlay,
      uploadErrorDismissAriaLabel: overrides.uploadErrorDismissAriaLabel,
      uploadFailed: overrides.uploadFailed,
      uploading: overrides.uploading,
      imageExpandAriaLabel: overrides.imageExpandAriaLabel,
      draggingBlocks: overrides.draggingBlocks,
      selectedBlocks: overrides.selectedBlocks,
      stats: overrides.stats,
    }),
    toolbar: mergeDefined(base.toolbar, overrides.toolbar),
    menu: mergeDefined(base.menu, overrides.menu),
    linkPopover: mergeDefined(base.linkPopover, overrides.linkPopover),
    slashCommands,
    insertDefaults: mergeDefined(base.insertDefaults, overrides.insertDefaults),
    selectionActions: mergeDefined(base.selectionActions, overrides.selectionActions),
  };
}

/** One layer of `KnitEditorMessagesInput`. `false`, `null` and `undefined` are skipped. */
export type KnitEditorMessagesLayer = KnitEditorMessagesOverride | false | null | undefined;

/**
 * What the editor's `messages` accepts: one set of overrides, or several laid over each other in
 * order, later ones winning (`[KNIT_EDITOR_MESSAGES_JA, siteMessages]`).
 */
export type KnitEditorMessagesInput =
  | KnitEditorMessagesOverride
  | readonly KnitEditorMessagesLayer[];

/** Resolves the editor's `messages` to a full set, laying each layer over the English defaults. */
export function resolveEditorMessages(input?: KnitEditorMessagesInput): KnitEditorMessages {
  if (!isEditorMessagesLayers(input)) return mergeEditorMessages(input);
  let result = DEFAULT_KNIT_EDITOR_MESSAGES;
  for (const layer of input) {
    if (layer) result = mergeEditorMessages(layer, result);
  }
  return result;
}

function isEditorMessagesLayers(
  input: KnitEditorMessagesInput | undefined,
): input is readonly KnitEditorMessagesLayer[] {
  return Array.isArray(input);
}
