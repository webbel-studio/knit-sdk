import { cn } from "@webbel/knit-ui-shared";
import { For, type JSX, Show, createUniqueId } from "solid-js";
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
  headerStart?: JSX.Element;
  class?: string;
  /** Also accepted for copy-paste parity with React; merged into `class` */
  className?: string;
}

function SettingsBody(props: KnitNotificationSettingsProps) {
  const messages = useKnitMessages();
  const features = useKnitPlanFeatures();
  const push = useKnitPushSubscription();
  const ctx = useNotificationSettingsContext();
  const scopeId = createUniqueId();
  const autoSubId = createUniqueId();
  const subscriptionPrefs = () =>
    features.subscriptions ? (ctx.preferences?.subscriptions ?? null) : null;
  // If there is nothing to change on this site, render nothing when placed standalone
  const hidden = () =>
    Boolean(ctx.preferences) &&
    ctx.kinds.length === 0 &&
    !subscriptionPrefs() &&
    !props.headerStart &&
    !ctx.error;

  const pickScopedValue = (pref: {
    default: boolean;
    effective: boolean;
    global: boolean | null;
  }) => (ctx.scope === "site" ? pref.effective : (pref.global ?? pref.default));

  return (
    <Show when={!hidden()}>
      {/* When placed standalone outside the bell, bring its own Knit text color and font base */}
      <div
        class={cn(
          "knit-notif-settings",
          !props.headerStart && "knit-root",
          props.class,
          props.className,
        )}
      >
        <KnitDefaultStyles />
        <div class="knit-notif-head">
          {props.headerStart}
          <strong>{messages.notifications.settingsTitle}</strong>
        </div>
        <p class="knit-muted knit-notif-hint">{messages.notifications.settingsHint}</p>
        <NotificationSettings.Loading>
          <p class="knit-muted">{messages.notifications.loading}</p>
        </NotificationSettings.Loading>
        <NotificationSettings.Error class="knit-notif-error" />
        <Show when={ctx.preferences && (ctx.kinds.length > 0 || subscriptionPrefs())}>
          <div class="knit-notif-row">
            <label for={scopeId}>{messages.notifications.scopeLabel}</label>
            <NotificationSettings.ScopeSelect id={scopeId} class="knit-input">
              <option value="site">{messages.notifications.scopeSite}</option>
              <option value="global">{messages.notifications.scopeGlobal}</option>
            </NotificationSettings.ScopeSelect>
          </div>
          <Show when={ctx.kinds.length > 0}>
            <table class="knit-notif-table">
              <thead>
                <tr>
                  <th />
                  <For each={ctx.channels}>
                    {(channel) => <th>{messages.notifications.channels[channel]}</th>}
                  </For>
                </tr>
              </thead>
              <tbody>
                <For each={ctx.kinds}>
                  {(kind) => (
                    <tr>
                      <th scope="row">{messages.notifications.kindLabels[kind]}</th>
                      <For each={ctx.channels}>
                        {(channel) => (
                          <td>
                            <NotificationSettings.Toggle
                              kind={kind}
                              channel={channel}
                              aria-label={`${messages.notifications.kindLabels[kind]} / ${messages.notifications.channels[channel]}`}
                            />
                          </td>
                        )}
                      </For>
                    </tr>
                  )}
                </For>
              </tbody>
            </table>
          </Show>
          <Show when={subscriptionPrefs()}>
            {(subs) => (
              <div class="knit-notif-sub-prefs">
                <div class="knit-notif-row">
                  <input
                    id={autoSubId}
                    type="checkbox"
                    checked={pickScopedValue(subs().autoSubscribeOwnPost)}
                    onChange={async (e) => {
                      const input = e.currentTarget;
                      await ctx.setSubscriptionPreference(
                        "auto_subscribe_own_post",
                        "email",
                        input.checked,
                        ctx.scope,
                      );
                      // Show the saved state again if the change was not applied
                      input.checked = pickScopedValue(subs().autoSubscribeOwnPost);
                    }}
                  />
                  <label for={autoSubId}>{messages.notifications.autoSubscribeOwnPost}</label>
                </div>
                <div class="knit-notif-row">
                  <span>{messages.notifications.subscriptionDefaultsLabel}</span>
                  <label class="knit-sub-channel">
                    <input
                      type="checkbox"
                      checked={pickScopedValue(subs().emailEnabled)}
                      onChange={async (e) => {
                        const input = e.currentTarget;
                        await ctx.setSubscriptionPreference(
                          "subscription",
                          "email",
                          input.checked,
                          ctx.scope,
                        );
                        input.checked = pickScopedValue(subs().emailEnabled);
                      }}
                    />
                    <span>{messages.subscriptions.emailChannel}</span>
                  </label>
                  <Show when={push.isAvailable}>
                    <label class="knit-sub-channel">
                      <input
                        type="checkbox"
                        checked={pickScopedValue(subs().pushEnabled)}
                        disabled={push.isWorking}
                        onChange={async (e) => {
                          const input = e.currentTarget;
                          const checked = input.checked;
                          if (checked && !push.isSubscribed) {
                            const ok = await push.subscribe();
                            if (!ok) {
                              // Put the checkbox back (the setting did not change)
                              input.checked = !checked;
                              return;
                            }
                          }
                          await ctx.setSubscriptionPreference(
                            "subscription",
                            "push",
                            checked,
                            ctx.scope,
                          );
                        }}
                      />
                      <span>{messages.notifications.pushChannel}</span>
                    </label>
                  </Show>
                </div>
                <Show when={push.isAvailable && push.isSubscribed}>
                  <div class="knit-notif-row">
                    <button
                      type="button"
                      class="knit-btn knit-btn-ghost knit-btn-xs"
                      disabled={push.isWorking}
                      onClick={() => void push.unsubscribe()}
                    >
                      {messages.notifications.pushUnregister}
                    </button>
                  </div>
                </Show>
                <Show when={push.error}>
                  {(error) => (
                    <p role="alert" class="knit-notif-error">
                      {error()}
                    </p>
                  )}
                </Show>
              </div>
            )}
          </Show>
          <NotificationSettings.ResetSite class="knit-btn knit-btn-ghost knit-btn-xs">
            {messages.notifications.resetSite}
          </NotificationSettings.ResetSite>
          <Show when={subscriptionPrefs()}>
            <SubscriptionList />
          </Show>
        </Show>
      </div>
    </Show>
  );
}

/**
 * Notification preferences. Also appears inside `NotificationBell`. Can be placed standalone so admins can change settings
 * on sites without a bell (no notification list). Renders nothing when signed out
 */
export function KnitNotificationSettings(props: KnitNotificationSettingsProps) {
  const session = useKnitSession();
  return (
    <Show when={session.isAuthenticated}>
      <NotificationSettings.Root>
        <SettingsBody {...props} />
      </NotificationSettings.Root>
    </Show>
  );
}
