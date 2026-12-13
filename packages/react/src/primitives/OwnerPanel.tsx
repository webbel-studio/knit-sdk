"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { type KnitOwnerPanelTab, useKnitOwnerPanel, useKnitSession } from "../context/KnitProvider";
import { useOptionalSiteAdminContext } from "./SiteAdmin";

export interface OwnerPanelTriggerRenderState {
  isOpen: boolean;
  /** Number of unprocessed reports */
  openReportsCount: number;
  /** Number of pending replies */
  pendingCount: number;
  /** At least one report or pending reply (decides whether the ⚙ gets a small dot) */
  hasAttention: boolean;
}

export interface OwnerPanelTriggerProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  /** Tab to open (the previous tab if omitted) */
  tab?: KnitOwnerPanelTab;
  /**
   * Button content. Pass a function to receive counts such as unprocessed items.
   * Counts are fetched only inside `SiteAdmin.Root` (0 outside)
   */
  children: ReactNode | ((state: OwnerPanelTriggerRenderState) => ReactNode);
}

/**
 * Button that opens the owner panel. Rendered only for site admins (the owner, and editors where the plan allows).
 * The Provider holds open/close state, so wherever it is placed outside the toolbar, the same panel opens
 */
function OwnerPanelTrigger({ tab, children, onClick, ...rest }: OwnerPanelTriggerProps) {
  const { canManageSite } = useKnitSession();
  const panel = useKnitOwnerPanel();
  const admin = useOptionalSiteAdminContext();
  if (!canManageSite) return null;

  const openReportsCount = admin?.openReportsCount ?? 0;
  const pendingCount = admin?.pendingCount ?? 0;
  const content =
    typeof children === "function"
      ? children({
          isOpen: panel.isOpen,
          openReportsCount,
          pendingCount,
          hasAttention: openReportsCount + pendingCount > 0,
        })
      : children;

  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-expanded={panel.isOpen}
      {...rest}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented) return;
        panel.open(tab);
      }}
    >
      {content}
    </button>
  );
}

export const OwnerPanel = {
  Trigger: OwnerPanelTrigger,
};
