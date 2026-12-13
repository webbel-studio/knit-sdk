"use client";

import {
  KNIT_NOTIFICATION_CHANNELS,
  KNIT_NOTIFICATION_KINDS,
  type KnitNotificationChannel,
  type KnitNotificationKind,
} from "@webbel/knit-core";
import {
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  createContext,
  useContext,
  useState,
} from "react";
import { useKnitSite } from "../context/KnitProvider";
import {
  type UseKnitNotificationPreferencesResult,
  useKnitNotificationPreferences,
} from "../hooks/useKnitNotificationPreferences";

export type NotificationSettingsScope = "site" | "global";

export interface NotificationSettingsContextValue extends UseKnitNotificationPreferencesResult {
  scope: NotificationSettingsScope;
  setScope: (scope: NotificationSettingsScope) => void;
  /** Kinds and channels that can be changed on this site (only those in the settings the server returned) */
  kinds: KnitNotificationKind[];
  channels: KnitNotificationChannel[];
  /** Site mute is available (the site offers a notification list) */
  canMute: boolean;
  isMuted: boolean;
}

const SettingsContext = createContext<NotificationSettingsContextValue | null>(null);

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
function SettingsRoot({ children }: { children: ReactNode }) {
  const state = useKnitNotificationPreferences();
  const site = useKnitSite();
  const [scope, setScope] = useState<NotificationSettingsScope>("site");
  const items = state.preferences?.items ?? [];
  const kinds = KNIT_NOTIFICATION_KINDS.filter((k) => items.some((p) => p.kind === k));
  const channels = KNIT_NOTIFICATION_CHANNELS.filter((c) => items.some((p) => p.channel === c));
  const canMute = site?.notifications?.inApp !== false;
  const muted = state.preferences?.muted;
  const isMuted = canMute && Boolean(muted?.inApp && muted.email);

  return (
    <SettingsContext.Provider
      value={{ ...state, scope, setScope, kinds, channels, canMute, isMuted }}
    >
      {children}
    </SettingsContext.Provider>
  );
}

/** Checkbox for muting this site. Not shown on sites where mute is unavailable */
function SettingsMuteToggle(
  props: Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "checked" | "onChange">,
) {
  const { canMute, isMuted, preferences, setSiteMuted } = useNotificationSettingsContext();
  if (!canMute || !preferences) return null;
  return (
    <input
      {...props}
      type="checkbox"
      checked={isMuted}
      onChange={(e) => void setSiteMuted(e.target.checked)}
    />
  );
}

/** Choice of scope (this site / all sites). Pass options whose value is `site` and `global` */
function SettingsScopeSelect(
  props: Omit<SelectHTMLAttributes<HTMLSelectElement>, "value" | "onChange">,
) {
  const { scope, setScope } = useNotificationSettingsContext();
  return (
    <select
      {...props}
      value={scope}
      onChange={(e) => setScope(e.target.value === "global" ? "global" : "site")}
    />
  );
}

/**
 * Kind × channel checkboxes. Combinations that cannot be changed on this site are not shown.
 * For the `site` scope it shows the effective value, for `global` the all-sites value (the default if unset)
 */
function SettingsToggle({
  kind,
  channel,
  disabled,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "checked" | "onChange"> & {
  kind: KnitNotificationKind;
  channel: KnitNotificationChannel;
}) {
  const { preferences, scope, isMuted, setPreference } = useNotificationSettingsContext();
  const pref = preferences?.items.find((p) => p.kind === kind && p.channel === channel);
  if (!pref) return null;
  return (
    <input
      {...rest}
      type="checkbox"
      checked={scope === "site" ? pref.effective : (pref.global ?? pref.default)}
      disabled={disabled ?? (isMuted && scope === "site")}
      onChange={(e) => void setPreference(kind, channel, e.target.checked, scope)}
    />
  );
}

/** Button shown in the `site` scope when this site has overrides, to go back to the all-sites settings */
function SettingsResetSite({ onClick, ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  const { preferences, scope, clearSiteOverrides } = useNotificationSettingsContext();
  if (scope !== "site" || !preferences?.items.some((p) => p.site !== null)) return null;
  return (
    <button
      type="button"
      {...rest}
      onClick={(e) => {
        onClick?.(e);
        void clearSiteOverrides();
      }}
    />
  );
}

function SettingsLoading({ children }: { children: ReactNode }) {
  const { isLoading, preferences } = useNotificationSettingsContext();
  return isLoading && !preferences ? <>{children}</> : null;
}

function SettingsError({ className }: { className?: string }) {
  const { error } = useNotificationSettingsContext();
  if (!error) return null;
  return (
    <p role="alert" className={className}>
      {error}
    </p>
  );
}

export const NotificationSettings = {
  Root: SettingsRoot,
  MuteToggle: SettingsMuteToggle,
  ScopeSelect: SettingsScopeSelect,
  Toggle: SettingsToggle,
  ResetSite: SettingsResetSite,
  Loading: SettingsLoading,
  Error: SettingsError,
};
