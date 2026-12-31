import {
  type KnitEditorToolName,
  type TextSelection,
  getBlockStyleInfo,
  getTextOffsetFromPoint,
  isFullEditorVariant,
  mapRenderedOffsetToRawOffset,
  resolveEditorMessages,
  resolveEditorTools,
} from "@webbel/knit-editor/core";
import { cn } from "@webbel/knit-ui-shared";
import {
  For,
  Index,
  type JSX,
  Match,
  Show,
  Switch,
  createEffect,
  createMemo,
  createSignal,
  on,
  onCleanup,
  onMount,
} from "solid-js";
import { EditingPreviewBlock, InlineImagePreview } from "./EditingPreviewBlock";
import { KnitEditorDefaultStyles } from "./KnitEditorDefaultStyles";
import { createKnitMarkdownEditor } from "./createKnitMarkdownEditor";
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
import type { KnitMarkdownEditorProps } from "./types";

export type { KnitMarkdownEditorProps } from "./types";

const HOLD_REORDER_DELAY_MS = 280;
const HOLD_MOVE_THRESHOLD_PX = 6;

function toCssSize(value: number | string | undefined): string | undefined {
  if (value === undefined) return undefined;
  return typeof value === "number" ? `${value}px` : value;
}

function preventToolbarFocusLoss(e: MouseEvent) {
  e.preventDefault();
}

function AutoSizeTextarea(props: {
  textareaRef: { current: HTMLTextAreaElement | null };
  value: string;
  onChange: (val: string) => void;
  onSelect: (selection: TextSelection) => void;
  onMouseDown?: () => void;
  onFocus?: () => void;
  onKeyDown: (e: KeyboardEvent) => void;
  onPaste: (e: ClipboardEvent) => void;
  placeholder?: string;
  disabled?: boolean;
  readOnly?: boolean;
  class?: string;
  ariaLabel?: string;
}): JSX.Element {
  // React's onChange is the input event, so listen to input only. The native
  // change event fires on blur with the pre-edit DOM value; after an edit that
  // switches the active block, re-emitting it would apply the old block's
  // text to the new block.
  const emit = (e: Event & { currentTarget: HTMLTextAreaElement }) => {
    if (e.currentTarget.value !== props.value) {
      props.onChange(e.currentTarget.value);
    }
  };
  return (
    <div
      class={cn(
        "knit-md-textarea-grid",
        props.class === "knit-md-textarea-raw" && "knit-md-textarea-grid-raw",
      )}
    >
      <div aria-hidden="true" class={cn("knit-md-textarea-mirror", props.class)}>
        {`${props.value}\u200b`}
      </div>
      <textarea
        ref={(el) => {
          props.textareaRef.current = el;
          onCleanup(() => {
            if (props.textareaRef.current === el) {
              props.textareaRef.current = null;
            }
          });
        }}
        rows={1}
        class={cn("knit-md-textarea", props.class)}
        value={props.value}
        onInput={emit}
        onSelect={(e) =>
          props.onSelect({
            start: e.currentTarget.selectionStart ?? 0,
            end: e.currentTarget.selectionEnd ?? 0,
          })
        }
        onMouseDown={() => props.onMouseDown?.()}
        onFocus={() => props.onFocus?.()}
        onKeyDown={(e) => props.onKeyDown(e)}
        onPaste={(e) => props.onPaste(e)}
        placeholder={props.placeholder}
        disabled={props.disabled}
        readOnly={props.readOnly}
        aria-label={props.ariaLabel}
      />
    </div>
  );
}

/**
 * The default Markdown editor. `Composer.Editor` lazy-loads this component when the
 * Provider has no `markdownEditor`. Props are getters: do not destructure them.
 */
