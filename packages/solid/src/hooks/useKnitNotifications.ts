import type { KnitNotification } from "@webbel/knit-core";
import { resolveKnitErrorMessage } from "@webbel/knit-ui-shared";
import { batch, createEffect, createMemo, createSignal, on, onCleanup } from "solid-js";
import {
  useKnitClient,
  useKnitMessages,
  useKnitSession,
  useKnitSite,
} from "../context/KnitProvider";
import { type MaybeAccessor, resolveAccessor } from "../utils/accessor";
import { useSessionKey } from "./useOnSessionChange";

export interface UseKnitNotificationsOptions {
  /** Items per page (default 20) */
  pageSize?: number;
  /** Interval for refetching the unread count in ms (default 60 seconds, 0 disables polling) */
  pollIntervalMs?: number;
  /** Skip fetching while false (e.g. do not load the list until the popover opens) */
  loadList?: boolean;
}

export interface UseKnitNotificationsResult {
  /** Signed in and the site supports the notification list. While false nothing is fetched (no bell shown) */
  isAvailable: boolean;
  items: KnitNotification[];
  unreadCount: number;
  hasMore: boolean;
  isLoading: boolean;
  isLoadingMore: boolean;
  error: string | null;
  loadMore: () => Promise<void>;
  refresh: () => Promise<void>;
  markRead: (notificationId: string) => Promise<void>;
  markAllRead: () => Promise<void>;
}

/**
 * In-site notification list and unread count. Nothing is fetched when signed out or when the site does not offer the list.
 * Returns a getter object: read the fields inside JSX, effects or memos, and do not destructure it.
 * `options` may be an accessor.
 */
