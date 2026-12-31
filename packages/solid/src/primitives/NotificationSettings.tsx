import {
  KNIT_NOTIFICATION_CHANNELS,
  KNIT_NOTIFICATION_KINDS,
  type KnitNotificationChannel,
  type KnitNotificationKind,
} from "@webbel/knit-core";
import {
  type JSX,
  Show,
  createContext,
  createEffect,
  createMemo,
  createSignal,
  mergeProps,
  splitProps,
  useContext,
} from "solid-js";
import {
  type UseKnitNotificationPreferencesResult,
  useKnitNotificationPreferences,
} from "../hooks/useKnitNotificationPreferences";
import { callEventHandler, mergeClass } from "./internal";

interface ClassProps {
  class?: string;
  /** Also accepted for copy-paste parity with React; merged into `class` */
  className?: string;
}

export type NotificationSettingsScope = "site" | "global";

export interface NotificationSettingsContextValue extends UseKnitNotificationPreferencesResult {
  scope: NotificationSettingsScope;
  setScope: (scope: NotificationSettingsScope) => void;
  /** Kinds and channels that can be changed on this site (only those in the settings the server returned) */
  kinds: KnitNotificationKind[];
  channels: KnitNotificationChannel[];
}

const SettingsContext = createContext<NotificationSettingsContextValue | null>(null);

/** The notification settings state. A getter object: do not destructure it. */
export function useNotificationSettingsContext(): NotificationSettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) {
    throw new Error(
      "NotificationSettings.* components must be used within <NotificationSettings.Root>.",
    );
  }
  return ctx;
}

/** State of the preferences. Empty when signed out */
function SettingsRoot(props: { children: JSX.Element }) {
  const state = useKnitNotificationPreferences();
  const [scope, setScope] = createSignal<NotificationSettingsScope>("site");
  const items = () => state.preferences?.items ?? [];
  const kinds = createMemo(() =>
    KNIT_NOTIFICATION_KINDS.filter((k) => items().some((p) => p.kind === k)),
  );
  const channels = createMemo(() =>
    KNIT_NOTIFICATION_CHANNELS.filter((c) => items().some((p) => p.channel === c)),
  );

  const value = mergeProps(state, {
    get scope() {
      return scope();
    },
    setScope,
    get kinds() {
      return kinds();
    },
    get channels() {
      return channels();
    },
  }) as NotificationSettingsContextValue;

  return <SettingsContext.Provider value={value}>{props.children}</SettingsContext.Provider>;
}

type InputProps = Omit<
  JSX.InputHTMLAttributes<HTMLInputElement>,
  "type" | "checked" | "onChange" | "onInput"
> &
  ClassProps;

/** Choice of scope (this site / all sites). Pass options whose value is `site` and `global` */
function SettingsScopeSelect(
  props: Omit<JSX.SelectHTMLAttributes<HTMLSelectElement>, "value" | "onChange" | "onInput"> &
    ClassProps,
) {
  const [local, rest] = splitProps(props, ["class", "className"]);
  const ctx = useNotificationSettingsContext();
  let select: HTMLSelectElement | undefined;
  // The options are children of the select, so set the value after they exist
  createEffect(() => {
    const scope = ctx.scope;
    if (select) select.value = scope;
  });
  return (
    <select
      {...rest}
      class={mergeClass(local)}
      ref={(el) => {
        select = el;
      }}
      onChange={(e) => ctx.setScope(e.currentTarget.value === "global" ? "global" : "site")}
    />
  );
}

/**
 * Kind × channel checkboxes. Combinations that cannot be changed on this site are not shown.
 * For the `site` scope it shows the effective value, for `global` the all-sites value (the default if unset)
 */
function SettingsToggle(
  props: InputProps & {
    kind: KnitNotificationKind;
    channel: KnitNotificationChannel;
  },
) {
  const [local, rest] = splitProps(props, ["kind", "channel", "disabled", "class", "className"]);
  const ctx = useNotificationSettingsContext();
  const pref = createMemo(() =>
    ctx.preferences?.items.find((p) => p.kind === local.kind && p.channel === local.channel),
  );
  return (
    <Show when={pref()}>
      {(current) => (
        <input
          {...rest}
          class={mergeClass(local)}
          type="checkbox"
          checked={
            ctx.scope === "site" ? current().effective : (current().global ?? current().default)
          }
          disabled={local.disabled}
          onChange={async (e) => {
            const input = e.currentTarget;
            await ctx.setPreference(local.kind, local.channel, input.checked, ctx.scope);
            // Show the saved state again if the change was not applied
            const latest = pref() ?? current();
            input.checked =
              ctx.scope === "site" ? latest.effective : (latest.global ?? latest.default);
          }}
        />
      )}
    </Show>
  );
}

/** Button shown in the `site` scope when this site has overrides, to go back to the all-sites settings */
function SettingsResetSite(props: JSX.ButtonHTMLAttributes<HTMLButtonElement> & ClassProps) {
  const [local, rest] = splitProps(props, ["onClick", "class", "className"]);
  const ctx = useNotificationSettingsContext();
  const hasOverrides = () => {
    const prefs = ctx.preferences;
    if (!prefs) return false;
    const subs = prefs.subscriptions;
    return (
      prefs.items.some((p) => p.site !== null) ||
      Boolean(
        subs &&
          (subs.autoSubscribeOwnPost.site !== null ||
            subs.emailEnabled.site !== null ||
            subs.pushEnabled.site !== null),
      )
    );
  };
  return (
    <Show when={ctx.scope === "site" && hasOverrides()}>
      <button
        type="button"
        {...rest}
        class={mergeClass(local)}
        onClick={(e) => {
          callEventHandler(local.onClick, e);
          void ctx.clearSiteOverrides();
        }}
      />
    </Show>
  );
}

function SettingsLoading(props: { children: JSX.Element }) {
  const ctx = useNotificationSettingsContext();
  return <Show when={ctx.isLoading && !ctx.preferences}>{props.children}</Show>;
}

function SettingsError(props: ClassProps) {
  const ctx = useNotificationSettingsContext();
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

export const NotificationSettings = {
  Root: SettingsRoot,
  ScopeSelect: SettingsScopeSelect,
  Toggle: SettingsToggle,
  ResetSite: SettingsResetSite,
  Loading: SettingsLoading,
  Error: SettingsError,
};
