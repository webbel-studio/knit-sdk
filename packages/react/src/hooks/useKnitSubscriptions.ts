"use client";

import type {
  KnitPutSubscriptionInput,
  KnitSubscription,
  KnitSubscriptionTargetType,
} from "@webbel/knit-core";
import { resolveKnitErrorMessage } from "@webbel/knit-ui-shared";
import type { KnitSubscriptionDefaults } from "@webbel/knit-ui-shared/internal";
import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import {
  useKnitMessages,
  useKnitSession,
  useKnitSite,
  useKnitSpaces,
  useKnitSubscriptionsCache,
} from "../context/KnitProvider";
import { useSessionKey } from "./useOnSessionChange";

export type { KnitSubscriptionDefaults } from "@webbel/knit-ui-shared/internal";

export interface UseKnitSubscriptionsResult {
  items: KnitSubscription[];
  defaults: KnitSubscriptionDefaults;
  isLoading: boolean;
  /**
   * Whether the signed-in user's subscriptions have been fetched. Until then `items` is empty even
   * if the user is subscribed, and a write would overwrite channels that are not known yet.
   */
  isLoaded: boolean;
  isUpdating: boolean;
  error: string | null;
  /** Drops `error` (shared by all components) */
  clearError: () => void;
  refresh: () => Promise<void>;
  putSubscription: (input: KnitPutSubscriptionInput) => Promise<KnitSubscription | null>;
  deleteSubscription: (id: string) => Promise<boolean>;
}

export function useKnitSubscriptions(): UseKnitSubscriptionsResult {
  const cache = useKnitSubscriptionsCache();
  const messages = useKnitMessages();
  const site = useKnitSite();
  const { isAuthenticated } = useKnitSession();
  const sessionKey = useSessionKey();
  const userId = isAuthenticated ? `${site?.id ?? ""}:${sessionKey}` : null;
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  const snapshot = useSyncExternalStore(cache.subscribe, cache.getSnapshot, cache.getSnapshot);

  useEffect(() => {
    void cache.ensureLoaded(userId, (err) =>
      resolveKnitErrorMessage(err, messagesRef.current, {
        fallback: messagesRef.current.errors.subscriptionsLoadFailed,
      }),
    );
  }, [cache, userId]);

  const refresh = useCallback(async () => {
    await cache.refresh(userId, (err) =>
      resolveKnitErrorMessage(err, messagesRef.current, {
        fallback: messagesRef.current.errors.subscriptionsLoadFailed,
      }),
    );
  }, [cache, userId]);

  const putSubscription = useCallback(
    (input: KnitPutSubscriptionInput) =>
      cache.putSubscription(input, (err) =>
        resolveKnitErrorMessage(err, messagesRef.current, {
          fallback: messagesRef.current.errors.subscriptionUpdateFailed,
        }),
      ),
    [cache],
  );

  const deleteSubscription = useCallback(
    (id: string) =>
      cache.deleteSubscription(id, (err) =>
        resolveKnitErrorMessage(err, messagesRef.current, {
          fallback: messagesRef.current.errors.subscriptionUpdateFailed,
        }),
      ),
    [cache],
  );

  return {
    items: snapshot.items,
    defaults: snapshot.defaults,
    isLoading: snapshot.isLoading,
    isLoaded: userId !== null && snapshot.loadedUserKey === userId,
    isUpdating: snapshot.isUpdating,
    error: snapshot.error,
    clearError: cache.clearError,
    refresh,
    putSubscription,
    deleteSubscription,
  };
}

export interface UseKnitSubscriptionOptions {
  targetType: KnitSubscriptionTargetType;
  targetId: string;
  /** For `post` targets: whether the signed-in user is the author */
  isOwnPost?: boolean;
  /** Space key of the target (`space` or `post`) for client-side permission visibility checks */
  spaceKey?: string;
  /** Status of the post (`draft` posts cannot be subscribed to) */
  postStatus?: "draft" | "published" | "pending";
}

export interface UseKnitSubscriptionResult {
  subscription: KnitSubscription | null;
  defaults: KnitSubscriptionDefaults;
  /** Whether the user can currently subscribe (or prompt login to subscribe) */
  canSubscribe: boolean;
  /** Whether an unauthenticated viewer can see the Subscribe button to sign in */
  canPromptLogin: boolean;
  isSubscribed: boolean;
  isLoading: boolean;
  /** See `useKnitSubscriptions().isLoaded` */
  isLoaded: boolean;
  isUpdating: boolean;
  error: string | null;
  clearError: () => void;
  refresh: () => Promise<void>;
  subscribe: (channels?: { emailEnabled?: boolean; pushEnabled?: boolean }) => Promise<boolean>;
  updateChannels: (channels: { emailEnabled: boolean; pushEnabled: boolean }) => Promise<boolean>;
  unsubscribe: () => Promise<boolean>;
}

