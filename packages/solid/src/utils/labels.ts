import {
  type ButtonLabelOf,
  isHiddenLabel as isHiddenLabelShared,
  resolveButtonLabel as resolveButtonLabelShared,
  resolveCountLabel as resolveCountLabelShared,
  resolveLabel,
} from "@webbel/knit-ui-shared";
import type { JSX } from "solid-js";

/** A reader-facing text that a prop can override. `null` renders nothing (hides it). */
export type KnitLabel = JSX.Element;

/**
 * A reader-facing text that cannot be hidden (a button or a pill). The props that take one accept
 * any `JSX.Element`, so `cond && "..."` works; an empty value (`null`, booleans, `""`) falls back
 * to the `messages` text instead of drawing an empty button.
 */
export type KnitButtonLabel = ButtonLabelOf<JSX.Element>;

/** Like `KnitLabel`, for a text that includes a count. Pass a function to receive the count. */
export type KnitCountLabel = JSX.Element | ((count: number) => JSX.Element);

export { resolveLabel };

/**
 * Resolves a text that cannot be hidden. Anything that would draw nothing (`undefined`, `null`,
 * booleans, `""`) falls through to `fallback`, so a button never ends up empty.
 */
export function resolveButtonLabel(
  prop: JSX.Element | undefined,
  fallback: KnitButtonLabel,
): KnitButtonLabel {
  return resolveButtonLabelShared<JSX.Element>(prop, fallback);
}

/** Resolves a count-aware text: a function prop receives the count, anything else is used as is. */
export function resolveCountLabel(
  prop: KnitCountLabel | undefined,
  fallback: (count: number) => JSX.Element,
  count: number,
): JSX.Element {
  return resolveCountLabelShared<JSX.Element>(prop, fallback, count);
}

/** True when a resolved label draws nothing (`null`, `undefined`, booleans, `""`), so its wrapper can be omitted. */
export function isHiddenLabel(label: JSX.Element): boolean {
  return isHiddenLabelShared(label);
}
