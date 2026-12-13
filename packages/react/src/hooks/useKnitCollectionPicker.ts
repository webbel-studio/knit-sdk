"use client";

import {
  DEFAULT_KNIT_COLLECTION,
  KNIT_COLLECTION_MAX_DEPTH,
  type KnitCollectionSummary,
  joinCollectionSegments,
  normalizeCollection,
  normalizeCollectionPrefix,
  splitCollectionPath,
} from "@webbel/knit-core";
import { useCallback, useMemo, useState } from "react";

function matchesPrefix(collection: string, prefix: string | null): boolean {
  if (!prefix) return true;
  return collection === prefix || collection.startsWith(`${prefix}/`);
}

export interface UseKnitCollectionPickerOptions {
  value: string;
  onChange: (nextCollection: string) => void;
  availableCollections?: KnitCollectionSummary[];
  lockedPrefix?: string;
  readOnly?: boolean;
  disabled?: boolean;
}

export interface UseKnitCollectionPickerResult {
  normalizedLockedPrefix: string | null;
  lockedSegments: string[];
  segments: string[];
  currentPath: string;
  scopedCollections: KnitCollectionSummary[];
  childSuggestions: Array<{ segment: string; count: number }>;
  draftSegment: string;
  setDraftSegment: (value: string) => void;
  canAddMore: boolean;
  commitSegments: (nextSegments: string[]) => void;
  appendRawSegment: (raw: string) => void;
  removeSegmentAt: (index: number) => void;
  handleInputChange: (nextVal: string) => void;
  selectCollection: (collection: string) => void;
}

export function useKnitCollectionPicker({
  value,
  onChange,
  availableCollections = [],
  lockedPrefix,
  readOnly = false,
  disabled = false,
}: UseKnitCollectionPickerOptions): UseKnitCollectionPickerResult {
  const [draftSegment, setDraftSegment] = useState("");

  const normalizedLockedPrefix = useMemo(
    () => normalizeCollectionPrefix(lockedPrefix),
    [lockedPrefix],
  );
  const lockedSegments = useMemo(
    () => (normalizedLockedPrefix ? normalizedLockedPrefix.split("/") : []),
    [normalizedLockedPrefix],
  );

  const segments = useMemo(() => {
    const rawSegments = splitCollectionPath(value);
    if (lockedSegments.length === 0) return rawSegments;
    const hasPrefix = lockedSegments.every((seg, i) => rawSegments[i] === seg);
    if (hasPrefix) return rawSegments;
    return [...lockedSegments, ...rawSegments];
  }, [value, lockedSegments]);

  const currentPath = useMemo(() => joinCollectionSegments(segments), [segments]);

  const scopedCollections = useMemo(() => {
    return availableCollections.filter((item) => {
      const normalized = normalizeCollection(item.collection);
      if (normalizedLockedPrefix) {
        return matchesPrefix(normalized, normalizedLockedPrefix);
      }
      return normalized !== DEFAULT_KNIT_COLLECTION;
    });
  }, [availableCollections, normalizedLockedPrefix]);

  const childSuggestions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of scopedCollections) {
      const itemSegs = splitCollectionPath(item.collection);
      if (itemSegs.length <= segments.length) continue;
      const matchesCurrent = segments.every((seg, i) => itemSegs[i] === seg);
      if (!matchesCurrent) continue;
      const nextSeg = itemSegs[segments.length];
      if (!nextSeg) continue;
      counts.set(nextSeg, (counts.get(nextSeg) ?? 0) + item.count);
    }
    return [...counts.entries()]
      .map(([segment, count]) => ({ segment, count }))
      .sort((a, b) => b.count - a.count || a.segment.localeCompare(b.segment));
  }, [scopedCollections, segments]);

  const commitSegments = useCallback(
    (nextSegments: string[]) => {
      const enforced =
        lockedSegments.length > 0 && !lockedSegments.every((seg, i) => nextSegments[i] === seg)
          ? [...lockedSegments, ...nextSegments]
          : nextSegments;
      onChange(joinCollectionSegments(enforced.slice(0, KNIT_COLLECTION_MAX_DEPTH)));
    },
    [lockedSegments, onChange],
  );

  const appendRawSegment = useCallback(
    (raw: string) => {
      const normalized = normalizeCollectionPrefix(raw);
      setDraftSegment("");
      if (!normalized) return;
      const added = normalized.split("/");
      if (segments.length === 0 && added.length === 1 && added[0] === DEFAULT_KNIT_COLLECTION) {
        commitSegments([]);
        return;
      }
      commitSegments([...segments, ...added]);
    },
    [commitSegments, segments],
  );

  const removeSegmentAt = useCallback(
    (index: number) => {
      if (readOnly || disabled) return;
      if (index < lockedSegments.length) return;
      const next = segments.filter((_, i) => i !== index);
      commitSegments(next);
    },
    [commitSegments, disabled, lockedSegments.length, readOnly, segments],
  );

  const handleInputChange = useCallback(
    (nextVal: string) => {
      if (nextVal.includes("/") || nextVal.includes("\\")) {
        const parts = nextVal.split(/[/\\]/);
        const trailing = parts.pop() ?? "";
        const toCommit = parts.join("/");
        if (toCommit.trim()) {
          appendRawSegment(toCommit);
        }
        setDraftSegment(trailing);
        return;
      }
      setDraftSegment(nextVal);
    },
    [appendRawSegment],
  );

  const selectCollection = useCallback(
    (collection: string) => {
      commitSegments(splitCollectionPath(collection));
    },
    [commitSegments],
  );

  const canAddMore = !readOnly && !disabled && segments.length < KNIT_COLLECTION_MAX_DEPTH;

  return {
    normalizedLockedPrefix,
    lockedSegments,
    segments,
    currentPath,
    scopedCollections,
    childSuggestions,
    draftSegment,
    setDraftSegment,
    canAddMore,
    commitSegments,
    appendRawSegment,
    removeSegmentAt,
    handleInputChange,
    selectCollection,
  };
}
