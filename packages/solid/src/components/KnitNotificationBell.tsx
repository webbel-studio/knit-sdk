import type { KnitNotification } from "@webbel/knit-core";
import { cn, formatDate, resolvePostHref } from "@webbel/knit-ui-shared";
import { Show, onCleanup } from "solid-js";
import { useKnitLocale, useKnitMessages } from "../context/KnitProvider";
import { KnitBellIcon } from "../primitives/KnitBellIcon";
import { Notifications, useNotificationsContext } from "../primitives/Notifications";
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
  class?: string;
  /** Also accepted for copy-paste parity with React; merged into `class` */
  className?: string;
}

/** Minimum gap between the panel and the screen edge (px) */
const VIEWPORT_MARGIN = 8;

/** If the panel overflows the screen, shift it sideways to fit (so it is readable wherever the bell is placed) */
function keepInViewport(panel: HTMLElement) {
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
  onCleanup(() => window.removeEventListener("resize", place));
}

function Bell(
  props: Pick<KnitNotificationBellProps, "postBasePath" | "getPostHref" | "onNavigate">,
) {
  const messages = useKnitMessages();
  const locale = useKnitLocale();
  const ctx = useNotificationsContext();

  const textOf = (n: KnitNotification) => {
    const m = messages.notifications;
    const name = n.actor?.isDeleted
      ? messages.comments.deletedUser
      : (n.actor?.name ?? m.unknownActor);
    // Do not break the list when the server sends a notification kind this SDK does not know
    return Object.hasOwn(m.kinds, n.kind) ? m.kinds[n.kind](name) : m.unknownKind;
  };
  const hrefOf = (n: KnitNotification): string | undefined =>
    n.target
      ? resolvePostHref(n.target.rootSlug ?? n.target.rootId, {
          postBasePath: props.postBasePath,
          getPostHref: props.getPostHref,
        })
      : undefined;

  return (
    <>
      <KnitDefaultStyles />
      <Notifications.Trigger
        class="knit-notif-bell"
        aria-label={
          ctx.unreadCount > 0
            ? messages.notifications.bellAriaLabelUnread(ctx.unreadCount)
            : messages.notifications.bellAriaLabel
        }
      >
        <KnitBellIcon />
        <Notifications.Badge class="knit-notif-badge" data-testid="knit-notification-badge">
          {(count) => (count > 99 ? "99+" : count)}
        </Notifications.Badge>
      </Notifications.Trigger>
      <Notifications.Content
        ref={keepInViewport}
        class="knit-notif-panel"
        aria-label={messages.notifications.title}
      >
        <Notifications.View name="settings">
          <KnitNotificationSettings
            headerStart={
              <Notifications.ViewTrigger view="list" class="knit-btn knit-btn-ghost knit-btn-xs">
                {messages.notifications.backToList}
              </Notifications.ViewTrigger>
            }
          />
        </Notifications.View>
        <Notifications.View name="list">
          <div class="knit-notif-head">
            <strong>{messages.notifications.title}</strong>
            <span class="knit-notif-actions">
              <Notifications.MarkAllRead class="knit-btn knit-btn-ghost knit-btn-xs">
                {messages.notifications.markAllRead}
              </Notifications.MarkAllRead>
              <Notifications.ViewTrigger
                view="settings"
                class="knit-btn knit-btn-ghost knit-btn-xs"
              >
                {messages.notifications.settings}
              </Notifications.ViewTrigger>
            </span>
          </div>
          <Notifications.Error class="knit-notif-error" />
          <Notifications.Loading>
            <p class="knit-muted knit-notif-empty">{messages.notifications.loading}</p>
          </Notifications.Loading>
          <Notifications.Empty>
            <p class="knit-muted knit-notif-empty">{messages.notifications.empty}</p>
          </Notifications.Empty>
          <Notifications.List class="knit-notif-list">
            {(n) => (
              <Notifications.Item
                notification={n}
                class={cn("knit-notif-item", !n.readAt && "knit-notif-item-unread")}
              >
                <Notifications.ItemLink
                  notification={n}
                  href={hrefOf(n)}
                  onNavigate={props.onNavigate}
                  class="knit-notif-link"
                >
                  <Show
                    when={n.target}
                    fallback={
                      <span class="knit-muted knit-notif-text">
                        {messages.notifications.unavailable}
                      </span>
                    }
                  >
                    {(target) => (
                      <>
                        <span class="knit-notif-text">{textOf(n)}</span>
                        <Show when={target().excerpt}>
                          <span class="knit-muted knit-notif-excerpt">{target().excerpt}</span>
                        </Show>
                      </>
                    )}
                  </Show>
                  <time class="knit-muted knit-notif-time" dateTime={n.createdAt}>
                    {formatDate(n.createdAt, locale())}
                  </time>
                </Notifications.ItemLink>
              </Notifications.Item>
            )}
          </Notifications.List>
          <Notifications.LoadMore class="knit-btn knit-btn-ghost knit-btn-sm knit-notif-more">
            {(state) =>
              state.isLoadingMore ? messages.notifications.loading : messages.notifications.loadMore
            }
          </Notifications.LoadMore>
        </Notifications.View>
      </Notifications.Content>
    </>
  );
}

/**
 * Bell icon + unread badge + popover with the notification list. Renders nothing when signed out or when the site does not
 * offer a notification list. Place it in the host site's header, etc.
 * Built from `Notifications` and `NotificationSettings` in `@webbel/knit-solid/primitives`
 */
export function KnitNotificationBell(props: KnitNotificationBellProps) {
  return (
    <Notifications.Root
      class={cn("knit-notif", props.class, props.className)}
      pollIntervalMs={props.pollIntervalMs}
    >
      <Bell
        postBasePath={props.postBasePath}
        getPostHref={props.getPostHref}
        onNavigate={props.onNavigate}
      />
    </Notifications.Root>
  );
}
