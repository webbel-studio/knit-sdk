import {
  DEFAULT_KNIT_COLLECTION,
  KNIT_COLLECTION_MAX_DEPTH,
  type KnitCollectionSummary,
  joinCollectionSegments,
  normalizeCollection,
  normalizeCollectionPrefix,
} from "@webbel/knit-core";
import { cn } from "@webbel/knit-ui-shared";
import {
  For,
  Match,
  Show,
  Switch,
  createEffect,
  createMemo,
  createSignal,
  createUniqueId,
  onCleanup,
} from "solid-js";
import { useKnitMessages } from "../context/KnitProvider";
import { useKnitCollectionPicker } from "../hooks/useKnitCollectionPicker";
import { KnitDefaultStyles } from "./KnitDefaultStyles";

export interface KnitCollectionPickerProps {
  /** Current collection path (e.g. "default", "news/release") */
  value: string;
  onChange: (nextCollection: string) => void;
  /** Existing collection candidates fetched from /v1/collections */
  availableCollections?: KnitCollectionSummary[];
  /** Prefix when the parent hierarchy is locked (e.g. "news") */
  lockedPrefix?: string;
  /** Show the fixed collection only (read-only) */
  readOnly?: boolean;
  disabled?: boolean;
  class?: string;
  /** Also accepted for copy-paste parity with React; merged into `class` */
  className?: string;
}

type PickerOption =
  | {
      kind: "root";
      id: string;
      path: string;
      label: string;
      description: string;
    }
  | {
      kind: "existing";
      id: string;
      path: string;
      count: number;
    }
  | {
      kind: "create";
      id: string;
      path: string;
      rawInput: string;
    };

