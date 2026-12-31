"use client";

import { cn } from "@webbel/knit-ui-shared";
import {
  SubscriptionButton as BaseSubscriptionButton,
  type SubscriptionButtonProps,
} from "../primitives/SubscriptionButton";
import {
  SubscriptionList as BaseSubscriptionList,
  type SubscriptionListProps,
} from "../primitives/SubscriptionList";
import { KnitDefaultStyles } from "./KnitDefaultStyles";

/**
 * Layer 2 default UI: standalone subscription button with KnitDefaultStyles and knit-root applied.
 */
export function KnitSubscriptionButton({ className, ...props }: SubscriptionButtonProps) {
  return (
    // A block element (styled inline): the button renders a <div> and a <dialog>
    <div className={cn("knit-root knit-sub-root", className)}>
      <KnitDefaultStyles />
      <BaseSubscriptionButton {...props} />
    </div>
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
