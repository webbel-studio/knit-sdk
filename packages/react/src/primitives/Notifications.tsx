"use client";

import type { KnitNotification } from "@webbel/knit-core";
import {
  type AnchorHTMLAttributes,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type LiHTMLAttributes,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type Ref,
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import {
  type UseKnitNotificationsOptions,
  type UseKnitNotificationsResult,
  useKnitNotifications,
} from "../hooks/useKnitNotifications";

export type NotificationsView = "list" | "settings";

export interface NotificationsContextValue extends UseKnitNotificationsResult {
  open: boolean;
  setOpen: (open: boolean) => void;
  view: NotificationsView;
  setView: (view: NotificationsView) => void;
  panelId: string;
}

const NotificationsContext = createContext<NotificationsContextValue | null>(null);

export function useNotificationsContext(): NotificationsContextValue {
  const ctx = useContext(NotificationsContext);
  if (!ctx) {
    throw new Error("Notifications.* components must be used within <Notifications.Root>.");
  }
  return ctx;
}

export interface NotificationsRootProps
  extends UseKnitNotificationsOptions,
    HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  /** Open the panel from the start (e.g. when the whole page is the notification list) */
  defaultOpen?: boolean;
}

/**
 * State and open/close of the notification list. Renders nothing when signed out or when the site does not offer the list.
 * If `loadList` is omitted, the list is fetched only when the panel opens
 */
function NotificationsRoot({
  children,
  defaultOpen = false,
  pageSize,
  pollIntervalMs,
  loadList,
  ...rest
}: NotificationsRootProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [view, setView] = useState<NotificationsView>("list");
  const rootRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const state = useKnitNotifications({ pageSize, pollIntervalMs, loadList: loadList ?? open });

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (!state.isAvailable) return null;

  return (
    <NotificationsContext.Provider value={{ ...state, open, setOpen, view, setView, panelId }}>
      <div {...rest} ref={rootRef}>
        {children}
      </div>
    </NotificationsContext.Provider>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement>;

/** Button that opens and closes the panel. Returns to the list view each time it opens */
function NotificationsTrigger({ onClick, ...rest }: ButtonProps) {
  const { open, setOpen, setView, panelId } = useNotificationsContext();
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={open ? panelId : undefined}
      {...rest}
      onClick={(e) => {
        onClick?.(e);
        setView("list");
        setOpen(!open);
      }}
    />
  );
}

/** Shown only when there are unread items */
function NotificationsBadge({
  children,
  ...rest
}: Omit<HTMLAttributes<HTMLSpanElement>, "children"> & {
  children?: (unreadCount: number) => ReactNode;
}) {
  const { unreadCount } = useNotificationsContext();
  if (unreadCount === 0) return null;
  return <span {...rest}>{children ? children(unreadCount) : unreadCount}</span>;
}

/** Panel shown only while open */
function NotificationsContent({
  ref,
  ...rest
}: HTMLAttributes<HTMLElement> & { ref?: Ref<HTMLElement> }) {
  const { open, panelId } = useNotificationsContext();
  if (!open) return null;
  return <section {...rest} id={panelId} ref={ref} />;
}

/** Screen inside the panel (list, settings). Shown only when selected */
function NotificationsViewPart({
  name,
  children,
}: {
  name: NotificationsView;
  children: ReactNode;
}) {
  const { view } = useNotificationsContext();
  return view === name ? <>{children}</> : null;
}

function NotificationsViewTrigger({
  view,
  onClick,
  ...rest
}: ButtonProps & { view: NotificationsView }) {
  const { setView } = useNotificationsContext();
  return (
    <button
      type="button"
      {...rest}
      onClick={(e) => {
        onClick?.(e);
        setView(view);
      }}
    />
  );
}

function NotificationsMarkAllRead({ onClick, disabled, ...rest }: ButtonProps) {
  const { unreadCount, markAllRead } = useNotificationsContext();
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled ?? unreadCount === 0}
      onClick={(e) => {
        onClick?.(e);
        void markAllRead();
      }}
    />
  );
}

