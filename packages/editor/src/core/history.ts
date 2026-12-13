import type { TextSelection } from "./commands";

export interface EditorHistoryEntry {
  value: string;
  selection: TextSelection;
}

export interface EditorHistoryState {
  past: EditorHistoryEntry[];
  present: EditorHistoryEntry;
  future: EditorHistoryEntry[];
}

export function createHistoryState(initialValue: string): EditorHistoryState {
  return {
    past: [],
    present: { value: initialValue, selection: { start: 0, end: 0 } },
    future: [],
  };
}

export function pushHistoryEntry(
  state: EditorHistoryState,
  entry: EditorHistoryEntry,
  maxEntries = 100,
): EditorHistoryState {
  if (state.present.value === entry.value) {
    return { ...state, present: entry };
  }
  const nextPast = [...state.past, state.present];
  if (nextPast.length > maxEntries) {
    nextPast.shift();
  }
  return {
    past: nextPast,
    present: entry,
    future: [],
  };
}

export function undoHistory(state: EditorHistoryState): EditorHistoryState {
  if (state.past.length === 0) return state;
  const previous = state.past[state.past.length - 1];
  if (!previous) return state;
  return {
    past: state.past.slice(0, -1),
    present: previous,
    future: [state.present, ...state.future],
  };
}

export function redoHistory(state: EditorHistoryState): EditorHistoryState {
  if (state.future.length === 0) return state;
  const next = state.future[0];
  if (!next) return state;
  return {
    past: [...state.past, state.present],
    present: next,
    future: state.future.slice(1),
  };
}
