"use client";

import type { KnitSpace } from "@webbel/knit-core";
import { useKnitSite, useKnitSpaces } from "../context/KnitProvider";

export interface KnitPlanFeatures {
  /**
   * Whether spaces whose readers are not `public` (`members`, `participants`) can be used.
   * When false, the API refuses creating them, changing their settings, writing to them and adding members
   * with 403 `PLAN_LIMIT_SPACES`
   */
  nonPublicSpaces: boolean;
  /** Whether the in-site notification list (the bell) is available */
  inAppNotifications: boolean;
  /** Whether reader subscriptions and Web Push are available */
  subscriptions: boolean;
  /** Whether approval-based reply moderation is available */
  approvalReplyPolicy: boolean;
}

/**
 * Features the site's plan allows. Decided only from the flags the server returns (`site.spaces`, `site.notifications`, `site.subscriptions`).
 * Before the site is loaded, and for older servers (no flag), features count as available (no lock is shown)
 */
export function useKnitPlanFeatures(): KnitPlanFeatures {
  const site = useKnitSite();
  return {
    nonPublicSpaces: site?.spaces?.nonPublic !== false,
    inAppNotifications: site?.notifications?.inApp !== false,
    subscriptions: site?.subscriptions?.enabled !== false,
    approvalReplyPolicy:
      site?.approvalReplyPolicy !== false && site?.notifications?.inApp !== false,
  };
}

/**
 * Whether new writes (posts, replies) to this space are paused by the plan.
 * This applies to the non-public spaces that remain on a site that moved down to a plan without them
 * (existing content is not made public; the API only refuses new writes)
 */
export function isKnitSpacePlanLocked(
  site: { spaces?: { nonPublic: boolean } } | null | undefined,
  space: Pick<KnitSpace, "readableBy"> | null | undefined,
): boolean {
  return site?.spaces?.nonPublic === false && space != null && space.readableBy !== "public";
}

export function useKnitSpacePlanLocked(spaceKey: string): boolean {
  const site = useKnitSite();
  const { getSpace } = useKnitSpaces();
  return isKnitSpacePlanLocked(site, getSpace(spaceKey));
}
