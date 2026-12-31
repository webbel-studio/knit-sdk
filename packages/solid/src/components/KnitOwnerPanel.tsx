import type { KnitSpaceKey, KnitSubscriber } from "@webbel/knit-core";
import { cn } from "@webbel/knit-ui-shared";
import {
  For,
  Match,
  Show,
  Switch,
  batch,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
} from "solid-js";
import {
  type KnitOwnerPanelTab,
  useIsOwnerPanelHost,
  useKnitClient,
  useKnitMessages,
  useKnitOwnerPanel,
  useKnitSession,
  useKnitSite,
  useKnitSpaces,
} from "../context/KnitProvider";
import { useKnitPlanFeatures } from "../hooks/useKnitPlanFeatures";
import { SiteAdmin, useSiteAdminContext } from "../primitives/SiteAdmin";
import { KnitDefaultStyles } from "./KnitDefaultStyles";
import { KnitNotificationSettings } from "./KnitNotificationSettings";
import { KnitOwnerAudience } from "./KnitOwnerAudience";
import { KnitOwnerModeration } from "./KnitOwnerModeration";
import { KnitUpgradeNotice } from "./KnitUpgradeNotice";

export { KnitOwnerAudience } from "./KnitOwnerAudience";
export { KnitOwnerModeration, type KnitOwnerModerationProps } from "./KnitOwnerModeration";

/**
 * Contents of the "Settings" tab: per-space settings (default reply policy, reply depth).
 * Creating and deleting spaces and the post shape are changed only in the Console (the developer's role), so they are not shown here
 */
export function KnitOwnerSettings(props: { onToast?: (message: string) => void }) {
  const m = useKnitMessages();
  const client = useKnitClient();
  const site = useKnitSite();
  const spacesState = useKnitSpaces();
  const admin = useSiteAdminContext();
  const plan = useKnitPlanFeatures();
  const [subscribers, setSubscribers] = createSignal<KnitSubscriber[] | null>(null);
  const [subscribersTotal, setSubscribersTotal] = createSignal(0);
  let subSeq = 0;

  const refreshSubscribers = async () => {
    if (!plan.subscriptions) return;
    const seq = ++subSeq;
    try {
      const res = await client.listAdminSubscribers("site");
      if (seq !== subSeq) return;
      batch(() => {
        setSubscribers(Array.isArray(res?.subscribers) ? res.subscribers : []);
        setSubscribersTotal(typeof res?.count === "number" ? res.count : 0);
      });
    } catch {
      if (seq !== subSeq) return;
      setSubscribers([]);
    }
  };

  createEffect(() => {
    if (plan.subscriptions) void refreshSubscribers();
  });

  const siteSubs = () => site()?.subscriptions;
  const toggleSiteSub = (
    field:
      | "allowSiteSubscription"
      | "allowSpaceSubscription"
      | "allowOwnPostSubscription"
      | "allowOtherPostSubscription",
    flag: "allowSite" | "allowSpace" | "allowOwnPost" | "allowOtherPost",
    input: HTMLInputElement,
  ) => {
    void admin.updateSiteSettings({ [field]: input.checked }).then((ok) => {
      if (!ok) {
        // Not saved: show the saved state again (Solid does not reset an unchanged `checked`)
        input.checked = siteSubs()?.[flag] ?? true;
      } else {
        props.onToast?.(m.ownerPanel.toastSiteSaved);
        if (field === "allowSiteSubscription") void refreshSubscribers();
      }
    });
  };
  const toggles = [
    ["allowSiteSubscription", "allowSite", "allowSiteSubscriptionLabel"],
    ["allowSpaceSubscription", "allowSpace", "allowSpaceSubscriptionLabel"],
    ["allowOwnPostSubscription", "allowOwnPost", "allowOwnPostSubscriptionLabel"],
    ["allowOtherPostSubscription", "allowOtherPost", "allowOtherPostSubscriptionLabel"],
  ] as const;

  return (
    <div class="knit-owner-settings">
      <Show when={admin.error}>
        <p class="knit-error">{admin.error}</p>
      </Show>

      <section class="knit-owner-section">
        <h4 class="knit-owner-section-title">{m.ownerPanel.spacesHeading}</h4>
        <p class="knit-muted">{m.ownerPanel.spacesHint}</p>
        <Show when={!plan.nonPublicSpaces}>
          <KnitUpgradeNotice>{m.upgrade.spaceAccessBody}</KnitUpgradeNotice>
        </Show>
        <SiteAdmin.WidenConfirm onConfirmed={() => props.onToast?.(m.ownerPanel.toastSpaceSaved)} />
        <Switch>
          <Match when={spacesState.spaces === null}>
            <p class="knit-muted">{m.ownerPanel.spacesLoading}</p>
          </Match>
          <Match when={spacesState.spaces?.length === 0}>
            <p class="knit-muted">{m.ownerPanel.spacesEmpty}</p>
          </Match>
          <Match when={spacesState.spaces}>
            {(spaces) => (
              <For each={spaces()}>
                {(space) => (
                  <SiteAdmin.SpaceSettings
                    // Space returned by the server (may be a key not in the `.d.ts`)
                    space={space.key as KnitSpaceKey}
                    onSaved={() => props.onToast?.(m.ownerPanel.toastSpaceSaved)}
                  />
                )}
              </For>
            )}
          </Match>
        </Switch>
      </section>

      <section class="knit-owner-section">
        <h4 class="knit-owner-section-title">{m.ownerPanel.subscriptionsHeading}</h4>
        <p class="knit-muted">{m.ownerPanel.subscriptionsHint}</p>
        <Show when={!plan.subscriptions}>
          <KnitUpgradeNotice>{m.upgrade.subscriptionsBody}</KnitUpgradeNotice>
        </Show>
        <div class="knit-owner-sub-toggles">
          <For each={toggles}>
            {([field, flag, label]) => (
              <label class="knit-owner-field knit-owner-field-check">
                <input
                  type="checkbox"
                  checked={siteSubs()?.[flag] ?? true}
                  disabled={!plan.subscriptions || admin.isSavingSiteSettings}
                  onChange={(e) => toggleSiteSub(field, flag, e.currentTarget)}
                />
                <span>{m.ownerPanel[label]}</span>
              </label>
            )}
          </For>
        </div>
        <Show when={plan.subscriptions}>
          <p class="knit-muted knit-sub-notice">{m.ownerPanel.subscriptionDisableHint}</p>
          <div class="knit-owner-subscribers">
            <h5 class="knit-owner-subsection-title">
              {m.ownerPanel.subscribersHeading}
              {subscribers() !== null
                ? ` (${m.ownerPanel.subscribersCount(subscribersTotal())})`
                : ""}
            </h5>
            <Show
              when={subscribers()}
              fallback={<p class="knit-muted">{m.ownerPanel.subscribersLoading}</p>}
            >
              {(list) => (
                <Show
                  when={list().length > 0}
                  fallback={<p class="knit-muted">{m.ownerPanel.subscribersEmpty}</p>}
                >
                  <ul class="knit-owner-subscribers-list">
                    <For each={list()}>
                      {(sub) => (
                        <li class="knit-owner-subscriber-item">
                          <span class="knit-owner-subscriber-user">
                            <Show when={sub.image}>
                              <img
                                src={sub.image ?? ""}
                                alt=""
                                class="knit-avatar knit-avatar-sm"
                              />
                            </Show>
                            <span>{sub.name}</span>
                          </span>
                          <Show when={sub.handle}>
                            <span class="knit-muted">@{sub.handle}</span>
                          </Show>
                        </li>
                      )}
                    </For>
                  </ul>
                </Show>
              )}
            </Show>
          </div>
        </Show>
      </section>
    </div>
  );
}

