// Internal barrel for the Solid Markdown editor. Not a package export yet:
// `Composer.Editor` lazy-loads `./KnitMarkdownEditor` directly, and the root
// entry mirrors the React root (editor message types + resolveEditorTools only).
export { EditingPreviewBlock, InlineImagePreview } from "./EditingPreviewBlock";
export {
  KnitEditorDefaultStyles,
  type KnitEditorDefaultStylesProps,
} from "./KnitEditorDefaultStyles";
export { KnitMarkdownEditor } from "./KnitMarkdownEditor";
export {
  type BlockRange,
  type LinkPopoverState,
  type SlashMenuState,
  type UseKnitMarkdownEditorOptions,
  type UseKnitMarkdownEditorResult,
  createKnitMarkdownEditor,
  isSafeMarkdownLinkUrl,
  useKnitMarkdownEditor,
} from "./createKnitMarkdownEditor";
export type {
  KnitMarkdownEditorProps,
  KnitUploadedImageInfo,
  UploadedImageInfo,
} from "./types";
