"use client";

import { useId } from "react";
import { useKnitMessages, useKnitSession } from "../context/KnitProvider";
import {
  NotificationSettings,
  useNotificationSettingsContext,
} from "../primitives/NotificationSettings";
import { cn } from "../utils/cn";
import { KnitDefaultStyles } from "./KnitDefaultStyles";

export interface KnitNotificationSettingsProps {
  /**
   * Shown before the heading when placed inside the bell (a "back" button). When passed, it is treated as embedded:
   * it has no text color or font base of its own, and shows the heading even with no changeable settings
   */
  headerStart?: React.ReactNode;
  className?: string;
}

function SettingsBody({ headerStart, className }: KnitNotificationSettingsProps) {
  const m = useKnitMessages().notifications;
  const { preferences, kinds, channels, canMute, isMuted, error } =
    useNotificationSettingsContext();
  const scopeId = useId();
  const muteId = useId();
  // If there is nothing to change on this site, render nothing when placed standalone
  if (preferences && kinds.length === 0 && !headerStart && !error) return null;

  return (
    // When placed standalone outside the bell, bring its own Knit text color and font base
    <div className={cn("knit-notif-settings", !headerStart && "knit-root", className)}>
      <KnitDefaultStyles />
      <div className="knit-notif-head">
        {headerStart}
        <strong>{m.settingsTitle}</strong>
      </div>
      <p className="knit-muted knit-notif-hint">{m.settingsHint}</p>
      <NotificationSettings.Loading>
        <p className="knit-muted">{m.loading}</p>
      </NotificationSettings.Loading>
      <NotificationSettings.Error className="knit-notif-error" />
      {preferences && kinds.length > 0 ? (
        <>
          {canMute ? (
            <div className="knit-notif-row">
              <NotificationSettings.MuteToggle id={muteId} />
              <label htmlFor={muteId}>{m.muteSite}</label>
            </div>
          ) : null}
          {isMuted ? <p className="knit-muted knit-notif-hint">{m.mutedHint}</p> : null}
          <div className="knit-notif-row">
            <label htmlFor={scopeId}>{m.scopeLabel}</label>
            <NotificationSettings.ScopeSelect id={scopeId} className="knit-input">
              <option value="site">{m.scopeSite}</option>
              <option value="global">{m.scopeGlobal}</option>
            </NotificationSettings.ScopeSelect>
          </div>
          <table className="knit-notif-table">
            <thead>
              <tr>
                <th />
                {channels.map((channel) => (
                  <th key={channel}>{m.channels[channel]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {kinds.map((kind) => (
                <tr key={kind}>
                  <th scope="row">{m.kindLabels[kind]}</th>
                  {channels.map((channel) => (
                    <td key={channel}>
                      <NotificationSettings.Toggle
                        kind={kind}
                        channel={channel}
                        aria-label={`${m.kindLabels[kind]} / ${m.channels[channel]}`}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <NotificationSettings.ResetSite className="knit-btn knit-btn-ghost knit-btn-xs">
            {m.resetSite}
          </NotificationSettings.ResetSite>
        </>
      ) : null}
    </div>
  );
}

/**
 * Notification preferences. Also appears inside `NotificationBell`. Can be placed standalone so admins can change settings
 * on sites without a bell (no notification list). Renders nothing when signed out
 */
export function KnitNotificationSettings(props: KnitNotificationSettingsProps) {
  const { isAuthenticated } = useKnitSession();
  if (!isAuthenticated) return null;
  return (
    <NotificationSettings.Root>
      <SettingsBody {...props} />
    </NotificationSettings.Root>
  );
}
