"use client";

import {
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type BlockFormatType,
  type EditorHistoryState,
  type InlineFormatType,
  KNIT_SLASH_COMMANDS,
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
  getMarkdownStats,
  handleIndent,
  handleSmartEnter,
  insertCodeBlock,
  insertHorizontalRule,
  insertMarkdownLink,
  insertTableTemplate,
  insertTextAtCursor,
  moveBlockRange,
  parseMarkdownBlocks,
  pushHistoryEntry,
  redoHistory,
  removeBlockRange,
  undoHistory,
  updateBlockRaw,
} from "../core";
import {
  findOffsetForTargetX,
  getLineColumnAtOffset,
  measureTextareaCaret,
} from "../core/caretNavigation";
import { type KnitEditorMessagesInput, resolveEditorMessages } from "../messages";
import { useStableLayers } from "./useStableLayers";

export interface UploadedImageInfo {
  url: string;
  alt?: string;
}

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

export interface UseKnitMarkdownEditorResult {
  canvasRef: RefObject<HTMLDivElement | null>;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  blocks: MarkdownBlock[];
  activeBlockIndex: number | null;
  setActiveBlockIndex: (index: number | null, caret?: "start" | "end" | number) => void;
  livePreview: boolean;
  setLivePreview: (enabled: boolean) => void;
  toggleLivePreview: () => void;
  editingPreview: boolean;
  setEditingPreview: (enabled: boolean) => void;
  toggleEditingPreview: () => void;
  selectedBlockRange: BlockRange | null;
  isBlockSelected: (index: number) => boolean;
  startBlockPointerDrag: (index: number) => void;
  extendBlockPointerDrag: (index: number) => boolean;
  endBlockPointerDrag: () => void;
  clearBlockSelection: () => void;
  draggingBlockRange: BlockRange | null;
  dropTargetIndex: number | null;
  isBlockGrabbed: (index: number) => boolean;
  startBlockReorder: (range: BlockRange) => void;
  updateBlockReorderTarget: (targetIndex: number | null) => void;
  commitBlockReorder: () => boolean;
  cancelBlockReorder: () => void;
  moveBlocks: (fromIndex: number, toIndex: number, targetIndex: number) => boolean;
  copySelectedBlocks: () => Promise<void>;
  cutSelectedBlocks: () => Promise<void>;
  deleteSelectedBlocks: () => void;
  handleContainerKeyDown: (e: KeyboardEvent<HTMLElement>) => void;
  handleTextareaChange: (nextText: string) => void;
  handleTextareaSelect: (selection: TextSelection) => void;
  handleTextareaMouseDown: () => void;
  handleTextareaKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
  handleTextareaPaste: (e: ClipboardEvent<HTMLTextAreaElement>) => void;
  handleEditorDrop: (e: DragEvent<HTMLElement>) => void;
  runInlineFormat: (format: InlineFormatType) => void;
  runBlockFormat: (format: BlockFormatType) => void;
  runCodeBlock: () => void;
  runHorizontalRule: () => void;
  runTable: () => void;
  linkPopover: LinkPopoverState;
  openLinkPopover: () => void;
  closeLinkPopover: () => void;
  submitLinkPopover: (url: string, label?: string) => boolean;
  slashMenu: SlashMenuState | null;
  selectSlashCommand: (action: SlashCommandAction) => void;
  triggerImageUpload: (files: FileList | File[] | null) => Promise<void>;
  isUploading: boolean;
  uploadError: string | null;
  clearUploadError: () => void;
  isDraggingFiles: boolean;
  setIsDraggingFiles: (dragging: boolean) => void;
  isFullscreen: boolean;
  setIsFullscreen: (fullscreen: boolean) => void;
  toggleFullscreen: () => void;
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
  stats: MarkdownStats;
}

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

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

