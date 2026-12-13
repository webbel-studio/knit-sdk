import type { ReactNode } from "react";

/** A reader-facing text that a prop can override. `null` renders nothing (hides it). */
export type KnitLabel = ReactNode;

/**
 * A reader-facing text that cannot be hidden (a button or a pill). The props that take one accept
 * any `ReactNode`, so `cond && "..."` works; an empty value (`null`, booleans, `""`) falls back to
 * the `messages` text instead of drawing an empty button.
 */
export type KnitButtonLabel = Exclude<ReactNode, null | undefined | boolean>;

/** Like `KnitLabel`, for a text that includes a count. Pass a function to receive the count. */
export type KnitCountLabel = ReactNode | ((count: number) => ReactNode);

/**
 * Resolves a text with the priority "prop → messages → default".
 * `undefined` falls through to `fallback`; `null` is kept so the caller can hide the element.
 */
export function resolveLabel<T>(prop: T | undefined, fallback: T): T {
  return prop === undefined ? fallback : prop;
}

/**
 * Resolves a text that cannot be hidden. Anything that would draw nothing (`undefined`, `null`,
 * booleans, `""`) falls through to `fallback`, so a button never ends up empty.
 */
export function resolveButtonLabel(
  prop: ReactNode | undefined,
  fallback: KnitButtonLabel,
): KnitButtonLabel {
  return prop === undefined || prop === null || typeof prop === "boolean" || prop === ""
    ? fallback
    : (prop as KnitButtonLabel);
}

/** Resolves a count-aware text: a function prop receives the count, anything else is used as is. */
export function resolveCountLabel(
  prop: KnitCountLabel | undefined,
  fallback: (count: number) => ReactNode,
  count: number,
): ReactNode {
  if (prop === undefined) return fallback(count);
  return typeof prop === "function" ? prop(count) : prop;
}

/** True when a resolved label draws nothing (`null`, `undefined`, booleans, `""`), so its wrapper can be omitted. */
export function isHiddenLabel(label: ReactNode): boolean {
  return label === null || label === undefined || typeof label === "boolean" || label === "";
}
