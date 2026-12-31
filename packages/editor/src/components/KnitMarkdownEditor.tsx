"use client";

import {
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { type TextSelection, getBlockStyleInfo, mapRenderedOffsetToRawOffset } from "../core";
import { getTextOffsetFromPoint } from "../core/caret";
import { type UploadedImageInfo, useKnitMarkdownEditor } from "../headless/useKnitMarkdownEditor";
import { useStableLayers } from "../headless/useStableLayers";
import { type KnitEditorMessagesInput, resolveEditorMessages } from "../messages";
import { cn } from "../utils/cn";
import { EditingPreviewBlock, InlineImagePreview } from "./EditingPreviewBlock";
import { KnitEditorDefaultStyles } from "./KnitEditorDefaultStyles";
import {
  type KnitEditorToolName,
  type KnitEditorVariant,
  isFullEditorVariant,
  resolveEditorTools,
} from "./editorTools";
import {
  IconBold,
  IconCode,
  IconCodeBlock,
  IconHr,
  IconImage,
  IconItalic,
  IconLink,
  IconListOl,
  IconListUl,
  IconMore,
  IconQuote,
  IconRedo,
  IconStrike,
  IconTable,
  IconTask,
  IconUndo,
} from "./icons";

export interface KnitMarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
  /** Renders the preview of non-selected blocks */
  renderPreview: (markdown: string) => ReactNode;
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
  onUploadImages?: (files: File[]) => Promise<UploadedImageInfo[]>;
  /** Called when an image thumbnail in the editor is clicked (e.g. to open a lightbox) */
  onImageClick?: (src: string, alt?: string) => void;
  accept?: string;
  injectStyles?: boolean;
  styleNonce?: string;
  className?: string;
  ariaLabel?: string;
  /** Overrides for UI, toolbar and slash command text */
  messages?: KnitEditorMessagesInput;
}

const HOLD_REORDER_DELAY_MS = 280;
const HOLD_MOVE_THRESHOLD_PX = 6;

function toCssSize(value: number | string | undefined): string | undefined {
  if (value === undefined) return undefined;
  return typeof value === "number" ? `${value}px` : value;
}

function preventToolbarFocusLoss(e: ReactMouseEvent<HTMLButtonElement>) {
  e.preventDefault();
}

function AutoSizeTextarea({
  textareaRef,
  value,
  onChange,
  onSelect,
  onMouseDown,
  onFocus,
  onKeyDown,
  onPaste,
  placeholder,
  disabled,
  readOnly,
  className,
  ariaLabel,
}: {
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (val: string) => void;
  onSelect: (selection: TextSelection) => void;
  onMouseDown?: () => void;
  onFocus?: () => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  onPaste: (e: React.ClipboardEvent<HTMLTextAreaElement>) => void;
  placeholder?: string;
  disabled?: boolean;
  readOnly?: boolean;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <div
      className={cn(
        "knit-md-textarea-grid",
        className === "knit-md-textarea-raw" && "knit-md-textarea-grid-raw",
      )}
    >
      <div aria-hidden="true" className={cn("knit-md-textarea-mirror", className)}>
        {`${value}\u200b`}
      </div>
      <textarea
        ref={textareaRef}
        rows={1}
        className={cn("knit-md-textarea", className)}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onSelect={(e) =>
          onSelect({
            start: e.currentTarget.selectionStart ?? 0,
            end: e.currentTarget.selectionEnd ?? 0,
          })
        }
        onMouseDown={onMouseDown}
        onFocus={onFocus}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        placeholder={placeholder}
        disabled={disabled}
        readOnly={readOnly}
        aria-label={ariaLabel}
      />
    </div>
  );
}

