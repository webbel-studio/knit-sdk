"use client";

import type { KnitNotification } from "@webbel/knit-core";
import { resolveKnitErrorMessage } from "@webbel/knit-ui-shared";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  useKnitClient,
  useKnitMessages,
  useKnitSession,
  useKnitSite,
} from "../context/KnitProvider";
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

/** In-site notification list and unread count. Nothing is fetched when signed out or when the site does not offer the list */
export function useKnitNotifications({
  pageSize = 20,
  pollIntervalMs = 60_000,
  loadList = true,
}: UseKnitNotificationsOptions = {}): UseKnitNotificationsResult {
  const client = useKnitClient();
  const messages = useKnitMessages();
  const { isAuthenticated } = useKnitSession();
  // Refetch on admin permission changes as well as user changes (so admin-only notifications do not remain after a demotion)
  const userId = useSessionKey();
  const site = useKnitSite();
  const isAvailable = isAuthenticated && site?.notifications?.inApp !== false;
  const [items, setItems] = useState<KnitNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Sequence number for discarding results of requests made before a list refetch or user switch */
  const listSeq = useRef(0);
  const unreadSeq = useRef(0);
  const ownerRef = useRef<string | null>(null);
  /** Notifications marked read on this screen. Keeps ones marked read during a fetch from reverting to unread through a stale response */
  const readIds = useRef(new Map<string, string>());
  /** Time of "mark all read" on this screen. Notifications before it count as read even in stale responses */
  const allReadAt = useRef<string | null>(null);

  const withLocalRead = useCallback((n: KnitNotification) => {
    const all = allReadAt.current;
    const readAt = readIds.current.get(n.id) ?? (all && n.createdAt <= all ? all : undefined);
    return readAt && !n.readAt ? { ...n, readAt } : n;
  }, []);

  // Do not refetch when messages change (inline messages are a new object every render)
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  const refresh = useCallback(async () => {
    if (!isAvailable) return;
    const seq = ++listSeq.current;
    const countSeq = ++unreadSeq.current;
    setIsLoading(true);
    try {
      const res = await client.listNotifications({ limit: pageSize });
      if (seq !== listSeq.current) return;
      setItems(res.items.map(withLocalRead));
      setNextCursor(res.nextCursor);
      if (countSeq === unreadSeq.current) setUnreadCount(res.unreadCount);
      setError(null);
    } catch (err) {
      if (seq !== listSeq.current) return;
      setError(
        resolveKnitErrorMessage(err, messagesRef.current, {
          fallback: messagesRef.current.errors.notificationsLoadFailed,
        }),
      );
    } finally {
      if (seq === listSeq.current) setIsLoading(false);
    }
  }, [client, isAvailable, pageSize, withLocalRead]);

  const refreshUnread = useCallback(async () => {
    const seq = ++unreadSeq.current;
    try {
      const res = await client.getNotificationUnreadCount();
      if (seq === unreadSeq.current) setUnreadCount(res.unreadCount);
    } catch {
      // Quietly leave an unread count failure to the next poll
    }
  }, [client]);

  // Initial fetch of the list (or just the unread count). When the user changes, clear the previous person's content and refetch
  useEffect(() => {
    const owner = isAvailable ? userId : null;
    if (ownerRef.current !== owner) {
      ownerRef.current = owner;
      listSeq.current++;
      unreadSeq.current++;
      readIds.current.clear();
      allReadAt.current = null;
      setItems([]);
      setNextCursor(null);
      setUnreadCount(0);
      setError(null);
      setIsLoading(false);
      setIsLoadingMore(false);
    }
    if (!isAvailable) return;
    if (loadList) void refresh();
    else void refreshUnread();
  }, [isAvailable, userId, loadList, refresh, refreshUnread]);

  useEffect(() => {
    if (!isAvailable || pollIntervalMs <= 0) return;
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      void refreshUnread();
    }, pollIntervalMs);
    return () => clearInterval(timer);
  }, [isAvailable, pollIntervalMs, refreshUnread]);

  const loadMore = useCallback(async () => {
    if (!nextCursor || isLoadingMore) return;
    const seq = listSeq.current;
    const countSeq = unreadSeq.current;
    setIsLoadingMore(true);
    try {
      const res = await client.listNotifications({ limit: pageSize, cursor: nextCursor });
      if (seq !== listSeq.current) return;
      const added = res.items.map(withLocalRead);
      setItems((prev) => [...prev, ...added.filter((n) => !prev.some((p) => p.id === n.id))]);
      setNextCursor(res.nextCursor);
      if (countSeq === unreadSeq.current) setUnreadCount(res.unreadCount);
    } catch (err) {
      if (seq !== listSeq.current) return;
      setError(
        resolveKnitErrorMessage(err, messages, {
          fallback: messages.errors.notificationsLoadFailed,
        }),
      );
    } finally {
      setIsLoadingMore(false);
    }
  }, [client, isLoadingMore, messages, nextCursor, pageSize, withLocalRead]);

  const markRead = useCallback(
    async (notificationId: string) => {
      const target = items.find((n) => n.id === notificationId);
      if (!target || target.readAt) return;
      const owner = ownerRef.current;
      const readAt = new Date().toISOString();
      unreadSeq.current++;
      readIds.current.set(notificationId, readAt);
      setItems((prev) => prev.map((n) => (n.id === notificationId ? { ...n, readAt } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
      try {
        await client.markNotificationRead(notificationId);
      } catch (err) {
        if (owner !== ownerRef.current) return;
        readIds.current.delete(notificationId);
        setItems((prev) => prev.map((n) => (n.id === notificationId ? { ...n, readAt: null } : n)));
        setUnreadCount((c) => c + 1);
        setError(
          resolveKnitErrorMessage(err, messages, {
            fallback: messages.errors.notificationUpdateFailed,
          }),
        );
      }
    },
    [client, items, messages],
  );

  const markAllRead = useCallback(async () => {
    const owner = ownerRef.current;
    try {
      await client.markAllNotificationsRead();
      if (owner !== ownerRef.current) return;
      const readAt = new Date().toISOString();
      unreadSeq.current++;
      allReadAt.current = readAt;
      setItems((prev) => prev.map((n) => (n.readAt ? n : { ...n, readAt })));
      setUnreadCount(0);
    } catch (err) {
      if (owner !== ownerRef.current) return;
      setError(
        resolveKnitErrorMessage(err, messages, {
          fallback: messages.errors.notificationUpdateFailed,
        }),
      );
    }
  }, [client, messages]);

  return {
    isAvailable,
    items,
    unreadCount,
    hasMore: nextCursor !== null,
    isLoading,
    isLoadingMore,
    error,
    loadMore,
    refresh,
    markRead,
    markAllRead,
  };
}