export function useKnitMarkdownEditor({
  value,
  onChange,
  disabled = false,
  readOnly = false,
  defaultLivePreview = true,
  defaultEditingPreview = true,
  onUploadImages,
  onRequestImagePicker,
  messages,
}: UseKnitMarkdownEditorOptions): UseKnitMarkdownEditorResult {
  const stableMessages = useStableLayers(messages);
  const resolvedMessages = useMemo(() => resolveEditorMessages(stableMessages), [stableMessages]);
  const slashCommandItems = useMemo<SlashCommandItem[]>(
    () =>
      KNIT_SLASH_COMMANDS.map((base) => {
        const msg = resolvedMessages.slashCommands[base.id];
        return {
          ...base,
          label: msg.label,
          description: msg.description,
          keywords: msg.keywords ?? base.keywords,
        };
      }),
    [resolvedMessages],
  );
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const pendingSelectionRef = useRef<TextSelection | null>(null);
  const pendingCaretModeRef = useRef<"start" | "end" | null>(null);
  const preferredNavRef = useRef<{ x: number | null; column: number } | null>(null);
  const lastCommittedValueRef = useRef<string>(value);

  const [livePreview, setLivePreview] = useState(defaultLivePreview);
  const [editingPreview, setEditingPreview] = useState(defaultEditingPreview);
  const [activeBlockIndex, setActiveBlockIndexState] = useState<number | null>(null);
  const [cursorSelection, setCursorSelection] = useState<TextSelection>({ start: 0, end: 0 });
  const cursorSelectionRef = useRef<TextSelection>({ start: 0, end: 0 });
  const updateCursorSelection = useCallback((selection: TextSelection) => {
    cursorSelectionRef.current = selection;
    setCursorSelection(selection);
  }, []);
  const [blockAnchorIndex, setBlockAnchorIndex] = useState<number | null>(null);
  const [blockFocusIndex, setBlockFocusIndex] = useState<number | null>(null);
  const pointerDragAnchorRef = useRef<number | null>(null);
  const pointerDragExtendedRef = useRef(false);
  const [draggingBlockRange, setDraggingBlockRange] = useState<BlockRange | null>(null);
  const draggingBlockRangeRef = useRef<BlockRange | null>(null);
  const [dropTargetIndex, setDropTargetIndex] = useState<number | null>(null);
  const dropTargetIndexRef = useRef<number | null>(null);

  const [history, setHistory] = useState<EditorHistoryState>(() => createHistoryState(value));
  const historyRef = useRef(history);
  historyRef.current = history;

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);

  const [linkPopover, setLinkPopover] = useState<LinkPopoverState>({
    isOpen: false,
    initialLabel: "",
    selection: { start: 0, end: 0 },
  });
  const [slashActiveIndex, setSlashActiveIndex] = useState(0);
  const [slashDismissedOffset, setSlashDismissedOffset] = useState<number | null>(null);

  const blocks = useMemo(() => parseMarkdownBlocks(value), [value]);
  const blocksRef = useRef(blocks);
  blocksRef.current = blocks;
  const stats = useMemo(() => getMarkdownStats(value), [value]);

  // Sync history and active index only on external value changes (ignore reflections of own commit / undo / redo)
  useEffect(() => {
    if (value !== lastCommittedValueRef.current) {
      lastCommittedValueRef.current = value;
      preferredNavRef.current = null;
      setHistory((prev) =>
        prev.present.value === value
          ? prev
          : pushHistoryEntry(prev, {
              value,
              selection: { start: value.length, end: value.length },
            }),
      );
    }
    setActiveBlockIndexState((prev) => {
      if (prev === null) return null;
      return Math.min(prev, Math.max(0, blocks.length - 1));
    });
  }, [value, blocks.length]);

  const selectedBlockRange = useMemo<BlockRange | null>(() => {
    if (blockAnchorIndex === null || blockFocusIndex === null) return null;
    const maxIdx = Math.max(0, blocks.length - 1);
    const start = Math.max(0, Math.min(blockAnchorIndex, blockFocusIndex, maxIdx));
    const end = Math.min(maxIdx, Math.max(blockAnchorIndex, blockFocusIndex));
    return { start, end };
  }, [blockAnchorIndex, blockFocusIndex, blocks.length]);

  // On entering multi-block selection, move focus to the canvas so Cmd+C / Backspace / Esc work immediately
  useEffect(() => {
    if (selectedBlockRange) {
      canvasRef.current?.focus({ preventScroll: true });
    }
  }, [selectedBlockRange]);

  const isBlockSelected = useCallback(
    (index: number) =>
      selectedBlockRange !== null &&
      index >= selectedBlockRange.start &&
      index <= selectedBlockRange.end,
    [selectedBlockRange],
  );

  const clearBlockSelection = useCallback(() => {
    setBlockAnchorIndex(null);
    setBlockFocusIndex(null);
    pointerDragAnchorRef.current = null;
  }, []);

  const activateBlockWithCaret = useCallback(
    (
      index: number | null,
      caret: "start" | "end" | number = "end",
      preservePreferredNav = false,
    ) => {
      if (!preservePreferredNav) {
        preferredNavRef.current = null;
      }
      if (index !== null) {
        clearBlockSelection();
        if (typeof caret === "number") {
          const maxLen = blocks[index]?.raw.length ?? 0;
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
    },
    [clearBlockSelection, blocks, updateCursorSelection],
  );

  const setActiveBlockIndex = useCallback(
    (index: number | null, caret: "start" | "end" | number = "end") => {
      activateBlockWithCaret(index, caret, false);
    },
    [activateBlockWithCaret],
  );

  // Apply caret restoration synchronously after active block switches, edit commands and Undo/Redo
  useIsomorphicLayoutEffect(() => {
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
  });

  const currentEditingText = useMemo(() => {
    if (!livePreview) return value;
    if (activeBlockIndex === null) return "";
    return blocks[activeBlockIndex]?.raw ?? "";
  }, [livePreview, value, blocks, activeBlockIndex]);

  const commitValue = useCallback(
    (
      nextValue: string,
      nextSelection?: TextSelection,
      options?: {
        globalSelection?: TextSelection;
        prevGlobalSelection?: TextSelection;
      },
    ) => {
      if (disabled || readOnly) return;
      preferredNavRef.current = null;
      if (nextSelection) {
        pendingSelectionRef.current = nextSelection;
        updateCursorSelection(nextSelection);
      }
      lastCommittedValueRef.current = nextValue;
      const baseHistory = options?.prevGlobalSelection
        ? {
            ...historyRef.current,
            present: {
              ...historyRef.current.present,
              selection: options.prevGlobalSelection,
            },
          }
        : historyRef.current;
      const historySelection = options?.globalSelection ??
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
      onChange(nextValue);
    },
    [disabled, readOnly, updateCursorSelection, onChange],
  );

  const applyEditResultToCurrentTarget = useCallback(
    (result: TextEditResult) => {
      if (!livePreview) {
        const prevSel = getCursorSelection(textareaRef.current, value.length);
        commitValue(result.value, result.selection, {
          globalSelection: result.selection,
          prevGlobalSelection: prevSel,
        });
        return;
      }
      const targetIdx = activeBlockIndex ?? 0;
      const targetBlock = blocks[targetIdx];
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
        targetIdx < blocks.length - 1 &&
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
        targetIdx < blocks.length - 1 &&
        targetBlock.separatorAfter === "\n" &&
        effectiveValue.trim().length > 0;
      const nextFull = updateBlockRaw(
        blocks,
        targetIdx,
        needsSeparatorUpgrade ? `${effectiveValue}\n` : effectiveValue,
      );
      const nextBlocks = parseMarkdownBlocks(nextFull);

      // Always derive the target block and local offset from the global cursor position
      const globalStart = targetBlock.startOffset + effectiveSelection.start;
      const globalEnd = targetBlock.startOffset + effectiveSelection.end;
      const locatedStart = locateBlockForGlobalOffset(nextBlocks, globalStart);
      const locatedEnd =
        globalEnd === globalStart
          ? locatedStart
          : locateBlockForGlobalOffset(nextBlocks, globalEnd);
      if (locatedStart.blockIndex !== targetIdx) {
        setActiveBlockIndexState(locatedStart.blockIndex);
      }
      const nextStartBlock = nextBlocks[locatedStart.blockIndex];
      const selEnd =
        locatedEnd.blockIndex === locatedStart.blockIndex
          ? locatedEnd.localOffset
          : (nextStartBlock?.raw.length ?? locatedStart.localOffset);
      const nextGlobalStart = (nextStartBlock?.startOffset ?? 0) + locatedStart.localOffset;
      const nextGlobalEnd = (nextStartBlock?.startOffset ?? 0) + selEnd;
      commitValue(
        nextFull,
        { start: locatedStart.localOffset, end: selEnd },
        {
          globalSelection: { start: nextGlobalStart, end: nextGlobalEnd },
          prevGlobalSelection,
        },
      );
    },
    [livePreview, activeBlockIndex, blocks, value.length, commitValue],
  );

  const handleTextareaChange = useCallback(
    (nextText: string) => {
      setSlashDismissedOffset(null);
      const sel = getCursorSelection(textareaRef.current, nextText.length);
      applyEditResultToCurrentTarget({ value: nextText, selection: sel });
    },
    [applyEditResultToCurrentTarget],
  );

  const handleTextareaSelect = useCallback(
    (selection: TextSelection) => {
      updateCursorSelection(selection);
    },
    [updateCursorSelection],
  );

  const handleTextareaMouseDown = useCallback(() => {
    preferredNavRef.current = null;
  }, []);

  // Slash command menu calculation (via cursorSelection state, so refs are not read during render)
  const slashMenu = useMemo<SlashMenuState | null>(() => {
    if (disabled || readOnly) return null;
    if (livePreview && activeBlockIndex === null) return null;
    const clampedStart = Math.min(cursorSelection.start, currentEditingText.length);
    const clampedEnd = Math.min(cursorSelection.end, currentEditingText.length);
    const match = detectSlashQuery(currentEditingText, { start: clampedStart, end: clampedEnd });
    if (!match || slashDismissedOffset === match.startOffset) return null;
    const items = filterSlashCommands(match.query, {
      allowImage: Boolean(onUploadImages),
      commands: slashCommandItems,
    });
    if (items.length === 0) return null;
    return {
      match,
      items,
      activeIndex: Math.min(slashActiveIndex, items.length - 1),
    };
  }, [
    disabled,
    readOnly,
    livePreview,
    activeBlockIndex,
    cursorSelection,
    currentEditingText,
    slashDismissedOffset,
    onUploadImages,
    slashCommandItems,
    slashActiveIndex,
  ]);

  const runWithTargetSelection = useCallback(
    (fn: (text: string, selection: TextSelection) => TextEditResult) => {
      if (disabled || readOnly) return;
      if (livePreview && activeBlockIndex === null) {
        const lastIdx = Math.max(0, blocks.length - 1);
        const lastBlock = blocks[lastIdx];
        const target = lastBlock?.raw ?? "";
        const baseOffset = lastBlock?.startOffset ?? 0;
        const res = fn(target, { start: target.length, end: target.length });
        const nextFull = updateBlockRaw(blocks, lastIdx, res.value);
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
        return;
      }
      const sel = getCursorSelection(textareaRef.current, currentEditingText.length);
      const res = fn(currentEditingText, sel);
      applyEditResultToCurrentTarget(res);
    },
    [
      disabled,
      readOnly,
      livePreview,
      activeBlockIndex,
      blocks,
      currentEditingText,
      commitValue,
      applyEditResultToCurrentTarget,
    ],
  );

  const runInlineFormat = useCallback(
    (format: InlineFormatType) =>
      runWithTargetSelection((text, sel) =>
        applyInlineFormat(text, sel, format, resolvedMessages.insertDefaults[format]),
      ),
    [runWithTargetSelection, resolvedMessages],
  );

  const runBlockFormat = useCallback(
    (format: BlockFormatType) =>
      runWithTargetSelection((text, sel) => applyBlockFormat(text, sel, format)),
    [runWithTargetSelection],
  );

  const runCodeBlock = useCallback(
    () => runWithTargetSelection((text, sel) => insertCodeBlock(text, sel)),
    [runWithTargetSelection],
  );

  const runHorizontalRule = useCallback(
    () => runWithTargetSelection((text, sel) => insertHorizontalRule(text, sel)),
    [runWithTargetSelection],
  );

  const runTable = useCallback(
    () =>
      runWithTargetSelection((text, sel) =>
        insertTableTemplate(text, sel, resolvedMessages.insertDefaults.table),
      ),
    [runWithTargetSelection, resolvedMessages],
  );

  const openLinkPopover = useCallback(() => {
    if (disabled || readOnly) return;
    if (livePreview && activeBlockIndex === null) {
      const lastIdx = Math.max(0, blocks.length - 1);
      const lastRaw = blocks[lastIdx]?.raw ?? "";
      setActiveBlockIndex(lastIdx, "end");
      setLinkPopover({
        isOpen: true,
        initialLabel: "",
        selection: { start: lastRaw.length, end: lastRaw.length },
      });
      return;
    }
    const sel = getCursorSelection(textareaRef.current, currentEditingText.length);
    const selectedText = currentEditingText.slice(
      Math.min(sel.start, sel.end),
      Math.max(sel.start, sel.end),
    );
    setLinkPopover({
      isOpen: true,
      initialLabel: selectedText,
      selection: sel,
    });
  }, [
    disabled,
    readOnly,
    livePreview,
    activeBlockIndex,
    blocks,
    setActiveBlockIndex,
    currentEditingText,
  ]);

  const closeLinkPopover = useCallback(() => {
    setLinkPopover((prev) => ({ ...prev, isOpen: false }));
    textareaRef.current?.focus();
  }, []);

  const submitLinkPopover = useCallback(
    (url: string, label?: string): boolean => {
      const trimmedUrl = url.trim();
      if (!isSafeMarkdownLinkUrl(trimmedUrl)) return false;
      const res = insertMarkdownLink(
        currentEditingText,
        linkPopover.selection,
        trimmedUrl,
        label,
        resolvedMessages.insertDefaults.linkLabel,
      );
      applyEditResultToCurrentTarget(res);
      setLinkPopover((prev) => ({ ...prev, isOpen: false }));
      return true;
    },
    [currentEditingText, linkPopover.selection, applyEditResultToCurrentTarget, resolvedMessages],
  );

  const selectSlashCommand = useCallback(
    (action: SlashCommandAction) => {
      if (!slashMenu) return;
      const res = applySlashCommand(currentEditingText, slashMenu.match, action, {
        tableTemplate: resolvedMessages.insertDefaults.table,
      });
      applyEditResultToCurrentTarget(res);
      setSlashActiveIndex(0);
      if (action === "link") {
        setLinkPopover({
          isOpen: true,
          initialLabel: "",
          selection: res.selection,
        });
      } else if (action === "image") {
        onRequestImagePicker?.();
      }
    },
    [
      slashMenu,
      currentEditingText,
      applyEditResultToCurrentTarget,
      onRequestImagePicker,
      resolvedMessages,
    ],
  );

  const triggerImageUpload = useCallback(
    async (files: FileList | File[] | null) => {
      if (disabled || readOnly || !onUploadImages || !files || files.length === 0) return;
      const imageFiles = Array.from(files).filter((file) => file.type.startsWith("image/"));
      if (imageFiles.length === 0) return;

      setIsUploading(true);
      setUploadError(null);
      try {
        const uploaded = await onUploadImages(imageFiles);
        if (uploaded.length === 0) return;
        const markdownSnippets = uploaded
          .map((img) => `![${img.alt?.trim() || "image"}](${img.url})`)
          .join("\n\n");

        if (livePreview && activeBlockIndex === null) {
          const separator = value.trim().length > 0 ? "\n\n" : "";
          const nextFull = `${value}${separator}${markdownSnippets}`;
          const nextBlocks = parseMarkdownBlocks(nextFull);
          const lastIdx = Math.max(0, nextBlocks.length - 1);
          const lastLen = nextBlocks[lastIdx]?.raw.length ?? 0;
          setActiveBlockIndexState(lastIdx);
          commitValue(
            nextFull,
            { start: lastLen, end: lastLen },
            {
              globalSelection: { start: nextFull.length, end: nextFull.length },
              prevGlobalSelection: { start: value.length, end: value.length },
            },
          );
          return;
        }

        runWithTargetSelection((text, sel) => {
          const prefix = sel.start > 0 && text[sel.start - 1] !== "\n" ? "\n\n" : "";
          const suffix = sel.end < text.length && text[sel.end] !== "\n" ? "\n\n" : "";
          return insertTextAtCursor(text, sel, `${prefix}${markdownSnippets}${suffix}`);
        });
      } catch (err) {
        setUploadError(err instanceof Error ? err.message : resolvedMessages.uploadFailed);
      } finally {
        setIsUploading(false);
      }
    },
    [
      disabled,
      readOnly,
      onUploadImages,
      livePreview,
      activeBlockIndex,
      value,
      resolvedMessages,
      commitValue,
      runWithTargetSelection,
    ],
  );

  const applyHistoryEntry = useCallback(
    (next: EditorHistoryState) => {
      preferredNavRef.current = null;
      historyRef.current = next;
      lastCommittedValueRef.current = next.present.value;
      const globalSel = next.present.selection;
      if (livePreview) {
        if (activeBlockIndex !== null) {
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
      onChange(next.present.value);
    },
    [livePreview, activeBlockIndex, updateCursorSelection, onChange],
  );

  const undo = useCallback(() => {
    const prev = historyRef.current;
    const next = undoHistory(prev);
    if (next === prev) return;
    applyHistoryEntry(next);
  }, [applyHistoryEntry]);

  const redo = useCallback(() => {
    const prev = historyRef.current;
    const next = redoHistory(prev);
    if (next === prev) return;
    applyHistoryEntry(next);
  }, [applyHistoryEntry]);

  // Block drag selection and operations
  const startBlockPointerDrag = useCallback((index: number) => {
    pointerDragAnchorRef.current = index;
    pointerDragExtendedRef.current = false;
  }, []);

  const extendBlockPointerDrag = useCallback((index: number): boolean => {
    if (draggingBlockRangeRef.current) return false;
    const anchor = pointerDragAnchorRef.current;
    if (anchor === null) return false;
    if (anchor !== index || pointerDragExtendedRef.current) {
      pointerDragExtendedRef.current = true;
      setActiveBlockIndexState(null);
      setBlockAnchorIndex(anchor);
      setBlockFocusIndex(index);
      if (typeof window !== "undefined") {
        window.getSelection()?.removeAllRanges();
      }
      return true;
    }
    return false;
  }, []);

  const endBlockPointerDrag = useCallback(() => {
    pointerDragAnchorRef.current = null;
    pointerDragExtendedRef.current = false;
  }, []);

  const isBlockGrabbed = useCallback(
    (index: number) =>
      draggingBlockRange !== null &&
      index >= draggingBlockRange.start &&
      index <= draggingBlockRange.end,
    [draggingBlockRange],
  );

  const moveBlocks = useCallback(
    (fromIndex: number, toIndex: number, targetIndex: number): boolean => {
      if (disabled || readOnly) return false;
      const res = moveBlockRange(blocksRef.current, fromIndex, toIndex, targetIndex);
      if (!res.moved) return false;
      commitValue(res.markdown);
      if (Math.abs(toIndex - fromIndex) > 0) {
        setBlockAnchorIndex(res.nextRange.start);
        setBlockFocusIndex(res.nextRange.end);
      } else {
        clearBlockSelection();
        canvasRef.current?.focus({ preventScroll: true });
      }
      return true;
    },
    [disabled, readOnly, commitValue, clearBlockSelection],
  );

  const startBlockReorder = useCallback(
    (range: BlockRange) => {
      if (disabled || readOnly) return;
      pointerDragAnchorRef.current = null;
      pointerDragExtendedRef.current = false;
      setActiveBlockIndexState(null);
      draggingBlockRangeRef.current = range;
      setDraggingBlockRange(range);
      dropTargetIndexRef.current = null;
      setDropTargetIndex(null);
      if (typeof window !== "undefined") {
        window.getSelection()?.removeAllRanges();
      }
    },
    [disabled, readOnly],
  );

  const updateBlockReorderTarget = useCallback((targetIndex: number | null) => {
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
  }, []);

  const cancelBlockReorder = useCallback(() => {
    draggingBlockRangeRef.current = null;
    setDraggingBlockRange(null);
    dropTargetIndexRef.current = null;
    setDropTargetIndex(null);
  }, []);

  const commitBlockReorder = useCallback((): boolean => {
    const range = draggingBlockRangeRef.current;
    const target = dropTargetIndexRef.current;
    draggingBlockRangeRef.current = null;
    setDraggingBlockRange(null);
    dropTargetIndexRef.current = null;
    setDropTargetIndex(null);
    if (!range || target === null) return false;
    return moveBlocks(range.start, range.end, target);
  }, [moveBlocks]);

  const copySelectedBlocks = useCallback(async () => {
    if (!selectedBlockRange) return;
    const text = extractBlockRangeMarkdown(
      blocks,
      selectedBlockRange.start,
      selectedBlockRange.end,
    );
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    }
  }, [selectedBlockRange, blocks]);

  const deleteSelectedBlocks = useCallback(() => {
    if (!selectedBlockRange || disabled || readOnly) return;
    const removed = removeBlockRange(blocks, selectedBlockRange.start, selectedBlockRange.end);
    const nextBlocks = parseMarkdownBlocks(removed.markdown);
    const nextGlobal = nextBlocks[removed.nextActiveIndex]?.startOffset ?? 0;
    clearBlockSelection();
    setActiveBlockIndex(removed.nextActiveIndex, "start");
    commitValue(
      removed.markdown,
      { start: 0, end: 0 },
      { globalSelection: { start: nextGlobal, end: nextGlobal } },
    );
  }, [
    selectedBlockRange,
    disabled,
    readOnly,
    blocks,
    clearBlockSelection,
    setActiveBlockIndex,
    commitValue,
  ]);

  const cutSelectedBlocks = useCallback(async () => {
    await copySelectedBlocks();
    deleteSelectedBlocks();
  }, [copySelectedBlocks, deleteSelectedBlocks]);

  const handleContainerKeyDown = useCallback(
    (e: KeyboardEvent<HTMLElement>) => {
      if (e.nativeEvent.isComposing || e.defaultPrevented) return;

      // During a long-press drag move, Escape cancels only the move and keeps the multi-selection
      if (draggingBlockRangeRef.current && e.key === "Escape") {
        e.preventDefault();
        cancelBlockReorder();
        return;
      }

      const mod = e.metaKey || e.ctrlKey;
      // Keep keyboard Undo / Redo working when the textarea is hidden, such as right after a preview or block move
      if (mod && !e.altKey && !disabled && !readOnly) {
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

      if (!selectedBlockRange) return;
      if (e.key === "Escape") {
        e.preventDefault();
        clearBlockSelection();
        return;
      }
      if (e.shiftKey && e.key === "ArrowUp") {
        e.preventDefault();
        setBlockFocusIndex((prev) => Math.max(0, (prev ?? selectedBlockRange.start) - 1));
        return;
      }
      if (e.shiftKey && e.key === "ArrowDown") {
        e.preventDefault();
        setBlockFocusIndex((prev) =>
          Math.min(blocks.length - 1, (prev ?? selectedBlockRange.end) + 1),
        );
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
    },
    [
      disabled,
      readOnly,
      selectedBlockRange,
      blocks.length,
      cancelBlockReorder,
      undo,
      redo,
      clearBlockSelection,
      copySelectedBlocks,
      cutSelectedBlocks,
      deleteSelectedBlocks,
    ],
  );

  const handleTextareaKeyDown = useCallback(
    (e: KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.nativeEvent.isComposing) return;
      cursorSelectionRef.current = getCursorSelection(e.currentTarget, currentEditingText.length);

      // Slash menu handling
      if (slashMenu) {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          setSlashActiveIndex((prev) => (prev + 1) % slashMenu.items.length);
          return;
        }
        if (e.key === "ArrowUp") {
          e.preventDefault();
          setSlashActiveIndex(
            (prev) => (prev - 1 + slashMenu.items.length) % slashMenu.items.length,
          );
          return;
        }
        if (e.key === "Enter" || e.key === "Tab") {
          const item = slashMenu.items[slashMenu.activeIndex];
          if (item) {
            e.preventDefault();
            selectSlashCommand(item.id);
            return;
          }
        }
        if (e.key === "Escape") {
          e.preventDefault();
          setSlashDismissedOffset(slashMenu.match.startOffset);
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
        const sel = getCursorSelection(e.currentTarget, currentEditingText.length);
        const res = handleIndent(currentEditingText, sel, e.shiftKey);
        applyEditResultToCurrentTarget(res);
        return;
      }

      if (e.key === "Enter" && !e.shiftKey && !mod) {
        const sel = getCursorSelection(e.currentTarget, currentEditingText.length);
        const isCodeBlock =
          livePreview && activeBlockIndex !== null
            ? blocks[activeBlockIndex]?.type === "code"
            : (() => {
                const beforeLines = currentEditingText.slice(0, sel.start).split("\n");
                let fenceCount = 0;
                for (const line of beforeLines) {
                  if (/^[ \t]{0,3}(?:```|~~~)/.test(line)) fenceCount++;
                }
                return fenceCount % 2 === 1;
              })();
        const smart = isCodeBlock ? null : handleSmartEnter(currentEditingText, sel);
        if (smart) {
          e.preventDefault();
          // When a list/quote empty item is removed in Live Preview,
          // move to a new empty block so it is not absorbed into the separator newline and sent back to the previous line
          if (
            livePreview &&
            activeBlockIndex !== null &&
            smart.value.length < currentEditingText.length &&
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
      if (livePreview && activeBlockIndex !== null) {
        const el = e.currentTarget;
        const text = el.value;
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
          selEnd === text.length &&
          activeBlockIndex < blocks.length - 1
        ) {
          e.preventDefault();
          setActiveBlockIndex(activeBlockIndex + 1, "start");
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
          activeBlockIndex > 0
        ) {
          e.preventDefault();
          setActiveBlockIndex(activeBlockIndex - 1, "end");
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
              : isCaretOnFirstLine(text, activePos);

            if (!e.shiftKey && preferredNavRef.current === null) {
              preferredNavRef.current = {
                x: measured?.x ?? null,
                column: getLineColumnAtOffset(text, activePos),
              };
            }

            if (onFirstLine) {
              if (e.shiftKey && activeBlockIndex > 0) {
                e.preventDefault();
                preferredNavRef.current = null;
                setActiveBlockIndexState(null);
                setBlockAnchorIndex(activeBlockIndex);
                setBlockFocusIndex(activeBlockIndex - 1);
                return;
              }
              if (!e.shiftKey && activeBlockIndex > 0) {
                e.preventDefault();
                const prevBlock = blocks[activeBlockIndex - 1];
                const nav = preferredNavRef.current ?? {
                  x: measured?.x ?? null,
                  column: getLineColumnAtOffset(text, activePos),
                };
                const targetOffset = prevBlock
                  ? findOffsetForTargetX(el, prevBlock, "last", nav.x, nav.column)
                  : 0;
                activateBlockWithCaret(activeBlockIndex - 1, targetOffset, true);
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
              : isCaretOnLastLine(text, activePos);

            if (!e.shiftKey && preferredNavRef.current === null) {
              preferredNavRef.current = {
                x: measured?.x ?? null,
                column: getLineColumnAtOffset(text, activePos),
              };
            }

            if (onLastLine) {
              if (e.shiftKey && activeBlockIndex < blocks.length - 1) {
                e.preventDefault();
                preferredNavRef.current = null;
                setActiveBlockIndexState(null);
                setBlockAnchorIndex(activeBlockIndex);
                setBlockFocusIndex(activeBlockIndex + 1);
                return;
              }
              if (!e.shiftKey && activeBlockIndex < blocks.length - 1) {
                e.preventDefault();
                const nextBlock = blocks[activeBlockIndex + 1];
                const nav = preferredNavRef.current ?? {
                  x: measured?.x ?? null,
                  column: getLineColumnAtOffset(text, activePos),
                };
                const targetOffset = nextBlock
                  ? findOffsetForTargetX(el, nextBlock, "first", nav.x, nav.column)
                  : 0;
                activateBlockWithCaret(activeBlockIndex + 1, targetOffset, true);
                return;
              }
            }
          }
        }

        if (e.key === "Backspace" && selStart === 0 && selEnd === 0 && activeBlockIndex > 0) {
          e.preventDefault();
          const prevBlock = blocks[activeBlockIndex - 1];
          const curBlock = blocks[activeBlockIndex];
          if (prevBlock && curBlock) {
            // Do not concatenate strings when the previous block is structure-fragile (code / hr / image)
            if (
              prevBlock.type === "code" ||
              prevBlock.type === "hr" ||
              prevBlock.type === "image"
            ) {
              if (curBlock.raw.length === 0) {
                const nextBlocks = blocks
                  .filter((_, i) => i !== activeBlockIndex)
                  .map((b, i) =>
                    i === activeBlockIndex - 1
                      ? { ...b, separatorAfter: curBlock.separatorAfter }
                      : b,
                  );
                const nextFull = updateBlockRaw(nextBlocks, activeBlockIndex - 1, prevBlock.raw);
                const prevEnd = prevBlock.raw.length;
                setActiveBlockIndexState(activeBlockIndex - 1);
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
              } else {
                setActiveBlockIndex(activeBlockIndex - 1, "end");
              }
              return;
            }
            const joinPos = prevBlock.raw.length;
            const merged = `${prevBlock.raw}${curBlock.raw}`;
            const mergedBlocks = blocks
              .filter((_, i) => i !== activeBlockIndex)
              .map((b, i) =>
                i === activeBlockIndex - 1 ? { ...b, separatorAfter: curBlock.separatorAfter } : b,
              );
            const nextFull = updateBlockRaw(mergedBlocks, activeBlockIndex - 1, merged);
            const nextBlocks = parseMarkdownBlocks(nextFull);
            const joinGlobal = prevBlock.startOffset + joinPos;
            const located = locateBlockForGlobalOffset(nextBlocks, joinGlobal);
            const nextStartBlock = nextBlocks[located.blockIndex];
            const nextGlobal = (nextStartBlock?.startOffset ?? 0) + located.localOffset;
            setActiveBlockIndexState(located.blockIndex);
            commitValue(
              nextFull,
              { start: located.localOffset, end: located.localOffset },
              {
                globalSelection: { start: nextGlobal, end: nextGlobal },
                prevGlobalSelection: { start: curBlock.startOffset, end: curBlock.startOffset },
              },
            );
          }
          return;
        }

        if (e.key === "Escape") {
          e.preventDefault();
          preferredNavRef.current = null;
          setActiveBlockIndexState(null);
        }
      }
    },
    [
      slashMenu,
      selectSlashCommand,
      runInlineFormat,
      openLinkPopover,
      undo,
      redo,
      currentEditingText,
      applyEditResultToCurrentTarget,
      livePreview,
      activeBlockIndex,
      blocks,
      setActiveBlockIndex,
      activateBlockWithCaret,
      commitValue,
    ],
  );

  const handleTextareaPaste = useCallback(
    (e: ClipboardEvent<HTMLTextAreaElement>) => {
      if (!onUploadImages || disabled || readOnly) return;
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) =>
        f.type.startsWith("image/"),
      );
      if (files.length === 0) return;
      e.preventDefault();
      void triggerImageUpload(files);
    },
    [onUploadImages, disabled, readOnly, triggerImageUpload],
  );

  const handleEditorDrop = useCallback(
    (e: DragEvent<HTMLElement>) => {
      e.preventDefault();
      setIsDraggingFiles(false);
      if (!onUploadImages || disabled || readOnly) return;
      const files = e.dataTransfer?.files;
      if (files && files.length > 0) {
        void triggerImageUpload(files);
      }
    },
    [onUploadImages, disabled, readOnly, triggerImageUpload],
  );

  const toggleLivePreview = useCallback(() => {
    setLivePreview((prev) => {
      const next = !prev;
      clearBlockSelection();
      if (next) {
        setActiveBlockIndexState(null);
      }
      return next;
    });
  }, [clearBlockSelection]);

  const toggleEditingPreview = useCallback(() => {
    setEditingPreview((prev) => !prev);
  }, []);

  const toggleFullscreen = useCallback(() => {
    setIsFullscreen((prev) => !prev);
  }, []);

  const clearUploadError = useCallback(() => setUploadError(null), []);

  return {
    canvasRef,
    textareaRef,
    blocks,
    activeBlockIndex,
    setActiveBlockIndex,
    livePreview,
    setLivePreview,
    toggleLivePreview,
    editingPreview,
    setEditingPreview,
    toggleEditingPreview,
    selectedBlockRange,
    isBlockSelected,
    startBlockPointerDrag,
    extendBlockPointerDrag,
    endBlockPointerDrag,
    clearBlockSelection,
    draggingBlockRange,
    dropTargetIndex,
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
    linkPopover,
    openLinkPopover,
    closeLinkPopover,
    submitLinkPopover,
    slashMenu,
    selectSlashCommand,
    triggerImageUpload,
    isUploading,
    uploadError,
    clearUploadError,
    isDraggingFiles,
    setIsDraggingFiles,
    isFullscreen,
    setIsFullscreen,
    toggleFullscreen,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    undo,
    redo,
    stats,
  };
}
