/**
 * Framework-free label resolution. The helpers are generic over the node type of the framework
 * package (`ReactNode`, Solid's `JSX.Element`, ...), which defines its own `KnitLabel` types on top.
 */

/** The label type of a text that cannot be hidden: any node except `null`, `undefined` and booleans. */
export type ButtonLabelOf<N> = Exclude<N, null | undefined | boolean>;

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
export function resolveButtonLabel<N>(
  prop: N | undefined,
  fallback: ButtonLabelOf<N>,
): ButtonLabelOf<N> {
  const value: unknown = prop;
  return value === undefined || value === null || typeof value === "boolean" || value === ""
    ? fallback
    : (prop as ButtonLabelOf<N>);
}

/** Resolves a count-aware text: a function prop receives the count, anything else is used as is. */
export function resolveCountLabel<N>(
  prop: N | ((count: number) => N) | undefined,
  fallback: (count: number) => N,
  count: number,
): N {
  if (prop === undefined) return fallback(count);
  return typeof prop === "function" ? (prop as (count: number) => N)(count) : prop;
}

/** True when a resolved label draws nothing (`null`, `undefined`, booleans, `""`), so its wrapper can be omitted. */
export function isHiddenLabel(label: unknown): boolean {
  return label === null || label === undefined || typeof label === "boolean" || label === "";
}
