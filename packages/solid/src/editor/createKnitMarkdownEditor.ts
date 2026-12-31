import {
  type BlockFormatType,
  type EditorHistoryState,
  type InlineFormatType,
  KNIT_SLASH_COMMANDS,
  type KnitEditorMessagesInput,
  type MarkdownBlock,
  type MarkdownStats,
  type SlashCommandAction,
  type SlashCommandItem,
  type SlashQueryMatch,
  type TextEditResult,
  type TextSelection,
  applyBlockFormat,
  applyInlineFormat,
  applySlashCommand,
  createHistoryState,
  detectSlashQuery,
  extractBlockRangeMarkdown,
  filterSlashCommands,
  findOffsetForTargetX,
  getLineColumnAtOffset,
  getMarkdownStats,
  handleIndent,
  handleSmartEnter,
  insertCodeBlock,
  insertHorizontalRule,
  insertMarkdownLink,
  insertTableTemplate,
  insertTextAtCursor,
  measureTextareaCaret,
  moveBlockRange,
  parseMarkdownBlocks,
  pushHistoryEntry,
  redoHistory,
  removeBlockRange,
  resolveEditorMessages,
  undoHistory,
  updateBlockRaw,
} from "@webbel/knit-editor/core";
import { batch, createEffect, createMemo, createSignal, on, untrack } from "solid-js";
import { type MaybeAccessor, resolveAccessor } from "../utils/accessor";
import type { UploadedImageInfo } from "./types";

export type { UploadedImageInfo } from "./types";

export interface UseKnitMarkdownEditorOptions {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  readOnly?: boolean;
  /** Initial state of Live Preview (non-selected blocks show as preview) (default: true) */
  defaultLivePreview?: boolean;
  /** Initial state of editing preview (keeps preview formatting while showing Markdown symbols) (default: true) */
  defaultEditingPreview?: boolean;
  /**
   * Image upload handler.
   * The `message` of an Error thrown on failure is shown as-is in the editor.
   * Throw an Error with text that is safe to display (already translated). For non-Error values, messages.uploadFailed is shown.
   * Passing `uploadImage` from `@webbel/knit-core` directly shows its developer-facing English messages
   */
  onUploadImages?: (files: File[]) => Promise<UploadedImageInfo[]>;
  /** Called to open the image picker from slash commands such as `/image` */
  onRequestImagePicker?: () => void;
  /** Overrides for UI and slash command text */
  messages?: KnitEditorMessagesInput;
}

export interface BlockRange {
  start: number;
  end: number;
}

export interface LinkPopoverState {
  isOpen: boolean;
  initialLabel: string;
  selection: TextSelection;
}

export interface SlashMenuState {
  match: SlashQueryMatch;
  items: SlashCommandItem[];
  activeIndex: number;
}

/**
 * The editor state and actions. State fields are getters backed by signals:
 * read them as `editor.blocks`, `editor.isUploading`, and so on.
 * Do not destructure the result; that reads each field once and loses reactivity.
 */
export interface UseKnitMarkdownEditorResult {
  canvasRef: { current: HTMLDivElement | null };
  textareaRef: { current: HTMLTextAreaElement | null };
  readonly blocks: MarkdownBlock[];
  readonly activeBlockIndex: number | null;
  setActiveBlockIndex: (index: number | null, caret?: "start" | "end" | number) => void;
  readonly livePreview: boolean;
  setLivePreview: (enabled: boolean) => void;
  toggleLivePreview: () => void;
  readonly editingPreview: boolean;
  setEditingPreview: (enabled: boolean) => void;
  toggleEditingPreview: () => void;
  readonly selectedBlockRange: BlockRange | null;
  isBlockSelected: (index: number) => boolean;
  startBlockPointerDrag: (index: number) => void;
  extendBlockPointerDrag: (index: number) => boolean;
  endBlockPointerDrag: () => void;
  clearBlockSelection: () => void;
  readonly draggingBlockRange: BlockRange | null;
  readonly dropTargetIndex: number | null;
  isBlockGrabbed: (index: number) => boolean;
  startBlockReorder: (range: BlockRange) => void;
  updateBlockReorderTarget: (targetIndex: number | null) => void;
  commitBlockReorder: () => boolean;
  cancelBlockReorder: () => void;
  moveBlocks: (fromIndex: number, toIndex: number, targetIndex: number) => boolean;
  copySelectedBlocks: () => Promise<void>;
  cutSelectedBlocks: () => Promise<void>;
  deleteSelectedBlocks: () => void;
  handleContainerKeyDown: (e: KeyboardEvent) => void;
  handleTextareaChange: (nextText: string) => void;
  handleTextareaSelect: (selection: TextSelection) => void;
  handleTextareaMouseDown: () => void;
  handleTextareaKeyDown: (e: KeyboardEvent) => void;
  handleTextareaPaste: (e: ClipboardEvent) => void;
  handleEditorDrop: (e: DragEvent) => void;
  runInlineFormat: (format: InlineFormatType) => void;
  runBlockFormat: (format: BlockFormatType) => void;
  runCodeBlock: () => void;
  runHorizontalRule: () => void;
  runTable: () => void;
  readonly linkPopover: LinkPopoverState;
  openLinkPopover: () => void;
  closeLinkPopover: () => void;
  submitLinkPopover: (url: string, label?: string) => boolean;
  readonly slashMenu: SlashMenuState | null;
  selectSlashCommand: (action: SlashCommandAction) => void;
  triggerImageUpload: (files: FileList | File[] | null) => Promise<void>;
  readonly isUploading: boolean;
  readonly uploadError: string | null;
  clearUploadError: () => void;
  readonly isDraggingFiles: boolean;
  setIsDraggingFiles: (dragging: boolean) => void;
  readonly isFullscreen: boolean;
  setIsFullscreen: (fullscreen: boolean) => void;
  toggleFullscreen: () => void;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  undo: () => void;
  redo: () => void;
  readonly stats: MarkdownStats;
}

const SAFE_LINK_PROTOCOL_RE = /^(?:https?:\/\/|mailto:|\/|#)/i;

export function isSafeMarkdownLinkUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  return SAFE_LINK_PROTOCOL_RE.test(trimmed);
}

function getCursorSelection(
  textarea: HTMLTextAreaElement | null,
  fallbackLen: number,
): TextSelection {
  if (!textarea) return { start: fallbackLen, end: fallbackLen };
  return {
    start: textarea.selectionStart ?? fallbackLen,
    end: textarea.selectionEnd ?? fallbackLen,
  };
}

