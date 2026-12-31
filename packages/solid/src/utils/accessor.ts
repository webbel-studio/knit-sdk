import type { Accessor } from "solid-js";

/** A value, or an accessor that returns it (so it can change over time, like React props on re-render). */
export type MaybeAccessor<T> = T | Accessor<T>;

/** Reads a `MaybeAccessor`. Call it inside a tracking scope (effect, memo, JSX) to stay reactive. */
export function resolveAccessor<T>(value: MaybeAccessor<T>): T {
  return typeof value === "function" ? (value as Accessor<T>)() : value;
}

/**
 * Builds an object with the same keys as `template` whose properties read through `source()`,
 * so `view.field` is tracked like a signal read. Keys are taken from `template` once; the shape of
 * `source()` must not gain or lose keys. Do not destructure the result (that reads it once).
 */
export function readThrough<T extends object>(source: Accessor<T>, template: T): T {
  const view = {} as T;
  for (const key of Object.keys(template) as (keyof T)[]) {
    Object.defineProperty(view, key, {
      enumerable: true,
      get: () => source()[key],
    });
  }
  return view;
}
