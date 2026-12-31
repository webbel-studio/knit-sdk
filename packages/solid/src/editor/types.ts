import type { KnitEditorMessagesInput, KnitEditorVariant } from "@webbel/knit-editor/core";
import type { JSX } from "solid-js";

/** An image the upload handler resolved: its public URL and optional alt text. */
export interface KnitUploadedImageInfo {
  url: string;
  alt?: string;
}

/** Name parity with `@webbel/knit-editor`'s headless `UploadedImageInfo`. */
export type UploadedImageInfo = KnitUploadedImageInfo;

/**
 * Props of the Markdown editor component that `KnitProvider`'s `markdownEditor` replaces.
 * Mirrors `KnitMarkdownEditorProps` of `@webbel/knit-editor`, with Solid types
 * (`renderPreview` returns `JSX.Element`, `class` is primary and `className` is merged in).
 *
 * Props are read lazily in Solid, so a custom editor must not destructure them.
 */
export interface KnitMarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
  /** Renders the preview of non-selected blocks */
  renderPreview: (markdown: string) => JSX.Element;
  /**
   * Which toolbar tools to show (default: "full"). A preset (`"full"` / `"compact"`), a preset with
   * `add` / `remove`, or an array of exactly the tools to show. See `resolveEditorTools`
   */
  variant?: KnitEditorVariant;
  placeholder?: string;
  disabled?: boolean;
  readOnly?: boolean;
  /** Fixed height (scrolls when set) */
  height?: number | string;
  /** Minimum height (default: full=180px, compact=108px) */
  minHeight?: number | string;
  /** Maximum height (grows up to this, then scrolls inside) */
  maxHeight?: number | string;
  /** Auto-resize with input (defaults to true when maxHeight is set, false disables it) */
  autoResize?: boolean;
  /** Initial value of auto-preview (only the selected block shows source) (default: true) */
  defaultLivePreview?: boolean;
  /** Initial value of editing preview (keeps preview formatting while showing Markdown symbols) (default: true) */
  defaultEditingPreview?: boolean;
  /**
   * Image upload handler (the image button, paste and drag & drop are enabled only when set).
   * The `message` of an Error thrown on failure is shown as-is in the editor.
   * Throw an Error with text that is safe to display (already translated). For non-Error values, messages.uploadFailed is shown.
   * Passing `uploadImage` from `@webbel/knit-core` directly shows its developer-facing English messages
   */
  onUploadImages?: (files: File[]) => Promise<KnitUploadedImageInfo[]>;
  /** Called when an image thumbnail in the editor is clicked (e.g. to open a lightbox) */
  onImageClick?: (src: string, alt?: string) => void;
  accept?: string;
  injectStyles?: boolean;
  styleNonce?: string;
  class?: string;
  /** Also accepted for copy-paste parity with React; merged into `class` */
  className?: string;
  ariaLabel?: string;
  /** Overrides for UI, toolbar and slash command text */
  messages?: KnitEditorMessagesInput;
}
