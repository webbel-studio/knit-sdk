"use client";

import { type ReactNode, useId } from "react";
import { useKnitMessages } from "../context/KnitProvider";

export interface SubscriptionDialogProps {
  /** `false` until the current subscription is known: switches are disabled */
  isLoaded: boolean;
  isLoading: boolean;
  /** Fetches the subscriptions again after a failure */
  onRetry: () => void;
  isSubscribed: boolean;
  /**
   * `false` while subscribed means paused (by the administrator, or the user lost access): the
   * switches are read-only and unsubscribing has its own button.
   */
  canSubscribe: boolean;
  isBusy: boolean;
  emailEnabled: boolean;
  pushEnabled: boolean;
  pushAvailable: boolean;
  /** Whether this browser can do Web Push at all */
  pushSupported: boolean;
  /** Whether this browser is registered for Web Push; `null` while still checking */
  deviceRegistered: boolean | null;
  error: string | null;
  onToggleChannel: (channel: "email" | "push", nextEnabled: boolean) => void;
  onRegisterDevice: () => void;
  onUnsubscribe: () => void;
}

/**
 * A native checkbox with the switch role, so that it works and shows its state without any CSS.
 * While a request is in flight it is only `aria-disabled`, which keeps the focus on it.
 */
function ChannelSwitch({
  label,
  checked,
  disabled,
  busy,
  onToggle,
  children,
}: {
  label: string;
  checked: boolean;
  disabled: boolean;
  busy: boolean;
  onToggle: (nextEnabled: boolean) => void;
  children?: ReactNode;
}) {
  const statusId = useId();
  return (
    <div className="knit-sub-switch-row">
      <label className="knit-sub-switch-main">
        <span className="knit-sub-switch-label">{label}</span>
        <input
          type="checkbox"
          role="switch"
          className="knit-switch"
          checked={checked}
          aria-checked={checked}
          disabled={disabled}
          aria-disabled={busy || undefined}
          aria-describedby={children ? statusId : undefined}
          onChange={(e) => {
            if (!busy) onToggle(e.target.checked);
          }}
        />
      </label>
      {children ? (
        <div id={statusId} className="knit-sub-device">
          {children}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Notification channel settings shown in the dialog of SubscriptionButton. The same content serves
 * before and after subscribing: turning a channel on creates the subscription, turning the last
 * one off removes it.
 * Loaded lazily (import()) so read-only pages do not download it on first load.
 */
export function SubscriptionDialog({
  isLoaded,
  isLoading,
  onRetry,
  isSubscribed,
  canSubscribe,
  isBusy,
  emailEnabled,
  pushEnabled,
  pushAvailable,
  pushSupported,
  deviceRegistered,
  error,
  onToggleChannel,
  onRegisterDevice,
  onUnsubscribe,
}: SubscriptionDialogProps) {
  const allMessages = useKnitMessages();
  const m = allMessages.subscriptions;
  const isPaused = isSubscribed && !canSubscribe;
  const switchDisabled = !isLoaded || !canSubscribe;

  return (
    <>
      <p className="knit-sub-dialog-lead">{m.dialogLead}</p>
      {!isLoaded && (isLoading || !error) ? (
        <output className="knit-muted">{m.loading}</output>
      ) : null}
      <div className="knit-sub-switches">
        <ChannelSwitch
          label={m.emailChannel}
          checked={emailEnabled}
          disabled={switchDisabled}
          busy={isBusy}
          onToggle={(next) => onToggleChannel("email", next)}
        />
        {pushAvailable || pushEnabled ? (
          <ChannelSwitch
            label={m.pushChannel}
            checked={pushEnabled}
            disabled={switchDisabled || (!pushEnabled && !pushAvailable)}
            busy={isBusy}
            onToggle={(next) => onToggleChannel("push", next)}
          >
            {isLoaded && deviceRegistered !== null ? (
              <>
                <span className="knit-muted knit-sub-notice">
                  {!pushSupported
                    ? m.thisBrowserUnsupported
                    : deviceRegistered
                      ? m.thisDeviceEnabled
                      : m.thisDeviceNotRegistered}
                </span>
                {pushEnabled && !deviceRegistered && pushAvailable && canSubscribe ? (
                  <button
                    type="button"
                    className="knit-btn knit-btn-secondary knit-btn-xs"
                    aria-disabled={isBusy || undefined}
                    onClick={() => {
                      if (!isBusy) onRegisterDevice();
                    }}
                  >
                    {m.enableOnThisDevice}
                  </button>
                ) : null}
              </>
            ) : null}
          </ChannelSwitch>
        ) : null}
      </div>
      {isPaused ? (
        <>
          <p className="knit-muted knit-sub-notice">{m.disabledByAdmin}</p>
          <button
            type="button"
            className="knit-btn knit-btn-danger-ghost knit-btn-sm knit-sub-unsubscribe"
            aria-disabled={isBusy || undefined}
            onClick={() => {
              if (!isBusy) onUnsubscribe();
            }}
          >
            {m.unsubscribe}
          </button>
        </>
      ) : null}
      <p className="knit-muted knit-sub-notice">{m.publicNotice}</p>
      {error ? (
        <p role="alert" className="knit-error-text">
          {error}
        </p>
      ) : null}
      {!isLoaded && !isLoading && error ? (
        <button type="button" className="knit-btn knit-btn-secondary knit-btn-sm" onClick={onRetry}>
          {m.retryLoad}
        </button>
      ) : null}
    </>
  );
}
