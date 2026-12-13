"use client";

import { useRef } from "react";

/**
 * Synchronous guard that lets only one run go at a time.
 * If "running" lived only in state, calls made before a re-render (e.g. rapid clicks in headless use)
 * would see a stale closure value and both go through. `enter()` rewrites a ref synchronously, so exactly one call gets true.
 * The "running" indicator shown on screen is still kept in state.
 */
export function useExclusiveRun(): { enter: () => boolean; leave: () => void } {
  const runningRef = useRef(false);
  const guardRef = useRef({
    enter: () => {
      if (runningRef.current) return false;
      runningRef.current = true;
      return true;
    },
    leave: () => {
      runningRef.current = false;
    },
  });
  return guardRef.current;
}
