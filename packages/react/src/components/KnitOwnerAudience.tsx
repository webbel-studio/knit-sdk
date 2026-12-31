"use client";

import { formatDate } from "@webbel/knit-ui-shared";
import { useId, useState } from "react";
import { useKnitLocale, useKnitMessages } from "../context/KnitProvider";
import { useKnitAudience } from "../hooks/useKnitAudience";
import { useKnitPlanFeatures } from "../hooks/useKnitPlanFeatures";
import { KnitDefaultStyles } from "./KnitDefaultStyles";
import { KnitUpgradeNotice } from "./KnitUpgradeNotice";

/**
 * Contents of the owner panel's "Members" tab: the member list, plus adding and removing from readers who have signed in to the site.
 * Can also be placed in your own modal or page (the parts are in `useKnitAudience`)
 */
export function KnitOwnerAudience({ onToast }: { onToast?: (message: string) => void }) {
  const m = useKnitMessages();
  const locale = useKnitLocale();
  const { members, candidates, query, setQuery, busyUserId, error, addMember, removeMember } =
    useKnitAudience();
  const { nonPublicSpaces } = useKnitPlanFeatures();
  const [expiresOn, setExpiresOn] = useState("");
  const [expiresError, setExpiresError] = useState(false);
  const searchId = useId();
  const expiresId = useId();
  // Minimum of the date input (today's local date)
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 10);

  const handleAdd = async (userId: string) => {
    // The date input sets the expiry to the end of that day (local time)
    const parsed = expiresOn ? new Date(`${expiresOn}T23:59:59`) : null;
    // Do not send an invalid or past date (the API accepts only future times)
    if (parsed && (Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now())) {
      setExpiresError(true);
      return;
    }
    setExpiresError(false);
    const expiresAt = parsed ? parsed.toISOString() : null;
    if (await addMember(userId, expiresAt)) {
      onToast?.(m.ownerPanel.toastMemberAdded);
      // When adding the next person with no expiry, do not keep the previous expiry
      setExpiresOn("");
    }
  };

  return (
    <div className="knit-owner-settings">
      <KnitDefaultStyles />
      {nonPublicSpaces ? (
        <p className="knit-muted">{m.ownerPanel.membersHint}</p>
      ) : (
        <KnitUpgradeNotice title={m.upgrade.membersTitle}>
          {m.upgrade.membersBody}
        </KnitUpgradeNotice>
      )}
      {error ? <p className="knit-error">{error}</p> : null}

      <section className="knit-owner-section">
        <h4 className="knit-owner-section-title">{m.ownerPanel.membersListHeading}</h4>
        {members === null ? (
          <p className="knit-muted">{m.ownerPanel.membersLoading}</p>
        ) : members.length === 0 ? (
          <p className="knit-muted">{m.ownerPanel.membersEmpty}</p>
        ) : (
          <ul className="knit-owner-list" data-testid="knit-audience-members">
            {members.map((member) => (
              <li key={member.userId} className="knit-owner-row">
                <div>
                  <strong>{member.isDeleted ? m.comments.deletedUser : member.name}</strong>
                  {member.handle ? <span className="knit-muted"> @{member.handle}</span> : null}
                  <p className="knit-muted">
                    {member.expired
                      ? m.ownerPanel.membersExpired
                      : member.expiresAt
                        ? m.ownerPanel.membersExpiresOn(formatDate(member.expiresAt, locale))
                        : m.ownerPanel.membersNoExpiry}
                  </p>
                </div>
                <button
                  type="button"
                  className="knit-btn knit-btn-secondary knit-btn-sm"
                  disabled={busyUserId !== null}
                  onClick={async () => {
                    if (await removeMember(member.userId)) {
                      onToast?.(m.ownerPanel.toastMemberRemoved);
                    }
                  }}
                >
                  {m.ownerPanel.membersRemove}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {nonPublicSpaces ? (
        <section className="knit-owner-section">
          <h4 className="knit-owner-section-title">{m.ownerPanel.membersAddHeading}</h4>
          <label className="knit-field-label" htmlFor={searchId}>
            {m.ownerPanel.membersSearchLabel}
          </label>
          <input
            id={searchId}
            className="knit-input"
            value={query}
            placeholder={m.ownerPanel.membersSearchPlaceholder}
            maxLength={64}
            onChange={(e) => setQuery(e.target.value)}
          />
          <label className="knit-field-label" htmlFor={expiresId}>
            {m.ownerPanel.membersExpiresLabel}
          </label>
          <input
            id={expiresId}
            type="date"
            min={today}
            className="knit-input"
            value={expiresOn}
            onChange={(e) => {
              setExpiresOn(e.target.value);
              setExpiresError(false);
            }}
          />
          {expiresError ? (
            <p role="alert" className="knit-error">
              {m.ownerPanel.membersExpiresInvalid}
            </p>
          ) : null}
          {candidates.length === 0 ? (
            <p className="knit-muted">{m.ownerPanel.membersCandidatesEmpty}</p>
          ) : (
            <ul className="knit-owner-list" data-testid="knit-audience-candidates">
              {candidates.map((candidate) => (
                <li key={candidate.userId} className="knit-owner-row">
                  <div>
                    <strong>{candidate.name}</strong>
                    {candidate.handle ? (
                      <span className="knit-muted"> @{candidate.handle}</span>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    className="knit-btn knit-btn-primary knit-btn-sm"
                    disabled={busyUserId !== null}
                    onClick={() => void handleAdd(candidate.userId)}
                  >
                    {m.ownerPanel.membersAdd}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </div>
  );
}
