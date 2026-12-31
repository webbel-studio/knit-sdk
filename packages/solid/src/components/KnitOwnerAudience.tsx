import { formatDate } from "@webbel/knit-ui-shared";
import { For, Match, Show, Switch, createSignal, createUniqueId } from "solid-js";
import { useKnitLocale, useKnitMessages } from "../context/KnitProvider";
import { useKnitAudience } from "../hooks/useKnitAudience";
import { useKnitPlanFeatures } from "../hooks/useKnitPlanFeatures";
import { KnitDefaultStyles } from "./KnitDefaultStyles";
import { KnitUpgradeNotice } from "./KnitUpgradeNotice";

/**
 * Contents of the owner panel's "Members" tab: the member list, plus adding and removing from readers who have signed in to the site.
 * Can also be placed in your own modal or page (the parts are in `useKnitAudience`)
 */
export function KnitOwnerAudience(props: { onToast?: (message: string) => void }) {
  const m = useKnitMessages();
  const locale = useKnitLocale();
  const audience = useKnitAudience();
  const plan = useKnitPlanFeatures();
  const [expiresOn, setExpiresOn] = createSignal("");
  const [expiresError, setExpiresError] = createSignal(false);
  const searchId = createUniqueId();
  const expiresId = createUniqueId();
  // Minimum of the date input (today's local date)
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 10);

  const handleAdd = async (userId: string) => {
    // The date input sets the expiry to the end of that day (local time)
    const parsed = expiresOn() ? new Date(`${expiresOn()}T23:59:59`) : null;
    // Do not send an invalid or past date (the API accepts only future times)
    if (parsed && (Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now())) {
      setExpiresError(true);
      return;
    }
    setExpiresError(false);
    const expiresAt = parsed ? parsed.toISOString() : null;
    if (await audience.addMember(userId, expiresAt)) {
      props.onToast?.(m.ownerPanel.toastMemberAdded);
      // When adding the next person with no expiry, do not keep the previous expiry
      setExpiresOn("");
    }
  };

  return (
    <div class="knit-owner-settings">
      <KnitDefaultStyles />
      <Show
        when={plan.nonPublicSpaces}
        fallback={
          <KnitUpgradeNotice title={m.upgrade.membersTitle}>
            {m.upgrade.membersBody}
          </KnitUpgradeNotice>
        }
      >
        <p class="knit-muted">{m.ownerPanel.membersHint}</p>
      </Show>
      <Show when={audience.error}>
        <p class="knit-error">{audience.error}</p>
      </Show>

      <section class="knit-owner-section">
        <h4 class="knit-owner-section-title">{m.ownerPanel.membersListHeading}</h4>
        <Switch>
          <Match when={audience.members === null}>
            <p class="knit-muted">{m.ownerPanel.membersLoading}</p>
          </Match>
          <Match when={audience.members?.length === 0}>
            <p class="knit-muted">{m.ownerPanel.membersEmpty}</p>
          </Match>
          <Match when={audience.members}>
            {(members) => (
              <ul class="knit-owner-list" data-testid="knit-audience-members">
                <For each={members()}>
                  {(member) => (
                    <li class="knit-owner-row">
                      <div>
                        <strong>{member.isDeleted ? m.comments.deletedUser : member.name}</strong>
                        <Show when={member.handle}>
                          <span class="knit-muted"> @{member.handle}</span>
                        </Show>
                        <p class="knit-muted">
                          {member.expired
                            ? m.ownerPanel.membersExpired
                            : member.expiresAt
                              ? m.ownerPanel.membersExpiresOn(
                                  formatDate(member.expiresAt, locale()),
                                )
                              : m.ownerPanel.membersNoExpiry}
                        </p>
                      </div>
                      <button
                        type="button"
                        class="knit-btn knit-btn-secondary knit-btn-sm"
                        disabled={audience.busyUserId !== null}
                        onClick={async () => {
                          if (await audience.removeMember(member.userId)) {
                            props.onToast?.(m.ownerPanel.toastMemberRemoved);
                          }
                        }}
                      >
                        {m.ownerPanel.membersRemove}
                      </button>
                    </li>
                  )}
                </For>
              </ul>
            )}
          </Match>
        </Switch>
      </section>

      <Show when={plan.nonPublicSpaces}>
        <section class="knit-owner-section">
          <h4 class="knit-owner-section-title">{m.ownerPanel.membersAddHeading}</h4>
          <label class="knit-field-label" for={searchId}>
            {m.ownerPanel.membersSearchLabel}
          </label>
          <input
            id={searchId}
            class="knit-input"
            value={audience.query}
            placeholder={m.ownerPanel.membersSearchPlaceholder}
            maxLength={64}
            onInput={(e) => audience.setQuery(e.currentTarget.value)}
          />
          <label class="knit-field-label" for={expiresId}>
            {m.ownerPanel.membersExpiresLabel}
          </label>
          <input
            id={expiresId}
            type="date"
            min={today}
            class="knit-input"
            value={expiresOn()}
            onInput={(e) => {
              setExpiresOn(e.currentTarget.value);
              setExpiresError(false);
            }}
          />
          <Show when={expiresError()}>
            <p role="alert" class="knit-error">
              {m.ownerPanel.membersExpiresInvalid}
            </p>
          </Show>
          <Show
            when={audience.candidates.length > 0}
            fallback={<p class="knit-muted">{m.ownerPanel.membersCandidatesEmpty}</p>}
          >
            <ul class="knit-owner-list" data-testid="knit-audience-candidates">
              <For each={audience.candidates}>
                {(candidate) => (
                  <li class="knit-owner-row">
                    <div>
                      <strong>{candidate.name}</strong>
                      <Show when={candidate.handle}>
                        <span class="knit-muted"> @{candidate.handle}</span>
                      </Show>
                    </div>
                    <button
                      type="button"
                      class="knit-btn knit-btn-primary knit-btn-sm"
                      disabled={audience.busyUserId !== null}
                      onClick={() => void handleAdd(candidate.userId)}
                    >
                      {m.ownerPanel.membersAdd}
                    </button>
                  </li>
                )}
              </For>
            </ul>
          </Show>
        </section>
      </Show>
    </div>
  );
}