function isCaretOnFirstLine(text: string, pos: number): boolean {
  if (pos <= 0) return true;
  return text.lastIndexOf("\n", pos - 1) === -1;
}

function isCaretOnLastLine(text: string, pos: number): boolean {
  return text.indexOf("\n", pos) === -1;
}

function locateBlockForGlobalOffset(
  blocks: readonly MarkdownBlock[],
  globalOffset: number,
): { blockIndex: number; localOffset: number } {
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (!b) continue;
    if (globalOffset >= b.startOffset && globalOffset <= b.endOffset) {
      return { blockIndex: i, localOffset: globalOffset - b.startOffset };
    }
    const next = blocks[i + 1];
    if (next && globalOffset < next.startOffset) {
      // On a separator newline, move to the start of the next block
      return { blockIndex: i + 1, localOffset: 0 };
    }
  }
  const lastIdx = Math.max(0, blocks.length - 1);
  const lastBlock = blocks[lastIdx];
  return { blockIndex: lastIdx, localOffset: lastBlock?.raw.length ?? 0 };
}

/**
 * Headless Markdown editor logic, mirroring `useKnitMarkdownEditor` of `@webbel/knit-editor`.
 * Options may be a plain object or an accessor returning one, so `value` / `disabled` /
 * `messages` can change over time. The result is a getter object: do not destructure it.
 */
