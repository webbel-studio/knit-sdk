import type { KnitNotification } from "@webbel/knit-core";
import {
  type JSX,
  Show,
  createContext,
  createEffect,
  createSignal,
  createUniqueId,
  mergeProps,
  onCleanup,
  splitProps,
  useContext,
} from "solid-js";
import {
  type UseKnitNotificationsOptions,
  type UseKnitNotificationsResult,
  useKnitNotifications,
} from "../hooks/useKnitNotifications";
import { callEventHandler, mergeClass, renderChild } from "./internal";
import { KeyedById } from "./keyed";

interface ClassProps {
  class?: string;
  /** Also accepted for copy-paste parity with React; merged into `class` */
  className?: string;
}

export type NotificationsView = "list" | "settings";

export interface NotificationsContextValue extends UseKnitNotificationsResult {
  open: boolean;
  setOpen: (open: boolean) => void;
  view: NotificationsView;
  setView: (view: NotificationsView) => void;
  panelId: string;
}

const NotificationsContext = createContext<NotificationsContextValue | null>(null);

/** The notification list state. A getter object: do not destructure it. */
export function useNotificationsContext(): NotificationsContextValue {
  const ctx = useContext(NotificationsContext);
  if (!ctx) {
    throw new Error("Notifications.* components must be used within <Notifications.Root>.");
  }
  return ctx;
}

export interface NotificationsRootProps
  extends UseKnitNotificationsOptions,
    Omit<JSX.HTMLAttributes<HTMLDivElement>, "children">,
    ClassProps {
  children: JSX.Element;
  /** Open the panel from the start (e.g. when the whole page is the notification list) */
  defaultOpen?: boolean;
}

/**
 * State and open/close of the notification list. Renders nothing when signed out or when the site does not offer the list.
 * If `loadList` is omitted, the list is fetched only when the panel opens
 */
function NotificationsRoot(props: NotificationsRootProps) {
  const [local, options, rest] = splitProps(
    props,
    ["children", "defaultOpen", "class", "className"],
    ["pageSize", "pollIntervalMs", "loadList"],
  );
  const [open, setOpen] = createSignal(local.defaultOpen ?? false);
  const [view, setView] = createSignal<NotificationsView>("list");
  let rootRef: HTMLDivElement | undefined;
  const panelId = createUniqueId();
  const state = useKnitNotifications(() => ({
    pageSize: options.pageSize,
    pollIntervalMs: options.pollIntervalMs,
    loadList: options.loadList ?? open(),
  }));

  createEffect(() => {
    if (!open()) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef && !rootRef.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    onCleanup(() => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    });
  });

  const value = mergeProps(state, {
    get open() {
      return open();
    },
    setOpen,
    get view() {
      return view();
    },
    setView,
    panelId,
  }) as NotificationsContextValue;

  return (
    <Show when={state.isAvailable}>
      <NotificationsContext.Provider value={value}>
        <div
          {...rest}
          class={mergeClass(local)}
          ref={(el) => {
            rootRef = el;
          }}
        >
          {local.children}
        </div>
      </NotificationsContext.Provider>
    </Show>
  );
}

type ButtonProps = JSX.ButtonHTMLAttributes<HTMLButtonElement> & ClassProps;

/** Button that opens and closes the panel. Returns to the list view each time it opens */
function NotificationsTrigger(props: ButtonProps) {
  const [local, rest] = splitProps(props, ["onClick", "class", "className"]);
  const ctx = useNotificationsContext();
  return (
    <button
      type="button"
      aria-expanded={ctx.open}
      aria-controls={ctx.open ? ctx.panelId : undefined}
      {...rest}
      class={mergeClass(local)}
      onClick={(e) => {
        callEventHandler(local.onClick, e);
        ctx.setView("list");
        ctx.setOpen(!ctx.open);
      }}
    />
  );
}

/** Shown only when there are unread items */
function NotificationsBadge(
  props: Omit<JSX.HTMLAttributes<HTMLSpanElement>, "children"> &
    ClassProps & {
      children?: (unreadCount: number) => JSX.Element;
    },
) {
  const [local, rest] = splitProps(props, ["children", "class", "className"]);
  const ctx = useNotificationsContext();
  return (
    <Show when={ctx.unreadCount !== 0}>
      <span {...rest} class={mergeClass(local)}>
        {local.children ? local.children(ctx.unreadCount) : ctx.unreadCount}
      </span>
    </Show>
  );
}

/** Panel shown only while open */
function NotificationsContent(props: JSX.HTMLAttributes<HTMLElement> & ClassProps) {
  const [local, rest] = splitProps(props, ["class", "className"]);
  const ctx = useNotificationsContext();
  return (
    <Show when={ctx.open}>
      <section {...rest} class={mergeClass(local)} id={ctx.panelId} />
    </Show>
  );
}

/** Screen inside the panel (list, settings). Shown only when selected */
function NotificationsViewPart(props: { name: NotificationsView; children: JSX.Element }) {
  const ctx = useNotificationsContext();
  return <Show when={ctx.view === props.name}>{props.children}</Show>;
}

function NotificationsViewTrigger(props: ButtonProps & { view: NotificationsView }) {
  const [local, rest] = splitProps(props, ["view", "onClick", "class", "className"]);
  const ctx = useNotificationsContext();
  return (
    <button
      type="button"
      {...rest}
      class={mergeClass(local)}
      onClick={(e) => {
        callEventHandler(local.onClick, e);
        ctx.setView(local.view);
      }}
    />
  );
}

