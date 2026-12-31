"use client";

import { sessionKeyOf } from "@webbel/knit-ui-shared/internal";
import { useEffect, useRef } from "react";
import { useKnitSession } from "../context/KnitProvider";

/**
 * Key for "who is viewing and with what permissions". It changes when the user ID, block state or site admin permission (promotion, demotion, removal) changes.
 * State tied to the user, such as "editing", "awaiting confirmation" or "fetched list", is dropped or refetched by this key
 * (do not write ad-hoc effects on `user?.id` or `isBlocked` in each screen).
 */
export function useSessionKey(): string {
  const { user, canManageSite } = useKnitSession();
  return sessionKeyOf(user, canManageSite);
}

/**
 * Called once when the session changes (login, logout, user switch, block, admin permission change). Not called on the first render.
 * The latest callback is used and it is called only when the key changes (changing the callback does not rerun it).
 */
export function useOnSessionChange(callback: () => void): void {
  const key = useSessionKey();
  const callbackRef = useRef(callback);
  callbackRef.current = callback;
  const previousKeyRef = useRef(key);
  useEffect(() => {
    if (previousKeyRef.current === key) return;
    previousKeyRef.current = key;
    callbackRef.current();
  }, [key]);
}