/** Contents of the "Export" tab */
export function KnitOwnerExport(props: { onToast?: (message: string) => void }) {
  const m = useKnitMessages();
  return (
    <div class="knit-owner-settings">
      <p class="knit-muted">{m.ownerPanel.exportHint}</p>
      <div>
        <SiteAdmin.ExportTrigger
          class="knit-btn knit-btn-secondary knit-btn-sm"
          onExported={() => props.onToast?.(m.postList.toastExported)}
        >
          {(state) => (state.isExporting ? m.postList.exporting : m.postList.export)}
        </SiteAdmin.ExportTrigger>
      </div>
    </div>
  );
}

export interface KnitOwnerPanelProps {
  postBasePath?: string;
  getPostHref?: (slug: string) => string;
  /** After approval, rejection, report handling or unblocking (to refetch lists and comment sections) */
  onModerationChanged?: () => void;
}

/**
 * Owner panel (modal). The Provider holds open/close state (`useKnitOwnerPanel()`), so calling `open()` from anywhere
 * opens the panel placed on the page. Place it inside `SiteAdmin.Root`. If several are placed (e.g. several lists),
 * only the first one mounted renders, and its props are used. On a page without a panel, nothing opens.
 * Tabs are settings, moderation, notifications and export, backed by `KnitOwnerSettings` / `KnitOwnerModeration` /
 * `KnitNotificationSettings` / `KnitOwnerExport`, which can also be placed in your own modal or page.
 * Notification settings appear on every plan (even on Free with no bell, you can turn stopped report emails back on here)
 */
