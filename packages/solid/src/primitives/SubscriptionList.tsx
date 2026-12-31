import type { KnitSubscription } from "@webbel/knit-core";
import { For, Show, createMemo, createSignal } from "solid-js";
import {
  useKnitMessages,
  useKnitSession,
  useKnitSite,
  useKnitSpaces,
} from "../context/KnitProvider";
import { useKnitPlanFeatures } from "../hooks/useKnitPlanFeatures";
import { useKnitPushSubscription } from "../hooks/useKnitPushSubscription";
import { useKnitSubscriptions } from "../hooks/useKnitSubscriptions";
import { mergeClass } from "./internal";

export interface SubscriptionListProps {
  class?: string;
  /** Also accepted for copy-paste parity with React; merged into `class` */
  className?: string;
}

/**
 * Layer 1 primitive: list of the signed-in user's subscriptions for the current site.
 * Provides channel toggles and unsubscribe actions.
 */
export function SubscriptionList(props: SubscriptionListProps) {
  const session = useKnitSession();
  const site = useKnitSite();
  const spaces = useKnitSpaces();
  const features = useKnitPlanFeatures();
  const messages = useKnitMessages();
  const m = () => messages.subscriptions;
  const subs = useKnitSubscriptions();
  const push = useKnitPushSubscription();
  const [confirmId, setConfirmId] = createSignal<string | null>(null);

  const targetLabel = (type: "site" | "space" | "post") => {
    if (type === "site") return m().targetSite;
    if (type === "space") return m().targetSpace;
    return m().targetPost;
  };

  const isTargetAllowed = (sub: KnitSubscription): boolean => {
    if (session.user?.isBlocked) return false;
    const cfg = site()?.subscriptions;
    if (cfg?.enabled === false) return false;
    if (sub.targetType === "site") return cfg?.allowSite !== false;
    const space = sub.targetSpaceKey ? spaces.getSpace(sub.targetSpaceKey) : null;
    if (sub.targetType === "space") {
      return cfg?.allowSpace !== false && space?.allowSubscription !== false;
    }
    return cfg?.allowOwnPost !== false || cfg?.allowOtherPost !== false;
  };

  const ids = createMemo(() => subs.items.map((s) => s.id), [], {
    equals: (a, b) => a.length === b.length && a.every((v, i) => v === b[i]),
  });

  const displayError = () => subs.error ?? push.error;

  return (
    <Show when={session.isAuthenticated && features.subscriptions}>
      <div class={mergeClass(props, "knit-sub-list")} aria-busy={subs.isLoading || subs.isUpdating}>
        <strong>{m().listTitle}</strong>
        <Show when={subs.isLoading}>
          <p class="knit-muted">{m().loading}</p>
        </Show>
        <Show when={displayError()}>
          {(text) => (
            <p role="alert" class="knit-error-text">
              {text()}
            </p>
          )}
        </Show>
        <Show when={!subs.isLoading && subs.items.length === 0}>
          <p class="knit-muted">{m().emptyList}</p>
        </Show>
        <Show when={subs.items.length > 0}>
          <ul class="knit-sub-items">
            <For each={ids()}>
              {(id) => {
                // Rows are keyed by id so a saved change updates in place (focus and refs stay live)
                const sub = createMemo<KnitSubscription>(
                  (prev) => subs.items.find((s) => s.id === id) ?? prev,
                  subs.items.find((s) => s.id === id) as KnitSubscription,
                );
                const allowed = () => isTargetAllowed(sub());
                const titleText = () =>
                  sub().targetTitle ??
                  (sub().targetType === "post" ? m().untitledPost : sub().targetId);
                /** Show the saved state again when a change was not applied (the unchecked box would otherwise stay) */
                const syncBoxes = (email: HTMLInputElement, pushBox?: HTMLInputElement) => {
                  const latest = sub();
                  email.checked = latest.emailEnabled;
                  if (pushBox) pushBox.checked = latest.pushEnabled;
                };
                let emailInput: HTMLInputElement | undefined;
                let pushInput: HTMLInputElement | undefined;
                return (
                  <li class="knit-sub-item">
                    <div class="knit-sub-item-info">
                      <span class="knit-sub-type">{targetLabel(sub().targetType)}</span>
                      <span class="knit-sub-title">{titleText()}</span>
                      <Show when={!allowed()}>
                        <span class="knit-muted knit-sub-notice">{m().disabledByAdmin}</span>
                      </Show>
                    </div>
                    <div class="knit-sub-item-actions">
                      <label class="knit-sub-channel">
                        <input
                          ref={(el) => {
                            emailInput = el;
                          }}
                          type="checkbox"
                          checked={sub().emailEnabled}
                          disabled={subs.isUpdating || !allowed()}
                          onChange={(e) => {
                            const nextEmail = e.currentTarget.checked;
                            if (!nextEmail && !sub().pushEnabled) {
                              setConfirmId(id);
                              if (emailInput) syncBoxes(emailInput, pushInput);
                              return;
                            }
                            void subs
                              .putSubscription({
                                targetType: sub().targetType,
                                targetId: sub().targetId,
                                emailEnabled: nextEmail,
                                pushEnabled: sub().pushEnabled,
                              })
                              .finally(() => {
                                if (emailInput) syncBoxes(emailInput, pushInput);
                              });
                          }}
                        />
                        <span>{m().emailChannel}</span>
                      </label>
                      <Show when={push.isAvailable}>
                        <label class="knit-sub-channel">
                          <input
                            ref={(el) => {
                              pushInput = el;
                            }}
                            type="checkbox"
                            checked={sub().pushEnabled}
                            disabled={subs.isUpdating || push.isWorking || !allowed()}
                            onChange={async (e) => {
                              const nextPush = e.currentTarget.checked;
                              try {
                                if (!sub().emailEnabled && !nextPush) {
                                  setConfirmId(id);
                                  return;
                                }
                                if (nextPush && !push.isSubscribed) {
                                  const ok = await push.subscribe();
                                  if (!ok) return;
                                }
                                await subs.putSubscription({
                                  targetType: sub().targetType,
                                  targetId: sub().targetId,
                                  emailEnabled: sub().emailEnabled,
                                  pushEnabled: nextPush,
                                });
                              } finally {
                                if (emailInput) syncBoxes(emailInput, pushInput);
                              }
                            }}
                          />
                          <span>{m().pushChannel}</span>
                        </label>
                      </Show>
                      <Show
                        when={confirmId() === id}
                        fallback={
                          <button
                            type="button"
                            class="knit-btn knit-btn-ghost knit-btn-xs"
                            disabled={subs.isUpdating}
                            onClick={() => setConfirmId(id)}
                          >
                            {m().unsubscribe}
                          </button>
                        }
                      >
                        <span class="knit-sub-confirm">
                          <span>{m().unsubscribeConfirm}</span>
                          <button
                            type="button"
                            class="knit-btn knit-btn-danger knit-btn-xs"
                            disabled={subs.isUpdating}
                            onClick={async () => {
                              await subs.deleteSubscription(id);
                              setConfirmId(null);
                            }}
                          >
                            {m().unsubscribe}
                          </button>
                          <button
                            type="button"
                            class="knit-btn knit-btn-ghost knit-btn-xs"
                            aria-label={messages.common.cancel}
                            disabled={subs.isUpdating}
                            onClick={() => setConfirmId(null)}
                          >
                            ×
                          </button>
                        </span>
                      </Show>
                    </div>
                  </li>
                );
              }}
            </For>
          </ul>
        </Show>
      </div>
    </Show>
  );
}
