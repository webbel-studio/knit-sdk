"use client";

import {
  KNIT_MAX_REPLY_DEPTH_LIMIT,
  KNIT_REPLY_POLICIES,
  KNIT_SPACE_LOCKED_MODES,
  KNIT_SPACE_READABLE_BY,
  KNIT_SPACE_WRITABLE_BY,
  type KnitExportPayload,
  type KnitReplyPolicy,
  type KnitSpace,
  type KnitSpaceKey,
} from "@webbel/knit-core";
import {
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  createContext,
  useContext,
  useEffect,
  useRef,
} from "react";
import {
  useKnitMessages,
  useKnitSession,
  useKnitSite,
  useKnitSpaces,
} from "../context/KnitProvider";
import { useKnitPlanFeatures } from "../hooks/useKnitPlanFeatures";
import {
  type UseKnitSiteAdminOptions,
  type UseKnitSiteAdminResult,
  useKnitSiteAdmin,
} from "../hooks/useKnitSiteAdmin";

export type SiteAdminContextValue = UseKnitSiteAdminResult;

const SiteAdminContext = createContext<SiteAdminContextValue | null>(null);

export function useSiteAdminContext(): SiteAdminContextValue {
  const ctx = useContext(SiteAdminContext);
  if (!ctx) {
    throw new Error("SiteAdmin.* components must be used within <SiteAdmin.Root>.");
  }
  return ctx;
}

/** Version that returns null outside `SiteAdmin.Root` (for parts that optionally read only the counts) */
export function useOptionalSiteAdminContext(): SiteAdminContextValue | null {
  return useContext(SiteAdminContext);
}

export interface SiteAdminRootProps extends UseKnitSiteAdminOptions {
  children: ReactNode;
}

function SiteAdminRoot({ enableAdminShortcut, children }: SiteAdminRootProps) {
  const state = useKnitSiteAdmin({ enableAdminShortcut });
  return <SiteAdminContext.Provider value={state}>{children}</SiteAdminContext.Provider>;
}

export interface SiteAdminExportTriggerProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  /** When true, the fetched JSON is downloaded automatically (default: true) */
  autoDownload?: boolean;
  onExported?: (payload: KnitExportPayload) => void;
  children: ReactNode | ((state: { isExporting: boolean }) => ReactNode);
}

function SiteAdminExportTrigger({
  autoDownload = true,
  onExported,
  disabled,
  onClick,
  children,
  ...rest
}: SiteAdminExportTriggerProps) {
  const { isOwner } = useKnitSession();
  const { isExporting, exportData } = useSiteAdminContext();

  if (!isOwner) return null;

  const content = typeof children === "function" ? children({ isExporting }) : children;

  return (
    <button
      type="button"
      {...rest}
      disabled={disabled ?? isExporting}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented) return;
        void exportData().then((payload) => {
          if (!payload) return;
          if (autoDownload) {
            const blob = new Blob([JSON.stringify(payload, null, 2)], {
              type: "application/json",
            });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `knit-export-${payload.site.id}-${new Date().toISOString().slice(0, 10)}.json`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
          }
          onExported?.(payload);
        });
      }}
    >
      {content}
    </button>
  );
}

export interface SiteAdminSpaceSelectProps
  extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "value" | "onChange" | "children"> {
  /** Key of the space whose settings change */
  space: KnitSpaceKey;
  onSaved?: () => void;
}

/** Choose the space's default reply policy (the default for root posts created from now on. Existing posts do not change) */
function SiteAdminDefaultReplyPolicySelect({
  space,
  onSaved,
  disabled,
  ...rest
}: SiteAdminSpaceSelectProps) {
  const { canManageSite } = useKnitSession();
  const { getSpace } = useKnitSpaces();
  const m = useKnitMessages();
  const { approvalReplyPolicy } = useKnitPlanFeatures();
  const { updateSpaceSettings, savingSpaceKey } = useSiteAdminContext();
  const current = getSpace(space);
  if (!canManageSite || !current) return null;
  return (
    <select
      {...rest}
      value={current.defaultReplyPolicy}
      disabled={disabled ?? savingSpaceKey !== null}
      onChange={(e) => {
        void updateSpaceSettings(space, {
          defaultReplyPolicy: e.target.value as KnitReplyPolicy,
        }).then((ok) => {
          if (ok) onSaved?.();
        });
      }}
    >
      {KNIT_REPLY_POLICIES.map((policy) => {
        const locked =
          !approvalReplyPolicy && policy === "approval" && policy !== current.defaultReplyPolicy;
        return (
          <option key={policy} value={policy} disabled={locked}>
            {locked
              ? m.upgrade.lockedOption(m.postEditor.replyPolicies[policy])
              : m.postEditor.replyPolicies[policy]}
          </option>
        );
      })}
    </select>
  );
}

