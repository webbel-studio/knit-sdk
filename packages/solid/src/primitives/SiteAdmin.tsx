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
  For,
  type JSX,
  Show,
  createContext,
  createEffect,
  createMemo,
  on,
  splitProps,
  useContext,
} from "solid-js";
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
import { ErrorPart, callEventHandler, mergeClass, renderChild } from "./internal";

interface ClassProps {
  class?: string;
  /** Also accepted for copy-paste parity with React; merged into `class` */
  className?: string;
}

export type SiteAdminContextValue = UseKnitSiteAdminResult;

const SiteAdminContext = createContext<SiteAdminContextValue | null>(null);

/** The site admin state. A getter object: do not destructure it. */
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
  children: JSX.Element;
}

function SiteAdminRoot(props: SiteAdminRootProps) {
  const state = useKnitSiteAdmin(() => ({ enableAdminShortcut: props.enableAdminShortcut }));
  return <SiteAdminContext.Provider value={state}>{props.children}</SiteAdminContext.Provider>;
}

export interface SiteAdminExportTriggerProps
  extends Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, "children">,
    ClassProps {
  /** When true, the fetched JSON is downloaded automatically (default: true) */
  autoDownload?: boolean;
  onExported?: (payload: KnitExportPayload) => void;
  children: JSX.Element | ((state: { isExporting: boolean }) => JSX.Element);
}

