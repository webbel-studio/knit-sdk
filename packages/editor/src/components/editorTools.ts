/**
 * Toolbar tools of KnitMarkdownEditor and the rules that turn a `variant` into the set of tools to show.
 * The toolbar order is fixed; a `variant` only decides which tools are shown.
 */
export const KNIT_EDITOR_TOOLS = [
  "undo",
  "redo",
  "heading-h1",
  "heading-h2",
  "heading-h3",
  "bold",
  "italic",
  "strike",
  "inlineCode",
  "bulletList",
  "orderedList",
  "taskList",
  "quote",
  "codeBlock",
  "table",
  "horizontalRule",
  "link",
  "image",
  "fullscreen",
] as const;

/** A single toolbar tool */
export type KnitEditorToolName = (typeof KNIT_EDITOR_TOOLS)[number];

/** A toolbar tool, or `heading` for `heading-h1`, `heading-h2` and `heading-h3` together */
export type KnitEditorTool = KnitEditorToolName | "heading";

/** A preset set of tools */
export type KnitEditorPreset = "full" | "compact";

/**
 * Which tools the toolbar shows.
 * - `"full"` / `"compact"`: a preset
 * - `{ base, add, remove }`: a preset with tools added and removed (`remove` wins)
 * - an array: exactly these tools
 */
export type KnitEditorVariant =
  | KnitEditorPreset
  | { base: KnitEditorPreset; add?: readonly KnitEditorTool[]; remove?: readonly KnitEditorTool[] }
  | readonly KnitEditorTool[];

const COMPACT_TOOLS: readonly KnitEditorToolName[] = [
  "undo",
  "redo",
  "bold",
  "italic",
  "inlineCode",
  "bulletList",
  "quote",
  "link",
  "image",
];

const KNOWN = new Set<string>(KNIT_EDITOR_TOOLS);

function expand(tools: readonly string[] | undefined): KnitEditorToolName[] {
  const out: KnitEditorToolName[] = [];
  for (const tool of tools ?? []) {
    if (tool === "heading") out.push("heading-h1", "heading-h2", "heading-h3");
    // Names outside the type (passed from plain JS) are ignored
    else if (KNOWN.has(tool)) out.push(tool as KnitEditorToolName);
  }
  return out;
}

function presetTools(preset: KnitEditorPreset): readonly KnitEditorToolName[] {
  return preset === "compact" ? COMPACT_TOOLS : KNIT_EDITOR_TOOLS;
}

/**
 * Resolves a `variant` to the set of toolbar tools to show. Use it in a replacement editor to follow the same rules.
 * It only picks toolbar buttons: slash commands, shortcuts and typed Markdown still work.
 * `image` is returned regardless of upload support; the built-in editor shows it only with `onUploadImages`.
 */
export function resolveEditorTools(
  variant: KnitEditorVariant = "full",
): ReadonlySet<KnitEditorToolName> {
  if (typeof variant === "string") return new Set(presetTools(variant));
  if (Array.isArray(variant)) return new Set(expand(variant as readonly string[]));
  const { base, add, remove } = variant as Exclude<KnitEditorVariant, string | readonly unknown[]>;
  const tools = new Set(presetTools(base));
  for (const tool of expand(add)) tools.add(tool);
  for (const tool of expand(remove)) tools.delete(tool);
  return tools;
}

/**
 * Whether the variant is for long-form writing (decides the default minimum height).
 * True only for `"full"` and `base: "full"`; an array is never treated as long-form, even with every tool in it.
 */
export function isFullEditorVariant(variant: KnitEditorVariant = "full"): boolean {
  if (typeof variant === "string") return variant === "full";
  if (Array.isArray(variant)) return false;
  return (variant as { base: KnitEditorPreset }).base === "full";
}
