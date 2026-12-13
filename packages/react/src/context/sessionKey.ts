/**
 * How to build the key for "who is viewing and with what permissions" (user ID, block state, site admin permission).
 * `useSessionKey` (hooks) and `KnitProvider` use the same construction. Do not build the key anywhere else.
 */
export function sessionKeyOf(
  user: { id: string; isBlocked?: boolean; capabilities?: readonly string[] } | null | undefined,
  canManageSite: boolean,
): string {
  // A role change (e.g. writer → editor) changes what the viewer can see and do, so the capabilities are part of the key
  const capabilities = user?.capabilities?.join(",") ?? "";
  return `${user?.id ?? ""}:${user?.isBlocked === true ? "blocked" : "ok"}:${canManageSite ? "admin" : "reader"}:${capabilities}`;
}
