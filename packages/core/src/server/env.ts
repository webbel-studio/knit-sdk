/**
 * Extra env var names a framework wrapper can ask the handler / server client to check after the
 * `KNIT_*` ones (for example `NEXT_PUBLIC_KNIT_API_URL` in Next.js). Explicit config always wins,
 * then `KNIT_*`, then these in order.
 */
export interface KnitEnvFallbacks {
  apiUrl?: readonly string[];
  publishableKey?: readonly string[];
}

/** Returns the first non-empty `process.env` value among `names`, or undefined. */
export function readEnvChain(names: readonly string[]): string | undefined {
  if (typeof process === "undefined" || !process.env) return undefined;
  for (const name of names) {
    const value = process.env[name];
    if (value && value.length > 0) return value;
  }
  return undefined;
}
