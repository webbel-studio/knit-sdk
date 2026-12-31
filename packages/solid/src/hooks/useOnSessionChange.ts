import { sessionKeyOf } from "@webbel/knit-ui-shared/internal";
import { type Accessor, createEffect, createMemo, on } from "solid-js";
import { useKnitSession } from "../context/KnitProvider";

/**
 * Key for "who is viewing and with what permissions" (an accessor: call it to read). It changes when
 * the user ID, block state or site admin permission (promotion, demotion, removal) changes.
 * State tied to the user, such as "editing", "awaiting confirmation" or "fetched list", is dropped or refetched by this key
 * (do not write ad-hoc effects on `user?.id` or `isBlocked` in each screen).
 */
export function useSessionKey(): Accessor<string> {
  const session = useKnitSession();
  return createMemo(() => sessionKeyOf(session.user, session.canManageSite));
}

/**
 * Called once when the session changes (login, logout, user switch, block, admin permission change). Not called on setup.
 * The callback runs untracked and only when the key changes, so it can read signals freely.
 */
export function useOnSessionChange(callback: () => void): void {
  const key = useSessionKey();
  createEffect(on(key, () => callback(), { defer: true }));
}