/** Choose the space's reply depth limit (0 is flat) */
function SiteAdminMaxReplyDepthSelect({
  space,
  onSaved,
  disabled,
  ...rest
}: SiteAdminSpaceSelectProps) {
  const { canManageSite } = useKnitSession();
  const { getSpace } = useKnitSpaces();
  const m = useKnitMessages();
  const { updateSpaceSettings, savingSpaceKey } = useSiteAdminContext();
  const current = getSpace(space);
  if (!canManageSite || !current) return null;
  const depths = Array.from({ length: KNIT_MAX_REPLY_DEPTH_LIMIT + 1 }, (_, i) => i);
  return (
    <select
      {...rest}
      value={current.maxReplyDepth}
      disabled={disabled ?? savingSpaceKey !== null}
      onChange={(e) => {
        void updateSpaceSettings(space, { maxReplyDepth: Number(e.target.value) }).then((ok) => {
          if (ok) onSaved?.();
        });
      }}
    >
      {depths.map((depth) => (
        <option key={depth} value={depth}>
          {m.ownerPanel.maxReplyDepthOption(depth)}
        </option>
      ))}
    </select>
  );
}

/** Choose who can read the space. A change that widens access is applied after confirmation (`SiteAdmin.WidenConfirm`) */
function SiteAdminReadableBySelect({
  space,
  onSaved,
  disabled,
  ...rest
}: SiteAdminSpaceSelectProps) {
  const { canManageSite } = useKnitSession();
  const { getSpace } = useKnitSpaces();
  const m = useKnitMessages();
  const { nonPublicSpaces } = useKnitPlanFeatures();
  const { updateSpaceSettings, savingSpaceKey } = useSiteAdminContext();
  const current = getSpace(space);
  if (!canManageSite || !current) return null;
  return (
    <select
      {...rest}
      value={current.readableBy}
      disabled={disabled ?? savingSpaceKey !== null}
      onChange={(e) => {
        const next = e.target.value as KnitSpace["readableBy"];
        // With members-only, people who cannot read cannot write, so if the writers are "signed-in users", send them aligned to members
        // (otherwise the API refuses with INVALID_SPACE_ACCESS. Same handling as the Console)
        void updateSpaceSettings(space, {
          readableBy: next,
          ...(next === "members" && current.writableBy === "signedIn"
            ? { writableBy: "members" as const }
            : {}),
        }).then((ok) => {
          if (ok) onSaved?.();
        });
      }}
    >
      {KNIT_SPACE_READABLE_BY.map((value) => {
        // On a plan without non-public spaces, a space can't be switched to anything but public (the API returns 403 PLAN_LIMIT_SPACES).
        // The current value stays selectable, even if it was set before the downgrade
        const locked = !nonPublicSpaces && value !== "public" && value !== current.readableBy;
        return (
          <option key={value} value={value} disabled={locked}>
            {locked
              ? m.upgrade.lockedOption(m.ownerPanel.readableBy[value])
              : m.ownerPanel.readableBy[value]}
          </option>
        );
      })}
    </select>
  );
}

/** Choose who can write root posts */
function SiteAdminWritableBySelect({
  space,
  onSaved,
  disabled,
  ...rest
}: SiteAdminSpaceSelectProps) {
  const { canManageSite } = useKnitSession();
  const { getSpace } = useKnitSpaces();
  const m = useKnitMessages();
  const { updateSpaceSettings, savingSpaceKey } = useSiteAdminContext();
  const current = getSpace(space);
  if (!canManageSite || !current) return null;
  return (
    <select
      {...rest}
      value={current.writableBy}
      disabled={disabled ?? savingSpaceKey !== null}
      onChange={(e) => {
        void updateSpaceSettings(space, {
          writableBy: e.target.value as KnitSpace["writableBy"],
        }).then((ok) => {
          if (ok) onSaved?.();
        });
      }}
    >
      {KNIT_SPACE_WRITABLE_BY.map((value) => (
        // A members-only space cannot be made writable by "any signed-in user" (the API returns 400 INVALID_SPACE_ACCESS)
        <option
          key={value}
          value={value}
          disabled={value === "signedIn" && current.readableBy === "members"}
        >
          {m.ownerPanel.writableBy[value]}
        </option>
      ))}
    </select>
  );
}

