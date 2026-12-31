import type {
  KnitPutSubscriptionInput,
  KnitSubscription,
  KnitSubscriptionTargetType,
} from "@webbel/knit-core";
import { resolveKnitErrorMessage } from "@webbel/knit-ui-shared";
import type { KnitSubscriptionDefaults } from "@webbel/knit-ui-shared/internal";
import { createEffect, createMemo, createSignal, on, onCleanup } from "solid-js";
import {
  useKnitMessages,
  useKnitSession,
  useKnitSite,
  useKnitSpaces,
  useKnitSubscriptionsCache,
} from "../context/KnitProvider";
import { type MaybeAccessor, resolveAccessor } from "../utils/accessor";
import { useSessionKey } from "./useOnSessionChange";

export type { KnitSubscriptionDefaults } from "@webbel/knit-ui-shared/internal";

export interface UseKnitSubscriptionsResult {
  readonly items: KnitSubscription[];
  readonly defaults: KnitSubscriptionDefaults;
  readonly isLoading: boolean;
  /**
   * Whether the signed-in user's subscriptions have been fetched. Until then `items` is empty even
   * if the user is subscribed, and a write would overwrite channels that are not known yet.
   */
  readonly isLoaded: boolean;
  readonly isUpdating: boolean;
  readonly error: string | null;
  /** Drops `error` (shared by all components) */
  clearError: () => void;
  refresh: () => Promise<void>;
  putSubscription: (input: KnitPutSubscriptionInput) => Promise<KnitSubscription | null>;
  deleteSubscription: (id: string) => Promise<boolean>;
}

/**
 * The viewer's subscriptions on this site (shared across the Provider). Returns a getter object:
 * read the fields inside JSX, effects or memos, and do not destructure it.
 */
