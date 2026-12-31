import { type JSX, Show, splitProps } from "solid-js";
import { type KnitOwnerPanelTab, useKnitOwnerPanel, useKnitSession } from "../context/KnitProvider";
import { useOptionalSiteAdminContext } from "./SiteAdmin";
import { callEventHandler, mergeClass, renderChild } from "./internal";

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
  extends Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  /** Tab to open (the previous tab if omitted) */
  tab?: KnitOwnerPanelTab;
  class?: string;
  /** Also accepted for copy-paste parity with React; merged into `class` */
  className?: string;
  /**
   * Button content. Pass a function to receive counts such as unprocessed items (a getter object: do not destructure it).
   * Counts are fetched only inside `SiteAdmin.Root` (0 outside)
   */
  children: JSX.Element | ((state: OwnerPanelTriggerRenderState) => JSX.Element);
}

/**
 * Button that opens the owner panel. Rendered only for site admins (the owner, and editors where the plan allows).
 * The Provider holds open/close state, so wherever it is placed outside the toolbar, the same panel opens
 */
function OwnerPanelTrigger(props: OwnerPanelTriggerProps) {
  const [local, rest] = splitProps(props, ["tab", "children", "onClick", "class", "className"]);
  const session = useKnitSession();
  const panel = useKnitOwnerPanel();
  const admin = useOptionalSiteAdminContext();

  const state: OwnerPanelTriggerRenderState = {
    get isOpen() {
      return panel.isOpen;
    },
    get openReportsCount() {
      return admin?.openReportsCount ?? 0;
    },
    get pendingCount() {
      return admin?.pendingCount ?? 0;
    },
    get hasAttention() {
      return state.openReportsCount + state.pendingCount > 0;
    },
  };

  return (
    <Show when={session.canManageSite}>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={panel.isOpen}
        {...rest}
        class={mergeClass(local)}
        onClick={(e) => {
          callEventHandler(local.onClick, e);
          if (e.defaultPrevented) return;
          panel.open(local.tab);
        }}
      >
        {renderChild(local.children, state)}
      </button>
    </Show>
  );
}

export const OwnerPanel = {
  Trigger: OwnerPanelTrigger,
};