/** Choose what non-members see (only for members-only spaces). Showing only headlines widens access */
function SiteAdminLockedModeSelect({
  space,
  onSaved,
  disabled,
  ...rest
}: SiteAdminSpaceSelectProps) {
  const { canManageSite } = useKnitSession();
  const { getSpace } = useKnitSpaces();
  const m = useKnitMessages();
  const { updateSpaceSettings, savingSpaceKey } = useSiteAdminContext();
  const current = getSpace(space);
  if (!canManageSite || !current || current.readableBy !== "members") return null;
  return (
    <select
      {...rest}
      value={current.lockedMode}
      disabled={disabled ?? savingSpaceKey !== null}
      onChange={(e) => {
        void updateSpaceSettings(space, {
          lockedMode: e.target.value as KnitSpace["lockedMode"],
        }).then((ok) => {
          if (ok) onSaved?.();
        });
      }}
    >
      {KNIT_SPACE_LOCKED_MODES.map((value) => (
        <option key={value} value={value}>
          {m.ownerPanel.lockedMode[value]}
        </option>
      ))}
    </select>
  );
}

/** Checkbox for `allowSubscription` on one space */
function SiteAdminAllowSubscriptionToggle({
  space,
  onSaved,
  disabled,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "checked" | "onChange"> & {
  space: KnitSpaceKey;
  onSaved?: () => void;
}) {
  const { canManageSite } = useKnitSession();
  const { getSpace } = useKnitSpaces();
  const site = useKnitSite();
  const { subscriptions } = useKnitPlanFeatures();
  const { updateSpaceSettings, savingSpaceKey } = useSiteAdminContext();
  const current = getSpace(space);
  if (!canManageSite || !current) return null;
  const parentDisabled = !subscriptions || site?.subscriptions?.allowSpace === false;
  return (
    <input
      {...rest}
      type="checkbox"
      checked={current.allowSubscription ?? true}
      disabled={disabled ?? (parentDisabled || savingSpaceKey !== null)}
      onChange={(e) => {
        void updateSpaceSettings(space, { allowSubscription: e.target.checked }).then((ok) => {
          if (ok) onSaved?.();
        });
      }}
    />
  );
}

export interface SiteAdminWidenConfirmRenderState {
  title: string;
  /** Confirmation text with the counts and who will gain access */
  body: string;
  confirm: () => Promise<boolean>;
  cancel: () => void;
}

/**
 * Confirmation for a change that widens who can read. Shown when the API refuses a change with no confirmation mark (with counts).
 * Pass `children` to build the confirmation in your own look (`confirm()` to confirm, `cancel()` to back out)
 */
function SiteAdminWidenConfirm({
  className = "knit-owner-widen",
  onConfirmed,
  children,
}: {
  className?: string;
  onConfirmed?: () => void;
  children?: (state: SiteAdminWidenConfirmRenderState) => ReactNode;
}) {
  const m = useKnitMessages();
  const { pendingWiden, confirmWiden, cancelWiden, savingSpaceKey } = useSiteAdminContext();
  const dialogRef = useRef<HTMLDivElement>(null);
  // Bring the confirmation into view even if settings are scrolled down because there are many spaces.
  // Also move focus to it so keyboard and screen reader users notice (do not leave it on the original select)
  useEffect(() => {
    if (!pendingWiden) return;
    dialogRef.current?.scrollIntoView?.({ block: "nearest" });
    dialogRef.current?.focus({ preventScroll: true });
  }, [pendingWiden]);
  if (!pendingWiden) return null;
  const state: SiteAdminWidenConfirmRenderState = {
    // Add the key so it is clear which space the change is for (when there are several spaces)
    title: `${m.ownerPanel.widenTitle} (${pendingWiden.spaceKey})`,
    body:
      pendingWiden.to === "headline"
        ? m.ownerPanel.widenBodyHeadline(
            pendingWiden.postCount,
            m.ownerPanel.widenWho[pendingWiden.to],
          )
        : m.ownerPanel.widenBody(pendingWiden, m.ownerPanel.widenWho[pendingWiden.to]),
    confirm: async () => {
      const ok = await confirmWiden();
      if (ok) onConfirmed?.();
      return ok;
    },
    cancel: cancelWiden,
  };
  if (children) return <>{children(state)}</>;
  return (
    <div
      ref={dialogRef}
      role="alertdialog"
      aria-label={state.title}
      tabIndex={-1}
      className={className}
    >
      <strong>{state.title}</strong>
      <p>{state.body}</p>
      <div className="knit-owner-row">
        <button
          type="button"
          className="knit-btn knit-btn-primary knit-btn-sm"
          disabled={savingSpaceKey !== null}
          onClick={() => void state.confirm()}
        >
          {m.ownerPanel.widenConfirm}
        </button>
        <button
          type="button"
          className="knit-btn knit-btn-secondary knit-btn-sm"
          onClick={state.cancel}
        >
          {m.ownerPanel.widenCancel}
        </button>
      </div>
    </div>
  );
}

export interface SiteAdminSpaceSettingsProps {
  /** Key of the space whose settings change */
  space: KnitSpaceKey;
  className?: string;
  onSaved?: () => void;
  /** If omitted, draws a heading and two selects. When building your own, put the `*Select` parts inside */
  children?: (state: { space: KnitSpace; isSaving: boolean }) => ReactNode;
}

/** Reply settings for one space (default reply policy, reply depth). Creating, deleting and the shape of spaces are not handled */
function SiteAdminSpaceSettings({
  space,
  className = "knit-owner-space",
  onSaved,
  children,
}: SiteAdminSpaceSettingsProps) {
  const { canManageSite } = useKnitSession();
  const { getSpace } = useKnitSpaces();
  const site = useKnitSite();
  const { subscriptions: subscriptionsEnabled } = useKnitPlanFeatures();
  const m = useKnitMessages();
  const { savingSpaceKey } = useSiteAdminContext();
  const current = getSpace(space);
  if (!canManageSite || !current) return null;
  const isSaving = savingSpaceKey === space;
  const spaceSubParentDisabledHint = !subscriptionsEnabled
    ? m.upgrade.subscriptionsBody
    : site?.subscriptions?.allowSpace === false
      ? m.ownerPanel.spaceSubscriptionParentDisabledHint
      : null;

  return (
    <fieldset className={className} aria-busy={isSaving}>
      {children ? (
        children({ space: current, isSaving })
      ) : (
        <>
          <legend>
            <strong>{current.name}</strong> <code>{current.key}</code>
          </legend>
          {/* biome-ignore lint/a11y/noLabelWithoutControl: the inner Select renders a <select> */}
          <label className="knit-owner-field">
            <span>{m.ownerPanel.readableByLabel}</span>
            <SiteAdminReadableBySelect
              space={space}
              className="knit-input knit-select"
              onSaved={onSaved}
            />
          </label>
          {current.readableBy === "members" ? (
            // biome-ignore lint/a11y/noLabelWithoutControl: the inner Select renders a <select>
            <label className="knit-owner-field">
              <span>{m.ownerPanel.lockedModeLabel}</span>
              <SiteAdminLockedModeSelect
                space={space}
                className="knit-input knit-select"
                onSaved={onSaved}
              />
            </label>
          ) : null}
          {/* biome-ignore lint/a11y/noLabelWithoutControl: the inner Select renders a <select> */}
          <label className="knit-owner-field">
            <span>{m.ownerPanel.writableByLabel}</span>
            <SiteAdminWritableBySelect
              space={space}
              className="knit-input knit-select"
              onSaved={onSaved}
            />
          </label>
          {/* biome-ignore lint/a11y/noLabelWithoutControl: the inner Select renders a <select> */}
          <label className="knit-owner-field">
            <span>{m.ownerPanel.defaultReplyPolicyLabel}</span>
            <SiteAdminDefaultReplyPolicySelect
              space={space}
              className="knit-input knit-select"
              onSaved={onSaved}
            />
          </label>
          {/* biome-ignore lint/a11y/noLabelWithoutControl: the inner Select renders a <select> */}
          <label className="knit-owner-field">
            <span>{m.ownerPanel.maxReplyDepthLabel}</span>
            <SiteAdminMaxReplyDepthSelect
              space={space}
              className="knit-input knit-select"
              onSaved={onSaved}
            />
          </label>
          {/* biome-ignore lint/a11y/noLabelWithoutControl: the inner Toggle renders an <input> */}
          <label className="knit-owner-field knit-owner-field-check">
            <SiteAdminAllowSubscriptionToggle space={space} onSaved={onSaved} />
            <span>{m.ownerPanel.spaceAllowSubscriptionLabel}</span>
          </label>
          {spaceSubParentDisabledHint ? (
            <p className="knit-muted knit-sub-notice">{spaceSubParentDisabledHint}</p>
          ) : null}
        </>
      )}
    </fieldset>
  );
}

function SiteAdminError({
  className,
  children,
}: {
  className?: string;
  children?: (error: string) => ReactNode;
}) {
  const { error } = useSiteAdminContext();
  if (!error) return null;
  if (children) return <>{children(error)}</>;
  return (
    <p role="alert" className={className}>
      {error}
    </p>
  );
}

export const SiteAdmin = {
  Root: SiteAdminRoot,
  ExportTrigger: SiteAdminExportTrigger,
  SpaceSettings: SiteAdminSpaceSettings,
  ReadableBySelect: SiteAdminReadableBySelect,
  WritableBySelect: SiteAdminWritableBySelect,
  LockedModeSelect: SiteAdminLockedModeSelect,
  WidenConfirm: SiteAdminWidenConfirm,
  DefaultReplyPolicySelect: SiteAdminDefaultReplyPolicySelect,
  MaxReplyDepthSelect: SiteAdminMaxReplyDepthSelect,
  AllowSubscriptionToggle: SiteAdminAllowSubscriptionToggle,
  Error: SiteAdminError,
};
