"use client";

import { cn } from "@webbel/knit-ui-shared";
import { useKnitMessages, useKnitSession, useKnitSite } from "../context/KnitProvider";
import { KnitDefaultStyles } from "./KnitDefaultStyles";

export interface KnitUpgradeNoticeProps {
  /** Heading (optional) */
  title?: string;
  /** What is unavailable, and what upgrading unlocks */
  children: React.ReactNode;
  className?: string;
}

/**
 * Lock and upgrade notice for a site whose plan lacks a feature.
 * The owner gets a link to `site.upgradeUrl` (the plan page in the Console; no link when it is missing).
 * Editors are asked to contact the owner, because only the owner can change the plan.
 */
export function KnitUpgradeNotice({ title, children, className }: KnitUpgradeNoticeProps) {
  const m = useKnitMessages().upgrade;
  const { isOwner } = useKnitSession();
  const upgradeUrl = useKnitSite()?.upgradeUrl;

  return (
    <div className={cn("knit-upgrade", className)} data-testid="knit-upgrade-notice">
      <KnitDefaultStyles />
      <svg
        className="knit-upgrade-icon"
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect x="4" y="11" width="16" height="10" rx="2" />
        <path d="M8 11V7a4 4 0 0 1 8 0v4" />
      </svg>
      <div className="knit-upgrade-body">
        {title ? <strong>{title}</strong> : null}
        <p className="knit-muted">{children}</p>
        {isOwner ? (
          upgradeUrl ? (
            <a
              className="knit-btn knit-btn-primary knit-btn-sm"
              href={upgradeUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              {m.button}
            </a>
          ) : null
        ) : (
          <p className="knit-muted">{m.askOwner}</p>
        )}
      </div>
    </div>
  );
}