export function KnitMarkdownEditor({
  value,
  onChange,
  renderPreview,
  variant = "full",
  placeholder,
  disabled = false,
  readOnly = false,
  height,
  minHeight,
  maxHeight,
  autoResize,
  defaultLivePreview = true,
  defaultEditingPreview = true,
  onUploadImages,
  onImageClick,
  accept = "image/png,image/jpeg,image/webp",
  injectStyles = true,
  styleNonce,
  className,
  ariaLabel,
  messages,
}: KnitMarkdownEditorProps) {
  const stableMessages = useStableLayers(messages);
  const m = useMemo(() => resolveEditorMessages(stableMessages), [stableMessages]);
  const effectivePlaceholder = placeholder ?? m.placeholder;
  const effectiveAriaLabel = ariaLabel ?? m.ariaLabel;
  const editorRootRef = useRef<HTMLDivElement | null>(null);
  const blocksContainerRef = useRef<HTMLDivElement | null>(null);
  const pointerInsideRef = useRef(false);
  const pointerDragActiveRef = useRef(false);
  const holdTimerRef = useRef<
    { kind: "timeout"; id: ReturnType<typeof setTimeout> } | { kind: "raf"; id: number } | null
  >(null);
  const holdOriginRef = useRef<{
    x: number;
    y: number;
    index: number;
    startedSelectionDrag: boolean;
  } | null>(null);
  const suppressNextClickRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const linkUrlInputRef = useRef<HTMLInputElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkLabel, setLinkLabel] = useState("");
  const [linkError, setLinkError] = useState<string | null>(null);
  const [slashMenuTop, setSlashMenuTop] = useState<number | null>(null);

  const handleRequestImagePicker = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const editor = useKnitMarkdownEditor({
    value,
    onChange,
    disabled,
    readOnly,
    defaultLivePreview,
    defaultEditingPreview,
    onUploadImages,
    onRequestImagePicker: handleRequestImagePicker,
    messages,
  });

  useEffect(() => {
    if (editor.linkPopover.isOpen) {
      setLinkUrl("https://");
      setLinkLabel(editor.linkPopover.initialLabel);
      setLinkError(null);
      requestAnimationFrame(() => {
        linkUrlInputRef.current?.focus();
      });
    }
  }, [editor.linkPopover.isOpen, editor.linkPopover.initialLabel]);

  useEffect(() => {
    if (!isMoreOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setIsMoreOpen(false);
      }
    };
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsMoreOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isMoreOpen]);

  const selectedBlockRangeRef = useRef(editor.selectedBlockRange);
  selectedBlockRangeRef.current = editor.selectedBlockRange;
  const draggingBlockRangeRef = useRef(editor.draggingBlockRange);
  draggingBlockRangeRef.current = editor.draggingBlockRange;

  const clearHoldTimer = useCallback(() => {
    const pending = holdTimerRef.current;
    if (pending !== null) {
      if (pending.kind === "timeout") {
        clearTimeout(pending.id);
      } else {
        cancelAnimationFrame(pending.id);
      }
      holdTimerRef.current = null;
    }
  }, []);

  const findBlockIndexAtY = useCallback((clientY: number): number | null => {
    const container = blocksContainerRef.current;
    if (!container) return null;
    const elements = Array.from(container.querySelectorAll<HTMLElement>("[data-knit-block-index]"));
    if (elements.length === 0) return null;

    let hasLayout = false;
    for (const el of elements) {
      const rect = el.getBoundingClientRect();
      if (rect.height > 0 || rect.top !== 0 || rect.bottom !== 0) {
        hasLayout = true;
        break;
      }
    }
    if (!hasLayout) return null;

    for (let i = 0; i < elements.length; i++) {
      const el = elements[i];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      const idx = Number(el.dataset.knitBlockIndex);
      if (Number.isNaN(idx)) continue;
      if (clientY <= rect.bottom) {
        return idx;
      }
      const nextEl = elements[i + 1];
      if (nextEl) {
        const nextRect = nextEl.getBoundingClientRect();
        if (clientY < (rect.bottom + nextRect.top) / 2) {
          return idx;
        }
      }
    }
    const lastEl = elements[elements.length - 1];
    const lastIdx = lastEl ? Number(lastEl.dataset.knitBlockIndex) : Number.NaN;
    return Number.isNaN(lastIdx) ? null : lastIdx;
  }, []);

  const findDropSlotAtY = useCallback((clientY: number): number | null => {
    const container = blocksContainerRef.current;
    if (!container) return null;
    const elements = Array.from(container.querySelectorAll<HTMLElement>("[data-knit-block-index]"));
    if (elements.length === 0) return null;

    let hasLayout = false;
    for (const el of elements) {
      const rect = el.getBoundingClientRect();
      if (rect.height > 0 || rect.top !== 0 || rect.bottom !== 0) {
        hasLayout = true;
        break;
      }
    }
    if (!hasLayout) return null;

    for (const el of elements) {
      const rect = el.getBoundingClientRect();
      const idx = Number(el.dataset.knitBlockIndex);
      if (Number.isNaN(idx)) continue;
      if (clientY < rect.top + rect.height / 2) {
        return idx;
      }
    }
    return elements.length;
  }, []);

  const handleBlockMouseDown = useCallback(
    (index: number, e: ReactMouseEvent<HTMLDivElement>) => {
      if (e.button !== 0 || disabled || readOnly) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("a, button")) return;

      clearHoldTimer();
      suppressNextClickRef.current = false;

      const currentSel = selectedBlockRangeRef.current;
      const insideSelection =
        currentSel !== null && index >= currentSel.start && index <= currentSel.end;

      if (!insideSelection) {
        editor.startBlockPointerDrag(index);
        pointerDragActiveRef.current = true;
      } else {
        pointerDragActiveRef.current = false;
      }

      holdOriginRef.current = {
        x: e.clientX,
        y: e.clientY,
        index,
        startedSelectionDrag: !insideSelection,
      };

      holdTimerRef.current = {
        kind: "timeout",
        id: setTimeout(() => {
          // Defer entering reorder mode by one frame so that a mousemove
          // delivered in the meantime can still cancel it via clearHoldTimer().
          // This only mitigates the race: a mousemove delayed by more than one
          // frame still loses to the hold timer.
          holdTimerRef.current = {
            kind: "raf",
            id: requestAnimationFrame(() => {
              holdTimerRef.current = null;
              const origin = holdOriginRef.current;
              if (!origin) return;
              holdOriginRef.current = null;

              pointerDragActiveRef.current = false;
              editor.endBlockPointerDrag();

              const sel = selectedBlockRangeRef.current;
              const range =
                sel !== null && origin.index >= sel.start && origin.index <= sel.end
                  ? sel
                  : { start: origin.index, end: origin.index };
              suppressNextClickRef.current = true;
              editor.startBlockReorder(range);
            }),
          };
        }, HOLD_REORDER_DELAY_MS),
      };
    },
    [
      disabled,
      readOnly,
      clearHoldTimer,
      editor.startBlockPointerDrag,
      editor.endBlockPointerDrag,
      editor.startBlockReorder,
    ],
  );

  useEffect(() => {
    const handleWindowMouseMove = (e: MouseEvent) => {
      if (draggingBlockRangeRef.current) {
        const slot = findDropSlotAtY(e.clientY);
        if (slot !== null) {
          editor.updateBlockReorderTarget(slot);
        }
        const canvasEl = editor.canvasRef.current;
        if (canvasEl && canvasEl.scrollHeight > canvasEl.clientHeight) {
          const rect = canvasEl.getBoundingClientRect();
          const edge = 36;
          if (e.clientY < rect.top + edge) {
            canvasEl.scrollTop -= 12;
          } else if (e.clientY > rect.bottom - edge) {
            canvasEl.scrollTop += 12;
          }
        }
        return;
      }

      const origin = holdOriginRef.current;
      if (origin) {
        const dist = Math.hypot(e.clientX - origin.x, e.clientY - origin.y);
        if (dist >= HOLD_MOVE_THRESHOLD_PX) {
          clearHoldTimer();
          if (!origin.startedSelectionDrag) {
            editor.startBlockPointerDrag(origin.index);
            pointerDragActiveRef.current = true;
          }
          holdOriginRef.current = null;
        }
      }

      if (pointerDragActiveRef.current) {
        const hoverIdx = findBlockIndexAtY(e.clientY);
        if (hoverIdx !== null && editor.extendBlockPointerDrag(hoverIdx)) {
          suppressNextClickRef.current = true;
        }
      }
    };

    const handleWindowMouseUp = () => {
      clearHoldTimer();
      holdOriginRef.current = null;
      pointerInsideRef.current = false;
      pointerDragActiveRef.current = false;
      if (draggingBlockRangeRef.current) {
        editor.commitBlockReorder();
      }
      editor.endBlockPointerDrag();
      if (suppressNextClickRef.current) {
        setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 0);
      }
    };

    const handleWindowKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape" && draggingBlockRangeRef.current) {
        e.preventDefault();
        clearHoldTimer();
        holdOriginRef.current = null;
        editor.cancelBlockReorder();
      }
    };

    const handleWindowBlur = () => {
      clearHoldTimer();
      holdOriginRef.current = null;
      pointerInsideRef.current = false;
      pointerDragActiveRef.current = false;
      if (draggingBlockRangeRef.current) {
        editor.cancelBlockReorder();
      }
      editor.endBlockPointerDrag();
    };

    window.addEventListener("mousemove", handleWindowMouseMove);
    window.addEventListener("mouseup", handleWindowMouseUp);
    window.addEventListener("keydown", handleWindowKeyDown);
    window.addEventListener("blur", handleWindowBlur);
    return () => {
      clearHoldTimer();
      window.removeEventListener("mousemove", handleWindowMouseMove);
      window.removeEventListener("mouseup", handleWindowMouseUp);
      window.removeEventListener("keydown", handleWindowKeyDown);
      window.removeEventListener("blur", handleWindowBlur);
    };
  }, [
    clearHoldTimer,
    findBlockIndexAtY,
    findDropSlotAtY,
    editor.canvasRef,
    editor.startBlockPointerDrag,
    editor.extendBlockPointerDrag,
    editor.endBlockPointerDrag,
    editor.updateBlockReorderTarget,
    editor.commitBlockReorder,
    editor.cancelBlockReorder,
  ]);

  useEffect(() => {
    if (!editor.slashMenu) {
      setSlashMenuTop(null);
      return;
    }
    const updatePosition = () => {
      const rootEl = editorRootRef.current;
      const textareaEl = editor.textareaRef.current;
      if (!rootEl || !textareaEl) return;
      const rootRect = rootEl.getBoundingClientRect();
      const taRect = textareaEl.getBoundingClientRect();
      setSlashMenuTop(Math.max(44, Math.round(taRect.bottom - rootRect.top + 4)));
    };
    updatePosition();
    const canvasEl = editor.canvasRef.current;
    canvasEl?.addEventListener("scroll", updatePosition, { passive: true });
    window.addEventListener("resize", updatePosition, { passive: true });
    return () => {
      canvasEl?.removeEventListener("scroll", updatePosition);
      window.removeEventListener("resize", updatePosition);
    };
  }, [editor.slashMenu, editor.textareaRef, editor.canvasRef]);

  const effectiveAutoResize = autoResize ?? (maxHeight !== undefined ? true : height === undefined);
  const defaultMinHeight = isFullEditorVariant(variant) ? 180 : 108;
  // Resolved on every render: variants are often passed as fresh objects/arrays, and the set is small
  const tools = resolveEditorTools(variant);
  const toolbarGroups = [
    tools.has("undo") || tools.has("redo"),
    tools.has("heading-h1") || tools.has("heading-h2") || tools.has("heading-h3"),
    tools.has("bold") || tools.has("italic") || tools.has("strike") || tools.has("inlineCode"),
    ["bulletList", "orderedList", "taskList", "quote", "codeBlock", "table", "horizontalRule"].some(
      (t) => tools.has(t as KnitEditorToolName),
    ),
    tools.has("link") || (tools.has("image") && Boolean(onUploadImages)),
  ];

  const canvasStyle: CSSProperties = effectiveAutoResize
    ? {
        minHeight: toCssSize(minHeight ?? height ?? defaultMinHeight),
        maxHeight: toCssSize(maxHeight),
      }
    : {
        height: toCssSize(height ?? minHeight ?? defaultMinHeight),
      };

  const handleLinkSubmit = () => {
    const ok = editor.submitLinkPopover(linkUrl, linkLabel);
    if (!ok) {
      setLinkError(m.linkPopover.invalidUrl);
    } else {
      setLinkError(null);
    }
  };

  const handleLinkInputKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      handleLinkSubmit();
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      editor.closeLinkPopover();
    }
  };

  return (
    <>
      <KnitEditorDefaultStyles injectStyles={injectStyles} styleNonce={styleNonce} />
      <div
        ref={editorRootRef}
        className={cn(
          "knit-md-editor",
          editor.isFullscreen && "knit-md-editor-fullscreen",
          editor.isDraggingFiles && "knit-md-editor-dragging",
          editor.draggingBlockRange && "knit-md-editor-reordering",
          className,
        )}
        onMouseDown={() => {
          pointerInsideRef.current = true;
        }}
        onBlur={(e) => {
          const nextTarget = e.relatedTarget as Node | null;
          if (nextTarget && editorRootRef.current?.contains(nextTarget)) return;
          if (!nextTarget && pointerInsideRef.current) return;
          if (editor.livePreview && editor.activeBlockIndex !== null) {
            editor.setActiveBlockIndex(null);
          }
        }}
        onDragOver={(e) => {
          if (!onUploadImages || disabled || readOnly) return;
          if (Array.from(e.dataTransfer?.types ?? []).includes("Files")) {
            e.preventDefault();
            editor.setIsDraggingFiles(true);
          }
        }}
        onDragLeave={(e) => {
          const next = e.relatedTarget as Node | null;
          if (next && editorRootRef.current?.contains(next)) return;
          editor.setIsDraggingFiles(false);
        }}
        onDrop={editor.handleEditorDrop}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept={accept}
          multiple
          hidden
          onChange={(e) => {
            void editor.triggerImageUpload(e.target.files);
            if (fileInputRef.current) fileInputRef.current.value = "";
          }}
        />

        {/* Toolbar */}
        <div className="knit-md-toolbar" role="toolbar" aria-label={m.toolbarAriaLabel}>
          <div className="knit-md-toolbar-group">
            {tools.has("undo") ? (
              <button
                type="button"
                className="knit-md-tool-btn"
                title={m.toolbar.undoTitle}
                aria-label={m.toolbar.undo}
                disabled={disabled || readOnly || !editor.canUndo}
                onMouseDown={preventToolbarFocusLoss}
                onClick={editor.undo}
              >
                <IconUndo />
              </button>
            ) : null}
            {tools.has("redo") ? (
              <button
                type="button"
                className="knit-md-tool-btn"
                title={m.toolbar.redoTitle}
                aria-label={m.toolbar.redo}
                disabled={disabled || readOnly || !editor.canRedo}
                onMouseDown={preventToolbarFocusLoss}
                onClick={editor.redo}
              >
                <IconRedo />
              </button>
            ) : null}
            {toolbarGroups[1] && toolbarGroups.slice(0, 1).some(Boolean) ? (
              <span className="knit-md-tool-sep" />
            ) : null}
            {tools.has("heading-h1") ? (
              <button
                type="button"
                className="knit-md-tool-btn"
                title={m.toolbar.h1}
                aria-label={m.toolbar.h1}
                disabled={disabled || readOnly}
                onMouseDown={preventToolbarFocusLoss}
                onClick={() => editor.runBlockFormat("h1")}
              >
                H1
              </button>
            ) : null}
            {tools.has("heading-h2") ? (
              <button
                type="button"
                className="knit-md-tool-btn"
                title={m.toolbar.h2}
                aria-label={m.toolbar.h2}
                disabled={disabled || readOnly}
                onMouseDown={preventToolbarFocusLoss}
                onClick={() => editor.runBlockFormat("h2")}
              >
                H2
              </button>
            ) : null}
            {tools.has("heading-h3") ? (
              <button
                type="button"
                className="knit-md-tool-btn"
                title={m.toolbar.h3}
                aria-label={m.toolbar.h3}
                disabled={disabled || readOnly}
                onMouseDown={preventToolbarFocusLoss}
                onClick={() => editor.runBlockFormat("h3")}
              >
                H3
              </button>
            ) : null}
            {toolbarGroups[2] && toolbarGroups.slice(0, 2).some(Boolean) ? (
              <span className="knit-md-tool-sep" />
            ) : null}
            {tools.has("bold") ? (
              <button
                type="button"
                className="knit-md-tool-btn"
                title={m.toolbar.boldTitle}
                aria-label={m.toolbar.bold}
                disabled={disabled || readOnly}
                onMouseDown={preventToolbarFocusLoss}
                onClick={() => editor.runInlineFormat("bold")}
              >
                <IconBold />
              </button>
            ) : null}
            {tools.has("italic") ? (
              <button
                type="button"
                className="knit-md-tool-btn"
                title={m.toolbar.italicTitle}
                aria-label={m.toolbar.italic}
                disabled={disabled || readOnly}
                onMouseDown={preventToolbarFocusLoss}
                onClick={() => editor.runInlineFormat("italic")}
              >
                <IconItalic />
              </button>
            ) : null}
            {tools.has("strike") ? (
              <button
                type="button"
                className="knit-md-tool-btn"
                title={m.toolbar.strike}
                aria-label={m.toolbar.strike}
                disabled={disabled || readOnly}
                onMouseDown={preventToolbarFocusLoss}
                onClick={() => editor.runInlineFormat("strike")}
              >
                <IconStrike />
              </button>
            ) : null}
            {tools.has("inlineCode") ? (
              <button
                type="button"
                className="knit-md-tool-btn"
                title={m.toolbar.inlineCodeTitle}
                aria-label={m.toolbar.inlineCode}
                disabled={disabled || readOnly}
                onMouseDown={preventToolbarFocusLoss}
                onClick={() => editor.runInlineFormat("code")}
              >
                <IconCode />
              </button>
            ) : null}
            {toolbarGroups[3] && toolbarGroups.slice(0, 3).some(Boolean) ? (
              <span className="knit-md-tool-sep" />
            ) : null}
            {tools.has("bulletList") ? (
              <button
                type="button"
                className="knit-md-tool-btn"
                title={m.toolbar.bulletList}
                aria-label={m.toolbar.bulletList}
                disabled={disabled || readOnly}
                onMouseDown={preventToolbarFocusLoss}
                onClick={() => editor.runBlockFormat("ul")}
              >
                <IconListUl />
              </button>
            ) : null}
            {tools.has("orderedList") ? (
              <button
                type="button"
                className="knit-md-tool-btn"
                title={m.toolbar.orderedList}
                aria-label={m.toolbar.orderedList}
                disabled={disabled || readOnly}
                onMouseDown={preventToolbarFocusLoss}
                onClick={() => editor.runBlockFormat("ol")}
              >
                <IconListOl />
              </button>
            ) : null}
            {tools.has("taskList") ? (
              <button
                type="button"
                className="knit-md-tool-btn"
                title={m.toolbar.taskList}
                aria-label={m.toolbar.taskList}
                disabled={disabled || readOnly}
                onMouseDown={preventToolbarFocusLoss}
                onClick={() => editor.runBlockFormat("task")}
              >
                <IconTask />
              </button>
            ) : null}
            {tools.has("quote") ? (
              <button
                type="button"
                className="knit-md-tool-btn"
                title={m.toolbar.quote}
                aria-label={m.toolbar.quote}
                disabled={disabled || readOnly}
                onMouseDown={preventToolbarFocusLoss}
                onClick={() => editor.runBlockFormat("quote")}
              >
                <IconQuote />
              </button>
            ) : null}
            {tools.has("codeBlock") ? (
              <button
                type="button"
                className="knit-md-tool-btn"
                title={m.toolbar.codeBlock}
                aria-label={m.toolbar.codeBlock}
                disabled={disabled || readOnly}
                onMouseDown={preventToolbarFocusLoss}
                onClick={editor.runCodeBlock}
              >
                <IconCodeBlock />
              </button>
            ) : null}
            {tools.has("table") ? (
              <button
                type="button"
                className="knit-md-tool-btn"
                title={m.toolbar.table}
                aria-label={m.toolbar.table}
                disabled={disabled || readOnly}
                onMouseDown={preventToolbarFocusLoss}
                onClick={editor.runTable}
              >
                <IconTable />
              </button>
            ) : null}
            {tools.has("horizontalRule") ? (
              <button
                type="button"
                className="knit-md-tool-btn"
                title={m.toolbar.horizontalRule}
                aria-label={m.toolbar.horizontalRule}
                disabled={disabled || readOnly}
                onMouseDown={preventToolbarFocusLoss}
                onClick={editor.runHorizontalRule}
              >
                <IconHr />
              </button>
            ) : null}
            {toolbarGroups[4] && toolbarGroups.slice(0, 4).some(Boolean) ? (
              <span className="knit-md-tool-sep" />
            ) : null}
            {tools.has("link") ? (
              <button
                type="button"
                className="knit-md-tool-btn"
                title={m.toolbar.linkTitle}
                aria-label={m.toolbar.link}
                disabled={disabled || readOnly}
                onMouseDown={preventToolbarFocusLoss}
                onClick={editor.openLinkPopover}
              >
                <IconLink />
              </button>
            ) : null}
            {tools.has("image") && onUploadImages ? (
              <button
                type="button"
                className="knit-md-tool-btn"
                title={m.toolbar.imageTitle}
                aria-label={m.toolbar.image}
                disabled={disabled || readOnly || editor.isUploading}
                onMouseDown={preventToolbarFocusLoss}
                onClick={handleRequestImagePicker}
              >
                <IconImage />
              </button>
            ) : null}
          </div>

          {/* Right-end "..." menu */}
          <div className="knit-md-more-wrap" ref={moreMenuRef}>
            <button
              type="button"
              className="knit-md-tool-btn"
              title={m.toolbar.moreMenuTitle}
              aria-label={m.toolbar.moreMenu}
              aria-expanded={isMoreOpen}
              onClick={() => setIsMoreOpen((prev) => !prev)}
            >
              <IconMore />
            </button>
            {isMoreOpen ? (
              <div className="knit-md-more-menu" role="menu">
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={editor.livePreview}
                  className="knit-md-more-item"
                  onClick={editor.toggleLivePreview}
                >
                  <span>{m.menu.livePreview}</span>
                  <span
                    className={cn(
                      "knit-md-toggle-pill",
                      editor.livePreview && "knit-md-toggle-pill-on",
                    )}
                  >
                    {editor.livePreview ? "ON" : "OFF"}
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={editor.editingPreview}
                  disabled={!editor.livePreview}
                  className="knit-md-more-item"
                  onClick={editor.toggleEditingPreview}
                >
                  <span>{m.menu.editingPreview}</span>
                  <span
                    className={cn(
                      "knit-md-toggle-pill",
                      editor.editingPreview && editor.livePreview && "knit-md-toggle-pill-on",
                    )}
                  >
                    {editor.editingPreview ? "ON" : "OFF"}
                  </span>
                </button>
                {tools.has("fullscreen") ? (
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={editor.isFullscreen}
                    className="knit-md-more-item"
                    onClick={editor.toggleFullscreen}
                  >
                    <span>{m.menu.fullscreen}</span>
                    <span
                      className={cn(
                        "knit-md-toggle-pill",
                        editor.isFullscreen && "knit-md-toggle-pill-on",
                      )}
                    >
                      {editor.isFullscreen ? "ON" : "OFF"}
                    </span>
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        {/* Link inline popover (a div, to avoid a nested <form>) */}
        {editor.linkPopover.isOpen ? (
          <div className="knit-md-link-popover" aria-label={m.linkPopover.ariaLabel}>
            <input
              type="text"
              className="knit-md-link-input"
              placeholder={m.linkPopover.labelPlaceholder}
              aria-label={m.linkPopover.labelAriaLabel}
              value={linkLabel}
              onChange={(e) => setLinkLabel(e.target.value)}
              onKeyDown={handleLinkInputKeyDown}
            />
            <input
              ref={linkUrlInputRef}
              type="url"
              className="knit-md-link-input"
              placeholder={m.linkPopover.urlPlaceholder}
              aria-label={m.linkPopover.urlAriaLabel}
              value={linkUrl}
              onChange={(e) => {
                setLinkUrl(e.target.value);
                if (linkError) setLinkError(null);
              }}
              onKeyDown={handleLinkInputKeyDown}
            />
            <button
              type="button"
              className="knit-md-link-btn knit-md-link-btn-primary"
              onClick={handleLinkSubmit}
            >
              {m.linkPopover.submit}
            </button>
            <button type="button" className="knit-md-link-btn" onClick={editor.closeLinkPopover}>
              {m.linkPopover.cancel}
            </button>
            {linkError ? <span className="knit-md-link-error">{linkError}</span> : null}
          </div>
        ) : null}

        {/* Editor canvas */}
        <div
          ref={editor.canvasRef}
          className="knit-md-canvas"
          style={canvasStyle}
          tabIndex={editor.selectedBlockRange ? 0 : -1}
          onKeyDown={editor.handleContainerKeyDown}
          onClick={(e) => {
            if (e.target === e.currentTarget && editor.livePreview && !disabled && !readOnly) {
              editor.setActiveBlockIndex(Math.max(0, editor.blocks.length - 1), "end");
            }
          }}
        >
          {editor.livePreview ? (
            <div ref={blocksContainerRef} className="knit-md-blocks">
              {editor.blocks.map((block, index) => {
                const isActive = editor.activeBlockIndex === index && !disabled && !readOnly;
                const isSelected = editor.isBlockSelected(index);
                const isGrabbed = editor.isBlockGrabbed(index);
                const isDropBefore = editor.dropTargetIndex === index;
                const isDropAfter =
                  index === editor.blocks.length - 1 &&
                  editor.dropTargetIndex === editor.blocks.length;
                const hasBlankAfter =
                  index < editor.blocks.length - 1 && block.separatorAfter.length >= 2;
                const styleInfo = getBlockStyleInfo(block.raw, block.type);
                const styleClass = `knit-md-style-${styleInfo.kind}`;

                if (isActive) {
                  return (
                    <div
                      key={block.id}
                      data-knit-block-index={index}
                      className={cn(
                        "knit-md-block knit-md-block-active",
                        hasBlankAfter && "knit-md-block-blank-after",
                        isDropBefore && "knit-md-block-drop-before",
                        isDropAfter && "knit-md-block-drop-after",
                      )}
                      onMouseDown={(e) => handleBlockMouseDown(index, e)}
                      onMouseEnter={() => {
                        if (editor.draggingBlockRange) return;
                        if (editor.extendBlockPointerDrag(index)) {
                          suppressNextClickRef.current = true;
                        }
                      }}
                    >
                      <AutoSizeTextarea
                        textareaRef={editor.textareaRef}
                        value={block.raw}
                        onFocus={() => {
                          if (editor.activeBlockIndex !== index && !disabled && !readOnly) {
                            editor.setActiveBlockIndex(index, "end");
                          }
                        }}
                        onChange={editor.handleTextareaChange}
                        onSelect={editor.handleTextareaSelect}
                        onMouseDown={editor.handleTextareaMouseDown}
                        onKeyDown={editor.handleTextareaKeyDown}
                        onPaste={editor.handleTextareaPaste}
                        placeholder={index === 0 ? effectivePlaceholder : undefined}
                        disabled={disabled}
                        readOnly={readOnly}
                        className={styleClass}
                        ariaLabel={effectiveAriaLabel}
                      />
                      {editor.editingPreview && styleInfo.image ? (
                        <InlineImagePreview
                          image={styleInfo.image}
                          onImageClick={onImageClick}
                          imageExpandAriaLabel={m.imageExpandAriaLabel}
                        />
                      ) : null}
                    </div>
                  );
                }

                return (
                  <div
                    key={block.id}
                    data-knit-block-index={index}
                    tabIndex={index === 0 && !disabled && !readOnly ? 0 : undefined}
                    className={cn(
                      "knit-md-block knit-md-block-preview",
                      hasBlankAfter && "knit-md-block-blank-after",
                      isSelected && "knit-md-block-selected",
                      isGrabbed && "knit-md-block-grabbed",
                      isDropBefore && "knit-md-block-drop-before",
                      isDropAfter && "knit-md-block-drop-after",
                    )}
                    onFocus={(e) => {
                      if (
                        e.target === e.currentTarget &&
                        !pointerInsideRef.current &&
                        !disabled &&
                        !readOnly &&
                        editor.activeBlockIndex === null
                      ) {
                        editor.setActiveBlockIndex(index, "end");
                      }
                    }}
                    onMouseDown={(e) => handleBlockMouseDown(index, e)}
                    onMouseEnter={() => {
                      if (editor.draggingBlockRange) return;
                      if (editor.extendBlockPointerDrag(index)) {
                        suppressNextClickRef.current = true;
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !disabled && !readOnly) {
                        e.preventDefault();
                        editor.setActiveBlockIndex(index, "end");
                      }
                    }}
                    onClick={(e) => {
                      if (disabled || readOnly) return;
                      if (suppressNextClickRef.current) {
                        suppressNextClickRef.current = false;
                        return;
                      }
                      const target = e.target as HTMLElement | null;
                      // In finished preview, clicks on images, links and explicit buttons take priority and do not switch to editing
                      if (editor.editingPreview) {
                        if (target?.closest("a, button")) return;
                      } else if (target?.closest("img, a, button")) {
                        return;
                      }
                      if (editor.selectedBlockRange) {
                        editor.clearBlockSelection();
                        return;
                      }

                      if (editor.editingPreview) {
                        const textContainer = e.currentTarget.querySelector<HTMLElement>(
                          "[data-knit-preview-text]",
                        );
                        const offset = textContainer
                          ? getTextOffsetFromPoint(textContainer, e.clientX, e.clientY)
                          : null;
                        editor.setActiveBlockIndex(index, offset ?? "end");
                        return;
                      }

                      const renderedContainer = e.currentTarget.querySelector<HTMLElement>(
                        "[data-knit-rendered-preview]",
                      );
                      const renderedOffset = renderedContainer
                        ? getTextOffsetFromPoint(renderedContainer, e.clientX, e.clientY)
                        : null;
                      const mappedOffset =
                        renderedOffset !== null && renderedContainer
                          ? mapRenderedOffsetToRawOffset(
                              block.raw,
                              renderedContainer.textContent ?? "",
                              renderedOffset,
                            )
                          : null;
                      editor.setActiveBlockIndex(index, mappedOffset ?? "end");
                    }}
                  >
                    {block.raw.trim() ? (
                      editor.editingPreview ? (
                        <EditingPreviewBlock
                          block={block}
                          styleInfo={styleInfo}
                          onImageClick={onImageClick}
                          imageExpandAriaLabel={m.imageExpandAriaLabel}
                        />
                      ) : (
                        <div data-knit-rendered-preview="true">{renderPreview(block.raw)}</div>
                      )
                    ) : (
                      <div
                        data-knit-preview-text="true"
                        className="knit-md-editing-preview knit-md-style-paragraph knit-md-placeholder"
                      >
                        {index === 0 ? effectivePlaceholder : "\u00a0"}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <AutoSizeTextarea
              textareaRef={editor.textareaRef}
              value={value}
              onChange={editor.handleTextareaChange}
              onSelect={editor.handleTextareaSelect}
              onMouseDown={editor.handleTextareaMouseDown}
              onKeyDown={editor.handleTextareaKeyDown}
              onPaste={editor.handleTextareaPaste}
              placeholder={effectivePlaceholder}
              disabled={disabled}
              readOnly={readOnly}
              className="knit-md-textarea-raw"
              ariaLabel={effectiveAriaLabel}
            />
          )}
        </div>

        {/* Slash command menu (placed outside the overflow-y: auto canvas to avoid clipping and z-index overlap) */}
        {editor.slashMenu ? (
          <div
            className="knit-md-slash-menu"
            role="menu"
            aria-label={m.slashMenuAriaLabel}
            style={slashMenuTop !== null ? { top: `${slashMenuTop}px` } : undefined}
          >
            {editor.slashMenu.items.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                className={cn(
                  "knit-md-slash-item",
                  idx === editor.slashMenu?.activeIndex && "knit-md-slash-item-active",
                )}
                onMouseDown={(e) => {
                  e.preventDefault();
                  editor.selectSlashCommand(item.id);
                }}
              >
                <span>
                  <span className="knit-md-slash-title">{item.label}</span>
                  <span className="knit-md-slash-desc">{item.description}</span>
                </span>
                {item.shortcutHint ? (
                  <span className="knit-md-slash-hint">{item.shortcutHint}</span>
                ) : null}
              </button>
            ))}
          </div>
        ) : null}

        {editor.isDraggingFiles ? (
          <div className="knit-md-drop-overlay">{m.dropOverlay}</div>
        ) : null}

        {editor.uploadError ? (
          <div className="knit-md-upload-error">
            <span>{editor.uploadError}</span>
            <button
              type="button"
              className="knit-md-selection-action"
              aria-label={m.uploadErrorDismissAriaLabel}
              onClick={editor.clearUploadError}
            >
              ×
            </button>
          </div>
        ) : null}

        {/* Footer */}
        <div className="knit-md-footer">
          <div className="knit-md-footer-left">
            {editor.draggingBlockRange ? (
              <div className="knit-md-selection-bar">
                <span>
                  {m.draggingBlocks(
                    editor.draggingBlockRange.end - editor.draggingBlockRange.start + 1,
                  )}
                </span>
              </div>
            ) : editor.selectedBlockRange ? (
              <div className="knit-md-selection-bar">
                <span>
                  {m.selectedBlocks(
                    editor.selectedBlockRange.end - editor.selectedBlockRange.start + 1,
                  )}
                </span>
                <button
                  type="button"
                  className="knit-md-selection-action"
                  onClick={() => void editor.copySelectedBlocks()}
                >
                  {m.selectionActions.copy}
                </button>
                <button
                  type="button"
                  className="knit-md-selection-action"
                  onClick={() => void editor.cutSelectedBlocks()}
                >
                  {m.selectionActions.cut}
                </button>
                <button
                  type="button"
                  className="knit-md-selection-action"
                  onClick={editor.deleteSelectedBlocks}
                >
                  {m.selectionActions.delete}
                </button>
                <button
                  type="button"
                  className="knit-md-selection-action"
                  onClick={editor.clearBlockSelection}
                >
                  {m.selectionActions.clear}
                </button>
              </div>
            ) : editor.isUploading ? (
              <span>{m.uploading}</span>
            ) : null}
          </div>
          <div className="knit-md-footer-right">
            <span>{m.stats(editor.stats.characters, editor.stats.lines)}</span>
          </div>
        </div>
      </div>
    </>
  );
}