function NotificationsMarkAllRead(props: ButtonProps) {
  const [local, rest] = splitProps(props, ["onClick", "disabled", "class", "className"]);
  const ctx = useNotificationsContext();
  return (
    <button
      type="button"
      {...rest}
      class={mergeClass(local)}
      disabled={local.disabled ?? ctx.unreadCount === 0}
      onClick={(e) => {
        callEventHandler(local.onClick, e);
        void ctx.markAllRead();
      }}
    />
  );
}

function NotificationsList(
  props: Omit<JSX.HTMLAttributes<HTMLUListElement>, "children"> &
    ClassProps & {
      children: (notification: KnitNotification) => JSX.Element;
    },
) {
  const [local, rest] = splitProps(props, ["children", "class", "className"]);
  const ctx = useNotificationsContext();
  return (
    <Show when={ctx.items.length > 0}>
      <ul {...rest} class={mergeClass(local)}>
        <KeyedById each={ctx.items}>{(n) => local.children(n)}</KeyedById>
      </ul>
    </Show>
  );
}

function NotificationsListItem(
  props: JSX.LiHTMLAttributes<HTMLLIElement> & ClassProps & { notification: KnitNotification },
) {
  const [local, rest] = splitProps(props, ["notification", "class", "className"]);
  return (
    <li
      data-notification-kind={local.notification.kind}
      data-unread={local.notification.readAt ? undefined : ""}
      {...rest}
      class={mergeClass(local)}
    />
  );
}

export interface NotificationsItemLinkProps
  extends Omit<JSX.AnchorHTMLAttributes<HTMLElement>, "href">,
    ClassProps {
  notification: KnitNotification;
  /** Target page. Without it the item is a button, and pressing it marks it read */
  href?: string;
  /** Handle plain left clicks (no modifier keys) yourself (e.g. SPA navigation) */
  onNavigate?: (href: string, notification: KnitNotification) => void;
}

/** The clickable part of one notification. Pressing it marks it read and closes the panel */
function NotificationsItemLink(props: NotificationsItemLinkProps) {
  const [local, rest] = splitProps(props, [
    "notification",
    "href",
    "onNavigate",
    "children",
    "onClick",
    "class",
    "className",
  ]);
  const ctx = useNotificationsContext();

  const handleAnchorClick: JSX.EventHandler<HTMLAnchorElement, MouseEvent> = (e) => {
    callEventHandler(local.onClick as JSX.EventHandlerUnion<HTMLAnchorElement, MouseEvent>, e);
    void ctx.markRead(local.notification.id);
    // Leave open-in-new-tab actions to the browser
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const href = local.href;
    if (local.onNavigate && href) {
      e.preventDefault();
      local.onNavigate(href, local.notification);
    }
    ctx.setOpen(false);
  };

  return (
    <Show
      when={local.href}
      fallback={
        // Link-only attributes such as target and rel mean nothing on a button
        <ItemButton
          rest={rest}
          class={mergeClass(local)}
          onClick={(e) => {
            callEventHandler(
              local.onClick as JSX.EventHandlerUnion<HTMLButtonElement, MouseEvent>,
              e,
            );
            void ctx.markRead(local.notification.id);
          }}
        >
          {local.children}
        </ItemButton>
      }
    >
      {(href) => (
        <a
          {...(rest as JSX.AnchorHTMLAttributes<HTMLAnchorElement>)}
          class={mergeClass(local)}
          href={href()}
          onClick={handleAnchorClick}
        >
          {local.children}
        </a>
      )}
    </Show>
  );
}

function ItemButton(props: {
  rest: JSX.AnchorHTMLAttributes<HTMLElement>;
  class: string | undefined;
  onClick: JSX.EventHandler<HTMLButtonElement, MouseEvent>;
  children: JSX.Element;
}) {
  const [, common] = splitProps(props.rest, ["target", "rel", "download"]);
  return (
    <button
      {...(common as JSX.ButtonHTMLAttributes<HTMLButtonElement>)}
      class={props.class}
      type="button"
      onClick={props.onClick}
    >
      {props.children}
    </button>
  );
}

function NotificationsLoading(props: { children: JSX.Element }) {
  const ctx = useNotificationsContext();
  return <Show when={ctx.isLoading && ctx.items.length === 0}>{props.children}</Show>;
}

function NotificationsEmpty(props: { children: JSX.Element }) {
  const ctx = useNotificationsContext();
  return <Show when={!ctx.isLoading && ctx.items.length === 0}>{props.children}</Show>;
}

function NotificationsError(props: ClassProps) {
  const ctx = useNotificationsContext();
  return (
    <Show when={ctx.error}>
      {(error) => (
        <p role="alert" class={mergeClass(props)}>
          {error()}
        </p>
      )}
    </Show>
  );
}

function NotificationsLoadMore(
  props: Omit<ButtonProps, "children"> & {
    children: JSX.Element | ((state: { isLoadingMore: boolean }) => JSX.Element);
  },
) {
  const [local, rest] = splitProps(props, [
    "children",
    "onClick",
    "disabled",
    "class",
    "className",
  ]);
  const ctx = useNotificationsContext();
  const state = {
    get isLoadingMore() {
      return ctx.isLoadingMore;
    },
  };
  return (
    <Show when={ctx.hasMore}>
      <button
        type="button"
        {...rest}
        class={mergeClass(local)}
        disabled={local.disabled ?? ctx.isLoadingMore}
        onClick={(e) => {
          callEventHandler(local.onClick, e);
          void ctx.loadMore();
        }}
      >
        {renderChild(local.children, state)}
      </button>
    </Show>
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