export function KnitOwnerPanel(props: KnitOwnerPanelProps) {
  const m = useKnitMessages();
  const session = useKnitSession();
  const panel = useKnitOwnerPanel();
  const admin = useSiteAdminContext();
  const plan = useKnitPlanFeatures();
  const [toast, setToast] = createSignal<string | null>(null);

  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => {
    if (toastTimer) clearTimeout(toastTimer);
  });
  const showToast = (message: string) => {
    setToast(message);
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3500);
  };

  const isHost = useIsOwnerPanelHost();
  const isVisible = createMemo(() => isHost() && panel.isOpen && session.canManageSite);

  // Move focus into the panel on open, and return it to where it was before on close
  let panelRef: HTMLDivElement | undefined;
  createEffect(() => {
    if (!isVisible()) return;
    const previous = document.activeElement;
    panelRef?.focus();
    onCleanup(() => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    });
  });

  createEffect(() => {
    if (!panel.isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      // While an attachment zoom is open, Escape closes only the zoom
      if (e.key !== "Escape" || document.querySelector(".knit-lightbox-backdrop")) return;
      panel.close();
    };
    window.addEventListener("keydown", onKeyDown);
    onCleanup(() => window.removeEventListener("keydown", onKeyDown));
  });

  // Close when the user is no longer an admin (e.g. logout). Export is owner-only, so an editor on that tab goes back to settings
  createEffect(() => {
    if (!session.canManageSite && panel.isOpen) panel.close();
  });
  createEffect(() => {
    if (!session.isOwner && panel.tab === "export") panel.setTab("settings");
  });

  const tabs = createMemo<{ id: KnitOwnerPanelTab; label: string; count?: number }[]>(() => [
    { id: "settings", label: m.ownerPanel.tabSettings },
    {
      id: "moderation",
      label: m.ownerPanel.tabModeration,
      count: admin.openReportsCount + admin.pendingCount,
    },
    { id: "notifications", label: m.ownerPanel.tabNotifications },
    { id: "members", label: m.ownerPanel.tabMembers },
    ...(session.isOwner ? [{ id: "export" as const, label: m.ownerPanel.tabExport }] : []),
  ]);

  return (
    <Show when={isVisible()}>
      <KnitDefaultStyles />
      <dialog open class="knit-modal-backdrop" aria-label={m.ownerPanel.dialogAriaLabel}>
        <button
          type="button"
          class="knit-modal-dismiss"
          onClick={() => panel.close()}
          aria-label={m.ownerPanel.closeBackdropAriaLabel}
        />
        <div
          ref={(el) => {
            panelRef = el;
          }}
          tabIndex={-1}
          class="knit-modal-panel knit-owner-panel"
        >
          <header class="knit-modal-header">
            <h3 class="knit-modal-title">{m.ownerPanel.title}</h3>
            <button
              type="button"
              class="knit-btn knit-btn-ghost knit-btn-xs"
              aria-label={m.common.close}
              onClick={() => panel.close()}
            >
              ✕
            </button>
          </header>

          <nav class="knit-drawer-tabs" aria-label={m.ownerPanel.navAriaLabel}>
            <For each={tabs()}>
              {(item) => (
                <button
                  type="button"
                  class={cn("knit-drawer-tab", panel.tab === item.id && "knit-drawer-tab-active")}
                  aria-current={panel.tab === item.id ? "page" : undefined}
                  onClick={() => panel.setTab(item.id)}
                >
                  {item.label}
                  <Show when={item.count}>
                    <span class="knit-tab-count">{item.count}</span>
                  </Show>
                </button>
              )}
            </For>
          </nav>

          <div class="knit-owner-panel-content">
            <Show when={toast()}>
              <output class="knit-toast">{toast()}</output>
            </Show>
            <Switch>
              <Match when={panel.tab === "settings"}>
                <KnitOwnerSettings onToast={showToast} />
              </Match>
              <Match when={panel.tab === "moderation"}>
                <KnitOwnerModeration
                  postBasePath={props.postBasePath}
                  getPostHref={props.getPostHref}
                  onOpenCountChange={admin.setOpenReportsCount}
                  onPendingCountChange={admin.setPendingCount}
                  onModerationChanged={props.onModerationChanged}
                />
              </Match>
              <Match when={panel.tab === "notifications"}>
                <Show when={!plan.inAppNotifications}>
                  <KnitUpgradeNotice>{m.upgrade.notificationsBody}</KnitUpgradeNotice>
                </Show>
                <KnitNotificationSettings />
              </Match>
              <Match when={panel.tab === "members"}>
                <KnitOwnerAudience onToast={showToast} />
              </Match>
              <Match when={true}>
                <KnitOwnerExport onToast={showToast} />
              </Match>
            </Switch>
          </div>
        </div>
      </dialog>
    </Show>
  );
}
