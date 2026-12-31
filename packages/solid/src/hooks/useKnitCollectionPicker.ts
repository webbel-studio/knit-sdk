import {
  DEFAULT_KNIT_COLLECTION,
  KNIT_COLLECTION_MAX_DEPTH,
  type KnitCollectionSummary,
  joinCollectionSegments,
  normalizeCollection,
  normalizeCollectionPrefix,
  splitCollectionPath,
} from "@webbel/knit-core";
import { createMemo, createSignal } from "solid-js";
import { type MaybeAccessor, resolveAccessor } from "../utils/accessor";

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

/**
 * State of a collection path picker. Returns a getter object: read the fields inside JSX,
 * effects or memos, and do not destructure it. `options` may be an accessor.
 */
export function useKnitCollectionPicker(
  options: MaybeAccessor<UseKnitCollectionPickerOptions>,
): UseKnitCollectionPickerResult {
  const o = () => resolveAccessor(options);
  const [draftSegment, setDraftSegment] = createSignal("");

  const normalizedLockedPrefix = createMemo(() => normalizeCollectionPrefix(o().lockedPrefix));
  const lockedSegments = createMemo(() =>
    normalizedLockedPrefix() ? (normalizedLockedPrefix() as string).split("/") : [],
  );

  const segments = createMemo(() => {
    const rawSegments = splitCollectionPath(o().value);
    const locked = lockedSegments();
    if (locked.length === 0) return rawSegments;
    const hasPrefix = locked.every((seg, i) => rawSegments[i] === seg);
    if (hasPrefix) return rawSegments;
    return [...locked, ...rawSegments];
  });

  const currentPath = createMemo(() => joinCollectionSegments(segments()));

  const scopedCollections = createMemo(() => {
    const prefix = normalizedLockedPrefix();
    return (o().availableCollections ?? []).filter((item) => {
      const normalized = normalizeCollection(item.collection);
      if (prefix) {
        return matchesPrefix(normalized, prefix);
      }
      return normalized !== DEFAULT_KNIT_COLLECTION;
    });
  });

  const childSuggestions = createMemo(() => {
    const current = segments();
    const counts = new Map<string, number>();
    for (const item of scopedCollections()) {
      const itemSegs = splitCollectionPath(item.collection);
      if (itemSegs.length <= current.length) continue;
      const matchesCurrent = current.every((seg, i) => itemSegs[i] === seg);
      if (!matchesCurrent) continue;
      const nextSeg = itemSegs[current.length];
      if (!nextSeg) continue;
      counts.set(nextSeg, (counts.get(nextSeg) ?? 0) + item.count);
    }
    return [...counts.entries()]
      .map(([segment, count]) => ({ segment, count }))
      .sort((a, b) => b.count - a.count || a.segment.localeCompare(b.segment));
  });

  const commitSegments = (nextSegments: string[]) => {
    const locked = lockedSegments();
    const enforced =
      locked.length > 0 && !locked.every((seg, i) => nextSegments[i] === seg)
        ? [...locked, ...nextSegments]
        : nextSegments;
    o().onChange(joinCollectionSegments(enforced.slice(0, KNIT_COLLECTION_MAX_DEPTH)));
  };

  const appendRawSegment = (raw: string) => {
    const normalized = normalizeCollectionPrefix(raw);
    setDraftSegment("");
    if (!normalized) return;
    const added = normalized.split("/");
    const current = segments();
    if (current.length === 0 && added.length === 1 && added[0] === DEFAULT_KNIT_COLLECTION) {
      commitSegments([]);
      return;
    }
    commitSegments([...current, ...added]);
  };

  const removeSegmentAt = (index: number) => {
    if (o().readOnly || o().disabled) return;
    if (index < lockedSegments().length) return;
    const next = segments().filter((_, i) => i !== index);
    commitSegments(next);
  };

  const handleInputChange = (nextVal: string) => {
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
  };

  const selectCollection = (collection: string) => {
    commitSegments(splitCollectionPath(collection));
  };

  return {
    get normalizedLockedPrefix() {
      return normalizedLockedPrefix();
    },
    get lockedSegments() {
      return lockedSegments();
    },
    get segments() {
      return segments();
    },
    get currentPath() {
      return currentPath();
    },
    get scopedCollections() {
      return scopedCollections();
    },
    get childSuggestions() {
      return childSuggestions();
    },
    get draftSegment() {
      return draftSegment();
    },
    setDraftSegment: (value) => setDraftSegment(() => value),
    get canAddMore() {
      return !o().readOnly && !o().disabled && segments().length < KNIT_COLLECTION_MAX_DEPTH;
    },
    commitSegments,
    appendRawSegment,
    removeSegmentAt,
    handleInputChange,
    selectCollection,
  };
}