function SiteAdminExportTrigger(props: SiteAdminExportTriggerProps) {
  const [local, rest] = splitProps(props, [
    "autoDownload",
    "onExported",
    "disabled",
    "onClick",
    "children",
    "class",
    "className",
  ]);
  const session = useKnitSession();
  const admin = useSiteAdminContext();
  const state = {
    get isExporting() {
      return admin.isExporting;
    },
  };

  return (
    <Show when={session.isOwner}>
      <button
        type="button"
        {...rest}
        class={mergeClass(local)}
        disabled={local.disabled ?? admin.isExporting}
        onClick={(e) => {
          callEventHandler(local.onClick, e);
          if (e.defaultPrevented) return;
          void admin.exportData().then((payload) => {
            if (!payload) return;
            if (local.autoDownload ?? true) {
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
            local.onExported?.(payload);
          });
        }}
      >
        {renderChild(local.children, state)}
      </button>
    </Show>
  );
}

export interface SiteAdminSpaceSelectProps
  extends Omit<
      JSX.SelectHTMLAttributes<HTMLSelectElement>,
      "value" | "onChange" | "onInput" | "children"
    >,
    ClassProps {
  /** Key of the space whose settings change */
  space: KnitSpaceKey;
  onSaved?: () => void;
}

/** Shared state of the `*Select` parts: the space being edited, and whether the viewer may edit it. */
function useSpaceSelect(props: SiteAdminSpaceSelectProps) {
  const [local, rest] = splitProps(props, ["space", "onSaved", "disabled", "class", "className"]);
  const session = useKnitSession();
  const spaces = useKnitSpaces();
  const m = useKnitMessages();
  const admin = useSiteAdminContext();
  const current = createMemo(() => spaces.getSpace(local.space));
  const save = (
    select: HTMLSelectElement,
    key: "defaultReplyPolicy" | "maxReplyDepth" | "readableBy" | "writableBy" | "lockedMode",
    patch: Parameters<SiteAdminContextValue["updateSpaceSettings"]>[1],
  ) => {
    void admin.updateSpaceSettings(local.space, patch).then((ok) => {
      if (ok) local.onSaved?.();
      // Solid does not re-apply an unchanged `value`: show the saved one again if the change was not applied
      const saved = current()?.[key];
      if (saved !== undefined) select.value = String(saved);
    });
  };
  return {
    local,
    rest,
    session,
    m,
    admin,
    current,
    save,
    isDisabled: () => local.disabled ?? admin.savingSpaceKey !== null,
  };
}

/** Choose the space's default reply policy (the default for root posts created from now on. Existing posts do not change) */
function SiteAdminDefaultReplyPolicySelect(props: SiteAdminSpaceSelectProps) {
  const s = useSpaceSelect(props);
  const features = useKnitPlanFeatures();
  return (
    <Show when={s.session.canManageSite && s.current()}>
      {(current) => (
        <select
          {...s.rest}
          class={mergeClass(s.local)}
          value={current().defaultReplyPolicy}
          disabled={s.isDisabled()}
          onChange={(e) =>
            s.save(e.currentTarget, "defaultReplyPolicy", {
              defaultReplyPolicy: e.currentTarget.value as KnitReplyPolicy,
            })
          }
        >
          <For each={KNIT_REPLY_POLICIES}>
            {(policy) => {
              const locked = () =>
                !features.approvalReplyPolicy &&
                policy === "approval" &&
                policy !== current().defaultReplyPolicy;
              return (
                <option
                  value={policy}
                  disabled={locked()}
                  selected={current().defaultReplyPolicy === policy}
                >
                  {locked()
                    ? s.m.upgrade.lockedOption(s.m.postEditor.replyPolicies[policy])
                    : s.m.postEditor.replyPolicies[policy]}
                </option>
              );
            }}
          </For>
        </select>
      )}
    </Show>
  );
}

/** Choose the space's reply depth limit (0 is flat) */
function SiteAdminMaxReplyDepthSelect(props: SiteAdminSpaceSelectProps) {
  const s = useSpaceSelect(props);
  const depths = Array.from({ length: KNIT_MAX_REPLY_DEPTH_LIMIT + 1 }, (_, i) => i);
  return (
    <Show when={s.session.canManageSite && s.current()}>
      {(current) => (
        <select
          {...s.rest}
          class={mergeClass(s.local)}
          value={current().maxReplyDepth}
          disabled={s.isDisabled()}
          onChange={(e) =>
            s.save(e.currentTarget, "maxReplyDepth", {
              maxReplyDepth: Number(e.currentTarget.value),
            })
          }
        >
          <For each={depths}>
            {(depth) => (
              <option value={depth} selected={current().maxReplyDepth === depth}>
                {s.m.ownerPanel.maxReplyDepthOption(depth)}
              </option>
            )}
          </For>
        </select>
      )}
    </Show>
  );
}

/** Choose who can read the space. A change that widens access is applied after confirmation (`SiteAdmin.WidenConfirm`) */
function SiteAdminReadableBySelect(props: SiteAdminSpaceSelectProps) {
  const s = useSpaceSelect(props);
  const features = useKnitPlanFeatures();
  return (
    <Show when={s.session.canManageSite && s.current()}>
      {(current) => (
        <select
          {...s.rest}
          class={mergeClass(s.local)}
          value={current().readableBy}
          disabled={s.isDisabled()}
          onChange={(e) => {
            const next = e.currentTarget.value as KnitSpace["readableBy"];
            // With members-only, people who cannot read cannot write, so if the writers are "signed-in users", send them aligned to members
            // (otherwise the API refuses with INVALID_SPACE_ACCESS. Same handling as the Console)
            s.save(e.currentTarget, "readableBy", {
              readableBy: next,
              ...(next === "members" && current().writableBy === "signedIn"
                ? { writableBy: "members" as const }
                : {}),
            });
          }}
        >
          <For each={KNIT_SPACE_READABLE_BY}>
            {(value) => {
              // On a plan without non-public spaces, a space can't be switched to anything but public (the API returns 403 PLAN_LIMIT_SPACES).
              // The current value stays selectable, even if it was set before the downgrade
              const locked = () =>
                !features.nonPublicSpaces && value !== "public" && value !== current().readableBy;
              return (
                <option value={value} disabled={locked()} selected={current().readableBy === value}>
                  {locked()
                    ? s.m.upgrade.lockedOption(s.m.ownerPanel.readableBy[value])
                    : s.m.ownerPanel.readableBy[value]}
                </option>
              );
            }}
          </For>
        </select>
      )}
    </Show>
  );
}

/** Choose who can write root posts */
function SiteAdminWritableBySelect(props: SiteAdminSpaceSelectProps) {
  const s = useSpaceSelect(props);
  return (
    <Show when={s.session.canManageSite && s.current()}>
      {(current) => (
        <select
          {...s.rest}
          class={mergeClass(s.local)}
          value={current().writableBy}
          disabled={s.isDisabled()}
          onChange={(e) =>
            s.save(e.currentTarget, "writableBy", {
              writableBy: e.currentTarget.value as KnitSpace["writableBy"],
            })
          }
        >
          <For each={KNIT_SPACE_WRITABLE_BY}>
            {(value) => (
              // A members-only space cannot be made writable by "any signed-in user" (the API returns 400 INVALID_SPACE_ACCESS)
              <option
                value={value}
                disabled={value === "signedIn" && current().readableBy === "members"}
                selected={current().writableBy === value}
              >
                {s.m.ownerPanel.writableBy[value]}
              </option>
            )}
          </For>
        </select>
      )}
    </Show>
  );
}

/** Choose what non-members see (only for members-only spaces). Showing only headlines widens access */
function SiteAdminLockedModeSelect(props: SiteAdminSpaceSelectProps) {
  const s = useSpaceSelect(props);
  return (
    <Show when={s.session.canManageSite && s.current()?.readableBy === "members" && s.current()}>
      {(current) => (
        <select
          {...s.rest}
          class={mergeClass(s.local)}
          value={current().lockedMode}
          disabled={s.isDisabled()}
          onChange={(e) =>
            s.save(e.currentTarget, "lockedMode", {
              lockedMode: e.currentTarget.value as KnitSpace["lockedMode"],
            })
          }
        >
          <For each={KNIT_SPACE_LOCKED_MODES}>
            {(value) => (
              <option value={value} selected={current().lockedMode === value}>
                {s.m.ownerPanel.lockedMode[value]}
              </option>
            )}
          </For>
        </select>
      )}
    </Show>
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
 * Pass `children` to build the confirmation in your own look (`confirm()` to confirm, `cancel()` to back out;
 * the state is a getter object: do not destructure it)
 */
function SiteAdminWidenConfirm(props: {
  class?: string;
  className?: string;
  onConfirmed?: () => void;
  children?: (state: SiteAdminWidenConfirmRenderState) => JSX.Element;
}) {
  const m = useKnitMessages();
  const admin = useSiteAdminContext();
  let dialogRef: HTMLDivElement | undefined;
  // Bring the confirmation into view even if settings are scrolled down because there are many spaces.
  // Also move focus to it so keyboard and screen reader users notice (do not leave it on the original select)
  createEffect(
    on(
      () => admin.pendingWiden,
      (pending) => {
        if (!pending) return;
        dialogRef?.scrollIntoView?.({ block: "nearest" });
        dialogRef?.focus({ preventScroll: true });
      },
    ),
  );
  return (
    <Show when={admin.pendingWiden}>
      {(pending) => {
        const state: SiteAdminWidenConfirmRenderState = {
          // Add the key so it is clear which space the change is for (when there are several spaces)
          get title() {
            return `${m.ownerPanel.widenTitle} (${pending().spaceKey})`;
          },
          get body() {
            const widen = pending();
            return widen.to === "headline"
              ? m.ownerPanel.widenBodyHeadline(widen.postCount, m.ownerPanel.widenWho[widen.to])
              : m.ownerPanel.widenBody(widen, m.ownerPanel.widenWho[widen.to]);
          },
          confirm: async () => {
            const ok = await admin.confirmWiden();
            if (ok) props.onConfirmed?.();
            return ok;
          },
          cancel: () => admin.cancelWiden(),
        };
        return (
          <Show
            when={props.children}
            fallback={
              <div
                ref={dialogRef}
                role="alertdialog"
                aria-label={state.title}
                tabIndex={-1}
                class={mergeClass(props) ?? "knit-owner-widen"}
              >
                <strong>{state.title}</strong>
                <p>{state.body}</p>
                <div class="knit-owner-row">
                  <button
                    type="button"
                    class="knit-btn knit-btn-primary knit-btn-sm"
                    disabled={admin.savingSpaceKey !== null}
                    onClick={() => void state.confirm()}
                  >
                    {m.ownerPanel.widenConfirm}
                  </button>
                  <button
                    type="button"
                    class="knit-btn knit-btn-secondary knit-btn-sm"
                    onClick={() => state.cancel()}
                  >
                    {m.ownerPanel.widenCancel}
                  </button>
                </div>
              </div>
            }
          >
            {(render) => render()(state)}
          </Show>
        );
      }}
    </Show>
  );
}

export interface SiteAdminAllowSubscriptionToggleProps
  extends Omit<
      JSX.InputHTMLAttributes<HTMLInputElement>,
      "type" | "checked" | "onChange" | "onInput" | "children"
    >,
    ClassProps {
  /** Key of the space whose settings change */
  space: KnitSpaceKey;
  onSaved?: () => void;
}

/** Checkbox for `allowSubscription` on one space */
function SiteAdminAllowSubscriptionToggle(props: SiteAdminAllowSubscriptionToggleProps) {
  const [local, rest] = splitProps(props, ["space", "onSaved", "disabled", "class", "className"]);
  const session = useKnitSession();
  const spaces = useKnitSpaces();
  const site = useKnitSite();
  const features = useKnitPlanFeatures();
  const admin = useSiteAdminContext();
  const current = createMemo(() => spaces.getSpace(local.space));
  const parentDisabled = () =>
    !features.subscriptions || site()?.subscriptions?.allowSpace === false;
  return (
    <Show when={session.canManageSite && current()}>
      {(space) => (
        <input
          {...rest}
          class={mergeClass(local)}
          type="checkbox"
          checked={space().allowSubscription ?? true}
          disabled={local.disabled ?? (parentDisabled() || admin.savingSpaceKey !== null)}
          onChange={(e) => {
            const input = e.currentTarget;
            void admin
              .updateSpaceSettings(local.space, { allowSubscription: input.checked })
              .then((ok) => {
                if (ok) local.onSaved?.();
                // Show the saved state again if the change was not applied
                else input.checked = current()?.allowSubscription ?? true;
              });
          }}
        />
      )}
    </Show>
  );
}

export interface SiteAdminSpaceSettingsProps extends ClassProps {
  /** Key of the space whose settings change */
  space: KnitSpaceKey;
  onSaved?: () => void;
  /** If omitted, draws a heading and two selects. When building your own, put the `*Select` parts inside */
  children?: (state: { space: KnitSpace; isSaving: boolean }) => JSX.Element;
}

/** Reply settings for one space (default reply policy, reply depth). Creating, deleting and the shape of spaces are not handled */
function SiteAdminSpaceSettings(props: SiteAdminSpaceSettingsProps) {
  const session = useKnitSession();
  const spaces = useKnitSpaces();
  const m = useKnitMessages();
  const admin = useSiteAdminContext();
  const current = createMemo(() => spaces.getSpace(props.space));
  const isSaving = () => admin.savingSpaceKey === props.space;
  const site = useKnitSite();
  const features = useKnitPlanFeatures();
  const spaceSubParentDisabledHint = () =>
    !features.subscriptions
      ? m.upgrade.subscriptionsBody
      : site()?.subscriptions?.allowSpace === false
        ? m.ownerPanel.spaceSubscriptionParentDisabledHint
        : null;

  return (
    <Show when={session.canManageSite && current()}>
      {(space) => (
        <fieldset class={mergeClass(props) ?? "knit-owner-space"} aria-busy={isSaving()}>
          <Show
            when={props.children}
            fallback={
              <>
                <legend>
                  <strong>{space().name}</strong> <code>{space().key}</code>
                </legend>
                {/* biome-ignore lint/a11y/noLabelWithoutControl: the inner Select renders a <select> */}
                <label class="knit-owner-field">
                  <span>{m.ownerPanel.readableByLabel}</span>
                  <SiteAdminReadableBySelect
                    space={props.space}
                    class="knit-input knit-select"
                    onSaved={props.onSaved}
                  />
                </label>
                <Show when={space().readableBy === "members"}>
                  {/* biome-ignore lint/a11y/noLabelWithoutControl: the inner Select renders a <select> */}
                  <label class="knit-owner-field">
                    <span>{m.ownerPanel.lockedModeLabel}</span>
                    <SiteAdminLockedModeSelect
                      space={props.space}
                      class="knit-input knit-select"
                      onSaved={props.onSaved}
                    />
                  </label>
                </Show>
                {/* biome-ignore lint/a11y/noLabelWithoutControl: the inner Select renders a <select> */}
                <label class="knit-owner-field">
                  <span>{m.ownerPanel.writableByLabel}</span>
                  <SiteAdminWritableBySelect
                    space={props.space}
                    class="knit-input knit-select"
                    onSaved={props.onSaved}
                  />
                </label>
                {/* biome-ignore lint/a11y/noLabelWithoutControl: the inner Select renders a <select> */}
                <label class="knit-owner-field">
                  <span>{m.ownerPanel.defaultReplyPolicyLabel}</span>
                  <SiteAdminDefaultReplyPolicySelect
                    space={props.space}
                    class="knit-input knit-select"
                    onSaved={props.onSaved}
                  />
                </label>
                {/* biome-ignore lint/a11y/noLabelWithoutControl: the inner Select renders a <select> */}
                <label class="knit-owner-field">
                  <span>{m.ownerPanel.maxReplyDepthLabel}</span>
                  <SiteAdminMaxReplyDepthSelect
                    space={props.space}
                    class="knit-input knit-select"
                    onSaved={props.onSaved}
                  />
                </label>
                {/* biome-ignore lint/a11y/noLabelWithoutControl: the inner Toggle renders an <input> */}
                <label class="knit-owner-field knit-owner-field-check">
                  <SiteAdminAllowSubscriptionToggle space={props.space} onSaved={props.onSaved} />
                  <span>{m.ownerPanel.spaceAllowSubscriptionLabel}</span>
                </label>
                <Show when={spaceSubParentDisabledHint()}>
                  {(hint) => <p class="knit-muted knit-sub-notice">{hint()}</p>}
                </Show>
              </>
            }
          >
            {(render) =>
              render()({
                get space() {
                  return space();
                },
                get isSaving() {
                  return isSaving();
                },
              })
            }
          </Show>
        </fieldset>
      )}
    </Show>
  );
}

function SiteAdminError(props: {
  class?: string;
  className?: string;
  children?: (error: string) => JSX.Element;
}) {
  const admin = useSiteAdminContext();
  return (
    <ErrorPart
      error={admin.error}
      class={props.class}
      className={props.className}
      render={props.children}
    />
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
  AllowSubscriptionToggle: SiteAdminAllowSubscriptionToggle,
  MaxReplyDepthSelect: SiteAdminMaxReplyDepthSelect,
  Error: SiteAdminError,
};
