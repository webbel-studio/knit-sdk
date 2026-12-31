import {
  type ButtonLabelOf,
  isHiddenLabel as isHiddenLabelShared,
  resolveButtonLabel as resolveButtonLabelShared,
  resolveCountLabel as resolveCountLabelShared,
  resolveLabel,
} from "@webbel/knit-ui-shared";
import type { ReactNode } from "react";

/** A reader-facing text that a prop can override. `null` renders nothing (hides it). */
export type KnitLabel = ReactNode;

/**
 * A reader-facing text that cannot be hidden (a button or a pill). The props that take one accept
 * any `ReactNode`, so `cond && "..."` works; an empty value (`null`, booleans, `""`) falls back to
 * the `messages` text instead of drawing an empty button.
 */
export type KnitButtonLabel = ButtonLabelOf<ReactNode>;

/** Like `KnitLabel`, for a text that includes a count. Pass a function to receive the count. */
export type KnitCountLabel = ReactNode | ((count: number) => ReactNode);

export { resolveLabel };

/**
 * Resolves a text that cannot be hidden. Anything that would draw nothing (`undefined`, `null`,
 * booleans, `""`) falls through to `fallback`, so a button never ends up empty.
 */
export function resolveButtonLabel(
  prop: ReactNode | undefined,
  fallback: KnitButtonLabel,
): KnitButtonLabel {
  return resolveButtonLabelShared<ReactNode>(prop, fallback);
}

/** Resolves a count-aware text: a function prop receives the count, anything else is used as is. */
export function resolveCountLabel(
  prop: KnitCountLabel | undefined,
  fallback: (count: number) => ReactNode,
  count: number,
): ReactNode {
  return resolveCountLabelShared<ReactNode>(prop, fallback, count);
}

/** True when a resolved label draws nothing (`null`, `undefined`, booleans, `""`), so its wrapper can be omitted. */
export function isHiddenLabel(label: ReactNode): boolean {
  return isHiddenLabelShared(label);
}
