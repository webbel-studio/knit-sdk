"use client";

import type {
  KnitNotificationChannel,
  KnitNotificationKind,
  KnitNotificationPreferencesResponse,
  KnitUpdateNotificationPreferenceInput,
} from "@webbel/knit-core";
import { useCallback, useEffect, useRef, useState } from "react";
import { useKnitClient, useKnitMessages, useKnitSession } from "../context/KnitProvider";
import { resolveKnitErrorMessage } from "../utils/errors";
import { useSessionKey } from "./useOnSessionChange";

export interface UseKnitNotificationPreferencesResult {
  preferences: KnitNotificationPreferencesResponse | null;
  isLoading: boolean;
  error: string | null;
  /** Change a setting for a kind and channel. `scope` is this site only or all sites. null removes the override */
  setPreference: (
    kind: KnitNotificationKind,
    channel: KnitNotificationChannel,
    enabled: boolean | null,
    scope: "site" | "global",
  ) => Promise<void>;
  /** Mute this site's notifications per channel (both channels are switched together) */
  setSiteMuted: (muted: boolean) => Promise<void>;
  /** Remove every override for this site and return to the all-sites settings (mute is unchanged) */
  clearSiteOverrides: () => Promise<void>;
}

export function useKnitNotificationPreferences(): UseKnitNotificationPreferencesResult {
  const client = useKnitClient();
  const messages = useKnitMessages();
  const { isAuthenticated } = useKnitSession();
  // Refetch on admin permission changes as well as user changes (settings for admin-only kinds are returned to admins only)
  const sessionKey = useSessionKey();
  const userId = isAuthenticated ? sessionKey : null;
  const [preferences, setPreferences] = useState<KnitNotificationPreferencesResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Marker for discarding results of requests made before the user switched */
  const ownerRef = useRef<string | null>(userId);
  /** Queue that sends successive changes in order (so out-of-order responses do not revert the screen to old values) */
  const queue = useRef<Promise<void>>(Promise.resolve());
  // Do not refetch when messages change (a new object every render is fine)
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  useEffect(() => {
    if (ownerRef.current !== userId) {
      ownerRef.current = userId;
      setPreferences(null);
    }
    setError(null);
    if (!userId) {
      setIsLoading(false);
      return;
    }
    let cancelled = false;
    setIsLoading(true);
    client
      .getNotificationPreferences()
      .then((res) => {
        if (!cancelled) setPreferences(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            resolveKnitErrorMessage(err, messagesRef.current, {
              fallback: messagesRef.current.errors.notificationsLoadFailed,
            }),
          );
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [client, userId]);

  const update = useCallback(
    (inputs: KnitUpdateNotificationPreferenceInput[]) => {
      const owner = ownerRef.current;
      const run = async () => {
        // If the user switched while waiting, do not change another person's settings
        if (owner !== ownerRef.current) return;
        try {
          let latest: KnitNotificationPreferencesResponse | null = null;
          for (const input of inputs) {
            latest = await client.updateNotificationPreference(input);
          }
          if (owner !== ownerRef.current) return;
          if (latest) setPreferences(latest);
          setError(null);
        } catch (err) {
          // The change may be partly applied, so refetch the server state
          const current = await client.getNotificationPreferences().catch(() => null);
          if (owner !== ownerRef.current) return;
          if (current) setPreferences(current);
          setError(
            resolveKnitErrorMessage(err, messagesRef.current, {
              fallback: messagesRef.current.errors.notificationUpdateFailed,
            }),
          );
        }
      };
      queue.current = queue.current.then(run);
      return queue.current;
    },
    [client],
  );

  const setPreference = useCallback(
    (
      kind: KnitNotificationKind,
      channel: KnitNotificationChannel,
      enabled: boolean | null,
      scope: "site" | "global",
    ) => update([{ kind, channel, enabled, scope }]),
    [update],
  );

  const setSiteMuted = useCallback(
    (muted: boolean) =>
      update(
        (["inApp", "email"] as const).map((channel) => ({
          kind: "all" as const,
          channel,
          enabled: muted ? false : null,
          scope: "site" as const,
        })),
      ),
    [update],
  );

  const clearSiteOverrides = useCallback(
    () =>
      update(
        (preferences?.items ?? [])
          .filter((p) => p.site !== null)
          .map(({ kind, channel }) => ({ kind, channel, enabled: null, scope: "site" as const })),
      ),
    [preferences, update],
  );

  return { preferences, isLoading, error, setPreference, setSiteMuted, clearSiteOverrides };
}
