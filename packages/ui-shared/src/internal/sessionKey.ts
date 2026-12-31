/**
 * How to build the key for "who is viewing and with what permissions" (user ID, block state, site admin permission).
 * `useSessionKey` (hooks) and `KnitProvider` use the same construction. Do not build the key anywhere else.
 */
export function sessionKeyOf(
  user:
    | { id: string; isBlocked?: boolean; isAudience?: boolean; capabilities?: readonly string[] }
    | null
    | undefined,
  canManageSite: boolean,
): string {
  // A role change (e.g. writer → editor) changes what the viewer can see and do, so the capabilities are part of the key
  const capabilities = user?.capabilities?.join(",") ?? "";
  // Becoming (or ceasing to be) a member changes which spaces the viewer can read and write
  return `${user?.id ?? ""}:${user?.isBlocked === true ? "blocked" : "ok"}:${user?.isAudience === true ? "audience" : "plain"}:${canManageSite ? "admin" : "reader"}:${capabilities}`;
}
