import { useState } from "react";

/**
 * An inline `[pack, siteMessages]` is a new array on every render. Returns the previous array while
 * `value` is an array with the same items, so memos keyed on it do not rerun on every render.
 * Uses the "adjust state while rendering" pattern rather than writing a ref during render.
 */
export function useStableLayers<T>(value: T): T {
  const [previous, setPrevious] = useState(value);
  if (previous !== value && !sameLayers(previous, value)) {
    setPrevious(value);
    return value;
  }
  return previous;
}

function sameLayers(a: unknown, b: unknown): boolean {
  return (
    Array.isArray(a) &&
    Array.isArray(b) &&
    a.length === b.length &&
    a.every((item, i) => item === b[i])
  );
}
