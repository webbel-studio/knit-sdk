"use client";

import { useKnitMessages, useKnitSession } from "../context/KnitProvider";
import { KnitUpgradeNotice } from "./KnitUpgradeNotice";

/**
 * Shown where writing to a space is paused by the plan (a non-public space on a site that moved down to Free).
 * Only site admins get the plan explanation and the upgrade link. Readers and other writers can't change the plan,
 * so they only see that writing is paused.
 */
export function KnitSpaceWritePaused({ className }: { className?: string }) {
  const m = useKnitMessages().upgrade;
  const { canManageSite } = useKnitSession();

  if (canManageSite) {
    return (
      <KnitUpgradeNotice title={m.spaceWriteTitle} className={className}>
        {m.spaceWriteBody}
      </KnitUpgradeNotice>
    );
  }
  return (
    <output className={className ? `knit-muted ${className}` : "knit-muted"}>
      {m.spacePausedNotice}
    </output>
  );
}