export function useKnitSubscriptions(): UseKnitSubscriptionsResult {
  const cache = useKnitSubscriptionsCache();
  const messages = useKnitMessages();
  const site = useKnitSite();
  const session = useKnitSession();
  const sessionKey = useSessionKey();
  const userId = createMemo(() =>
    session.isAuthenticated ? `${site()?.id ?? ""}:${sessionKey()}` : null,
  );

  // `equals: false` because the cache replaces its snapshot object on every change
  const [snapshot, setSnapshot] = createSignal(cache.getSnapshot(), { equals: false });
  onCleanup(cache.subscribe(() => setSnapshot(() => cache.getSnapshot())));

  // Messages are read when an error happens, so a change of messages does not refetch
  const loadFailed = (err: unknown) =>
    resolveKnitErrorMessage(err, messages, { fallback: messages.errors.subscriptionsLoadFailed });
  const updateFailed = (err: unknown) =>
    resolveKnitErrorMessage(err, messages, { fallback: messages.errors.subscriptionUpdateFailed });

  createEffect(on(userId, (id) => void cache.ensureLoaded(id, loadFailed)));

  return {
    get items() {
      return snapshot().items;
    },
    get defaults() {
      return snapshot().defaults;
    },
    get isLoading() {
      return snapshot().isLoading;
    },
    get isLoaded() {
      const id = userId();
      return id !== null && snapshot().loadedUserKey === id;
    },
    get isUpdating() {
      return snapshot().isUpdating;
    },
    get error() {
      return snapshot().error;
    },
    clearError: cache.clearError,
    refresh: async () => {
      await cache.refresh(userId(), loadFailed);
    },
    putSubscription: (input) => cache.putSubscription(input, updateFailed),
    deleteSubscription: (id) => cache.deleteSubscription(id, updateFailed),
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
  readonly subscription: KnitSubscription | null;
  readonly defaults: KnitSubscriptionDefaults;
  /** Whether the user can currently subscribe (or prompt login to subscribe) */
  readonly canSubscribe: boolean;
  /** Whether an unauthenticated viewer can see the Subscribe button to sign in */
  readonly canPromptLogin: boolean;
  readonly isSubscribed: boolean;
  readonly isLoading: boolean;
  /** See `useKnitSubscriptions().isLoaded` */
  readonly isLoaded: boolean;
  readonly isUpdating: boolean;
  readonly error: string | null;
  clearError: () => void;
  refresh: () => Promise<void>;
  subscribe: (channels?: { emailEnabled?: boolean; pushEnabled?: boolean }) => Promise<boolean>;
  updateChannels: (channels: { emailEnabled: boolean; pushEnabled: boolean }) => Promise<boolean>;
  unsubscribe: () => Promise<boolean>;
}

interface SubscribeAccess {
  canSubscribe: boolean;
  canPromptLogin: boolean;
}

const NO_ACCESS: SubscribeAccess = { canSubscribe: false, canPromptLogin: false };

/**
 * The viewer's subscription to one target, and whether they can subscribe. Returns a getter object:
 * read the fields inside JSX, effects or memos, and do not destructure it. `options` may be an accessor.
 */
export function useKnitSubscription(
  options: MaybeAccessor<UseKnitSubscriptionOptions>,
): UseKnitSubscriptionResult {
  const site = useKnitSite();
  const session = useKnitSession();
  const spacesState = useKnitSpaces();
  const subs = useKnitSubscriptions();

  const subscription = createMemo(() => {
    const { targetType, targetId } = resolveAccessor(options);
    return subs.items.find((s) => s.targetType === targetType && s.targetId === targetId) ?? null;
  });

  const access = createMemo<SubscribeAccess>(
    () => {
      const {
        targetType,
        targetId,
        isOwnPost = false,
        spaceKey,
        postStatus,
      } = resolveAccessor(options);
      const user = session.user;
      const isAuthenticated = session.isAuthenticated;
      const spaces = spacesState.spaces;
      if (!targetId) return NO_ACCESS;
      const cfg = site()?.subscriptions;
      if (cfg?.enabled === false) return NO_ACCESS;
      if (targetType === "post" && postStatus && postStatus !== "published") return NO_ACCESS;

      const space = spaceKey ? spacesState.getSpace(spaceKey) : undefined;

      if (!isAuthenticated || !user) {
        // The session is not known yet (first bootstrap, site not loaded): showing a sign-in button
        // now would flash for readers who turn out to be signed in. Later refreshes keep the button.
        if (session.isLoading && !site()) return NO_ACCESS;
        // Signed out: hide the button when unavailable by plan, disabled by admin, or in a non-public space.
        if (targetType === "site") {
          if (cfg?.allowSite === false) return NO_ACCESS;
          if (Array.isArray(spaces) && !spaces.some((s) => s.readableBy === "public")) {
            return NO_ACCESS;
          }
          return { canSubscribe: false, canPromptLogin: true };
        }
        if (space && space.readableBy !== "public") return NO_ACCESS;
        if (targetType === "space") {
          const ok = cfg?.allowSpace !== false && space?.allowSubscription !== false;
          return { canSubscribe: false, canPromptLogin: ok };
        }
        return { canSubscribe: false, canPromptLogin: cfg?.allowOtherPost !== false };
      }

      if (user.isBlocked) return NO_ACCESS;

      if (targetType === "site") {
        if (cfg?.allowSite === false) return NO_ACCESS;
        if (Array.isArray(spaces)) {
          // Require at least one readable non-participants space (or manager access) to subscribe to the site.
          const hasSubscribableSpace = spaces.some((s) => {
            if (s.readableBy === "participants") return Boolean(user.canManageSite);
            if (s.readableBy === "members") {
              return Boolean(user.canManageSite || user.isAudience);
            }
            return true;
          });
          if (!hasSubscribableSpace) return NO_ACCESS;
        }
        return { canSubscribe: true, canPromptLogin: false };
      }

      if (space) {
        if (space.readableBy === "members" && !user.canManageSite && !user.isAudience) {
          return NO_ACCESS;
        }
        if (targetType === "space" && space.readableBy === "participants" && !user.canManageSite) {
          return NO_ACCESS;
        }
        if (
          targetType === "post" &&
          space.readableBy === "participants" &&
          !isOwnPost &&
          !user.canManageSite
        ) {
          return NO_ACCESS;
        }
      }

      if (targetType === "space") {
        if (cfg?.allowSpace === false) return NO_ACCESS;
        if (space?.allowSubscription === false) return NO_ACCESS;
        return { canSubscribe: true, canPromptLogin: false };
      }

      return {
        canSubscribe: isOwnPost ? cfg?.allowOwnPost !== false : cfg?.allowOtherPost !== false,
        canPromptLogin: false,
      };
    },
    NO_ACCESS,
    {
      equals: (a, b) => a.canSubscribe === b.canSubscribe && a.canPromptLogin === b.canPromptLogin,
    },
  );

  const target = () => {
    const { targetType, targetId } = resolveAccessor(options);
    return { targetType, targetId };
  };

  return {
    get subscription() {
      return subscription();
    },
    get defaults() {
      return subs.defaults;
    },
    get canSubscribe() {
      return access().canSubscribe;
    },
    get canPromptLogin() {
      return access().canPromptLogin;
    },
    get isSubscribed() {
      return subscription() !== null;
    },
    get isLoading() {
      return subs.isLoading;
    },
    get isLoaded() {
      return subs.isLoaded;
    },
    get isUpdating() {
      return subs.isUpdating;
    },
    get error() {
      return subs.error;
    },
    clearError: subs.clearError,
    refresh: subs.refresh,
    subscribe: async (channels) => {
      const { defaults } = subs;
      const emailEnabled = channels?.emailEnabled ?? defaults.emailEnabled;
      const pushEnabled = channels?.pushEnabled ?? defaults.pushEnabled;
      const res = await subs.putSubscription({
        ...target(),
        emailEnabled: !emailEnabled && !pushEnabled ? true : emailEnabled,
        pushEnabled,
      });
      return res !== null;
    },
    updateChannels: async (channels) => {
      const res = await subs.putSubscription({
        ...target(),
        emailEnabled: channels.emailEnabled,
        pushEnabled: channels.pushEnabled,
      });
      return res !== null;
    },
    unsubscribe: async () => {
      const current = subscription();
      if (!current) return false;
      return subs.deleteSubscription(current.id);
    },
  };
}
