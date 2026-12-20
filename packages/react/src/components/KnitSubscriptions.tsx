"use client";

import {
  SubscriptionButton as BaseSubscriptionButton,
  type SubscriptionButtonProps,
} from "../primitives/SubscriptionButton";
import {
  SubscriptionList as BaseSubscriptionList,
  type SubscriptionListProps,
} from "../primitives/SubscriptionList";
import { cn } from "../utils/cn";
import { KnitDefaultStyles } from "./KnitDefaultStyles";

/**
 * Layer 2 default UI: standalone subscription button with KnitDefaultStyles and knit-root applied.
 */
export function KnitSubscriptionButton({ className, ...props }: SubscriptionButtonProps) {
  return (
    <span className={cn("knit-root", className)}>
      <KnitDefaultStyles />
      <BaseSubscriptionButton {...props} />
    </span>
  );
}

/**
 * Layer 2 default UI: standalone subscription list with KnitDefaultStyles and knit-root applied.
 */
export function KnitSubscriptionList({ className, ...props }: SubscriptionListProps) {
  return (
    <div className={cn("knit-root", className)}>
      <KnitDefaultStyles />
      <BaseSubscriptionList {...props} />
    </div>
  );
}