export function useKnitSubscription(
  options: UseKnitSubscriptionOptions,
): UseKnitSubscriptionResult {
  const { targetType, targetId, isOwnPost = false, spaceKey, postStatus } = options;
  const site = useKnitSite();
  const { user, isAuthenticated } = useKnitSession();
  const { spaces, getSpace } = useKnitSpaces();
  const {
    items,
    defaults,
    isLoading,
    isLoaded,
    isUpdating,
    error,
    clearError,
    refresh,
    putSubscription,
    deleteSubscription,
  } = useKnitSubscriptions();

  const subscription = useMemo(
    () => items.find((s) => s.targetType === targetType && s.targetId === targetId) ?? null,
    [items, targetId, targetType],
  );

  const { canSubscribe, canPromptLogin } = useMemo(() => {
    if (!targetId) return { canSubscribe: false, canPromptLogin: false };
    if (site?.subscriptions?.enabled === false) {
      return { canSubscribe: false, canPromptLogin: false };
    }
    if (targetType === "post" && postStatus && postStatus !== "published") {
      return { canSubscribe: false, canPromptLogin: false };
    }

    const cfg = site?.subscriptions;
    const space = spaceKey ? getSpace(spaceKey) : undefined;

    if (!isAuthenticated || !user) {
      // Signed out: hide the button when unavailable by plan, disabled by admin, or in a non-public space.
      if (targetType === "site") {
        if (cfg?.allowSite === false) return { canSubscribe: false, canPromptLogin: false };
        if (Array.isArray(spaces) && !spaces.some((s) => s.readableBy === "public")) {
          return { canSubscribe: false, canPromptLogin: false };
        }
        return { canSubscribe: false, canPromptLogin: true };
      }
      if (space && space.readableBy !== "public") {
        return { canSubscribe: false, canPromptLogin: false };
      }
      if (targetType === "space") {
        const ok = cfg?.allowSpace !== false && space?.allowSubscription !== false;
        return { canSubscribe: false, canPromptLogin: ok };
      }
      const ok = cfg?.allowOtherPost !== false;
      return { canSubscribe: false, canPromptLogin: ok };
    }

    if (user.isBlocked) {
      return { canSubscribe: false, canPromptLogin: false };
    }

    if (targetType === "site") {
      if (cfg?.allowSite === false) return { canSubscribe: false, canPromptLogin: false };
      if (Array.isArray(spaces)) {
        // Require at least one readable non-participants space (or manager access) to subscribe to the site.
        const hasSubscribableSpace = spaces.some((s) => {
          if (s.readableBy === "participants") return Boolean(user.canManageSite);
          if (s.readableBy === "members") {
            return Boolean(user.canManageSite || user.isAudience);
          }
          return true;
        });
        if (!hasSubscribableSpace) {
          return { canSubscribe: false, canPromptLogin: false };
        }
      }
      return { canSubscribe: true, canPromptLogin: false };
    }

    if (space) {
      if (space.readableBy === "members" && !user.canManageSite && !user.isAudience) {
        return { canSubscribe: false, canPromptLogin: false };
      }
      if (targetType === "space" && space.readableBy === "participants" && !user.canManageSite) {
        return { canSubscribe: false, canPromptLogin: false };
      }
      if (
        targetType === "post" &&
        space.readableBy === "participants" &&
        !isOwnPost &&
        !user.canManageSite
      ) {
        return { canSubscribe: false, canPromptLogin: false };
      }
    }

    if (targetType === "space") {
      if (cfg?.allowSpace === false) return { canSubscribe: false, canPromptLogin: false };
      if (space?.allowSubscription === false) return { canSubscribe: false, canPromptLogin: false };
      return { canSubscribe: true, canPromptLogin: false };
    }

    return {
      canSubscribe: isOwnPost ? cfg?.allowOwnPost !== false : cfg?.allowOtherPost !== false,
      canPromptLogin: false,
    };
  }, [
    getSpace,
    isAuthenticated,
    isOwnPost,
    postStatus,
    site,
    spaceKey,
    spaces,
    targetId,
    targetType,
    user,
  ]);

  const subscribe = useCallback(
    async (channels?: { emailEnabled?: boolean; pushEnabled?: boolean }) => {
      const emailEnabled = channels?.emailEnabled ?? defaults.emailEnabled;
      const pushEnabled = channels?.pushEnabled ?? defaults.pushEnabled;
      const res = await putSubscription({
        targetType,
        targetId,
        emailEnabled: !emailEnabled && !pushEnabled ? true : emailEnabled,
        pushEnabled,
      });
      return res !== null;
    },
    [defaults.emailEnabled, defaults.pushEnabled, putSubscription, targetId, targetType],
  );

  const updateChannels = useCallback(
    async (channels: { emailEnabled: boolean; pushEnabled: boolean }) => {
      const res = await putSubscription({
        targetType,
        targetId,
        emailEnabled: channels.emailEnabled,
        pushEnabled: channels.pushEnabled,
      });
      return res !== null;
    },
    [putSubscription, targetId, targetType],
  );

  const unsubscribe = useCallback(async () => {
    if (!subscription) return false;
    return deleteSubscription(subscription.id);
  }, [deleteSubscription, subscription]);

  return {
    subscription,
    defaults,
    canSubscribe,
    canPromptLogin,
    isSubscribed: subscription !== null,
    isLoading,
    isLoaded,
    isUpdating,
    error,
    clearError,
    refresh,
    subscribe,
    updateChannels,
    unsubscribe,
  };
}
