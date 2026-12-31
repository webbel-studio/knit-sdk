"use client";

import type { KnitSubscriptionTargetType } from "@webbel/knit-core";
import { cn, resolveKnitErrorMessage } from "@webbel/knit-ui-shared";
import { type ReactNode, Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { useKnitAuth, useKnitMessages } from "../context/KnitProvider";
import { useKnitPushSubscription } from "../hooks/useKnitPushSubscription";
import { useKnitSubscription } from "../hooks/useKnitSubscriptions";
import { LazyErrorBoundary } from "../utils/LazyErrorBoundary";
import { KnitBellIcon } from "./KnitBellIcon";
import { SubscriptionModal } from "./SubscriptionModal";

// The dialog content only appears after a click, so it stays out of the first load
// (same rule as the editor / owner panel / profile modal in the default UI).
const LazySubscriptionDialog = lazy(() =>
  import("./SubscriptionDialog").then((mod) => ({ default: mod.SubscriptionDialog })),
);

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
 * - The trigger is a bell icon only (outline before subscribing, filled while
 *   subscribed, with the target-specific label as its aria-label). It opens a
 *   modal dialog with one switch per delivery channel (email, and Web Push
 *   when available), so toolbars never expand inline. The same dialog serves
 *   before and after subscribing: turning a channel on creates the
 *   subscription, turning the last one off removes it.
 * - Web Push also shows whether this device is registered, and can register it without changing
 *   the subscription.
 * - While paused (subscribed but not allowed to subscribe) the switches are read-only and an
 *   explicit button unsubscribes.
 * - When signed out, shows the bell only for readable, allowed targets and opens sign-in on click.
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
  const { login } = useKnitAuth();
  const {
    subscription,
    canSubscribe,
    canPromptLogin,
    isSubscribed,
    isLoading,
    isLoaded,
    isUpdating,
    error,
    clearError,
    refresh,
    subscribe,
    updateChannels,
    unsubscribe,
  } = useKnitSubscription({ targetType, targetId, isOwnPost, spaceKey, postStatus });
  const push = useKnitPushSubscription();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  // Where the focus goes if the bell itself is gone by the time the dialog closes
  const fallbackFocusRef = useRef<HTMLElement | null>(null);
  const wasDialogOpen = useRef(false);
  // Read after awaiting the browser's permission prompt, during which the subscription may change
  const subscriptionRef = useRef(subscription);
  subscriptionRef.current = subscription;
  const targetKey = `${targetType}:${targetId}`;
  const targetKeyRef = useRef(targetKey);
  targetKeyRef.current = targetKey;

  const isBusy = isUpdating || push.isWorking;
  const displayError = error ?? push.error ?? loginError;

  const closeDialog = useCallback(() => setIsDialogOpen(false), []);

  // If the session ends (or the target becomes unavailable) while the dialog
  // is open, close it instead of leaving stale switches on screen.
  const isAvailable = canSubscribe || canPromptLogin || isSubscribed;
  useEffect(() => {
    if (isDialogOpen && (canPromptLogin || !isAvailable)) {
      setIsDialogOpen(false);
    }
  }, [isDialogOpen, canPromptLogin, isAvailable]);

  // Restore the focus after the modal is gone (the page behind it is inert until then).
  useEffect(() => {
    if (isDialogOpen) {
      wasDialogOpen.current = true;
      return;
    }
    if (!wasDialogOpen.current) return;
    wasDialogOpen.current = false;
    if (triggerRef.current) {
      triggerRef.current.focus();
      return;
    }
    const fallback = fallbackFocusRef.current;
    if (!fallback?.isConnected) return;
    if (!fallback.hasAttribute("tabindex")) {
      fallback.setAttribute("tabindex", "-1");
      fallback.addEventListener("blur", () => fallback.removeAttribute("tabindex"), { once: true });
    }
    fallback.focus();
  }, [isDialogOpen]);

  if (!isAvailable) return null;

  /** Each operation starts without the previous failure, so the one shown is always its own. */
  const clearErrors = () => {
    clearError();
    push.clearError();
  };

  const handleToggleChannel = async (channel: "email" | "push", nextEnabled: boolean) => {
    if (isBusy || !isLoaded || !canSubscribe) return;
    clearErrors();
    // Switch state always reflects the stored subscription (no optimistic
    // update), so a failed request leaves the switch where it was.
    if (channel === "push" && nextEnabled && !push.isSubscribed) {
      const ok = await push.subscribe();
      // The dialog can be closed meanwhile, and the host can reuse this button for another target.
      if (!ok || targetKeyRef.current !== targetKey) return;
    }
    const current = subscriptionRef.current;
    if (!current) {
      if (!nextEnabled) return;
      await subscribe({ emailEnabled: channel === "email", pushEnabled: channel === "push" });
      return;
    }
    const emailEnabled = channel === "email" ? nextEnabled : current.emailEnabled;
    const pushEnabled = channel === "push" ? nextEnabled : current.pushEnabled;
    if (!emailEnabled && !pushEnabled) {
      await unsubscribe();
    } else {
      await updateChannels({ emailEnabled, pushEnabled });
    }
  };

  /** Registers this browser for Web Push; the subscription itself stays as it is. */
  const handleRegisterDevice = async () => {
    if (isBusy) return;
    clearErrors();
    await push.subscribe();
  };

  const handleUnsubscribe = async () => {
    if (isBusy) return;
    clearErrors();
    await unsubscribe();
  };

  const handleTriggerClick = async () => {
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
    setLoginError(null);
    // A failure to load stays: the dialog explains it and offers to try again.
    if (isLoaded) clearError();
    push.clearError();
    // The wrapper of the default UI's standalone button is left empty, so go one further up.
    const parent = rootRef.current?.parentElement ?? null;
    fallbackFocusRef.current = parent?.classList.contains("knit-sub-root")
      ? parent.parentElement
      : parent;
    setIsDialogOpen(true);
  };

  const triggerLabel = isSubscribed
    ? targetType === "space"
      ? m.triggerActiveSpace
      : targetType === "post"
        ? m.triggerActivePost
        : m.triggerActiveSite
    : targetType === "space"
      ? m.triggerSpace
      : targetType === "post"
        ? m.triggerPost
        : m.triggerSite;

  const fallbackNotice = (children: ReactNode) => (
    <div className="knit-sub-fallback">{children}</div>
  );

  return (
    <div
      ref={rootRef}
      className={cn("knit-sub-control", isSubscribed && "knit-sub-active", className)}
      aria-busy={isBusy}
    >
      <button
        ref={triggerRef}
        type="button"
        className="knit-btn knit-btn-ghost knit-btn-xs knit-sub-trigger"
        aria-label={triggerLabel}
        title={triggerLabel}
        aria-haspopup={canPromptLogin ? undefined : "dialog"}
        aria-expanded={canPromptLogin ? undefined : isDialogOpen}
        onClick={() => void handleTriggerClick()}
      >
        <KnitBellIcon size={18} filled={isSubscribed} />
      </button>
      {displayError && !isDialogOpen ? (
        <p role="alert" className="knit-error-text">
          {displayError}
        </p>
      ) : null}

      {isDialogOpen ? (
        <SubscriptionModal onClose={closeDialog}>
          <LazyErrorBoundary
            fallback={fallbackNotice(
              <>
                <p role="alert" className="knit-error-text">
                  {allMessages.common.loadFailed}
                </p>
                <button
                  type="button"
                  className="knit-btn knit-btn-primary knit-btn-sm"
                  onClick={() => window.location.reload()}
                >
                  {allMessages.common.reload}
                </button>
              </>,
            )}
          >
            <Suspense
              fallback={fallbackNotice(<output className="knit-muted">{m.loading}</output>)}
            >
              <LazySubscriptionDialog
                isLoaded={isLoaded}
                isLoading={isLoading}
                onRetry={() => void refresh()}
                isSubscribed={isSubscribed}
                canSubscribe={canSubscribe}
                isBusy={isBusy}
                emailEnabled={subscription?.emailEnabled ?? false}
                pushEnabled={subscription?.pushEnabled ?? false}
                pushAvailable={push.isAvailable}
                pushSupported={push.isSupported}
                deviceRegistered={push.isChecked ? push.isSubscribed : null}
                error={displayError}
                onToggleChannel={(channel, next) => void handleToggleChannel(channel, next)}
                onRegisterDevice={() => void handleRegisterDevice()}
                onUnsubscribe={() => void handleUnsubscribe()}
              />
            </Suspense>
          </LazyErrorBoundary>
        </SubscriptionModal>
      ) : null}
    </div>
  );
}
