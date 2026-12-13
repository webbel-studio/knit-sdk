"use client";

import type { KnitNotification } from "@webbel/knit-core";
import { useCallback, useRef } from "react";
import { useKnitLocale, useKnitMessages } from "../context/KnitProvider";
import { Notifications, useNotificationsContext } from "../primitives/Notifications";
import { cn } from "../utils/cn";
import { formatDate, resolvePostHref } from "../utils/format";
import { KnitDefaultStyles } from "./KnitDefaultStyles";
import { KnitNotificationSettings } from "./KnitNotificationSettings";

export interface KnitNotificationBellProps {
  /** Base path for links from notifications to posts (no default; without it and `getPostHref`, items are not links. Use the same value as `<PostList postBasePath>`) */
  postBasePath?: string;
  /** Build the link to a notification's post yourself (the ID is passed for posts without a slug) */
  getPostHref?: (slug: string) => string;
  /** Called when a notification link is clicked (for handling SPA navigation yourself) */
  onNavigate?: (href: string, notification: KnitNotification) => void;
  /** Interval for refetching the unread count in ms (default 60 seconds, 0 for no polling) */
  pollIntervalMs?: number;
  className?: string;
}

/** Minimum gap between the panel and the screen edge (px) */
const VIEWPORT_MARGIN = 8;

/** If the panel overflows the screen, shift it sideways to fit (so it is readable wherever the bell is placed) */
function useKeepInViewport() {
  const cleanupRef = useRef<(() => void) | null>(null);
  return useCallback((panel: HTMLElement | null) => {
    cleanupRef.current?.();
    cleanupRef.current = null;
    if (!panel) return;
    const place = () => {
      // Read the applied offset from the element (so after a ref is reattached, the shifted position is not mistaken for the original)
      const applied = Number.parseFloat(panel.style.getPropertyValue("--knit-notif-shift")) || 0;
      const rect = panel.getBoundingClientRect();
      const width = document.documentElement.clientWidth;
      // Judge by the position before shifting
      const left = rect.left - applied;
      const right = rect.right - applied;
      let shift = 0;
      if (right > width - VIEWPORT_MARGIN) shift = width - VIEWPORT_MARGIN - right;
      if (left + shift < VIEWPORT_MARGIN) shift = VIEWPORT_MARGIN - left;
      panel.style.setProperty("--knit-notif-shift", `${shift}px`);
    };
    place();
    window.addEventListener("resize", place);
    cleanupRef.current = () => window.removeEventListener("resize", place);
  }, []);
}

function BellIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  );
}

function Bell({
  postBasePath,
  getPostHref,
  onNavigate,
}: Pick<KnitNotificationBellProps, "postBasePath" | "getPostHref" | "onNavigate">) {
  const messages = useKnitMessages();
  const m = messages.notifications;
  const locale = useKnitLocale();
  const { unreadCount } = useNotificationsContext();
  const panelRef = useKeepInViewport();

  const textOf = (n: KnitNotification) => {
    const name = n.actor?.isDeleted
      ? messages.comments.deletedUser
      : (n.actor?.name ?? m.unknownActor);
    // Do not break the list when the server sends a notification kind this SDK does not know
    return Object.hasOwn(m.kinds, n.kind) ? m.kinds[n.kind](name) : m.unknownKind;
  };
  const hrefOf = (n: KnitNotification): string | undefined =>
    n.target
      ? resolvePostHref(n.target.rootSlug ?? n.target.rootId, { postBasePath, getPostHref })
      : undefined;

  return (
    <>
      <KnitDefaultStyles />
      <Notifications.Trigger
        className="knit-notif-bell"
        aria-label={unreadCount > 0 ? m.bellAriaLabelUnread(unreadCount) : m.bellAriaLabel}
      >
        <BellIcon />
        <Notifications.Badge className="knit-notif-badge" data-testid="knit-notification-badge">
          {(count) => (count > 99 ? "99+" : count)}
        </Notifications.Badge>
      </Notifications.Trigger>
      <Notifications.Content ref={panelRef} className="knit-notif-panel" aria-label={m.title}>
        <Notifications.View name="settings">
          <KnitNotificationSettings
            headerStart={
              <Notifications.ViewTrigger
                view="list"
                className="knit-btn knit-btn-ghost knit-btn-xs"
              >
                {m.backToList}
              </Notifications.ViewTrigger>
            }
          />
        </Notifications.View>
        <Notifications.View name="list">
          <div className="knit-notif-head">
            <strong>{m.title}</strong>
            <span className="knit-notif-actions">
              <Notifications.MarkAllRead className="knit-btn knit-btn-ghost knit-btn-xs">
                {m.markAllRead}
              </Notifications.MarkAllRead>
              <Notifications.ViewTrigger
                view="settings"
                className="knit-btn knit-btn-ghost knit-btn-xs"
              >
                {m.settings}
              </Notifications.ViewTrigger>
            </span>
          </div>
          <Notifications.Error className="knit-notif-error" />
          <Notifications.Loading>
            <p className="knit-muted knit-notif-empty">{m.loading}</p>
          </Notifications.Loading>
          <Notifications.Empty>
            <p className="knit-muted knit-notif-empty">{m.empty}</p>
          </Notifications.Empty>
          <Notifications.List className="knit-notif-list">
            {(n) => (
              <Notifications.Item
                key={n.id}
                notification={n}
                className={cn("knit-notif-item", !n.readAt && "knit-notif-item-unread")}
              >
                <Notifications.ItemLink
                  notification={n}
                  href={hrefOf(n)}
                  onNavigate={onNavigate}
                  className="knit-notif-link"
                >
                  {n.target ? (
                    <>
                      <span className="knit-notif-text">{textOf(n)}</span>
                      {n.target.excerpt ? (
                        <span className="knit-muted knit-notif-excerpt">{n.target.excerpt}</span>
                      ) : null}
                    </>
                  ) : (
                    <span className="knit-muted knit-notif-text">{m.unavailable}</span>
                  )}
                  <time className="knit-muted knit-notif-time" dateTime={n.createdAt}>
                    {formatDate(n.createdAt, locale)}
                  </time>
                </Notifications.ItemLink>
              </Notifications.Item>
            )}
          </Notifications.List>
          <Notifications.LoadMore className="knit-btn knit-btn-ghost knit-btn-sm knit-notif-more">
            {({ isLoadingMore }) => (isLoadingMore ? m.loading : m.loadMore)}
          </Notifications.LoadMore>
        </Notifications.View>
      </Notifications.Content>
    </>
  );
}

/**
 * Bell icon + unread badge + popover with the notification list. Renders nothing when signed out or when the site does not
 * offer a notification list. Place it in the host site's header, etc.
 * Built from `Notifications` and `NotificationSettings` in `@webbel/knit-react/primitives`
 */
export function KnitNotificationBell({
  pollIntervalMs,
  className,
  postBasePath,
  getPostHref,
  onNavigate,
}: KnitNotificationBellProps) {
  return (
    <Notifications.Root className={cn("knit-notif", className)} pollIntervalMs={pollIntervalMs}>
      <Bell postBasePath={postBasePath} getPostHref={getPostHref} onNavigate={onNavigate} />
    </Notifications.Root>
  );
}
