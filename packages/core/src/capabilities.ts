import type { KnitCapability, KnitSessionUser } from "./types";

const EDITOR_CAPABILITIES: KnitCapability[] = [
  "content",
  "content-others",
  "moderate",
  "audience",
  "space-settings",
];

/**
 * The capabilities of a session user. Uses `user.capabilities` when the server sends it.
 * A server that predates roles sends only `role` and `canManageSite`, so derive an equivalent set from them
 * (the owner has everything, an admin has what an editor has, anyone else has nothing).
 */
export function knitCapabilitiesOf(
  user: Pick<KnitSessionUser, "role" | "canManageSite" | "capabilities"> | null | undefined,
): KnitCapability[] {
  if (!user) return [];
  if (Array.isArray(user.capabilities)) return user.capabilities;
  if (user.role === "owner") return [...EDITOR_CAPABILITIES, "schema", "site-security"];
  return user.canManageSite ? [...EDITOR_CAPABILITIES] : [];
}