export function createKnitMarkdownEditor(
  options: MaybeAccessor<UseKnitMarkdownEditorOptions>,
): UseKnitMarkdownEditorResult {
  const opts = (): UseKnitMarkdownEditorOptions => resolveAccessor(options);
  const initial = untrack(opts);

  const resolvedMessages = createMemo(() => resolveEditorMessages(opts().messages));
  const slashCommandItems = createMemo<SlashCommandItem[]>(() => {
    const messages = resolvedMessages();
    return KNIT_SLASH_COMMANDS.map((base) => {
      const msg = messages.slashCommands[base.id];
      return {
        ...base,
        label: msg.label,
        description: msg.description,
        keywords: msg.keywords ?? base.keywords,
      };
    });
  });

  const canvasRef: { current: HTMLDivElement | null } = { current: null };
  const textareaRef: { current: HTMLTextAreaElement | null } = { current: null };
  const pendingSelectionRef: { current: TextSelection | null } = { current: null };
  const pendingCaretModeRef: { current: "start" | "end" | null } = { current: null };
  const preferredNavRef: { current: { x: number | null; column: number } | null } = {
    current: null,
  };
  const lastCommittedValueRef = { current: initial.value };

  const [livePreview, setLivePreviewSignal] = createSignal(initial.defaultLivePreview ?? true);
  const [editingPreview, setEditingPreviewSignal] = createSignal(
    initial.defaultEditingPreview ?? true,
  );
  const [activeBlockIndex, setActiveBlockIndexState] = createSignal<number | null>(null);
  const [cursorSelection, setCursorSelection] = createSignal<TextSelection>({ start: 0, end: 0 });
  const cursorSelectionRef: { current: TextSelection } = { current: { start: 0, end: 0 } };
  const updateCursorSelection = (selection: TextSelection) => {
    cursorSelectionRef.current = selection;
    setCursorSelection(selection);
  };
  const [blockAnchorIndex, setBlockAnchorIndex] = createSignal<number | null>(null);
  const [blockFocusIndex, setBlockFocusIndex] = createSignal<number | null>(null);
  const pointerDragAnchorRef: { current: number | null } = { current: null };
  const pointerDragExtendedRef = { current: false };
  const [draggingBlockRange, setDraggingBlockRange] = createSignal<BlockRange | null>(null);
  const draggingBlockRangeRef: { current: BlockRange | null } = { current: null };
  const [dropTargetIndex, setDropTargetIndex] = createSignal<number | null>(null);
  const dropTargetIndexRef: { current: number | null } = { current: null };

  const [history, setHistory] = createSignal<EditorHistoryState>(createHistoryState(initial.value));
  const historyRef: { current: EditorHistoryState } = { current: untrack(history) };

  const [isFullscreen, setIsFullscreenSignal] = createSignal(false);
  const [isUploading, setIsUploading] = createSignal(false);
  const [uploadError, setUploadError] = createSignal<string | null>(null);
  const [isDraggingFiles, setIsDraggingFilesSignal] = createSignal(false);

  const [linkPopover, setLinkPopover] = createSignal<LinkPopoverState>({
    isOpen: false,
    initialLabel: "",
    selection: { start: 0, end: 0 },
  });
  const [slashActiveIndex, setSlashActiveIndex] = createSignal(0);
  const [slashDismissedOffset, setSlashDismissedOffset] = createSignal<number | null>(null);

  const blocks = createMemo(() => parseMarkdownBlocks(opts().value));
  const stats = createMemo(() => getMarkdownStats(opts().value));

  // Sync history and active index only on external value changes (ignore reflections of own commit / undo / redo)
  createEffect(
    on(
      () => [opts().value, blocks().length] as const,
      ([value, blockCount]) => {
        batch(() => {
          if (value !== lastCommittedValueRef.current) {
            lastCommittedValueRef.current = value;
            preferredNavRef.current = null;
            setHistory((prev) => {
              const next =
                prev.present.value === value
                  ? prev
                  : pushHistoryEntry(prev, {
                      value,
                      selection: { start: value.length, end: value.length },
                    });
              historyRef.current = next;
              return next;
            });
          }
          setActiveBlockIndexState((prev) => {
            if (prev === null) return null;
            return Math.min(prev, Math.max(0, blockCount - 1));
          });
        });
      },
    ),
  );

  const selectedBlockRange = createMemo<BlockRange | null>(() => {
    const anchor = blockAnchorIndex();
    const focus = blockFocusIndex();
    if (anchor === null || focus === null) return null;
    const maxIdx = Math.max(0, blocks().length - 1);
    const start = Math.max(0, Math.min(anchor, focus, maxIdx));
    const end = Math.min(maxIdx, Math.max(anchor, focus));
    return { start, end };
  });

  // On entering multi-block selection, move focus to the canvas so Cmd+C / Backspace / Esc work immediately
  createEffect(
    on(selectedBlockRange, (range) => {
      if (range) {
        canvasRef.current?.focus({ preventScroll: true });
      }
    }),
  );

  const isBlockSelected = (index: number): boolean => {
    const range = selectedBlockRange();
    return range !== null && index >= range.start && index <= range.end;
  };

  const clearBlockSelection = () => {
    batch(() => {
      setBlockAnchorIndex(null);
      setBlockFocusIndex(null);
      pointerDragAnchorRef.current = null;
    });
  };

  const activateBlockWithCaret = (
    index: number | null,
    caret: "start" | "end" | number = "end",
    preservePreferredNav = false,
  ) => {
    batch(() => {
      if (!preservePreferredNav) {
        preferredNavRef.current = null;
      }
      if (index !== null) {
        clearBlockSelection();
        if (typeof caret === "number") {
          const maxLen = blocks()[index]?.raw.length ?? 0;
          const clamped = Math.max(0, Math.min(caret, maxLen));
          pendingCaretModeRef.current = null;
          pendingSelectionRef.current = { start: clamped, end: clamped };
          updateCursorSelection({ start: clamped, end: clamped });
        } else {
          pendingSelectionRef.current = null;
          pendingCaretModeRef.current = caret;
        }
      } else {
        pendingSelectionRef.current = null;
        pendingCaretModeRef.current = null;
      }
      setActiveBlockIndexState(index);
    });
  };

  const setActiveBlockIndex = (index: number | null, caret: "start" | "end" | number = "end") => {
    activateBlockWithCaret(index, caret, false);
  };

  // Apply caret restoration after the DOM reflects active block switches, edit commands and
  // Undo/Redo. Tracking the signals those actions change re-runs this once per update, after
  // the render effects that move the textarea.
  createEffect(
    on(
      () =>
        [activeBlockIndex(), opts().value, livePreview(), cursorSelection(), history()] as const,
      () => {
        const el = textareaRef.current;
        if (!el) return;

        if (pendingSelectionRef.current) {
          const { start, end } = pendingSelectionRef.current;
          pendingSelectionRef.current = null;
          pendingCaretModeRef.current = null;
          const maxLen = el.value.length;
          const clampedStart = Math.max(0, Math.min(start, maxLen));
          const clampedEnd = Math.max(0, Math.min(end, maxLen));
          el.focus();
          el.setSelectionRange(clampedStart, clampedEnd);
          cursorSelectionRef.current = { start: clampedStart, end: clampedEnd };
          return;
        }

        if (pendingCaretModeRef.current) {
          const mode = pendingCaretModeRef.current;
          pendingCaretModeRef.current = null;
          el.focus();
          const pos = mode === "start" ? 0 : el.value.length;
          el.setSelectionRange(pos, pos);
          cursorSelectionRef.current = { start: pos, end: pos };
        }
      },
    ),
  );

  const currentEditingText = createMemo(() => {
    if (!livePreview()) return opts().value;
    const active = activeBlockIndex();
    if (active === null) return "";
    return blocks()[active]?.raw ?? "";
  });

  const commitValue = (
    nextValue: string,
    nextSelection?: TextSelection,
    commitOptions?: {
      globalSelection?: TextSelection;
      prevGlobalSelection?: TextSelection;
    },
  ) => {
    const o = opts();
    if (o.disabled || o.readOnly) return;
    // Batched so the caret-restoration effect runs once, after the parent has
    // reflected the new value into the textarea.
    batch(() => {
      preferredNavRef.current = null;
      if (nextSelection) {
        pendingSelectionRef.current = nextSelection;
        updateCursorSelection(nextSelection);
      }
      lastCommittedValueRef.current = nextValue;
      const baseHistory = commitOptions?.prevGlobalSelection
        ? {
            ...historyRef.current,
            present: {
              ...historyRef.current.present,
              selection: commitOptions.prevGlobalSelection,
            },
          }
        : historyRef.current;
      const historySelection = commitOptions?.globalSelection ??
        nextSelection ?? {
          start: nextValue.length,
          end: nextValue.length,
        };
      const nextHistory = pushHistoryEntry(baseHistory, {
        value: nextValue,
        selection: historySelection,
      });
      historyRef.current = nextHistory;
      setHistory(nextHistory);
      o.onChange(nextValue);
    });
  };

  const applyEditResultToCurrentTarget = (result: TextEditResult) => {
    const o = opts();
    if (!livePreview()) {
      const prevSel = getCursorSelection(textareaRef.current, o.value.length);
      commitValue(result.value, result.selection, {
        globalSelection: result.selection,
        prevGlobalSelection: prevSel,
      });
      return;
    }
    const currentBlocks = blocks();
    const targetIdx = activeBlockIndex() ?? 0;
    const targetBlock = currentBlocks[targetIdx];
    if (!targetBlock) {
      commitValue(result.value, result.selection, {
        globalSelection: result.selection,
      });
      return;
    }

    const prevLocal = cursorSelectionRef.current;
    const prevGlobalSelection: TextSelection = {
      start: targetBlock.startOffset + Math.min(prevLocal.start, targetBlock.raw.length),
      end: targetBlock.startOffset + Math.min(prevLocal.end, targetBlock.raw.length),
    };

    // When Enter is pressed at the end of a non-empty block that is followed by another block after a single "\n",
    // joining as-is gets absorbed into "\n\n" (the separator blank line) and Enter does nothing,
    // so add one more "\n". For plain-text blocks, stay at the start of a new line in the same block.
    let effectiveValue = result.value;
    let effectiveSelection = result.selection;
    if (
      targetBlock.type !== "empty" &&
      targetIdx < currentBlocks.length - 1 &&
      targetBlock.separatorAfter === "\n" &&
      effectiveValue.length > targetBlock.raw.length &&
      effectiveValue.endsWith("\n") &&
      effectiveSelection.start === effectiveValue.length &&
      effectiveSelection.end === effectiveValue.length
    ) {
      effectiveValue = `${effectiveValue}\n`;
      if (targetBlock.type !== "paragraph") {
        effectiveSelection = {
          start: effectiveSelection.start + 1,
          end: effectiveSelection.end + 1,
        };
      }
    }

    // When typing into an empty block turns it into a real block,
    // a "\n"-only separator to the next block would let the following empty block be absorbed and vanish, or merge with a following paragraph,
    // so upgrade the separator to "\n\n"
    const needsSeparatorUpgrade =
      targetBlock.type === "empty" &&
      targetIdx < currentBlocks.length - 1 &&
      targetBlock.separatorAfter === "\n" &&
      effectiveValue.trim().length > 0;
    const nextFull = updateBlockRaw(
      currentBlocks,
      targetIdx,
      needsSeparatorUpgrade ? `${effectiveValue}\n` : effectiveValue,
    );
    const nextBlocks = parseMarkdownBlocks(nextFull);

    // Always derive the target block and local offset from the global cursor position
    const globalStart = targetBlock.startOffset + effectiveSelection.start;
    const globalEnd = targetBlock.startOffset + effectiveSelection.end;
    const locatedStart = locateBlockForGlobalOffset(nextBlocks, globalStart);
    const locatedEnd =
      globalEnd === globalStart ? locatedStart : locateBlockForGlobalOffset(nextBlocks, globalEnd);
    const nextStartBlock = nextBlocks[locatedStart.blockIndex];
    const selEnd =
      locatedEnd.blockIndex === locatedStart.blockIndex
        ? locatedEnd.localOffset
        : (nextStartBlock?.raw.length ?? locatedStart.localOffset);
    const nextGlobalStart = (nextStartBlock?.startOffset ?? 0) + locatedStart.localOffset;
    const nextGlobalEnd = (nextStartBlock?.startOffset ?? 0) + selEnd;
    batch(() => {
      if (locatedStart.blockIndex !== targetIdx) {
        setActiveBlockIndexState(locatedStart.blockIndex);
      }
      commitValue(
        nextFull,
        { start: locatedStart.localOffset, end: selEnd },
        {
          globalSelection: { start: nextGlobalStart, end: nextGlobalEnd },
          prevGlobalSelection,
        },
      );
    });
  };

  const handleTextareaChange = (nextText: string) => {
    setSlashDismissedOffset(null);
    const sel = getCursorSelection(textareaRef.current, nextText.length);
    applyEditResultToCurrentTarget({ value: nextText, selection: sel });
  };

  const handleTextareaSelect = (selection: TextSelection) => {
    updateCursorSelection(selection);
  };

  const handleTextareaMouseDown = () => {
    preferredNavRef.current = null;
  };

  // Slash command menu calculation (via cursorSelection state, so refs are not read during render)
  const slashMenu = createMemo<SlashMenuState | null>(() => {
    const o = opts();
    if (o.disabled || o.readOnly) return null;
    if (livePreview() && activeBlockIndex() === null) return null;
    const text = currentEditingText();
    const selection = cursorSelection();
    const clampedStart = Math.min(selection.start, text.length);
    const clampedEnd = Math.min(selection.end, text.length);
    const match = detectSlashQuery(text, { start: clampedStart, end: clampedEnd });
    if (!match || slashDismissedOffset() === match.startOffset) return null;
    const items = filterSlashCommands(match.query, {
      allowImage: Boolean(o.onUploadImages),
      commands: slashCommandItems(),
    });
    if (items.length === 0) return null;
    return {
      match,
      items,
      activeIndex: Math.min(slashActiveIndex(), items.length - 1),
    };
  });

  const runWithTargetSelection = (
    fn: (text: string, selection: TextSelection) => TextEditResult,
  ) => {
    const o = opts();
    if (o.disabled || o.readOnly) return;
    if (livePreview() && activeBlockIndex() === null) {
      const currentBlocks = blocks();
      const lastIdx = Math.max(0, currentBlocks.length - 1);
      const lastBlock = currentBlocks[lastIdx];
      const target = lastBlock?.raw ?? "";
      const baseOffset = lastBlock?.startOffset ?? 0;
      const res = fn(target, { start: target.length, end: target.length });
      const nextFull = updateBlockRaw(currentBlocks, lastIdx, res.value);
      const nextBlocks = parseMarkdownBlocks(nextFull);
      const globalStart = baseOffset + res.selection.start;
      const globalEnd = baseOffset + res.selection.end;
      const locatedStart = locateBlockForGlobalOffset(nextBlocks, globalStart);
      const locatedEnd =
        globalEnd === globalStart
          ? locatedStart
          : locateBlockForGlobalOffset(nextBlocks, globalEnd);
      const nextStartBlock = nextBlocks[locatedStart.blockIndex];
      const selEnd =
        locatedEnd.blockIndex === locatedStart.blockIndex
          ? locatedEnd.localOffset
          : (nextStartBlock?.raw.length ?? locatedStart.localOffset);
      const nextGlobalStart = (nextStartBlock?.startOffset ?? 0) + locatedStart.localOffset;
      const nextGlobalEnd = (nextStartBlock?.startOffset ?? 0) + selEnd;
      batch(() => {
        setActiveBlockIndexState(locatedStart.blockIndex);
        commitValue(
          nextFull,
          { start: locatedStart.localOffset, end: selEnd },
          {
            globalSelection: { start: nextGlobalStart, end: nextGlobalEnd },
            prevGlobalSelection: {
              start: baseOffset + target.length,
              end: baseOffset + target.length,
            },
          },
        );
      });
      return;
    }
    const text = currentEditingText();
    const sel = getCursorSelection(textareaRef.current, text.length);
    const res = fn(text, sel);
    applyEditResultToCurrentTarget(res);
  };

  const runInlineFormat = (format: InlineFormatType) =>
    runWithTargetSelection((text, sel) =>
      applyInlineFormat(text, sel, format, resolvedMessages().insertDefaults[format]),
    );

  const runBlockFormat = (format: BlockFormatType) =>
    runWithTargetSelection((text, sel) => applyBlockFormat(text, sel, format));

  const runCodeBlock = () => runWithTargetSelection((text, sel) => insertCodeBlock(text, sel));

  const runHorizontalRule = () =>
    runWithTargetSelection((text, sel) => insertHorizontalRule(text, sel));

  const runTable = () =>
    runWithTargetSelection((text, sel) =>
      insertTableTemplate(text, sel, resolvedMessages().insertDefaults.table),
    );

  const openLinkPopover = () => {
    const o = opts();
    if (o.disabled || o.readOnly) return;
    if (livePreview() && activeBlockIndex() === null) {
      const currentBlocks = blocks();
      const lastIdx = Math.max(0, currentBlocks.length - 1);
      const lastRaw = currentBlocks[lastIdx]?.raw ?? "";
      batch(() => {
        setActiveBlockIndex(lastIdx, "end");
        setLinkPopover({
          isOpen: true,
          initialLabel: "",
          selection: { start: lastRaw.length, end: lastRaw.length },
        });
      });
      return;
    }
    const text = currentEditingText();
    const sel = getCursorSelection(textareaRef.current, text.length);
    const selectedText = text.slice(Math.min(sel.start, sel.end), Math.max(sel.start, sel.end));
    setLinkPopover({
      isOpen: true,
      initialLabel: selectedText,
      selection: sel,
    });
  };

  const closeLinkPopover = () => {
    setLinkPopover((prev) => ({ ...prev, isOpen: false }));
    textareaRef.current?.focus();
  };

  const submitLinkPopover = (url: string, label?: string): boolean => {
    const trimmedUrl = url.trim();
    if (!isSafeMarkdownLinkUrl(trimmedUrl)) return false;
    const res = insertMarkdownLink(
      currentEditingText(),
      linkPopover().selection,
      trimmedUrl,
      label,
      resolvedMessages().insertDefaults.linkLabel,
    );
    batch(() => {
      applyEditResultToCurrentTarget(res);
      setLinkPopover((prev) => ({ ...prev, isOpen: false }));
    });
    return true;
  };

  const selectSlashCommand = (action: SlashCommandAction) => {
    const menu = slashMenu();
    if (!menu) return;
    const res = applySlashCommand(currentEditingText(), menu.match, action, {
      tableTemplate: resolvedMessages().insertDefaults.table,
    });
    batch(() => {
      applyEditResultToCurrentTarget(res);
      setSlashActiveIndex(0);
      if (action === "link") {
        setLinkPopover({
          isOpen: true,
          initialLabel: "",
          selection: res.selection,
        });
      } else if (action === "image") {
        opts().onRequestImagePicker?.();
      }
    });
  };

  const triggerImageUpload = async (files: FileList | File[] | null) => {
    const o = opts();
    if (o.disabled || o.readOnly || !o.onUploadImages || !files || files.length === 0) return;
    const imageFiles = Array.from(files).filter((file) => file.type.startsWith("image/"));
    if (imageFiles.length === 0) return;

    setIsUploading(true);
    setUploadError(null);
    try {
      const uploaded = await o.onUploadImages(imageFiles);
      if (uploaded.length === 0) return;
      const markdownSnippets = uploaded
        .map((img) => `![${img.alt?.trim() || "image"}](${img.url})`)
        .join("\n\n");

      if (livePreview() && activeBlockIndex() === null) {
        const separator = o.value.trim().length > 0 ? "\n\n" : "";
        const nextFull = `${o.value}${separator}${markdownSnippets}`;
        const nextBlocks = parseMarkdownBlocks(nextFull);
        const lastIdx = Math.max(0, nextBlocks.length - 1);
        const lastLen = nextBlocks[lastIdx]?.raw.length ?? 0;
        batch(() => {
          setActiveBlockIndexState(lastIdx);
          commitValue(
            nextFull,
            { start: lastLen, end: lastLen },
            {
              globalSelection: { start: nextFull.length, end: nextFull.length },
              prevGlobalSelection: { start: o.value.length, end: o.value.length },
            },
          );
        });
        return;
      }

      runWithTargetSelection((text, sel) => {
        const prefix = sel.start > 0 && text[sel.start - 1] !== "\n" ? "\n\n" : "";
        const suffix = sel.end < text.length && text[sel.end] !== "\n" ? "\n\n" : "";
        return insertTextAtCursor(text, sel, `${prefix}${markdownSnippets}${suffix}`);
      });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : resolvedMessages().uploadFailed);
    } finally {
      setIsUploading(false);
    }
  };

  const applyHistoryEntry = (next: EditorHistoryState) => {
    batch(() => {
      preferredNavRef.current = null;
      historyRef.current = next;
      lastCommittedValueRef.current = next.present.value;
      const globalSel = next.present.selection;
      if (livePreview()) {
        if (activeBlockIndex() !== null) {
          const nextBlocks = parseMarkdownBlocks(next.present.value);
          const locatedStart = locateBlockForGlobalOffset(nextBlocks, globalSel.start);
          const locatedEnd =
            globalSel.end === globalSel.start
              ? locatedStart
              : locateBlockForGlobalOffset(nextBlocks, globalSel.end);
          const selEnd =
            locatedEnd.blockIndex === locatedStart.blockIndex
              ? locatedEnd.localOffset
              : (nextBlocks[locatedStart.blockIndex]?.raw.length ?? locatedStart.localOffset);
          const localSel: TextSelection = { start: locatedStart.localOffset, end: selEnd };
          setActiveBlockIndexState(locatedStart.blockIndex);
          pendingSelectionRef.current = localSel;
          updateCursorSelection(localSel);
        }
      } else {
        pendingSelectionRef.current = globalSel;
        updateCursorSelection(globalSel);
      }
      setHistory(next);
      opts().onChange(next.present.value);
    });
  };

  const undo = () => {
    const prev = historyRef.current;
    const next = undoHistory(prev);
    if (next === prev) return;
    applyHistoryEntry(next);
  };

  const redo = () => {
    const prev = historyRef.current;
    const next = redoHistory(prev);
    if (next === prev) return;
    applyHistoryEntry(next);
  };

  // Block drag selection and operations
  const startBlockPointerDrag = (index: number) => {
    pointerDragAnchorRef.current = index;
    pointerDragExtendedRef.current = false;
  };

  const extendBlockPointerDrag = (index: number): boolean => {
    if (draggingBlockRangeRef.current) return false;
    const anchor = pointerDragAnchorRef.current;
    if (anchor === null) return false;
    if (anchor !== index || pointerDragExtendedRef.current) {
      pointerDragExtendedRef.current = true;
      batch(() => {
        setActiveBlockIndexState(null);
        setBlockAnchorIndex(anchor);
        setBlockFocusIndex(index);
      });
      if (typeof window !== "undefined") {
        window.getSelection()?.removeAllRanges();
      }
      return true;
    }
    return false;
  };

  const endBlockPointerDrag = () => {
    pointerDragAnchorRef.current = null;
    pointerDragExtendedRef.current = false;
  };

  const isBlockGrabbed = (index: number): boolean => {
    const range = draggingBlockRange();
    return range !== null && index >= range.start && index <= range.end;
  };

  const moveBlocks = (fromIndex: number, toIndex: number, targetIndex: number): boolean => {
    const o = opts();
    if (o.disabled || o.readOnly) return false;
    const res = moveBlockRange(blocks(), fromIndex, toIndex, targetIndex);
    if (!res.moved) return false;
    batch(() => {
      commitValue(res.markdown);
      if (Math.abs(toIndex - fromIndex) > 0) {
        setBlockAnchorIndex(res.nextRange.start);
        setBlockFocusIndex(res.nextRange.end);
      } else {
        clearBlockSelection();
        canvasRef.current?.focus({ preventScroll: true });
      }
    });
    return true;
  };

  const startBlockReorder = (range: BlockRange) => {
    const o = opts();
    if (o.disabled || o.readOnly) return;
    pointerDragAnchorRef.current = null;
    pointerDragExtendedRef.current = false;
    draggingBlockRangeRef.current = range;
    dropTargetIndexRef.current = null;
    batch(() => {
      setActiveBlockIndexState(null);
      setDraggingBlockRange(range);
      setDropTargetIndex(null);
    });
    if (typeof window !== "undefined") {
      window.getSelection()?.removeAllRanges();
    }
  };

  const updateBlockReorderTarget = (targetIndex: number | null) => {
    const range = draggingBlockRangeRef.current;
    if (!range) return;
    const normalized =
      targetIndex !== null && targetIndex >= range.start && targetIndex <= range.end + 1
        ? null
        : targetIndex;
    if (dropTargetIndexRef.current !== normalized) {
      dropTargetIndexRef.current = normalized;
      setDropTargetIndex(normalized);
    }
  };

  const cancelBlockReorder = () => {
    draggingBlockRangeRef.current = null;
    dropTargetIndexRef.current = null;
    batch(() => {
      setDraggingBlockRange(null);
      setDropTargetIndex(null);
    });
  };

  const commitBlockReorder = (): boolean => {
    const range = draggingBlockRangeRef.current;
    const target = dropTargetIndexRef.current;
    draggingBlockRangeRef.current = null;
    dropTargetIndexRef.current = null;
    batch(() => {
      setDraggingBlockRange(null);
      setDropTargetIndex(null);
    });
    if (!range || target === null) return false;
    return moveBlocks(range.start, range.end, target);
  };

  const copySelectedBlocks = async () => {
    const range = selectedBlockRange();
    if (!range) return;
    const text = extractBlockRangeMarkdown(blocks(), range.start, range.end);
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    }
  };

  const deleteSelectedBlocks = () => {
    const range = selectedBlockRange();
    const o = opts();
    if (!range || o.disabled || o.readOnly) return;
    const removed = removeBlockRange(blocks(), range.start, range.end);
    const nextBlocks = parseMarkdownBlocks(removed.markdown);
    const nextGlobal = nextBlocks[removed.nextActiveIndex]?.startOffset ?? 0;
    batch(() => {
      clearBlockSelection();
      setActiveBlockIndex(removed.nextActiveIndex, "start");
      commitValue(
        removed.markdown,
        { start: 0, end: 0 },
        { globalSelection: { start: nextGlobal, end: nextGlobal } },
      );
    });
  };

  const cutSelectedBlocks = async () => {
    await copySelectedBlocks();
    deleteSelectedBlocks();
  };

  const handleContainerKeyDown = (e: KeyboardEvent) => {
    if (e.isComposing || e.defaultPrevented) return;
    const o = opts();

    // During a long-press drag move, Escape cancels only the move and keeps the multi-selection
    if (draggingBlockRangeRef.current && e.key === "Escape") {
      e.preventDefault();
      cancelBlockReorder();
      return;
    }

    const mod = e.metaKey || e.ctrlKey;
    // Keep keyboard Undo / Redo working when the textarea is hidden, such as right after a preview or block move
    if (mod && !e.altKey && !o.disabled && !o.readOnly) {
      const key = e.key.toLowerCase();
      if (key === "z") {
        e.preventDefault();
        if (e.shiftKey) {
          redo();
        } else {
          undo();
        }
        return;
      }
      if (key === "y") {
        e.preventDefault();
        redo();
        return;
      }
    }

    const range = selectedBlockRange();
    if (!range) return;
    if (e.key === "Escape") {
      e.preventDefault();
      clearBlockSelection();
      return;
    }
    if (e.shiftKey && e.key === "ArrowUp") {
      e.preventDefault();
      setBlockFocusIndex((prev) => Math.max(0, (prev ?? range.start) - 1));
      return;
    }
    if (e.shiftKey && e.key === "ArrowDown") {
      e.preventDefault();
      setBlockFocusIndex((prev) => Math.min(blocks().length - 1, (prev ?? range.end) + 1));
      return;
    }
    if (mod && e.key.toLowerCase() === "c") {
      e.preventDefault();
      void copySelectedBlocks();
      return;
    }
    if (mod && e.key.toLowerCase() === "x") {
      e.preventDefault();
      void cutSelectedBlocks();
      return;
    }
    if (e.key === "Backspace" || e.key === "Delete") {
      e.preventDefault();
      deleteSelectedBlocks();
    }
  };

  const handleTextareaKeyDown = (e: KeyboardEvent) => {
    if (e.isComposing) return;
    const el = e.currentTarget as HTMLTextAreaElement;
    const text = currentEditingText();
    cursorSelectionRef.current = getCursorSelection(el, text.length);

    // Slash menu handling
    const menu = slashMenu();
    if (menu) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSlashActiveIndex((prev) => (prev + 1) % menu.items.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setSlashActiveIndex((prev) => (prev - 1 + menu.items.length) % menu.items.length);
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        const item = menu.items[menu.activeIndex];
        if (item) {
          e.preventDefault();
          selectSlashCommand(item.id);
          return;
        }
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setSlashDismissedOffset(menu.match.startOffset);
        return;
      }
    }

    const mod = e.metaKey || e.ctrlKey;
    if (mod && !e.altKey) {
      const key = e.key.toLowerCase();
      if (key === "b") {
        e.preventDefault();
        runInlineFormat("bold");
        return;
      }
      if (key === "i") {
        e.preventDefault();
        runInlineFormat("italic");
        return;
      }
      if (key === "e") {
        e.preventDefault();
        runInlineFormat("code");
        return;
      }
      if (key === "k") {
        e.preventDefault();
        openLinkPopover();
        return;
      }
      if (key === "z") {
        e.preventDefault();
        if (e.shiftKey) {
          redo();
        } else {
          undo();
        }
        return;
      }
      if (key === "y") {
        e.preventDefault();
        redo();
        return;
      }
    }

    if (e.key === "Tab") {
      e.preventDefault();
      const sel = getCursorSelection(el, text.length);
      const res = handleIndent(text, sel, e.shiftKey);
      applyEditResultToCurrentTarget(res);
      return;
    }

    const active = activeBlockIndex();
    const currentBlocks = blocks();
    if (e.key === "Enter" && !e.shiftKey && !mod) {
      const sel = getCursorSelection(el, text.length);
      const isCodeBlock =
        livePreview() && active !== null
          ? currentBlocks[active]?.type === "code"
          : (() => {
              const beforeLines = text.slice(0, sel.start).split("\n");
              let fenceCount = 0;
              for (const line of beforeLines) {
                if (/^[ \t]{0,3}(?:```|~~~)/.test(line)) fenceCount++;
              }
              return fenceCount % 2 === 1;
            })();
      const smart = isCodeBlock ? null : handleSmartEnter(text, sel);
      if (smart) {
        e.preventDefault();
        // When a list/quote empty item is removed in Live Preview,
        // move to a new empty block so it is not absorbed into the separator newline and sent back to the previous line
        if (
          livePreview() &&
          active !== null &&
          smart.value.length < text.length &&
          smart.selection.start === smart.selection.end &&
          smart.selection.start > 0
        ) {
          const pos = smart.selection.start;
          applyEditResultToCurrentTarget({
            value: `${smart.value.slice(0, pos)}\n${smart.value.slice(pos)}`,
            selection: { start: pos + 1, end: pos + 1 },
          });
          return;
        }
        applyEditResultToCurrentTarget(smart);
        return;
      }
    }

    // Navigation between blocks and Shift multi-block selection in Live Preview
    if (livePreview() && active !== null) {
      const elText = el.value;
      const selStart = el.selectionStart ?? 0;
      const selEnd = el.selectionEnd ?? 0;
      const isCollapsed = selStart === selEnd;

      const isModifierOnlyKey =
        e.key === "Shift" || e.key === "Meta" || e.key === "Control" || e.key === "Alt";
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown" && !isModifierOnlyKey) {
        preferredNavRef.current = null;
      }

      if (
        e.key === "ArrowRight" &&
        !e.shiftKey &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        isCollapsed &&
        selEnd === elText.length &&
        active < currentBlocks.length - 1
      ) {
        e.preventDefault();
        setActiveBlockIndex(active + 1, "start");
        return;
      }

      if (
        e.key === "ArrowLeft" &&
        !e.shiftKey &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        selStart === 0 &&
        selEnd === 0 &&
        active > 0
      ) {
        e.preventDefault();
        setActiveBlockIndex(active - 1, "end");
        return;
      }

      if (e.key === "ArrowUp" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        // A non-Shift move with a selection leaves deselection to the browser default
        if (!e.shiftKey && !isCollapsed) {
          preferredNavRef.current = null;
        } else {
          // With Shift selection, judge line ends by the active end (selectionDirection) to avoid wrong crossings when shrinking
          const activePos = e.shiftKey
            ? el.selectionDirection === "backward" || isCollapsed
              ? selStart
              : selEnd
            : selStart;
          const measured = measureTextareaCaret(el, activePos);
          const onFirstLine = measured
            ? measured.isOnFirstVisualLine
            : isCaretOnFirstLine(elText, activePos);

          if (!e.shiftKey && preferredNavRef.current === null) {
            preferredNavRef.current = {
              x: measured?.x ?? null,
              column: getLineColumnAtOffset(elText, activePos),
            };
          }

          if (onFirstLine) {
            if (e.shiftKey && active > 0) {
              e.preventDefault();
              preferredNavRef.current = null;
              batch(() => {
                setActiveBlockIndexState(null);
                setBlockAnchorIndex(active);
                setBlockFocusIndex(active - 1);
              });
              return;
            }
            if (!e.shiftKey && active > 0) {
              e.preventDefault();
              const prevBlock = currentBlocks[active - 1];
              const nav = preferredNavRef.current ?? {
                x: measured?.x ?? null,
                column: getLineColumnAtOffset(elText, activePos),
              };
              const targetOffset = prevBlock
                ? findOffsetForTargetX(el, prevBlock, "last", nav.x, nav.column)
                : 0;
              activateBlockWithCaret(active - 1, targetOffset, true);
              return;
            }
          }
        }
      }

      if (e.key === "ArrowDown" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (!e.shiftKey && !isCollapsed) {
          preferredNavRef.current = null;
        } else {
          const activePos = e.shiftKey
            ? el.selectionDirection === "backward" && !isCollapsed
              ? selStart
              : selEnd
            : selEnd;
          const measured = measureTextareaCaret(el, activePos);
          const onLastLine = measured
            ? measured.isOnLastVisualLine
            : isCaretOnLastLine(elText, activePos);

          if (!e.shiftKey && preferredNavRef.current === null) {
            preferredNavRef.current = {
              x: measured?.x ?? null,
              column: getLineColumnAtOffset(elText, activePos),
            };
          }

          if (onLastLine) {
            if (e.shiftKey && active < currentBlocks.length - 1) {
              e.preventDefault();
              preferredNavRef.current = null;
              batch(() => {
                setActiveBlockIndexState(null);
                setBlockAnchorIndex(active);
                setBlockFocusIndex(active + 1);
              });
              return;
            }
            if (!e.shiftKey && active < currentBlocks.length - 1) {
              e.preventDefault();
              const nextBlock = currentBlocks[active + 1];
              const nav = preferredNavRef.current ?? {
                x: measured?.x ?? null,
                column: getLineColumnAtOffset(elText, activePos),
              };
              const targetOffset = nextBlock
                ? findOffsetForTargetX(el, nextBlock, "first", nav.x, nav.column)
                : 0;
              activateBlockWithCaret(active + 1, targetOffset, true);
              return;
            }
          }
        }
      }

      if (e.key === "Backspace" && selStart === 0 && selEnd === 0 && active > 0) {
        e.preventDefault();
        const prevBlock = currentBlocks[active - 1];
        const curBlock = currentBlocks[active];
        if (prevBlock && curBlock) {
          // Do not concatenate strings when the previous block is structure-fragile (code / hr / image)
          if (prevBlock.type === "code" || prevBlock.type === "hr" || prevBlock.type === "image") {
            if (curBlock.raw.length === 0) {
              const nextBlocks = currentBlocks
                .filter((_, i) => i !== active)
                .map((b, i) =>
                  i === active - 1 ? { ...b, separatorAfter: curBlock.separatorAfter } : b,
                );
              const nextFull = updateBlockRaw(nextBlocks, active - 1, prevBlock.raw);
              const prevEnd = prevBlock.raw.length;
              batch(() => {
                setActiveBlockIndexState(active - 1);
                commitValue(
                  nextFull,
                  { start: prevEnd, end: prevEnd },
                  {
                    globalSelection: {
                      start: prevBlock.startOffset + prevEnd,
                      end: prevBlock.startOffset + prevEnd,
                    },
                    prevGlobalSelection: {
                      start: curBlock.startOffset,
                      end: curBlock.startOffset,
                    },
                  },
                );
              });
            } else {
              setActiveBlockIndex(active - 1, "end");
            }
            return;
          }
          const joinPos = prevBlock.raw.length;
          const merged = `${prevBlock.raw}${curBlock.raw}`;
          const mergedBlocks = currentBlocks
            .filter((_, i) => i !== active)
            .map((b, i) =>
              i === active - 1 ? { ...b, separatorAfter: curBlock.separatorAfter } : b,
            );
          const nextFull = updateBlockRaw(mergedBlocks, active - 1, merged);
          const nextBlocks = parseMarkdownBlocks(nextFull);
          const joinGlobal = prevBlock.startOffset + joinPos;
          const located = locateBlockForGlobalOffset(nextBlocks, joinGlobal);
          const nextStartBlock = nextBlocks[located.blockIndex];
          const nextGlobal = (nextStartBlock?.startOffset ?? 0) + located.localOffset;
          batch(() => {
            setActiveBlockIndexState(located.blockIndex);
            commitValue(
              nextFull,
              { start: located.localOffset, end: located.localOffset },
              {
                globalSelection: { start: nextGlobal, end: nextGlobal },
                prevGlobalSelection: { start: curBlock.startOffset, end: curBlock.startOffset },
              },
            );
          });
        }
        return;
      }

      if (e.key === "Escape") {
        e.preventDefault();
        preferredNavRef.current = null;
        setActiveBlockIndexState(null);
      }
    }
  };

  const handleTextareaPaste = (e: ClipboardEvent) => {
    const o = opts();
    if (!o.onUploadImages || o.disabled || o.readOnly) return;
    const files = Array.from(e.clipboardData?.files ?? []).filter((f) =>
      f.type.startsWith("image/"),
    );
    if (files.length === 0) return;
    e.preventDefault();
    void triggerImageUpload(files);
  };

  const handleEditorDrop = (e: DragEvent) => {
    e.preventDefault();
    setIsDraggingFilesSignal(false);
    const o = opts();
    if (!o.onUploadImages || o.disabled || o.readOnly) return;
    const files = e.dataTransfer?.files;
    if (files && files.length > 0) {
      void triggerImageUpload(files);
    }
  };

  const toggleLivePreview = () => {
    batch(() => {
      const next = !livePreview();
      setLivePreviewSignal(next);
      clearBlockSelection();
      if (next) {
        setActiveBlockIndexState(null);
      }
    });
  };

  const toggleEditingPreview = () => {
    setEditingPreviewSignal((prev) => !prev);
  };

  const toggleFullscreen = () => {
    setIsFullscreenSignal((prev) => !prev);
  };

  const clearUploadError = () => setUploadError(null);

  return {
    canvasRef,
    textareaRef,
    get blocks() {
      return blocks();
    },
    get activeBlockIndex() {
      return activeBlockIndex();
    },
    setActiveBlockIndex,
    get livePreview() {
      return livePreview();
    },
    setLivePreview: (enabled: boolean) => setLivePreviewSignal(enabled),
    toggleLivePreview,
    get editingPreview() {
      return editingPreview();
    },
    setEditingPreview: (enabled: boolean) => setEditingPreviewSignal(enabled),
    toggleEditingPreview,
    get selectedBlockRange() {
      return selectedBlockRange();
    },
    isBlockSelected,
    startBlockPointerDrag,
    extendBlockPointerDrag,
    endBlockPointerDrag,
    clearBlockSelection,
    get draggingBlockRange() {
      return draggingBlockRange();
    },
    get dropTargetIndex() {
      return dropTargetIndex();
    },
    isBlockGrabbed,
    startBlockReorder,
    updateBlockReorderTarget,
    commitBlockReorder,
    cancelBlockReorder,
    moveBlocks,
    copySelectedBlocks,
    cutSelectedBlocks,
    deleteSelectedBlocks,
    handleContainerKeyDown,
    handleTextareaChange,
    handleTextareaSelect,
    handleTextareaMouseDown,
    handleTextareaKeyDown,
    handleTextareaPaste,
    handleEditorDrop,
    runInlineFormat,
    runBlockFormat,
    runCodeBlock,
    runHorizontalRule,
    runTable,
    get linkPopover() {
      return linkPopover();
    },
    openLinkPopover,
    closeLinkPopover,
    submitLinkPopover,
    get slashMenu() {
      return slashMenu();
    },
    selectSlashCommand,
    triggerImageUpload,
    get isUploading() {
      return isUploading();
    },
    get uploadError() {
      return uploadError();
    },
    clearUploadError,
    get isDraggingFiles() {
      return isDraggingFiles();
    },
    setIsDraggingFiles: (dragging: boolean) => setIsDraggingFilesSignal(dragging),
    get isFullscreen() {
      return isFullscreen();
    },
    setIsFullscreen: (fullscreen: boolean) => setIsFullscreenSignal(fullscreen),
    toggleFullscreen,
    get canUndo() {
      return history().past.length > 0;
    },
    get canRedo() {
      return history().future.length > 0;
    },
    undo,
    redo,
    get stats() {
      return stats();
    },
  };
}

/**
 * Name parity with `@webbel/knit-editor`'s React hook. Same as
 * {@link createKnitMarkdownEditor}: options may be an accessor, and the result
 * is a getter object that must not be destructured.
 */
export const useKnitMarkdownEditor = createKnitMarkdownEditor;
