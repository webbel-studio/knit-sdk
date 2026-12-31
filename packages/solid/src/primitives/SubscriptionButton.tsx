import type { KnitSubscriptionTargetType } from "@webbel/knit-core";
import { cn, resolveKnitErrorMessage } from "@webbel/knit-ui-shared";
import {
  ErrorBoundary,
  type JSX,
  Show,
  Suspense,
  createEffect,
  createSignal,
  lazy,
} from "solid-js";
import { useKnitAuth, useKnitMessages } from "../context/KnitProvider";
import { useKnitPushSubscription } from "../hooks/useKnitPushSubscription";
import { useKnitSubscription } from "../hooks/useKnitSubscriptions";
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
  class?: string;
  /** Also accepted for copy-paste parity with React; merged into `class` */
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
export function SubscriptionButton(props: SubscriptionButtonProps) {
  const allMessages = useKnitMessages();
  const m = () => allMessages.subscriptions;
  const { login } = useKnitAuth();
  const sub = useKnitSubscription(() => ({
    targetType: props.targetType,
    targetId: props.targetId,
    isOwnPost: props.isOwnPost,
    spaceKey: props.spaceKey,
    postStatus: props.postStatus,
  }));
  const push = useKnitPushSubscription();
  const [isDialogOpen, setIsDialogOpen] = createSignal(false);
  const [loginError, setLoginError] = createSignal<string | null>(null);
  let triggerEl: HTMLButtonElement | undefined;
  let rootEl: HTMLDivElement | undefined;
  // Where the focus goes if the bell itself is gone by the time the dialog closes
  let fallbackFocusEl: HTMLElement | null = null;
  let wasDialogOpen = false;

  const isBusy = () => sub.isUpdating || push.isWorking;
  const displayError = () => sub.error ?? push.error ?? loginError();
  const isAvailable = () => sub.canSubscribe || sub.canPromptLogin || sub.isSubscribed;

  const closeDialog = () => setIsDialogOpen(false);

  // If the session ends (or the target becomes unavailable) while the dialog
  // is open, close it instead of leaving stale switches on screen.
  createEffect(() => {
    if (isDialogOpen() && (sub.canPromptLogin || !isAvailable())) {
      setIsDialogOpen(false);
    }
  });

  // Restore the focus after the modal is gone (the page behind it is inert until then).
  createEffect(() => {
    if (isDialogOpen()) {
      wasDialogOpen = true;
      return;
    }
    if (!wasDialogOpen) return;
    wasDialogOpen = false;
    if (triggerEl?.isConnected) {
      triggerEl.focus();
      return;
    }
    const fallback = fallbackFocusEl;
    if (!fallback?.isConnected) return;
    if (!fallback.hasAttribute("tabindex")) {
      fallback.setAttribute("tabindex", "-1");
      fallback.addEventListener("blur", () => fallback.removeAttribute("tabindex"), { once: true });
    }
    fallback.focus();
  });

  /** Each operation starts without the previous failure, so the one shown is always its own. */
  const clearErrors = () => {
    sub.clearError();
    push.clearError();
  };

  const handleToggleChannel = async (channel: "email" | "push", nextEnabled: boolean) => {
    if (isBusy() || !sub.isLoaded || !sub.canSubscribe) return;
    const targetKey = `${props.targetType}:${props.targetId}`;
    clearErrors();
    // Switch state always reflects the stored subscription (no optimistic
    // update), so a failed request leaves the switch where it was.
    if (channel === "push" && nextEnabled && !push.isSubscribed) {
      const ok = await push.subscribe();
      // The dialog can be closed meanwhile, and the host can reuse this button for another target.
      if (!ok || `${props.targetType}:${props.targetId}` !== targetKey) return;
    }
    const current = sub.subscription;
    if (!current) {
      if (!nextEnabled) return;
      await sub.subscribe({ emailEnabled: channel === "email", pushEnabled: channel === "push" });
      return;
    }
    const emailEnabled = channel === "email" ? nextEnabled : current.emailEnabled;
    const pushEnabled = channel === "push" ? nextEnabled : current.pushEnabled;
    if (!emailEnabled && !pushEnabled) {
      await sub.unsubscribe();
    } else {
      await sub.updateChannels({ emailEnabled, pushEnabled });
    }
  };

  /** Registers this browser for Web Push; the subscription itself stays as it is. */
  const handleRegisterDevice = async () => {
    if (isBusy()) return;
    clearErrors();
    await push.subscribe();
  };

  const handleUnsubscribe = async () => {
    if (isBusy()) return;
    clearErrors();
    await sub.unsubscribe();
  };

  const handleTriggerClick = async () => {
    if (sub.canPromptLogin) {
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
    if (sub.isLoaded) sub.clearError();
    push.clearError();
    // The wrapper of the default UI's standalone button is left empty, so go one further up.
    const parent = rootEl?.parentElement ?? null;
    fallbackFocusEl = parent?.classList.contains("knit-sub-root") ? parent.parentElement : parent;
    setIsDialogOpen(true);
  };

  const triggerLabel = () =>
    sub.isSubscribed
      ? props.targetType === "space"
        ? m().triggerActiveSpace
        : props.targetType === "post"
          ? m().triggerActivePost
          : m().triggerActiveSite
      : props.targetType === "space"
        ? m().triggerSpace
        : props.targetType === "post"
          ? m().triggerPost
          : m().triggerSite;

  const fallbackNotice = (children: JSX.Element) => <div class="knit-sub-fallback">{children}</div>;

  return (
    <Show when={isAvailable()}>
      <div
        ref={(el) => {
          rootEl = el;
        }}
        class={cn(
          "knit-sub-control",
          sub.isSubscribed && "knit-sub-active",
          props.class,
          props.className,
        )}
        aria-busy={isBusy()}
      >
        <button
          ref={(el) => {
            triggerEl = el;
          }}
          type="button"
          class="knit-btn knit-btn-ghost knit-btn-xs knit-sub-trigger"
          aria-label={triggerLabel()}
          title={triggerLabel()}
          aria-haspopup={sub.canPromptLogin ? undefined : "dialog"}
          aria-expanded={sub.canPromptLogin ? undefined : isDialogOpen()}
          onClick={() => void handleTriggerClick()}
        >
          <KnitBellIcon size={18} filled={sub.isSubscribed} />
        </button>
        <Show when={displayError() && !isDialogOpen()}>
          <p role="alert" class="knit-error-text">
            {displayError()}
          </p>
        </Show>

        <Show when={isDialogOpen()}>
          <SubscriptionModal onClose={closeDialog}>
            <ErrorBoundary
              fallback={() =>
                fallbackNotice(
                  <>
                    <p role="alert" class="knit-error-text">
                      {allMessages.common.loadFailed}
                    </p>
                    <button
                      type="button"
                      class="knit-btn knit-btn-primary knit-btn-sm"
                      onClick={() => window.location.reload()}
                    >
                      {allMessages.common.reload}
                    </button>
                  </>,
                )
              }
            >
              <Suspense
                fallback={fallbackNotice(<output class="knit-muted">{m().loading}</output>)}
              >
                <LazySubscriptionDialog
                  isLoaded={sub.isLoaded}
                  isLoading={sub.isLoading}
                  onRetry={() => void sub.refresh()}
                  isSubscribed={sub.isSubscribed}
                  canSubscribe={sub.canSubscribe}
                  isBusy={isBusy()}
                  emailEnabled={sub.subscription?.emailEnabled ?? false}
                  pushEnabled={sub.subscription?.pushEnabled ?? false}
                  pushAvailable={push.isAvailable}
                  pushSupported={push.isSupported}
                  deviceRegistered={push.isChecked ? push.isSubscribed : null}
                  error={displayError()}
                  onToggleChannel={(channel, next) => void handleToggleChannel(channel, next)}
                  onRegisterDevice={() => void handleRegisterDevice()}
                  onUnsubscribe={() => void handleUnsubscribe()}
                />
              </Suspense>
            </ErrorBoundary>
          </SubscriptionModal>
        </Show>
      </div>
    </Show>
  );
}