export function KnitMarkdownEditor(props: KnitMarkdownEditorProps): JSX.Element {
  const m = createMemo(() => resolveEditorMessages(props.messages));
  const variant = () => props.variant ?? "full";
  const disabled = () => props.disabled ?? false;
  const readOnly = () => props.readOnly ?? false;
  const effectivePlaceholder = () => props.placeholder ?? m().placeholder;
  const effectiveAriaLabel = () => props.ariaLabel ?? m().ariaLabel;

  let editorRoot: HTMLDivElement | undefined;
  let blocksContainer: HTMLDivElement | undefined;
  let fileInput: HTMLInputElement | undefined;
  let linkUrlInput: HTMLInputElement | undefined;
  let moreMenu: HTMLDivElement | undefined;
  let pointerInside = false;
  let pointerDragActive = false;
  let holdTimer:
    | { kind: "timeout"; id: ReturnType<typeof setTimeout> }
    | { kind: "raf"; id: number }
    | null = null;
  let holdOrigin: {
    x: number;
    y: number;
    index: number;
    startedSelectionDrag: boolean;
  } | null = null;
  let suppressNextClick = false;

  const [isMoreOpen, setIsMoreOpen] = createSignal(false);
  const [linkUrl, setLinkUrl] = createSignal("");
  const [linkLabel, setLinkLabel] = createSignal("");
  const [linkError, setLinkError] = createSignal<string | null>(null);
  const [slashMenuTop, setSlashMenuTop] = createSignal<number | null>(null);

  const handleRequestImagePicker = () => {
    fileInput?.click();
  };

  const editor = createKnitMarkdownEditor(() => ({
    value: props.value,
    onChange: props.onChange,
    disabled: disabled(),
    readOnly: readOnly(),
    defaultLivePreview: props.defaultLivePreview,
    defaultEditingPreview: props.defaultEditingPreview,
    onUploadImages: props.onUploadImages,
    onRequestImagePicker: handleRequestImagePicker,
    messages: props.messages,
  }));

  createEffect(
    on(
      () => [editor.linkPopover.isOpen, editor.linkPopover.initialLabel] as const,
      ([isOpen, initialLabel]) => {
        if (isOpen) {
          setLinkUrl("https://");
          setLinkLabel(initialLabel);
          setLinkError(null);
          requestAnimationFrame(() => {
            linkUrlInput?.focus();
          });
        }
      },
    ),
  );

  createEffect(
    on(isMoreOpen, (open) => {
      if (!open) return;
      const handleOutside = (e: MouseEvent) => {
        if (moreMenu && !moreMenu.contains(e.target as Node)) {
          setIsMoreOpen(false);
        }
      };
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          setIsMoreOpen(false);
        }
      };
      document.addEventListener("mousedown", handleOutside);
      document.addEventListener("keydown", handleKeyDown);
      onCleanup(() => {
        document.removeEventListener("mousedown", handleOutside);
        document.removeEventListener("keydown", handleKeyDown);
      });
    }),
  );

  const clearHoldTimer = () => {
    const pending = holdTimer;
    if (pending !== null) {
      if (pending.kind === "timeout") {
        clearTimeout(pending.id);
      } else {
        cancelAnimationFrame(pending.id);
      }
      holdTimer = null;
    }
  };

  const findBlockIndexAtY = (clientY: number): number | null => {
    const container = blocksContainer;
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
  };

  const findDropSlotAtY = (clientY: number): number | null => {
    const container = blocksContainer;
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
  };

  const handleBlockMouseDown = (index: number, e: MouseEvent) => {
    if (e.button !== 0 || disabled() || readOnly()) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("a, button")) return;

    clearHoldTimer();
    suppressNextClick = false;

    const currentSel = editor.selectedBlockRange;
    const insideSelection =
      currentSel !== null && index >= currentSel.start && index <= currentSel.end;

    if (!insideSelection) {
      editor.startBlockPointerDrag(index);
      pointerDragActive = true;
    } else {
      pointerDragActive = false;
    }

    holdOrigin = {
      x: e.clientX,
      y: e.clientY,
      index,
      startedSelectionDrag: !insideSelection,
    };

    holdTimer = {
      kind: "timeout",
      id: setTimeout(() => {
        // Defer entering reorder mode by one frame so that a mousemove
        // delivered in the meantime can still cancel it via clearHoldTimer().
        // This only mitigates the race: a mousemove delayed by more than one
        // frame still loses to the hold timer.
        holdTimer = {
          kind: "raf",
          id: requestAnimationFrame(() => {
            holdTimer = null;
            const origin = holdOrigin;
            if (!origin) return;
            holdOrigin = null;

            pointerDragActive = false;
            editor.endBlockPointerDrag();

            const sel = editor.selectedBlockRange;
            const range =
              sel !== null && origin.index >= sel.start && origin.index <= sel.end
                ? sel
                : { start: origin.index, end: origin.index };
            suppressNextClick = true;
            editor.startBlockReorder(range);
          }),
        };
      }, HOLD_REORDER_DELAY_MS),
    };
  };

  onMount(() => {
    // React's onSelect also fires on plain caret moves; the native select
    // event only fires for a non-empty range. Track the caret through
    // selectionchange so the slash menu and undo caret never go stale.
    const handleSelectionChange = () => {
      const el = editor.textareaRef.current;
      if (!el || document.activeElement !== el) return;
      editor.handleTextareaSelect({
        start: el.selectionStart ?? 0,
        end: el.selectionEnd ?? 0,
      });
    };
    document.addEventListener("selectionchange", handleSelectionChange);
    onCleanup(() => document.removeEventListener("selectionchange", handleSelectionChange));

    const handleWindowMouseMove = (e: MouseEvent) => {
      if (editor.draggingBlockRange) {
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

      const origin = holdOrigin;
      if (origin) {
        const dist = Math.hypot(e.clientX - origin.x, e.clientY - origin.y);
        if (dist >= HOLD_MOVE_THRESHOLD_PX) {
          clearHoldTimer();
          if (!origin.startedSelectionDrag) {
            editor.startBlockPointerDrag(origin.index);
            pointerDragActive = true;
          }
          holdOrigin = null;
        }
      }

      if (pointerDragActive) {
        const hoverIdx = findBlockIndexAtY(e.clientY);
        if (hoverIdx !== null && editor.extendBlockPointerDrag(hoverIdx)) {
          suppressNextClick = true;
        }
      }
    };

    const handleWindowMouseUp = () => {
      clearHoldTimer();
      holdOrigin = null;
      pointerInside = false;
      pointerDragActive = false;
      if (editor.draggingBlockRange) {
        editor.commitBlockReorder();
      }
      editor.endBlockPointerDrag();
      if (suppressNextClick) {
        setTimeout(() => {
          suppressNextClick = false;
        }, 0);
      }
    };

    const handleWindowKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && editor.draggingBlockRange) {
        e.preventDefault();
        clearHoldTimer();
        holdOrigin = null;
        editor.cancelBlockReorder();
      }
    };

    const handleWindowBlur = () => {
      clearHoldTimer();
      holdOrigin = null;
      pointerInside = false;
      pointerDragActive = false;
      if (editor.draggingBlockRange) {
        editor.cancelBlockReorder();
      }
      editor.endBlockPointerDrag();
    };

    window.addEventListener("mousemove", handleWindowMouseMove);
    window.addEventListener("mouseup", handleWindowMouseUp);
    window.addEventListener("keydown", handleWindowKeyDown);
    window.addEventListener("blur", handleWindowBlur);
    onCleanup(() => {
      clearHoldTimer();
      window.removeEventListener("mousemove", handleWindowMouseMove);
      window.removeEventListener("mouseup", handleWindowMouseUp);
      window.removeEventListener("keydown", handleWindowKeyDown);
      window.removeEventListener("blur", handleWindowBlur);
    });
  });

  createEffect(
    on(
      () => editor.slashMenu,
      (menu) => {
        if (!menu) {
          setSlashMenuTop(null);
          return;
        }
        const updatePosition = () => {
          const rootEl = editorRoot;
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
        onCleanup(() => {
          canvasEl?.removeEventListener("scroll", updatePosition);
          window.removeEventListener("resize", updatePosition);
        });
      },
    ),
  );

  // Resolved on every change: variants are often passed as fresh objects/arrays, and the set is small
  const tools = createMemo(() => resolveEditorTools(variant()));
  const toolbarGroups = createMemo(() => {
    const t = tools();
    return [
      t.has("undo") || t.has("redo"),
      t.has("heading-h1") || t.has("heading-h2") || t.has("heading-h3"),
      t.has("bold") || t.has("italic") || t.has("strike") || t.has("inlineCode"),
      [
        "bulletList",
        "orderedList",
        "taskList",
        "quote",
        "codeBlock",
        "table",
        "horizontalRule",
      ].some((tool) => t.has(tool as KnitEditorToolName)),
      t.has("link") || (t.has("image") && Boolean(props.onUploadImages)),
    ];
  });

  const canvasStyle = createMemo<JSX.CSSProperties>(() => {
    const defaultMinHeight = isFullEditorVariant(variant()) ? 180 : 108;
    const effectiveAutoResize =
      props.autoResize ?? (props.maxHeight !== undefined ? true : props.height === undefined);
    return effectiveAutoResize
      ? {
          "min-height": toCssSize(props.minHeight ?? props.height ?? defaultMinHeight),
          "max-height": toCssSize(props.maxHeight),
        }
      : {
          height: toCssSize(props.height ?? props.minHeight ?? defaultMinHeight),
        };
  });

  const handleLinkSubmit = () => {
    const ok = editor.submitLinkPopover(linkUrl(), linkLabel());
    if (!ok) {
      setLinkError(m().linkPopover.invalidUrl);
    } else {
      setLinkError(null);
    }
  };

  const handleLinkInputKeyDown = (e: KeyboardEvent) => {
    if (e.isComposing) return;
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
      <KnitEditorDefaultStyles
        injectStyles={props.injectStyles ?? true}
        styleNonce={props.styleNonce}
      />
      <div
        ref={editorRoot}
        class={cn(
          "knit-md-editor",
          editor.isFullscreen && "knit-md-editor-fullscreen",
          editor.isDraggingFiles && "knit-md-editor-dragging",
          editor.draggingBlockRange && "knit-md-editor-reordering",
          props.class,
          props.className,
        )}
        onMouseDown={() => {
          pointerInside = true;
        }}
        onFocusOut={(e) => {
          const nextTarget = e.relatedTarget as Node | null;
          if (nextTarget && editorRoot?.contains(nextTarget)) return;
          if (!nextTarget && pointerInside) return;
          if (!nextTarget) {
            // Activating a block swaps the focused preview node for the textarea
            // and moves focus programmatically; that focusout carries no
            // relatedTarget even though focus stays inside the editor. Defer
            // and only deactivate if focus really ended up outside.
            setTimeout(() => {
              if (editorRoot?.contains(document.activeElement)) return;
              if (editor.livePreview && editor.activeBlockIndex !== null) {
                editor.setActiveBlockIndex(null);
              }
            }, 0);
            return;
          }
          if (editor.livePreview && editor.activeBlockIndex !== null) {
            editor.setActiveBlockIndex(null);
          }
        }}
        onDragOver={(e) => {
          if (!props.onUploadImages || disabled() || readOnly()) return;
          if (Array.from(e.dataTransfer?.types ?? []).includes("Files")) {
            e.preventDefault();
            editor.setIsDraggingFiles(true);
          }
        }}
        onDragLeave={(e) => {
          const next = e.relatedTarget as Node | null;
          if (next && editorRoot?.contains(next)) return;
          editor.setIsDraggingFiles(false);
        }}
        onDrop={(e) => editor.handleEditorDrop(e)}
      >
        <input
          ref={fileInput}
          type="file"
          accept={props.accept ?? "image/png,image/jpeg,image/webp"}
          multiple
          hidden
          onChange={(e) => {
            void editor.triggerImageUpload(e.currentTarget.files);
            if (fileInput) fileInput.value = "";
          }}
        />

        {/* Toolbar */}
        <div class="knit-md-toolbar" role="toolbar" aria-label={m().toolbarAriaLabel}>
          <div class="knit-md-toolbar-group">
            <Show when={tools().has("undo")}>
              <button
                type="button"
                class="knit-md-tool-btn"
                title={m().toolbar.undoTitle}
                aria-label={m().toolbar.undo}
                disabled={disabled() || readOnly() || !editor.canUndo}
                onMouseDown={preventToolbarFocusLoss}
                onClick={() => editor.undo()}
              >
                <IconUndo />
              </button>
            </Show>
            <Show when={tools().has("redo")}>
              <button
                type="button"
                class="knit-md-tool-btn"
                title={m().toolbar.redoTitle}
                aria-label={m().toolbar.redo}
                disabled={disabled() || readOnly() || !editor.canRedo}
                onMouseDown={preventToolbarFocusLoss}
                onClick={() => editor.redo()}
              >
                <IconRedo />
              </button>
            </Show>
            <Show when={toolbarGroups()[1] && toolbarGroups().slice(0, 1).some(Boolean)}>
              <span class="knit-md-tool-sep" />
            </Show>
            <Show when={tools().has("heading-h1")}>
              <button
                type="button"
                class="knit-md-tool-btn"
                title={m().toolbar.h1}
                aria-label={m().toolbar.h1}
                disabled={disabled() || readOnly()}
                onMouseDown={preventToolbarFocusLoss}
                onClick={() => editor.runBlockFormat("h1")}
              >
                H1
              </button>
            </Show>
            <Show when={tools().has("heading-h2")}>
              <button
                type="button"
                class="knit-md-tool-btn"
                title={m().toolbar.h2}
                aria-label={m().toolbar.h2}
                disabled={disabled() || readOnly()}
                onMouseDown={preventToolbarFocusLoss}
                onClick={() => editor.runBlockFormat("h2")}
              >
                H2
              </button>
            </Show>
            <Show when={tools().has("heading-h3")}>
              <button
                type="button"
                class="knit-md-tool-btn"
                title={m().toolbar.h3}
                aria-label={m().toolbar.h3}
                disabled={disabled() || readOnly()}
                onMouseDown={preventToolbarFocusLoss}
                onClick={() => editor.runBlockFormat("h3")}
              >
                H3
              </button>
            </Show>
            <Show when={toolbarGroups()[2] && toolbarGroups().slice(0, 2).some(Boolean)}>
              <span class="knit-md-tool-sep" />
            </Show>
            <Show when={tools().has("bold")}>
              <button
                type="button"
                class="knit-md-tool-btn"
                title={m().toolbar.boldTitle}
                aria-label={m().toolbar.bold}
                disabled={disabled() || readOnly()}
                onMouseDown={preventToolbarFocusLoss}
                onClick={() => editor.runInlineFormat("bold")}
              >
                <IconBold />
              </button>
            </Show>
            <Show when={tools().has("italic")}>
              <button
                type="button"
                class="knit-md-tool-btn"
                title={m().toolbar.italicTitle}
                aria-label={m().toolbar.italic}
                disabled={disabled() || readOnly()}
                onMouseDown={preventToolbarFocusLoss}
                onClick={() => editor.runInlineFormat("italic")}
              >
                <IconItalic />
              </button>
            </Show>
            <Show when={tools().has("strike")}>
              <button
                type="button"
                class="knit-md-tool-btn"
                title={m().toolbar.strike}
                aria-label={m().toolbar.strike}
                disabled={disabled() || readOnly()}
                onMouseDown={preventToolbarFocusLoss}
                onClick={() => editor.runInlineFormat("strike")}
              >
                <IconStrike />
              </button>
            </Show>
            <Show when={tools().has("inlineCode")}>
              <button
                type="button"
                class="knit-md-tool-btn"
                title={m().toolbar.inlineCodeTitle}
                aria-label={m().toolbar.inlineCode}
                disabled={disabled() || readOnly()}
                onMouseDown={preventToolbarFocusLoss}
                onClick={() => editor.runInlineFormat("code")}
              >
                <IconCode />
              </button>
            </Show>
            <Show when={toolbarGroups()[3] && toolbarGroups().slice(0, 3).some(Boolean)}>
              <span class="knit-md-tool-sep" />
            </Show>
            <Show when={tools().has("bulletList")}>
              <button
                type="button"
                class="knit-md-tool-btn"
                title={m().toolbar.bulletList}
                aria-label={m().toolbar.bulletList}
                disabled={disabled() || readOnly()}
                onMouseDown={preventToolbarFocusLoss}
                onClick={() => editor.runBlockFormat("ul")}
              >
                <IconListUl />
              </button>
            </Show>
            <Show when={tools().has("orderedList")}>
              <button
                type="button"
                class="knit-md-tool-btn"
                title={m().toolbar.orderedList}
                aria-label={m().toolbar.orderedList}
                disabled={disabled() || readOnly()}
                onMouseDown={preventToolbarFocusLoss}
                onClick={() => editor.runBlockFormat("ol")}
              >
                <IconListOl />
              </button>
            </Show>
            <Show when={tools().has("taskList")}>
              <button
                type="button"
                class="knit-md-tool-btn"
                title={m().toolbar.taskList}
                aria-label={m().toolbar.taskList}
                disabled={disabled() || readOnly()}
                onMouseDown={preventToolbarFocusLoss}
                onClick={() => editor.runBlockFormat("task")}
              >
                <IconTask />
              </button>
            </Show>
            <Show when={tools().has("quote")}>
              <button
                type="button"
                class="knit-md-tool-btn"
                title={m().toolbar.quote}
                aria-label={m().toolbar.quote}
                disabled={disabled() || readOnly()}
                onMouseDown={preventToolbarFocusLoss}
                onClick={() => editor.runBlockFormat("quote")}
              >
                <IconQuote />
              </button>
            </Show>
            <Show when={tools().has("codeBlock")}>
              <button
                type="button"
                class="knit-md-tool-btn"
                title={m().toolbar.codeBlock}
                aria-label={m().toolbar.codeBlock}
                disabled={disabled() || readOnly()}
                onMouseDown={preventToolbarFocusLoss}
                onClick={() => editor.runCodeBlock()}
              >
                <IconCodeBlock />
              </button>
            </Show>
            <Show when={tools().has("table")}>
              <button
                type="button"
                class="knit-md-tool-btn"
                title={m().toolbar.table}
                aria-label={m().toolbar.table}
                disabled={disabled() || readOnly()}
                onMouseDown={preventToolbarFocusLoss}
                onClick={() => editor.runTable()}
              >
                <IconTable />
              </button>
            </Show>
            <Show when={tools().has("horizontalRule")}>
              <button
                type="button"
                class="knit-md-tool-btn"
                title={m().toolbar.horizontalRule}
                aria-label={m().toolbar.horizontalRule}
                disabled={disabled() || readOnly()}
                onMouseDown={preventToolbarFocusLoss}
                onClick={() => editor.runHorizontalRule()}
              >
                <IconHr />
              </button>
            </Show>
            <Show when={toolbarGroups()[4] && toolbarGroups().slice(0, 4).some(Boolean)}>
              <span class="knit-md-tool-sep" />
            </Show>
            <Show when={tools().has("link")}>
              <button
                type="button"
                class="knit-md-tool-btn"
                title={m().toolbar.linkTitle}
                aria-label={m().toolbar.link}
                disabled={disabled() || readOnly()}
                onMouseDown={preventToolbarFocusLoss}
                onClick={() => editor.openLinkPopover()}
              >
                <IconLink />
              </button>
            </Show>
            <Show when={tools().has("image") && props.onUploadImages}>
              <button
                type="button"
                class="knit-md-tool-btn"
                title={m().toolbar.imageTitle}
                aria-label={m().toolbar.image}
                disabled={disabled() || readOnly() || editor.isUploading}
                onMouseDown={preventToolbarFocusLoss}
                onClick={handleRequestImagePicker}
              >
                <IconImage />
              </button>
            </Show>
          </div>

          {/* Right-end "..." menu */}
          <div class="knit-md-more-wrap" ref={moreMenu}>
            <button
              type="button"
              class="knit-md-tool-btn"
              title={m().toolbar.moreMenuTitle}
              aria-label={m().toolbar.moreMenu}
              aria-expanded={isMoreOpen()}
              onClick={() => setIsMoreOpen((prev) => !prev)}
            >
              <IconMore />
            </button>
            <Show when={isMoreOpen()}>
              <div class="knit-md-more-menu" role="menu">
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={editor.livePreview}
                  class="knit-md-more-item"
                  onClick={() => editor.toggleLivePreview()}
                >
                  <span>{m().menu.livePreview}</span>
                  <span
                    class={cn(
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
                  class="knit-md-more-item"
                  onClick={() => editor.toggleEditingPreview()}
                >
                  <span>{m().menu.editingPreview}</span>
                  <span
                    class={cn(
                      "knit-md-toggle-pill",
                      editor.editingPreview && editor.livePreview && "knit-md-toggle-pill-on",
                    )}
                  >
                    {editor.editingPreview ? "ON" : "OFF"}
                  </span>
                </button>
                <Show when={tools().has("fullscreen")}>
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={editor.isFullscreen}
                    class="knit-md-more-item"
                    onClick={() => editor.toggleFullscreen()}
                  >
                    <span>{m().menu.fullscreen}</span>
                    <span
                      class={cn(
                        "knit-md-toggle-pill",
                        editor.isFullscreen && "knit-md-toggle-pill-on",
                      )}
                    >
                      {editor.isFullscreen ? "ON" : "OFF"}
                    </span>
                  </button>
                </Show>
              </div>
            </Show>
          </div>
        </div>

        {/* Link inline popover (a div, to avoid a nested <form>) */}
        <Show when={editor.linkPopover.isOpen}>
          <div class="knit-md-link-popover" aria-label={m().linkPopover.ariaLabel}>
            <input
              type="text"
              class="knit-md-link-input"
              placeholder={m().linkPopover.labelPlaceholder}
              aria-label={m().linkPopover.labelAriaLabel}
              value={linkLabel()}
              onInput={(e) => setLinkLabel(e.currentTarget.value)}
              onChange={(e) => setLinkLabel(e.currentTarget.value)}
              onKeyDown={handleLinkInputKeyDown}
            />
            <input
              ref={linkUrlInput}
              type="url"
              class="knit-md-link-input"
              placeholder={m().linkPopover.urlPlaceholder}
              aria-label={m().linkPopover.urlAriaLabel}
              value={linkUrl()}
              onInput={(e) => {
                setLinkUrl(e.currentTarget.value);
                if (linkError()) setLinkError(null);
              }}
              onChange={(e) => {
                setLinkUrl(e.currentTarget.value);
                if (linkError()) setLinkError(null);
              }}
              onKeyDown={handleLinkInputKeyDown}
            />
            <button
              type="button"
              class="knit-md-link-btn knit-md-link-btn-primary"
              onClick={handleLinkSubmit}
            >
              {m().linkPopover.submit}
            </button>
            <button
              type="button"
              class="knit-md-link-btn"
              onClick={() => editor.closeLinkPopover()}
            >
              {m().linkPopover.cancel}
            </button>
            <Show when={linkError()}>
              {(error) => <span class="knit-md-link-error">{error()}</span>}
            </Show>
          </div>
        </Show>

        {/* Editor canvas */}
        <div
          ref={(el) => {
            editor.canvasRef.current = el;
            onCleanup(() => {
              if (editor.canvasRef.current === el) {
                editor.canvasRef.current = null;
              }
            });
          }}
          class="knit-md-canvas"
          style={canvasStyle()}
          tabIndex={editor.selectedBlockRange ? 0 : -1}
          onKeyDown={(e) => editor.handleContainerKeyDown(e)}
          onClick={(e) => {
            if (e.target === e.currentTarget && editor.livePreview && !disabled() && !readOnly()) {
              editor.setActiveBlockIndex(Math.max(0, editor.blocks.length - 1), "end");
            }
          }}
        >
          <Show
            when={editor.livePreview}
            fallback={
              <AutoSizeTextarea
                textareaRef={editor.textareaRef}
                value={props.value}
                onChange={editor.handleTextareaChange}
                onSelect={editor.handleTextareaSelect}
                onMouseDown={editor.handleTextareaMouseDown}
                onKeyDown={editor.handleTextareaKeyDown}
                onPaste={editor.handleTextareaPaste}
                placeholder={effectivePlaceholder()}
                disabled={disabled()}
                readOnly={readOnly()}
                class="knit-md-textarea-raw"
                ariaLabel={effectiveAriaLabel()}
              />
            }
          >
            <div ref={blocksContainer} class="knit-md-blocks">
              {/* Index (not For): blocks are re-parsed into new objects on every
                  keystroke, and the textarea DOM must survive that, like React's
                  key={block.id} where the id is the block index. */}
              <Index each={editor.blocks}>
                {(block, index) => {
                  const isActive = () =>
                    editor.activeBlockIndex === index && !disabled() && !readOnly();
                  const hasBlankAfter = () =>
                    index < editor.blocks.length - 1 && block().separatorAfter.length >= 2;
                  const isDropBefore = () => editor.dropTargetIndex === index;
                  const isDropAfter = () =>
                    index === editor.blocks.length - 1 &&
                    editor.dropTargetIndex === editor.blocks.length;
                  const styleInfo = createMemo(() => getBlockStyleInfo(block().raw, block().type));
                  const styleClass = () => `knit-md-style-${styleInfo().kind}`;
                  const handleMouseEnter = () => {
                    if (editor.draggingBlockRange) return;
                    if (editor.extendBlockPointerDrag(index)) {
                      suppressNextClick = true;
                    }
                  };

                  return (
                    <Show
                      when={isActive()}
                      fallback={
                        <div
                          data-knit-block-index={index}
                          tabIndex={index === 0 && !disabled() && !readOnly() ? 0 : undefined}
                          class={cn(
                            "knit-md-block knit-md-block-preview",
                            hasBlankAfter() && "knit-md-block-blank-after",
                            editor.isBlockSelected(index) && "knit-md-block-selected",
                            editor.isBlockGrabbed(index) && "knit-md-block-grabbed",
                            isDropBefore() && "knit-md-block-drop-before",
                            isDropAfter() && "knit-md-block-drop-after",
                          )}
                          onFocus={(e) => {
                            if (
                              e.target === e.currentTarget &&
                              !pointerInside &&
                              !disabled() &&
                              !readOnly() &&
                              editor.activeBlockIndex === null
                            ) {
                              editor.setActiveBlockIndex(index, "end");
                            }
                          }}
                          onMouseDown={(e) => handleBlockMouseDown(index, e)}
                          onMouseEnter={handleMouseEnter}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && !disabled() && !readOnly()) {
                              e.preventDefault();
                              editor.setActiveBlockIndex(index, "end");
                            }
                          }}
                          onClick={(e) => {
                            if (disabled() || readOnly()) return;
                            if (suppressNextClick) {
                              suppressNextClick = false;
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
                                    block().raw,
                                    renderedContainer.textContent ?? "",
                                    renderedOffset,
                                  )
                                : null;
                            editor.setActiveBlockIndex(index, mappedOffset ?? "end");
                          }}
                        >
                          <Show
                            when={block().raw.trim()}
                            fallback={
                              <div
                                data-knit-preview-text="true"
                                class="knit-md-editing-preview knit-md-style-paragraph knit-md-placeholder"
                              >
                                {index === 0 ? effectivePlaceholder() : "\u00a0"}
                              </div>
                            }
                          >
                            <Show
                              when={editor.editingPreview}
                              fallback={
                                <div data-knit-rendered-preview="true">
                                  {props.renderPreview(block().raw)}
                                </div>
                              }
                            >
                              <EditingPreviewBlock
                                block={block()}
                                styleInfo={styleInfo()}
                                onImageClick={props.onImageClick}
                                imageExpandAriaLabel={m().imageExpandAriaLabel}
                              />
                            </Show>
                          </Show>
                        </div>
                      }
                    >
                      <div
                        data-knit-block-index={index}
                        class={cn(
                          "knit-md-block knit-md-block-active",
                          hasBlankAfter() && "knit-md-block-blank-after",
                          isDropBefore() && "knit-md-block-drop-before",
                          isDropAfter() && "knit-md-block-drop-after",
                        )}
                        onMouseDown={(e) => handleBlockMouseDown(index, e)}
                        onMouseEnter={handleMouseEnter}
                      >
                        <AutoSizeTextarea
                          textareaRef={editor.textareaRef}
                          value={block().raw}
                          onFocus={() => {
                            if (editor.activeBlockIndex !== index && !disabled() && !readOnly()) {
                              editor.setActiveBlockIndex(index, "end");
                            }
                          }}
                          onChange={editor.handleTextareaChange}
                          onSelect={editor.handleTextareaSelect}
                          onMouseDown={editor.handleTextareaMouseDown}
                          onKeyDown={editor.handleTextareaKeyDown}
                          onPaste={editor.handleTextareaPaste}
                          placeholder={index === 0 ? effectivePlaceholder() : undefined}
                          disabled={disabled()}
                          readOnly={readOnly()}
                          class={styleClass()}
                          ariaLabel={effectiveAriaLabel()}
                        />
                        <Show when={editor.editingPreview && styleInfo().image}>
                          {(image) => (
                            <InlineImagePreview
                              image={image()}
                              onImageClick={props.onImageClick}
                              imageExpandAriaLabel={m().imageExpandAriaLabel}
                            />
                          )}
                        </Show>
                      </div>
                    </Show>
                  );
                }}
              </Index>
            </div>
          </Show>
        </div>

        {/* Slash command menu (placed outside the overflow-y: auto canvas to avoid clipping and z-index overlap) */}
        <Show when={editor.slashMenu}>
          {(menu) => (
            <div
              class="knit-md-slash-menu"
              role="menu"
              aria-label={m().slashMenuAriaLabel}
              style={slashMenuTop() !== null ? { top: `${slashMenuTop()}px` } : undefined}
            >
              <For each={menu().items}>
                {(item, idx) => (
                  <button
                    type="button"
                    role="menuitem"
                    class={cn(
                      "knit-md-slash-item",
                      idx() === menu().activeIndex && "knit-md-slash-item-active",
                    )}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      editor.selectSlashCommand(item.id);
                    }}
                  >
                    <span>
                      <span class="knit-md-slash-title">{item.label}</span>
                      <span class="knit-md-slash-desc">{item.description}</span>
                    </span>
                    <Show when={item.shortcutHint}>
                      {(hint) => <span class="knit-md-slash-hint">{hint()}</span>}
                    </Show>
                  </button>
                )}
              </For>
            </div>
          )}
        </Show>

        <Show when={editor.isDraggingFiles}>
          <div class="knit-md-drop-overlay">{m().dropOverlay}</div>
        </Show>

        <Show when={editor.uploadError}>
          {(error) => (
            <div class="knit-md-upload-error">
              <span>{error()}</span>
              <button
                type="button"
                class="knit-md-selection-action"
                aria-label={m().uploadErrorDismissAriaLabel}
                onClick={() => editor.clearUploadError()}
              >
                ×
              </button>
            </div>
          )}
        </Show>

        {/* Footer */}
        <div class="knit-md-footer">
          <div class="knit-md-footer-left">
            <Switch>
              <Match when={editor.draggingBlockRange}>
                {(range) => (
                  <div class="knit-md-selection-bar">
                    <span>{m().draggingBlocks(range().end - range().start + 1)}</span>
                  </div>
                )}
              </Match>
              <Match when={editor.selectedBlockRange}>
                {(range) => (
                  <div class="knit-md-selection-bar">
                    <span>{m().selectedBlocks(range().end - range().start + 1)}</span>
                    <button
                      type="button"
                      class="knit-md-selection-action"
                      onClick={() => void editor.copySelectedBlocks()}
                    >
                      {m().selectionActions.copy}
                    </button>
                    <button
                      type="button"
                      class="knit-md-selection-action"
                      onClick={() => void editor.cutSelectedBlocks()}
                    >
                      {m().selectionActions.cut}
                    </button>
                    <button
                      type="button"
                      class="knit-md-selection-action"
                      onClick={() => editor.deleteSelectedBlocks()}
                    >
                      {m().selectionActions.delete}
                    </button>
                    <button
                      type="button"
                      class="knit-md-selection-action"
                      onClick={() => editor.clearBlockSelection()}
                    >
                      {m().selectionActions.clear}
                    </button>
                  </div>
                )}
              </Match>
              <Match when={editor.isUploading}>
                <span>{m().uploading}</span>
              </Match>
            </Switch>
          </div>
          <div class="knit-md-footer-right">
            <span>{m().stats(editor.stats.characters, editor.stats.lines)}</span>
          </div>
        </div>
      </div>
    </>
  );
}
