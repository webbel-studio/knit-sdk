/**
 * Synchronous guard that lets only one run go at a time.
 * If "running" lived only in a signal that the screen reads, calls made in the same tick
 * (e.g. rapid clicks in headless use) could both see the old value and both go through.
 * `enter()` flips a plain variable synchronously, so exactly one call gets true.
 * The "running" indicator shown on screen is still kept in a signal.
 */
export function useExclusiveRun(): { enter: () => boolean; leave: () => void } {
  let running = false;
  return {
    enter: () => {
      if (running) return false;
      running = true;
      return true;
    },
    leave: () => {
      running = false;
    },
  };
}
