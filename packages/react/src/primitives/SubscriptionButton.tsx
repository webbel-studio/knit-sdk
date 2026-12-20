"use client";

import type { KnitSubscriptionTargetType } from "@webbel/knit-core";
import { useState } from "react";
import { useKnitAuth, useKnitMessages } from "../context/KnitProvider";
import { useKnitPushSubscription } from "../hooks/useKnitPushSubscription";
import { useKnitSubscription } from "../hooks/useKnitSubscriptions";
import { cn } from "../utils/cn";
import { resolveKnitErrorMessage } from "../utils/errors";

export interface SubscriptionButtonProps {
  targetType: KnitSubscriptionTargetType;
  targetId: string;
  isOwnPost?: boolean;
  spaceKey?: string;
  postStatus?: "draft" | "published" | "pending";
  className?: string;
}

/**
 * Layer 1 primitive: purpose-agnostic subscription button.
 * - Renders nothing when unavailable (plan disabled, admin off, no read access, draft, or blocked).
 * - When signed out, shows the subscribe button only for readable, allowed targets and opens sign-in on click.
 * - Prompts for unsubscribe confirmation before turning off the last enabled delivery channel.
 */
export function SubscriptionButton({
  targetType,
  targetId,
  isOwnPost,
  spaceKey,
  postStatus,
  className,
}: SubscriptionButtonProps) {
  const allMessages = useKnitMessages();
  const m = allMessages.subscriptions;
  const common = allMessages.common;
  const { login } = useKnitAuth();
  const {
    subscription,
    defaults,
    canSubscribe,
    canPromptLogin,
    isSubscribed,
    isUpdating,
    error,
    subscribe,
    updateChannels,
    unsubscribe,
  } = useKnitSubscription({ targetType, targetId, isOwnPost, spaceKey, postStatus });
  const push = useKnitPushSubscription();
  const [confirmSubscribe, setConfirmSubscribe] = useState(false);
  const [confirmUnsubscribe, setConfirmUnsubscribe] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  if (!canSubscribe && !canPromptLogin && !isSubscribed) return null;

  const isBusy = isUpdating || push.isWorking;
  const displayError = error ?? push.error ?? loginError;

  const handleToggleChannel = async (channel: "email" | "push", nextEnabled: boolean) => {
    if (!subscription || !canSubscribe) return;
    const nextEmail = channel === "email" ? nextEnabled : subscription.emailEnabled;
    const nextPush = channel === "push" ? nextEnabled : subscription.pushEnabled;
    if (!nextEmail && !nextPush) {
      setConfirmUnsubscribe(true);
      return;
    }
    setConfirmUnsubscribe(false);
    if (channel === "push" && nextEnabled && !push.isSubscribed) {
      const ok = await push.subscribe();
      if (!ok) return;
    }
    await updateChannels({ emailEnabled: nextEmail, pushEnabled: nextPush });
  };

  if (!isSubscribed) {
    return (
      <div className={cn("knit-sub-control", className)} aria-busy={isBusy}>
        {confirmSubscribe ? (
          <div className="knit-sub-confirm">
            <span className="knit-sub-notice">{m.publicNotice}</span>
            <button
              type="button"
              className="knit-btn knit-btn-primary knit-btn-xs"
              disabled={isBusy}
              onClick={async () => {
                let pushEnabled = defaults.pushEnabled && push.isAvailable;
                if (pushEnabled && !push.isSubscribed) {
                  const ok = await push.subscribe();
                  if (!ok) pushEnabled = false;
                }
                const emailEnabled = defaults.emailEnabled || !pushEnabled;
                const ok = await subscribe({ emailEnabled, pushEnabled });
                if (ok) setConfirmSubscribe(false);
              }}
            >
              {isBusy ? m.subscribing : m.subscribe}
            </button>
            <button
              type="button"
              className="knit-btn knit-btn-ghost knit-btn-xs"
              aria-label={common.cancel}
              disabled={isBusy}
              onClick={() => setConfirmSubscribe(false)}
            >
              ×
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="knit-btn knit-btn-ghost knit-btn-xs"
            disabled={isBusy}
            onClick={async () => {
              if (canPromptLogin) {
                setLoginError(null);
                try {
                  await login();
                } catch (err) {
                  setLoginError(
                    resolveKnitErrorMessage(err, allMessages, {
                      fallback: allMessages.errors.loginFailed,
                    }),
                  );
                }
                return;
              }
              setConfirmSubscribe(true);
            }}
          >
            {isBusy ? m.subscribing : m.subscribe}
          </button>
        )}
        {displayError ? (
          <p role="alert" className="knit-error-text">
            {displayError}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className={cn("knit-sub-control knit-sub-active", className)} aria-busy={isBusy}>
      <div className="knit-sub-options">
        <span className="knit-sub-badge">{m.subscribed}</span>
        <label className="knit-sub-channel">
          <input
            type="checkbox"
            checked={subscription?.emailEnabled ?? false}
            disabled={isBusy || !canSubscribe}
            onChange={(e) => void handleToggleChannel("email", e.target.checked)}
          />
          <span>{m.emailChannel}</span>
        </label>
        {push.isAvailable ? (
          <label className="knit-sub-channel">
            <input
              type="checkbox"
              checked={subscription?.pushEnabled ?? false}
              disabled={isBusy || !canSubscribe}
              onChange={(e) => void handleToggleChannel("push", e.target.checked)}
            />
            <span>{m.pushChannel}</span>
          </label>
        ) : null}
        {confirmUnsubscribe ? (
          <span className="knit-sub-confirm">
            <span>{m.unsubscribeConfirm}</span>
            <button
              type="button"
              className="knit-btn knit-btn-danger knit-btn-xs"
              disabled={isBusy}
              onClick={async () => {
                const ok = await unsubscribe();
                if (ok) setConfirmUnsubscribe(false);
              }}
            >
              {m.unsubscribe}
            </button>
            <button
              type="button"
              className="knit-btn knit-btn-ghost knit-btn-xs"
              aria-label={common.cancel}
              disabled={isBusy}
              onClick={() => setConfirmUnsubscribe(false)}
            >
              ×
            </button>
          </span>
        ) : (
          <button
            type="button"
            className="knit-btn knit-btn-ghost knit-btn-xs"
            disabled={isBusy}
            onClick={() => setConfirmUnsubscribe(true)}
          >
            {m.unsubscribe}
          </button>
        )}
      </div>
      {!canSubscribe ? <p className="knit-muted knit-sub-notice">{m.disabledByAdmin}</p> : null}
      {displayError ? (
        <p role="alert" className="knit-error-text">
          {displayError}
        </p>
      ) : null}
    </div>
  );
}