function NotificationsList({
  children,
  ...rest
}: Omit<HTMLAttributes<HTMLUListElement>, "children"> & {
  children: (notification: KnitNotification) => ReactNode;
}) {
  const { items } = useNotificationsContext();
  if (items.length === 0) return null;
  return <ul {...rest}>{items.map((n) => children(n))}</ul>;
}

function NotificationsListItem({
  notification,
  ...rest
}: LiHTMLAttributes<HTMLLIElement> & { notification: KnitNotification }) {
  return (
    <li
      data-notification-kind={notification.kind}
      data-unread={notification.readAt ? undefined : ""}
      {...rest}
    />
  );
}

export interface NotificationsItemLinkProps
  extends Omit<AnchorHTMLAttributes<HTMLElement>, "href"> {
  notification: KnitNotification;
  /** Target page. Without it the item is a button, and pressing it marks it read */
  href?: string;
  /** Handle plain left clicks (no modifier keys) yourself (e.g. SPA navigation) */
  onNavigate?: (href: string, notification: KnitNotification) => void;
}

/** The clickable part of one notification. Pressing it marks it read and closes the panel */
function NotificationsItemLink({
  notification,
  href,
  onNavigate,
  children,
  onClick,
  ...rest
}: NotificationsItemLinkProps) {
  const { markRead, setOpen } = useNotificationsContext();
  if (!href) {
    // Link-only attributes such as target and rel mean nothing on a button
    const { target, rel, download, ...common } = rest;
    return (
      <button
        {...common}
        type="button"
        onClick={(e) => {
          onClick?.(e);
          void markRead(notification.id);
        }}
      >
        {children}
      </button>
    );
  }
  const handleClick = (e: ReactMouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    void markRead(notification.id);
    // Leave open-in-new-tab actions to the browser
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (onNavigate) {
      e.preventDefault();
      onNavigate(href, notification);
    }
    setOpen(false);
  };
  return (
    <a {...rest} href={href} onClick={handleClick}>
      {children}
    </a>
  );
}

function NotificationsLoading({ children }: { children: ReactNode }) {
  const { isLoading, items } = useNotificationsContext();
  return isLoading && items.length === 0 ? <>{children}</> : null;
}

function NotificationsEmpty({ children }: { children: ReactNode }) {
  const { isLoading, items } = useNotificationsContext();
  return !isLoading && items.length === 0 ? <>{children}</> : null;
}

function NotificationsError({ className }: { className?: string }) {
  const { error } = useNotificationsContext();
  if (!error) return null;
  return (
    <p role="alert" className={className}>
      {error}
    </p>
  );
}

function NotificationsLoadMore({
  children,
  onClick,
  disabled,
  ...rest
}: Omit<ButtonProps, "children"> & {
  children: ReactNode | ((state: { isLoadingMore: boolean }) => ReactNode);
}) {
  const { hasMore, isLoadingMore, loadMore } = useNotificationsContext();
  if (!hasMore) return null;
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled ?? isLoadingMore}
      onClick={(e) => {
        onClick?.(e);
        void loadMore();
      }}
    >
      {typeof children === "function" ? children({ isLoadingMore }) : children}
    </button>
  );
}

export const Notifications = {
  Root: NotificationsRoot,
  Trigger: NotificationsTrigger,
  Badge: NotificationsBadge,
  Content: NotificationsContent,
  View: NotificationsViewPart,
  ViewTrigger: NotificationsViewTrigger,
  MarkAllRead: NotificationsMarkAllRead,
  List: NotificationsList,
  Item: NotificationsListItem,
  ItemLink: NotificationsItemLink,
  Loading: NotificationsLoading,
  Empty: NotificationsEmpty,
  Error: NotificationsError,
  LoadMore: NotificationsLoadMore,
};
