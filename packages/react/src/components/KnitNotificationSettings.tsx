"use client";

import { cn } from "@webbel/knit-ui-shared";
import { useId } from "react";
import { useKnitMessages, useKnitSession } from "../context/KnitProvider";
import { useKnitPlanFeatures } from "../hooks/useKnitPlanFeatures";
import { useKnitPushSubscription } from "../hooks/useKnitPushSubscription";
import {
  NotificationSettings,
  useNotificationSettingsContext,
} from "../primitives/NotificationSettings";
import { SubscriptionList } from "../primitives/SubscriptionList";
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
  const subM = useKnitMessages().subscriptions;
  const { subscriptions: subscriptionsEnabled } = useKnitPlanFeatures();
  const push = useKnitPushSubscription();
  const { preferences, kinds, channels, scope, error, setSubscriptionPreference } =
    useNotificationSettingsContext();
  const scopeId = useId();
  const autoSubId = useId();
  const showSubscriptionSettings = Boolean(subscriptionsEnabled && preferences?.subscriptions);
  // If there is nothing to change on this site, render nothing when placed standalone
  if (preferences && kinds.length === 0 && !showSubscriptionSettings && !headerStart && !error) {
    return null;
  }

  const pickScopedValue = (pref: {
    default: boolean;
    effective: boolean;
    global: boolean | null;
  }) => (scope === "site" ? pref.effective : (pref.global ?? pref.default));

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
      {preferences && (kinds.length > 0 || showSubscriptionSettings) ? (
        <>
          <div className="knit-notif-row">
            <label htmlFor={scopeId}>{m.scopeLabel}</label>
            <NotificationSettings.ScopeSelect id={scopeId} className="knit-input">
              <option value="site">{m.scopeSite}</option>
              <option value="global">{m.scopeGlobal}</option>
            </NotificationSettings.ScopeSelect>
          </div>
          {kinds.length > 0 ? (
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
          ) : null}
          {showSubscriptionSettings && preferences.subscriptions ? (
            <div className="knit-notif-sub-prefs">
              <div className="knit-notif-row">
                <input
                  id={autoSubId}
                  type="checkbox"
                  checked={pickScopedValue(preferences.subscriptions.autoSubscribeOwnPost)}
                  onChange={(e) =>
                    void setSubscriptionPreference(
                      "auto_subscribe_own_post",
                      "email",
                      e.target.checked,
                      scope,
                    )
                  }
                />
                <label htmlFor={autoSubId}>{m.autoSubscribeOwnPost}</label>
              </div>
              <div className="knit-notif-row">
                <span>{m.subscriptionDefaultsLabel}</span>
                <label className="knit-sub-channel">
                  <input
                    type="checkbox"
                    checked={pickScopedValue(preferences.subscriptions.emailEnabled)}
                    onChange={(e) =>
                      void setSubscriptionPreference(
                        "subscription",
                        "email",
                        e.target.checked,
                        scope,
                      )
                    }
                  />
                  <span>{subM.emailChannel}</span>
                </label>
                {push.isAvailable ? (
                  <label className="knit-sub-channel">
                    <input
                      type="checkbox"
                      checked={pickScopedValue(preferences.subscriptions.pushEnabled)}
                      disabled={push.isWorking}
                      onChange={async (e) => {
                        const checked = e.target.checked;
                        if (checked && !push.isSubscribed) {
                          const ok = await push.subscribe();
                          if (!ok) return;
                        }
                        await setSubscriptionPreference("subscription", "push", checked, scope);
                      }}
                    />
                    <span>{m.pushChannel}</span>
                  </label>
                ) : null}
              </div>
              {push.isAvailable && push.isSubscribed ? (
                <div className="knit-notif-row">
                  <button
                    type="button"
                    className="knit-btn knit-btn-ghost knit-btn-xs"
                    disabled={push.isWorking}
                    onClick={() => void push.unsubscribe()}
                  >
                    {m.pushUnregister}
                  </button>
                </div>
              ) : null}
              {push.error ? (
                <p role="alert" className="knit-notif-error">
                  {push.error}
                </p>
              ) : null}
            </div>
          ) : null}
          <NotificationSettings.ResetSite className="knit-btn knit-btn-ghost knit-btn-xs">
            {m.resetSite}
          </NotificationSettings.ResetSite>
          {showSubscriptionSettings ? <SubscriptionList /> : null}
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
