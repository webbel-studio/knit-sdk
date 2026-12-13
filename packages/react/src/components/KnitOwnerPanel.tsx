"use client";

import type { KnitSpaceKey } from "@webbel/knit-core";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  type KnitOwnerPanelTab,
  useIsOwnerPanelHost,
  useKnitMessages,
  useKnitOwnerPanel,
  useKnitSession,
  useKnitSpaces,
} from "../context/KnitProvider";
import { useKnitPlanFeatures } from "../hooks/useKnitPlanFeatures";
import { SiteAdmin, useSiteAdminContext } from "../primitives/SiteAdmin";
import { cn } from "../utils/cn";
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
export function KnitOwnerSettings({ onToast }: { onToast?: (message: string) => void }) {
  const m = useKnitMessages();
  const { spaces } = useKnitSpaces();
  const { error } = useSiteAdminContext();
  const { nonPublicSpaces } = useKnitPlanFeatures();

  return (
    <div className="knit-owner-settings">
      {error ? <p className="knit-error">{error}</p> : null}

      <section className="knit-owner-section">
        <h4 className="knit-owner-section-title">{m.ownerPanel.spacesHeading}</h4>
        <p className="knit-muted">{m.ownerPanel.spacesHint}</p>
        {nonPublicSpaces ? null : (
          <KnitUpgradeNotice>{m.upgrade.spaceAccessBody}</KnitUpgradeNotice>
        )}
        <SiteAdmin.WidenConfirm onConfirmed={() => onToast?.(m.ownerPanel.toastSpaceSaved)} />
        {spaces === null ? (
          <p className="knit-muted">{m.ownerPanel.spacesLoading}</p>
        ) : spaces.length === 0 ? (
          <p className="knit-muted">{m.ownerPanel.spacesEmpty}</p>
        ) : (
          spaces.map((space) => (
            <SiteAdmin.SpaceSettings
              key={space.key}
              // Space returned by the server (may be a key not in the `.d.ts`)
              space={space.key as KnitSpaceKey}
              onSaved={() => onToast?.(m.ownerPanel.toastSpaceSaved)}
            />
          ))
        )}
      </section>
    </div>
  );
}

/** Contents of the "Export" tab */
export function KnitOwnerExport({ onToast }: { onToast?: (message: string) => void }) {
  const m = useKnitMessages();
  return (
    <div className="knit-owner-settings">
      <p className="knit-muted">{m.ownerPanel.exportHint}</p>
      <div>
        <SiteAdmin.ExportTrigger
          className="knit-btn knit-btn-secondary knit-btn-sm"
          onExported={() => onToast?.(m.postList.toastExported)}
        >
          {({ isExporting }) => (isExporting ? m.postList.exporting : m.postList.export)}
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
export function KnitOwnerPanel({
  postBasePath,
  getPostHref,
  onModerationChanged,
}: KnitOwnerPanelProps) {
  const m = useKnitMessages();
  const { canManageSite, isOwner } = useKnitSession();
  const { isOpen, tab, close, setTab } = useKnitOwnerPanel();
  const { openReportsCount, setOpenReportsCount, pendingCount, setPendingCount } =
    useSiteAdminContext();
  const { inAppNotifications } = useKnitPlanFeatures();
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3500);
  }, []);

  const isHost = useIsOwnerPanelHost();
  const isVisible = isHost && isOpen && canManageSite;

  // Move focus into the panel on open, and return it to where it was before on close
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!isVisible) return;
    const previous = document.activeElement;
    panelRef.current?.focus();
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, [isVisible]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      // While an attachment zoom is open, Escape closes only the zoom
      if (e.key !== "Escape" || document.querySelector(".knit-lightbox-backdrop")) return;
      close();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, close]);

  // Close when the user is no longer an admin (e.g. logout). Export is owner-only, so an editor on that tab goes back to settings
  useEffect(() => {
    if (!canManageSite && isOpen) close();
  }, [canManageSite, isOpen, close]);
  useEffect(() => {
    if (!isOwner && tab === "export") setTab("settings");
  }, [isOwner, tab, setTab]);

  if (!isVisible) return null;

  const tabs: { id: KnitOwnerPanelTab; label: string; count?: number }[] = [
    { id: "settings", label: m.ownerPanel.tabSettings },
    {
      id: "moderation",
      label: m.ownerPanel.tabModeration,
      count: openReportsCount + pendingCount,
    },
    { id: "notifications", label: m.ownerPanel.tabNotifications },
    { id: "members", label: m.ownerPanel.tabMembers },
    ...(isOwner ? [{ id: "export" as const, label: m.ownerPanel.tabExport }] : []),
  ];

  return (
    <>
      <KnitDefaultStyles />
      <dialog open className="knit-modal-backdrop" aria-label={m.ownerPanel.dialogAriaLabel}>
        <button
          type="button"
          className="knit-modal-dismiss"
          onClick={close}
          aria-label={m.ownerPanel.closeBackdropAriaLabel}
        />
        <div ref={panelRef} tabIndex={-1} className="knit-modal-panel knit-owner-panel">
          <header className="knit-modal-header">
            <h3 className="knit-modal-title">{m.ownerPanel.title}</h3>
            <button
              type="button"
              className="knit-btn knit-btn-ghost knit-btn-xs"
              aria-label={m.common.close}
              onClick={close}
            >
              ✕
            </button>
          </header>

          <nav className="knit-drawer-tabs" aria-label={m.ownerPanel.navAriaLabel}>
            {tabs.map((item) => (
              <button
                key={item.id}
                type="button"
                className={cn("knit-drawer-tab", tab === item.id && "knit-drawer-tab-active")}
                aria-current={tab === item.id ? "page" : undefined}
                onClick={() => setTab(item.id)}
              >
                {item.label}
                {item.count ? <span className="knit-tab-count">{item.count}</span> : null}
              </button>
            ))}
          </nav>

          <div className="knit-owner-panel-content">
            {toast ? <output className="knit-toast">{toast}</output> : null}
            {tab === "settings" ? (
              <KnitOwnerSettings onToast={showToast} />
            ) : tab === "moderation" ? (
              <KnitOwnerModeration
                postBasePath={postBasePath}
                getPostHref={getPostHref}
                onOpenCountChange={setOpenReportsCount}
                onPendingCountChange={setPendingCount}
                onModerationChanged={onModerationChanged}
              />
            ) : tab === "notifications" ? (
              <>
                {inAppNotifications ? null : (
                  <KnitUpgradeNotice>{m.upgrade.notificationsBody}</KnitUpgradeNotice>
                )}
                <KnitNotificationSettings />
              </>
            ) : tab === "members" ? (
              <KnitOwnerAudience onToast={showToast} />
            ) : (
              <KnitOwnerExport onToast={showToast} />
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}
