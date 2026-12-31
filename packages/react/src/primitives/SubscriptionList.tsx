"use client";

import type { KnitSubscription } from "@webbel/knit-core";
import { cn } from "@webbel/knit-ui-shared";
import { useState } from "react";
import {
  useKnitMessages,
  useKnitSession,
  useKnitSite,
  useKnitSpaces,
} from "../context/KnitProvider";
import { useKnitPlanFeatures } from "../hooks/useKnitPlanFeatures";
import { useKnitPushSubscription } from "../hooks/useKnitPushSubscription";
import { useKnitSubscriptions } from "../hooks/useKnitSubscriptions";

export interface SubscriptionListProps {
  className?: string;
}

/**
 * Layer 1 primitive: list of the signed-in user's subscriptions for the current site.
 * Provides channel toggles and unsubscribe actions.
 */
export function SubscriptionList({ className }: SubscriptionListProps) {
  const { isAuthenticated, user } = useKnitSession();
  const site = useKnitSite();
  const { getSpace } = useKnitSpaces();
  const { subscriptions: featureEnabled } = useKnitPlanFeatures();
  const allMessages = useKnitMessages();
  const m = allMessages.subscriptions;
  const common = allMessages.common;
  const { items, isLoading, isUpdating, error, putSubscription, deleteSubscription } =
    useKnitSubscriptions();
  const push = useKnitPushSubscription();
  const [confirmId, setConfirmId] = useState<string | null>(null);

  if (!isAuthenticated || !featureEnabled) return null;

  const targetLabel = (type: "site" | "space" | "post") => {
    if (type === "site") return m.targetSite;
    if (type === "space") return m.targetSpace;
    return m.targetPost;
  };

  const isTargetAllowed = (sub: KnitSubscription): boolean => {
    if (user?.isBlocked) return false;
    const cfg = site?.subscriptions;
    if (cfg?.enabled === false) return false;
    if (sub.targetType === "site") return cfg?.allowSite !== false;
    const space = sub.targetSpaceKey ? getSpace(sub.targetSpaceKey) : null;
    if (sub.targetType === "space") {
      return cfg?.allowSpace !== false && space?.allowSubscription !== false;
    }
    return cfg?.allowOwnPost !== false || cfg?.allowOtherPost !== false;
  };

  const displayError = error ?? push.error;

  return (
    <div className={cn("knit-sub-list", className)} aria-busy={isLoading || isUpdating}>
      <strong>{m.listTitle}</strong>
      {isLoading ? <p className="knit-muted">{m.loading}</p> : null}
      {displayError ? (
        <p role="alert" className="knit-error-text">
          {displayError}
        </p>
      ) : null}
      {!isLoading && items.length === 0 ? <p className="knit-muted">{m.emptyList}</p> : null}
      {items.length > 0 ? (
        <ul className="knit-sub-items">
          {items.map((sub) => {
            const allowed = isTargetAllowed(sub);
            const titleText =
              sub.targetTitle ?? (sub.targetType === "post" ? m.untitledPost : sub.targetId);
            return (
              <li key={sub.id} className="knit-sub-item">
                <div className="knit-sub-item-info">
                  <span className="knit-sub-type">{targetLabel(sub.targetType)}</span>
                  <span className="knit-sub-title">{titleText}</span>
                  {!allowed ? (
                    <span className="knit-muted knit-sub-notice">{m.disabledByAdmin}</span>
                  ) : null}
                </div>
                <div className="knit-sub-item-actions">
                  <label className="knit-sub-channel">
                    <input
                      type="checkbox"
                      checked={sub.emailEnabled}
                      disabled={isUpdating || !allowed}
                      onChange={(e) => {
                        const nextEmail = e.target.checked;
                        if (!nextEmail && !sub.pushEnabled) {
                          setConfirmId(sub.id);
                          return;
                        }
                        void putSubscription({
                          targetType: sub.targetType,
                          targetId: sub.targetId,
                          emailEnabled: nextEmail,
                          pushEnabled: sub.pushEnabled,
                        });
                      }}
                    />
                    <span>{m.emailChannel}</span>
                  </label>
                  {push.isAvailable ? (
                    <label className="knit-sub-channel">
                      <input
                        type="checkbox"
                        checked={sub.pushEnabled}
                        disabled={isUpdating || push.isWorking || !allowed}
                        onChange={async (e) => {
                          const nextPush = e.target.checked;
                          if (!sub.emailEnabled && !nextPush) {
                            setConfirmId(sub.id);
                            return;
                          }
                          if (nextPush && !push.isSubscribed) {
                            const ok = await push.subscribe();
                            if (!ok) return;
                          }
                          await putSubscription({
                            targetType: sub.targetType,
                            targetId: sub.targetId,
                            emailEnabled: sub.emailEnabled,
                            pushEnabled: nextPush,
                          });
                        }}
                      />
                      <span>{m.pushChannel}</span>
                    </label>
                  ) : null}
                  {confirmId === sub.id ? (
                    <span className="knit-sub-confirm">
                      <span>{m.unsubscribeConfirm}</span>
                      <button
                        type="button"
                        className="knit-btn knit-btn-danger knit-btn-xs"
                        disabled={isUpdating}
                        onClick={async () => {
                          await deleteSubscription(sub.id);
                          setConfirmId(null);
                        }}
                      >
                        {m.unsubscribe}
                      </button>
                      <button
                        type="button"
                        className="knit-btn knit-btn-ghost knit-btn-xs"
                        aria-label={common.cancel}
                        disabled={isUpdating}
                        onClick={() => setConfirmId(null)}
                      >
                        ×
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="knit-btn knit-btn-ghost knit-btn-xs"
                      disabled={isUpdating}
                      onClick={() => setConfirmId(sub.id)}
                    >
                      {m.unsubscribe}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
