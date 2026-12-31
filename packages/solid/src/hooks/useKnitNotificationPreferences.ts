import type {
  KnitNotificationChannel,
  KnitNotificationKind,
  KnitNotificationPreferencesResponse,
  KnitUpdateNotificationPreferenceInput,
} from "@webbel/knit-core";
import { resolveKnitErrorMessage } from "@webbel/knit-ui-shared";
import { batch, createEffect, createMemo, createSignal, on, onCleanup, untrack } from "solid-js";
import { useKnitClient, useKnitMessages, useKnitSession } from "../context/KnitProvider";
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
  /** Remove every override for this site and return to the all-sites settings */
  clearSiteOverrides: () => Promise<void>;
  /** Change subscription defaults (auto_subscribe_own_post or default email/push channel) */
  setSubscriptionPreference: (
    kind: "auto_subscribe_own_post" | "subscription",
    channel: "email" | "push",
    enabled: boolean | null,
    scope: "site" | "global",
  ) => Promise<void>;
}

/**
 * The viewer's notification settings. Returns a getter object: read the fields inside JSX,
 * effects or memos, and do not destructure it.
 */
export function useKnitNotificationPreferences(): UseKnitNotificationPreferencesResult {
  const client = useKnitClient();
  const messages = useKnitMessages();
  const session = useKnitSession();
  // Refetch on admin permission changes as well as user changes (settings for admin-only kinds are returned to admins only)
  const sessionKey = useSessionKey();
  const userId = createMemo(() => (session.isAuthenticated ? sessionKey() : null));
  const [preferences, setPreferences] = createSignal<KnitNotificationPreferencesResponse | null>(
    null,
  );
  const [isLoading, setIsLoading] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  /** Marker for discarding results of requests made before the user switched */
  let owner: string | null = untrack(userId);
  /** Queue that sends successive changes in order (so out-of-order responses do not revert the screen to old values) */
  let queue: Promise<void> = Promise.resolve();

  const loadFailed = (err: unknown) =>
    resolveKnitErrorMessage(err, messages, {
      fallback: messages.errors.notificationsLoadFailed,
    });

  createEffect(
    on(userId, (id) => {
      if (owner !== id) {
        owner = id;
        setPreferences(null);
      }
      setError(null);
      if (!id) {
        setIsLoading(false);
        return;
      }
      let cancelled = false;
      onCleanup(() => {
        cancelled = true;
      });
      setIsLoading(true);
      client
        .getNotificationPreferences()
        .then((res) => {
          if (!cancelled) setPreferences(res);
        })
        .catch((err) => {
          if (!cancelled) setError(loadFailed(err));
        })
        .finally(() => {
          if (!cancelled) setIsLoading(false);
        });
    }),
  );

  const update = (inputs: KnitUpdateNotificationPreferenceInput[]): Promise<void> => {
    const updateOwner = owner;
    const run = async () => {
      // If the user switched while waiting, do not change another person's settings
      if (updateOwner !== owner) return;
      try {
        let latest: KnitNotificationPreferencesResponse | null = null;
        for (const input of inputs) {
          latest = await client.updateNotificationPreference(input);
        }
        if (updateOwner !== owner) return;
        batch(() => {
          if (latest) setPreferences(latest);
          setError(null);
        });
      } catch (err) {
        // The change may be partly applied, so refetch the server state
        const current = await client.getNotificationPreferences().catch(() => null);
        if (updateOwner !== owner) return;
        batch(() => {
          if (current) setPreferences(current);
          setError(
            resolveKnitErrorMessage(err, messages, {
              fallback: messages.errors.notificationUpdateFailed,
            }),
          );
        });
      }
    };
    queue = queue.then(run);
    return queue;
  };

  return {
    get preferences() {
      return preferences();
    },
    get isLoading() {
      return isLoading();
    },
    get error() {
      return error();
    },
    setPreference: (kind, channel, enabled, scope) => update([{ kind, channel, enabled, scope }]),
    clearSiteOverrides: () => {
      const current = preferences();
      const inputs: KnitUpdateNotificationPreferenceInput[] = (current?.items ?? [])
        .filter((p) => p.site !== null)
        .map(({ kind, channel }) => ({ kind, channel, enabled: null, scope: "site" as const }));
      const subs = current?.subscriptions;
      if (subs?.autoSubscribeOwnPost.site !== null && subs?.autoSubscribeOwnPost) {
        inputs.push({
          kind: "auto_subscribe_own_post",
          channel: "email",
          enabled: null,
          scope: "site",
        });
      }
      if (subs?.emailEnabled.site !== null && subs?.emailEnabled) {
        inputs.push({ kind: "subscription", channel: "email", enabled: null, scope: "site" });
      }
      if (subs?.pushEnabled.site !== null && subs?.pushEnabled) {
        inputs.push({ kind: "subscription", channel: "push", enabled: null, scope: "site" });
      }
      if (inputs.length === 0) return Promise.resolve();
      return update(inputs);
    },
    setSubscriptionPreference: (kind, channel, enabled, scope) =>
      update([{ kind, channel, enabled, scope }]),
  };
}