export function KnitCollectionPicker(props: KnitCollectionPickerProps) {
  const [isOpen, setIsOpen] = createSignal(false);
  const [activeIndex, setActiveIndex] = createSignal(-1);
  let containerRef: HTMLDivElement | undefined;
  let inputRef: HTMLInputElement | undefined;
  const listboxId = createUniqueId();
  const inputId = createUniqueId();

  const picker = useKnitCollectionPicker(() => ({
    value: props.value,
    onChange: props.onChange,
    availableCollections: props.availableCollections ?? [],
    lockedPrefix: props.lockedPrefix,
    readOnly: props.readOnly ?? false,
    disabled: props.disabled ?? false,
  }));

  const normalizedQuery = createMemo(() => picker.draftSegment.trim().toLowerCase());

  // Compute new path candidates from the typed text
  const createCandidatePath = createMemo(() => {
    const cleaned = normalizeCollectionPrefix(picker.draftSegment);
    if (!cleaned) return null;
    const added = cleaned.split("/");
    if (
      picker.segments.length === 0 &&
      added.length === 1 &&
      added[0] === DEFAULT_KNIT_COLLECTION
    ) {
      return null;
    }
    const nextSegments = [...picker.segments, ...added].slice(0, KNIT_COLLECTION_MAX_DEPTH);
    const nextPath = joinCollectionSegments(nextSegments);
    if (!nextPath || nextPath === DEFAULT_KNIT_COLLECTION || nextPath === picker.currentPath) {
      return null;
    }
    return nextPath;
  });

  const m = useKnitMessages();
  const options = createMemo<PickerOption[]>(() => {
    const list: PickerOption[] = [];
    const existingSet = new Set<string>();
    const query = normalizedQuery();

    // Root (uncategorized / default) option: when not locked and the query is empty or matches "default" / unsetKeywords
    if (
      !picker.normalizedLockedPrefix &&
      (!query ||
        DEFAULT_KNIT_COLLECTION.includes(query) ||
        m.collectionPicker.unsetKeywords.some((kw) => kw.toLowerCase().includes(query)))
    ) {
      list.push({
        kind: "root",
        id: "option-root",
        path: DEFAULT_KNIT_COLLECTION,
        label: m.collectionPicker.unsetRoot,
        description: DEFAULT_KNIT_COLLECTION,
      });
    }

    // Filter existing collections (paths under the current parent first)
    const currentPrefix = picker.segments.length > 0 ? `${picker.segments.join("/")}/` : "";
    const matched = picker.scopedCollections
      .map((item) => ({
        path: normalizeCollection(item.collection),
        count: item.count,
      }))
      .filter((item) => {
        existingSet.add(item.path);
        if (!query) return true;
        // Match the full path, or the path joined to the current level
        const combinedQuery = currentPrefix ? `${currentPrefix}${query}` : query;
        return item.path.includes(query) || item.path.startsWith(combinedQuery);
      })
      .sort((a, b) => {
        if (currentPrefix) {
          const aChild = a.path.startsWith(currentPrefix) ? 0 : 1;
          const bChild = b.path.startsWith(currentPrefix) ? 0 : 1;
          if (aChild !== bChild) return aChild - bChild;
        }
        return b.count - a.count || a.path.localeCompare(b.path);
      });

    for (const item of matched) {
      list.push({
        kind: "existing",
        id: `option-${item.path}`,
        path: item.path,
        count: item.count,
      });
    }

    // If the typed path does not exactly match an existing one, show a create option
    const candidate = createCandidatePath();
    if (candidate && !existingSet.has(candidate) && picker.canAddMore) {
      list.push({
        kind: "create",
        id: `option-create-${candidate}`,
        path: candidate,
        rawInput: picker.draftSegment,
      });
    }

    return list;
  });

  // Close the popover on outside click
  createEffect(() => {
    if (!isOpen()) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (!containerRef?.contains(event.target as Node)) {
        setIsOpen(false);
        setActiveIndex(-1);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    onCleanup(() => document.removeEventListener("mousedown", handlePointerDown));
  });

  // Clamp the highlight position when the number of candidates changes
  createEffect(() => {
    if (activeIndex() >= options().length) {
      setActiveIndex(options().length > 0 ? 0 : -1);
    }
  });

  const applyOption = (option: PickerOption) => {
    if (option.kind === "root") {
      props.onChange(DEFAULT_KNIT_COLLECTION);
      picker.setDraftSegment("");
      setIsOpen(false);
      setActiveIndex(-1);
      return;
    }
    if (option.kind === "existing") {
      picker.selectCollection(option.path);
      picker.setDraftSegment("");
      setIsOpen(false);
      setActiveIndex(-1);
      return;
    }
    picker.appendRawSegment(option.rawInput);
    setIsOpen(false);
    setActiveIndex(-1);
  };

  const handleClear = () => {
    if (props.readOnly || props.disabled) return;
    picker.setDraftSegment("");
    if (picker.normalizedLockedPrefix) {
      picker.selectCollection(picker.normalizedLockedPrefix);
    } else {
      props.onChange(DEFAULT_KNIT_COLLECTION);
    }
    inputRef?.focus();
  };

  const handleKeyDown = (e: KeyboardEvent & { currentTarget: HTMLInputElement }) => {
    if (e.isComposing) return;
    const list = options();

    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!isOpen()) {
        setIsOpen(true);
        setActiveIndex(list.length > 0 ? 0 : -1);
      } else if (list.length > 0) {
        setActiveIndex((prev) => (prev + 1) % list.length);
      }
      return;
    }

    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!isOpen()) {
        setIsOpen(true);
        setActiveIndex(list.length > 0 ? list.length - 1 : -1);
      } else if (list.length > 0) {
        setActiveIndex((prev) => (prev <= 0 ? list.length - 1 : prev - 1));
      }
      return;
    }

    if (e.key === "Enter") {
      const active = activeIndex() >= 0 ? list[activeIndex()] : undefined;
      if (isOpen() && active) {
        e.preventDefault();
        applyOption(active);
        return;
      }
      if (picker.draftSegment.trim()) {
        e.preventDefault();
        picker.appendRawSegment(picker.draftSegment);
        setIsOpen(false);
        setActiveIndex(-1);
        return;
      }
      if (isOpen()) {
        e.preventDefault();
        setIsOpen(false);
        setActiveIndex(-1);
      }
      return;
    }

    if (e.key === "Tab") {
      if (picker.draftSegment.trim()) {
        e.preventDefault();
        picker.appendRawSegment(picker.draftSegment);
      } else {
        setIsOpen(false);
        setActiveIndex(-1);
      }
      return;
    }

    if (e.key === "Backspace" && !picker.draftSegment) {
      if (picker.segments.length > picker.lockedSegments.length) {
        e.preventDefault();
        picker.removeSegmentAt(picker.segments.length - 1);
      }
      return;
    }

    if (e.key === "Escape") {
      if (isOpen() || picker.draftSegment) {
        e.preventDefault();
        picker.setDraftSegment("");
        setIsOpen(false);
        setActiveIndex(-1);
      }
    }
  };

  const hasRemovableSegments = () =>
    !props.readOnly && !props.disabled && picker.segments.length > picker.lockedSegments.length;
  const activeOption = () => (activeIndex() >= 0 ? options()[activeIndex()] : undefined);

  return (
    <>
      <KnitDefaultStyles />
      <div
        ref={(el) => {
          containerRef = el;
        }}
        class={cn("knit-collection-picker", props.class, props.className)}
      >
        <div class="knit-collection-picker-label-row">
          <label for={inputId} class="knit-field-label">
            {m.collectionPicker.label}
          </label>
          <Show when={props.readOnly}>
            <span class="knit-badge-muted">{m.collectionPicker.lockedBadge}</span>
          </Show>
        </div>

        <div
          class={cn(
            "knit-collection-combobox",
            isOpen() && "knit-collection-combobox-open",
            props.readOnly && "knit-collection-readonly",
            props.disabled && "knit-collection-disabled",
          )}
          onMouseDown={(e) => {
            if (props.readOnly || props.disabled) return;
            const target = e.target as HTMLElement;
            if (target.closest("button") || target.closest("input")) return;
            e.preventDefault();
            inputRef?.focus();
          }}
        >
          <div class="knit-collection-breadcrumbs">
            <Show
              when={!(picker.segments.length === 0 && props.readOnly)}
              fallback={
                <span class="knit-collection-segment knit-collection-segment-default">
                  {DEFAULT_KNIT_COLLECTION}
                </span>
              }
            >
              <For each={picker.segments}>
                {(seg, index) => {
                  const isLocked = () =>
                    Boolean(props.readOnly) || index() < picker.lockedSegments.length;
                  return (
                    <span class="knit-collection-segment-wrap">
                      <Show when={index() > 0}>
                        <span class="knit-collection-slash" aria-hidden="true">
                          /
                        </span>
                      </Show>
                      <span
                        class={cn(
                          "knit-collection-segment",
                          isLocked() && "knit-collection-segment-locked",
                        )}
                      >
                        <span>{seg}</span>
                        <Show when={!isLocked() && !props.disabled}>
                          <button
                            type="button"
                            class="knit-chip-remove"
                            aria-label={m.collectionPicker.removeSegmentAriaLabel(seg)}
                            onClick={(e) => {
                              e.stopPropagation();
                              picker.removeSegmentAt(index());
                            }}
                          >
                            ×
                          </button>
                        </Show>
                      </span>
                    </span>
                  );
                }}
              </For>
            </Show>

            <Show when={picker.canAddMore}>
              <span class="knit-collection-input-wrap">
                <Show when={picker.segments.length > 0}>
                  <span class="knit-collection-slash" aria-hidden="true">
                    /
                  </span>
                </Show>
                <input
                  id={inputId}
                  ref={(el) => {
                    inputRef = el;
                  }}
                  type="text"
                  role="combobox"
                  aria-expanded={isOpen()}
                  aria-controls={listboxId}
                  aria-autocomplete="list"
                  aria-activedescendant={
                    activeOption() ? `${listboxId}-${activeOption()?.id}` : undefined
                  }
                  class="knit-collection-combobox-input"
                  placeholder={
                    picker.segments.length === 0
                      ? m.collectionPicker.placeholderEmpty
                      : m.collectionPicker.placeholderSub
                  }
                  value={picker.draftSegment}
                  disabled={props.disabled}
                  onFocus={() => setIsOpen(true)}
                  onClick={() => setIsOpen(true)}
                  onInput={(e) => {
                    picker.setDraftSegment(e.currentTarget.value);
                    setIsOpen(true);
                    setActiveIndex(-1);
                  }}
                  onKeyDown={handleKeyDown}
                />
              </span>
            </Show>
          </div>

          <Show when={!props.readOnly}>
            <div class="knit-collection-combobox-actions">
              <Show when={hasRemovableSegments()}>
                <button
                  type="button"
                  class="knit-collection-icon-btn"
                  aria-label={m.collectionPicker.clearAriaLabel}
                  title={m.collectionPicker.clearTitle}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleClear();
                  }}
                >
                  ×
                </button>
              </Show>
              <button
                type="button"
                class={cn("knit-collection-icon-btn", isOpen() && "knit-collection-chevron-open")}
                aria-label={
                  isOpen()
                    ? m.collectionPicker.closeSuggestionsAriaLabel
                    : m.collectionPicker.openSuggestionsAriaLabel
                }
                aria-expanded={isOpen()}
                disabled={props.disabled}
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  e.stopPropagation();
                  setIsOpen((prev) => {
                    const next = !prev;
                    if (next) inputRef?.focus();
                    return next;
                  });
                }}
              >
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path
                    d="M4 6l4 4 4-4"
                    stroke="currentColor"
                    stroke-width="1.5"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  />
                </svg>
              </button>
            </div>
          </Show>
        </div>

        <Show when={!props.readOnly && !props.disabled && isOpen()}>
          <div
            id={listboxId}
            // biome-ignore lint/a11y/useSemanticElements: custom candidate popover following the WAI-ARIA Combobox pattern
            role="listbox"
            tabIndex={-1}
            aria-label={m.collectionPicker.suggestionsAriaLabel}
            class="knit-collection-popover"
          >
            <Show
              when={options().length > 0}
              fallback={
                <div class="knit-collection-popover-empty">{m.collectionPicker.noMatches}</div>
              }
            >
              <For each={options()}>
                {(option, index) => {
                  const isHighlighted = () => index() === activeIndex();
                  const isSelected = () =>
                    option.kind !== "create" && picker.currentPath === option.path;
                  return (
                    <button
                      id={`${listboxId}-${option.id}`}
                      type="button"
                      // biome-ignore lint/a11y/useSemanticElements: option element inside the WAI-ARIA Combobox listbox
                      role="option"
                      aria-selected={isSelected()}
                      class={cn(
                        "knit-collection-option",
                        isSelected() && "knit-collection-option-active",
                        isHighlighted() && "knit-collection-option-highlighted",
                        option.kind === "create" && "knit-collection-option-create",
                      )}
                      onMouseEnter={() => setActiveIndex(index())}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyOption(option)}
                    >
                      <Switch>
                        <Match when={option.kind === "root" ? option : undefined}>
                          {(root) => (
                            <>
                              <span class="knit-collection-option-main">
                                <span class="knit-collection-option-label">{root().label}</span>
                                <span class="knit-collection-option-sub">{root().description}</span>
                              </span>
                              <Show when={isSelected()}>
                                <span class="knit-collection-option-check" aria-hidden="true">
                                  ✓
                                </span>
                              </Show>
                            </>
                          )}
                        </Match>
                        <Match when={option.kind === "existing" ? option : undefined}>
                          {(existing) => (
                            <>
                              <span class="knit-collection-option-path">{existing().path}</span>
                              <span class="knit-collection-option-meta">
                                <span class="knit-suggestion-count">
                                  {m.collectionPicker.itemCount(existing().count)}
                                </span>
                                <Show when={isSelected()}>
                                  <span class="knit-collection-option-check" aria-hidden="true">
                                    ✓
                                  </span>
                                </Show>
                              </span>
                            </>
                          )}
                        </Match>
                        <Match when={option.kind === "create" ? option : undefined}>
                          {(create) => (
                            <span class="knit-collection-option-main">
                              <span class="knit-collection-option-create-badge">
                                {m.collectionPicker.createBadge}
                              </span>
                              <span class="knit-collection-option-path">{create().path}</span>
                              <span class="knit-collection-option-sub">
                                {m.collectionPicker.createSuffix}
                              </span>
                            </span>
                          )}
                        </Match>
                      </Switch>
                    </button>
                  );
                }}
              </For>
            </Show>
          </div>
        </Show>
      </div>
    </>
  );
}
