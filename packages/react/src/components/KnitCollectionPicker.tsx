"use client";

import {
  DEFAULT_KNIT_COLLECTION,
  KNIT_COLLECTION_MAX_DEPTH,
  type KnitCollectionSummary,
  joinCollectionSegments,
  normalizeCollection,
  normalizeCollectionPrefix,
} from "@webbel/knit-core";
import { cn } from "@webbel/knit-ui-shared";
import { type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from "react";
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

export function KnitCollectionPicker({
  value,
  onChange,
  availableCollections = [],
  lockedPrefix,
  readOnly = false,
  disabled = false,
  className,
}: KnitCollectionPickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listboxId = useId();
  const inputId = useId();

  const {
    normalizedLockedPrefix,
    lockedSegments,
    segments,
    currentPath,
    scopedCollections,
    draftSegment,
    setDraftSegment,
    canAddMore,
    appendRawSegment,
    removeSegmentAt,
    selectCollection,
  } = useKnitCollectionPicker({
    value,
    onChange,
    availableCollections,
    lockedPrefix,
    readOnly,
    disabled,
  });

  const normalizedQuery = draftSegment.trim().toLowerCase();

  // Compute new path candidates from the typed text
  const createCandidatePath = useMemo(() => {
    const cleaned = normalizeCollectionPrefix(draftSegment);
    if (!cleaned) return null;
    const added = cleaned.split("/");
    if (segments.length === 0 && added.length === 1 && added[0] === DEFAULT_KNIT_COLLECTION) {
      return null;
    }
    const nextSegments = [...segments, ...added].slice(0, KNIT_COLLECTION_MAX_DEPTH);
    const nextPath = joinCollectionSegments(nextSegments);
    if (!nextPath || nextPath === DEFAULT_KNIT_COLLECTION || nextPath === currentPath) return null;
    return nextPath;
  }, [currentPath, draftSegment, segments]);

  const m = useKnitMessages();
  const options = useMemo<PickerOption[]>(() => {
    const list: PickerOption[] = [];
    const existingSet = new Set<string>();

    // Root (uncategorized / default) option: when not locked and the query is empty or matches "default" / unsetKeywords
    if (
      !normalizedLockedPrefix &&
      (!normalizedQuery ||
        DEFAULT_KNIT_COLLECTION.includes(normalizedQuery) ||
        m.collectionPicker.unsetKeywords.some((kw) => kw.toLowerCase().includes(normalizedQuery)))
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
    const currentPrefix = segments.length > 0 ? `${segments.join("/")}/` : "";
    const matched = scopedCollections
      .map((item) => ({
        path: normalizeCollection(item.collection),
        count: item.count,
      }))
      .filter((item) => {
        existingSet.add(item.path);
        if (!normalizedQuery) return true;
        // Match the full path, or the path joined to the current level
        const combinedQuery = currentPrefix
          ? `${currentPrefix}${normalizedQuery}`
          : normalizedQuery;
        return item.path.includes(normalizedQuery) || item.path.startsWith(combinedQuery);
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
    if (createCandidatePath && !existingSet.has(createCandidatePath) && canAddMore) {
      list.push({
        kind: "create",
        id: `option-create-${createCandidatePath}`,
        path: createCandidatePath,
        rawInput: draftSegment,
      });
    }

    return list;
  }, [
    canAddMore,
    createCandidatePath,
    draftSegment,
    m.collectionPicker.unsetKeywords,
    m.collectionPicker.unsetRoot,
    normalizedLockedPrefix,
    normalizedQuery,
    scopedCollections,
    segments,
  ]);

  // Close the popover on outside click
  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
        setActiveIndex(-1);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [isOpen]);

  // Clamp the highlight position when the number of candidates changes
  useEffect(() => {
    if (activeIndex >= options.length) {
      setActiveIndex(options.length > 0 ? 0 : -1);
    }
  }, [activeIndex, options.length]);

  const applyOption = (option: PickerOption) => {
    if (option.kind === "root") {
      onChange(DEFAULT_KNIT_COLLECTION);
      setDraftSegment("");
      setIsOpen(false);
      setActiveIndex(-1);
      return;
    }
    if (option.kind === "existing") {
      selectCollection(option.path);
      setDraftSegment("");
      setIsOpen(false);
      setActiveIndex(-1);
      return;
    }
    appendRawSegment(option.rawInput);
    setIsOpen(false);
    setActiveIndex(-1);
  };

  const handleClear = () => {
    if (readOnly || disabled) return;
    setDraftSegment("");
    if (normalizedLockedPrefix) {
      selectCollection(normalizedLockedPrefix);
    } else {
      onChange(DEFAULT_KNIT_COLLECTION);
    }
    inputRef.current?.focus();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setActiveIndex(options.length > 0 ? 0 : -1);
      } else if (options.length > 0) {
        setActiveIndex((prev) => (prev + 1) % options.length);
      }
      return;
    }

    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setActiveIndex(options.length > 0 ? options.length - 1 : -1);
      } else if (options.length > 0) {
        setActiveIndex((prev) => (prev <= 0 ? options.length - 1 : prev - 1));
      }
      return;
    }

    if (e.key === "Enter") {
      if (isOpen && activeIndex >= 0 && options[activeIndex]) {
        e.preventDefault();
        applyOption(options[activeIndex]);
        return;
      }
      if (draftSegment.trim()) {
        e.preventDefault();
        appendRawSegment(draftSegment);
        setIsOpen(false);
        setActiveIndex(-1);
        return;
      }
      if (isOpen) {
        e.preventDefault();
        setIsOpen(false);
        setActiveIndex(-1);
      }
      return;
    }

    if (e.key === "Tab") {
      if (draftSegment.trim()) {
        e.preventDefault();
        appendRawSegment(draftSegment);
      } else {
        setIsOpen(false);
        setActiveIndex(-1);
      }
      return;
    }

    if (e.key === "Backspace" && !draftSegment) {
      if (segments.length > lockedSegments.length) {
        e.preventDefault();
        removeSegmentAt(segments.length - 1);
      }
      return;
    }

    if (e.key === "Escape") {
      if (isOpen || draftSegment) {
        e.preventDefault();
        setDraftSegment("");
        setIsOpen(false);
        setActiveIndex(-1);
      }
    }
  };

  const hasRemovableSegments = !readOnly && !disabled && segments.length > lockedSegments.length;
  const activeOption = activeIndex >= 0 ? options[activeIndex] : undefined;

  return (
    <>
      <KnitDefaultStyles />
      <div ref={containerRef} className={cn("knit-collection-picker", className)}>
        <div className="knit-collection-picker-label-row">
          <label htmlFor={inputId} className="knit-field-label">
            {m.collectionPicker.label}
          </label>
          {readOnly ? (
            <span className="knit-badge-muted">{m.collectionPicker.lockedBadge}</span>
          ) : null}
        </div>

        <div
          className={cn(
            "knit-collection-combobox",
            isOpen && "knit-collection-combobox-open",
            readOnly && "knit-collection-readonly",
            disabled && "knit-collection-disabled",
          )}
          onMouseDown={(e) => {
            if (readOnly || disabled) return;
            const target = e.target as HTMLElement;
            if (target.closest("button") || target.closest("input")) return;
            e.preventDefault();
            inputRef.current?.focus();
          }}
        >
          <div className="knit-collection-breadcrumbs">
            {segments.length === 0 && readOnly ? (
              <span className="knit-collection-segment knit-collection-segment-default">
                {DEFAULT_KNIT_COLLECTION}
              </span>
            ) : (
              segments.map((seg, index) => {
                const isLocked = readOnly || index < lockedSegments.length;
                const segmentPathKey = segments.slice(0, index + 1).join("/");
                return (
                  <span key={segmentPathKey} className="knit-collection-segment-wrap">
                    {index > 0 ? (
                      <span className="knit-collection-slash" aria-hidden="true">
                        /
                      </span>
                    ) : null}
                    <span
                      className={cn(
                        "knit-collection-segment",
                        isLocked && "knit-collection-segment-locked",
                      )}
                    >
                      <span>{seg}</span>
                      {!isLocked && !disabled ? (
                        <button
                          type="button"
                          className="knit-chip-remove"
                          aria-label={m.collectionPicker.removeSegmentAriaLabel(seg)}
                          onClick={(e) => {
                            e.stopPropagation();
                            removeSegmentAt(index);
                          }}
                        >
                          ×
                        </button>
                      ) : null}
                    </span>
                  </span>
                );
              })
            )}

            {canAddMore ? (
              <span className="knit-collection-input-wrap">
                {segments.length > 0 ? (
                  <span className="knit-collection-slash" aria-hidden="true">
                    /
                  </span>
                ) : null}
                <input
                  id={inputId}
                  ref={inputRef}
                  type="text"
                  role="combobox"
                  aria-expanded={isOpen}
                  aria-controls={listboxId}
                  aria-autocomplete="list"
                  aria-activedescendant={
                    activeOption ? `${listboxId}-${activeOption.id}` : undefined
                  }
                  className="knit-collection-combobox-input"
                  placeholder={
                    segments.length === 0
                      ? m.collectionPicker.placeholderEmpty
                      : m.collectionPicker.placeholderSub
                  }
                  value={draftSegment}
                  disabled={disabled}
                  onFocus={() => setIsOpen(true)}
                  onClick={() => setIsOpen(true)}
                  onChange={(e) => {
                    setDraftSegment(e.target.value);
                    setIsOpen(true);
                    setActiveIndex(-1);
                  }}
                  onKeyDown={handleKeyDown}
                />
              </span>
            ) : null}
          </div>

          {!readOnly ? (
            <div className="knit-collection-combobox-actions">
              {hasRemovableSegments ? (
                <button
                  type="button"
                  className="knit-collection-icon-btn"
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
              ) : null}
              <button
                type="button"
                className={cn("knit-collection-icon-btn", isOpen && "knit-collection-chevron-open")}
                aria-label={
                  isOpen
                    ? m.collectionPicker.closeSuggestionsAriaLabel
                    : m.collectionPicker.openSuggestionsAriaLabel
                }
                aria-expanded={isOpen}
                disabled={disabled}
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  e.stopPropagation();
                  setIsOpen((prev) => {
                    const next = !prev;
                    if (next) inputRef.current?.focus();
                    return next;
                  });
                }}
              >
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path
                    d="M4 6l4 4 4-4"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            </div>
          ) : null}
        </div>

        {!readOnly && !disabled && isOpen ? (
          <div
            id={listboxId}
            // biome-ignore lint/a11y/useSemanticElements: custom candidate popover following the WAI-ARIA Combobox pattern
            role="listbox"
            tabIndex={-1}
            aria-label={m.collectionPicker.suggestionsAriaLabel}
            className="knit-collection-popover"
          >
            {options.length === 0 ? (
              <div className="knit-collection-popover-empty">{m.collectionPicker.noMatches}</div>
            ) : (
              options.map((option, index) => {
                const isHighlighted = index === activeIndex;
                const isSelected = option.kind !== "create" && currentPath === option.path;

                return (
                  <button
                    key={option.id}
                    id={`${listboxId}-${option.id}`}
                    type="button"
                    // biome-ignore lint/a11y/useSemanticElements: option element inside the WAI-ARIA Combobox listbox
                    role="option"
                    aria-selected={isSelected}
                    className={cn(
                      "knit-collection-option",
                      isSelected && "knit-collection-option-active",
                      isHighlighted && "knit-collection-option-highlighted",
                      option.kind === "create" && "knit-collection-option-create",
                    )}
                    onMouseEnter={() => setActiveIndex(index)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => applyOption(option)}
                  >
                    {option.kind === "root" ? (
                      <>
                        <span className="knit-collection-option-main">
                          <span className="knit-collection-option-label">{option.label}</span>
                          <span className="knit-collection-option-sub">{option.description}</span>
                        </span>
                        {isSelected ? (
                          <span className="knit-collection-option-check" aria-hidden="true">
                            ✓
                          </span>
                        ) : null}
                      </>
                    ) : option.kind === "existing" ? (
                      <>
                        <span className="knit-collection-option-path">{option.path}</span>
                        <span className="knit-collection-option-meta">
                          <span className="knit-suggestion-count">
                            {m.collectionPicker.itemCount(option.count)}
                          </span>
                          {isSelected ? (
                            <span className="knit-collection-option-check" aria-hidden="true">
                              ✓
                            </span>
                          ) : null}
                        </span>
                      </>
                    ) : (
                      <span className="knit-collection-option-main">
                        <span className="knit-collection-option-create-badge">
                          {m.collectionPicker.createBadge}
                        </span>
                        <span className="knit-collection-option-path">{option.path}</span>
                        <span className="knit-collection-option-sub">
                          {m.collectionPicker.createSuffix}
                        </span>
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        ) : null}
      </div>
    </>
  );
}