export function useKnitNotifications(
  options: MaybeAccessor<UseKnitNotificationsOptions> = {},
): UseKnitNotificationsResult {
  const o = () => resolveAccessor(options);
  const client = useKnitClient();
  const messages = useKnitMessages();
  const session = useKnitSession();
  // Refetch on admin permission changes as well as user changes (so admin-only notifications do not remain after a demotion)
  const userId = useSessionKey();
  const site = useKnitSite();
  const isAvailable = createMemo(
    () => session.isAuthenticated && site()?.notifications?.inApp !== false,
  );
  const pageSize = createMemo(() => o().pageSize ?? 20);
  const pollIntervalMs = createMemo(() => o().pollIntervalMs ?? 60_000);
  const loadList = createMemo(() => o().loadList ?? true);

  const [items, setItems] = createSignal<KnitNotification[]>([]);
  const [unreadCount, setUnreadCount] = createSignal(0);
  const [nextCursor, setNextCursor] = createSignal<string | null>(null);
  const [isLoading, setIsLoading] = createSignal(false);
  const [isLoadingMore, setIsLoadingMore] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  /** Sequence number for discarding results of requests made before a list refetch or user switch */
  let listSeq = 0;
  let unreadSeq = 0;
  let owner: string | null = null;
  /** Notifications marked read on this screen. Keeps ones marked read during a fetch from reverting to unread through a stale response */
  const readIds = new Map<string, string>();
  /** Time of "mark all read" on this screen. Notifications before it count as read even in stale responses */
  let allReadAt: string | null = null;

  const withLocalRead = (n: KnitNotification): KnitNotification => {
    const readAt =
      readIds.get(n.id) ?? (allReadAt && n.createdAt <= allReadAt ? allReadAt : undefined);
    return readAt && !n.readAt ? { ...n, readAt } : n;
  };

  const loadFailed = (err: unknown) =>
    resolveKnitErrorMessage(err, messages, {
      fallback: messages.errors.notificationsLoadFailed,
    });
  const updateFailed = (err: unknown) =>
    resolveKnitErrorMessage(err, messages, {
      fallback: messages.errors.notificationUpdateFailed,
    });

  const refresh = async () => {
    if (!isAvailable()) return;
    const seq = ++listSeq;
    const countSeq = ++unreadSeq;
    setIsLoading(true);
    try {
      const res = await client.listNotifications({ limit: pageSize() });
      if (seq !== listSeq) return;
      batch(() => {
        setItems(res.items.map(withLocalRead));
        setNextCursor(res.nextCursor);
        if (countSeq === unreadSeq) setUnreadCount(res.unreadCount);
        setError(null);
      });
    } catch (err) {
      if (seq !== listSeq) return;
      setError(loadFailed(err));
    } finally {
      if (seq === listSeq) setIsLoading(false);
    }
  };

  const refreshUnread = async () => {
    const seq = ++unreadSeq;
    try {
      const res = await client.getNotificationUnreadCount();
      if (seq === unreadSeq) setUnreadCount(res.unreadCount);
    } catch {
      // Quietly leave an unread count failure to the next poll
    }
  };

  // Initial fetch of the list (or just the unread count). When the user changes, clear the previous person's content and refetch.
  // A changed page size refetches the list as well (the list request depends on it)
  createEffect(
    on([isAvailable, userId, loadList, pageSize], ([available, id, withList]) => {
      const nextOwner = available ? id : null;
      if (owner !== nextOwner) {
        owner = nextOwner;
        listSeq++;
        unreadSeq++;
        readIds.clear();
        allReadAt = null;
        batch(() => {
          setItems([]);
          setNextCursor(null);
          setUnreadCount(0);
          setError(null);
          setIsLoading(false);
          setIsLoadingMore(false);
        });
      }
      if (!available) return;
      if (withList) void refresh();
      else void refreshUnread();
    }),
  );

  createEffect(
    on([isAvailable, pollIntervalMs], ([available, interval]) => {
      if (!available || interval <= 0) return;
      const timer = setInterval(() => {
        if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
        void refreshUnread();
      }, interval);
      onCleanup(() => clearInterval(timer));
    }),
  );

  const loadMore = async () => {
    const cursor = nextCursor();
    if (!cursor || isLoadingMore()) return;
    const seq = listSeq;
    const countSeq = unreadSeq;
    setIsLoadingMore(true);
    try {
      const res = await client.listNotifications({ limit: pageSize(), cursor });
      if (seq !== listSeq) return;
      const added = res.items.map(withLocalRead);
      batch(() => {
        setItems((prev) => [...prev, ...added.filter((n) => !prev.some((p) => p.id === n.id))]);
        setNextCursor(res.nextCursor);
        if (countSeq === unreadSeq) setUnreadCount(res.unreadCount);
      });
    } catch (err) {
      if (seq !== listSeq) return;
      setError(loadFailed(err));
    } finally {
      if (seq === listSeq) setIsLoadingMore(false);
    }
  };

  const markRead = async (notificationId: string) => {
    const target = items().find((n) => n.id === notificationId);
    if (!target || target.readAt) return;
    const markOwner = owner;
    const readAt = new Date().toISOString();
    unreadSeq++;
    readIds.set(notificationId, readAt);
    batch(() => {
      setItems((prev) => prev.map((n) => (n.id === notificationId ? { ...n, readAt } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    });
    try {
      await client.markNotificationRead(notificationId);
    } catch (err) {
      if (markOwner !== owner) return;
      readIds.delete(notificationId);
      batch(() => {
        setItems((prev) => prev.map((n) => (n.id === notificationId ? { ...n, readAt: null } : n)));
        setUnreadCount((c) => c + 1);
        setError(updateFailed(err));
      });
    }
  };

  const markAllRead = async () => {
    const markOwner = owner;
    try {
      await client.markAllNotificationsRead();
      if (markOwner !== owner) return;
      const readAt = new Date().toISOString();
      unreadSeq++;
      allReadAt = readAt;
      batch(() => {
        setItems((prev) => prev.map((n) => (n.readAt ? n : { ...n, readAt })));
        setUnreadCount(0);
      });
    } catch (err) {
      if (markOwner !== owner) return;
      setError(updateFailed(err));
    }
  };

  return {
    get isAvailable() {
      return isAvailable();
    },
    get items() {
      return items();
    },
    get unreadCount() {
      return unreadCount();
    },
    get hasMore() {
      return nextCursor() !== null;
    },
    get isLoading() {
      return isLoading();
    },
    get isLoadingMore() {
      return isLoadingMore();
    },
    get error() {
      return error();
    },
    loadMore,
    refresh,
    markRead,
    markAllRead,
  };
}
