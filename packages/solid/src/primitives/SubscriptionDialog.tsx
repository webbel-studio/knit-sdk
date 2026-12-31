import { type JSX, Show, createUniqueId } from "solid-js";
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
function ChannelSwitch(props: {
  label: string;
  checked: boolean;
  disabled: boolean;
  busy: boolean;
  onToggle: (nextEnabled: boolean) => void;
  children?: JSX.Element;
}) {
  const statusId = createUniqueId();
  return (
    <div class="knit-sub-switch-row">
      <label class="knit-sub-switch-main">
        <span class="knit-sub-switch-label">{props.label}</span>
        <input
          type="checkbox"
          role="switch"
          class="knit-switch"
          checked={props.checked}
          aria-checked={props.checked}
          disabled={props.disabled}
          aria-disabled={props.busy || undefined}
          aria-describedby={props.children ? statusId : undefined}
          onChange={(e) => {
            const input = e.currentTarget;
            const next = input.checked;
            // Controlled like React: the box only moves when `checked` changes (Solid does not
            // re-apply an unchanged value, e.g. after a failed save)
            input.checked = props.checked;
            if (!props.busy) props.onToggle(next);
          }}
        />
      </label>
      <Show when={props.children}>
        <div id={statusId} class="knit-sub-device">
          {props.children}
        </div>
      </Show>
    </div>
  );
}

/**
 * Notification channel settings shown in the dialog of SubscriptionButton. The same content serves
 * before and after subscribing: turning a channel on creates the subscription, turning the last
 * one off removes it.
 * Loaded lazily (`lazy(() => import(...))`) so read-only pages do not download it on first load.
 */
export function SubscriptionDialog(props: SubscriptionDialogProps) {
  const messages = useKnitMessages();
  const m = () => messages.subscriptions;
  const isPaused = () => props.isSubscribed && !props.canSubscribe;
  const switchDisabled = () => !props.isLoaded || !props.canSubscribe;

  return (
    <>
      <p class="knit-sub-dialog-lead">{m().dialogLead}</p>
      <Show when={!props.isLoaded && (props.isLoading || !props.error)}>
        <output class="knit-muted">{m().loading}</output>
      </Show>
      <div class="knit-sub-switches">
        <ChannelSwitch
          label={m().emailChannel}
          checked={props.emailEnabled}
          disabled={switchDisabled()}
          busy={props.isBusy}
          onToggle={(next) => props.onToggleChannel("email", next)}
        />
        <Show when={props.pushAvailable || props.pushEnabled}>
          <ChannelSwitch
            label={m().pushChannel}
            checked={props.pushEnabled}
            disabled={switchDisabled() || (!props.pushEnabled && !props.pushAvailable)}
            busy={props.isBusy}
            onToggle={(next) => props.onToggleChannel("push", next)}
          >
            <Show when={props.isLoaded && props.deviceRegistered !== null}>
              <span class="knit-muted knit-sub-notice">
                {!props.pushSupported
                  ? m().thisBrowserUnsupported
                  : props.deviceRegistered
                    ? m().thisDeviceEnabled
                    : m().thisDeviceNotRegistered}
              </span>
              <Show
                when={
                  props.pushEnabled &&
                  !props.deviceRegistered &&
                  props.pushAvailable &&
                  props.canSubscribe
                }
              >
                <button
                  type="button"
                  class="knit-btn knit-btn-secondary knit-btn-xs"
                  aria-disabled={props.isBusy || undefined}
                  onClick={() => {
                    if (!props.isBusy) props.onRegisterDevice();
                  }}
                >
                  {m().enableOnThisDevice}
                </button>
              </Show>
            </Show>
          </ChannelSwitch>
        </Show>
      </div>
      <Show when={isPaused()}>
        <p class="knit-muted knit-sub-notice">{m().disabledByAdmin}</p>
        <button
          type="button"
          class="knit-btn knit-btn-danger-ghost knit-btn-sm knit-sub-unsubscribe"
          aria-disabled={props.isBusy || undefined}
          onClick={() => {
            if (!props.isBusy) props.onUnsubscribe();
          }}
        >
          {m().unsubscribe}
        </button>
      </Show>
      <p class="knit-muted knit-sub-notice">{m().publicNotice}</p>
      <Show when={props.error}>
        <p role="alert" class="knit-error-text">
          {props.error}
        </p>
      </Show>
      <Show when={!props.isLoaded && !props.isLoading && props.error}>
        <button
          type="button"
          class="knit-btn knit-btn-secondary knit-btn-sm"
          onClick={() => props.onRetry()}
        >
          {m().retryLoad}
        </button>
      </Show>
    </>
  );
}
