import { cn } from "@webbel/knit-ui-shared";
import { splitProps } from "solid-js";
import { SubscriptionButton as BaseSubscriptionButton } from "../primitives/SubscriptionButton";
import type { SubscriptionButtonProps } from "../primitives/SubscriptionButton";
import { SubscriptionList as BaseSubscriptionList } from "../primitives/SubscriptionList";
import type { SubscriptionListProps } from "../primitives/SubscriptionList";
import { KnitDefaultStyles } from "./KnitDefaultStyles";

/**
 * Layer 2 default UI: standalone subscription button with KnitDefaultStyles and knit-root applied.
 */
export function KnitSubscriptionButton(props: SubscriptionButtonProps) {
  const [local, rest] = splitProps(props, ["class", "className"]);
  return (
    <div class={cn("knit-root knit-sub-root", local.class, local.className)}>
      <KnitDefaultStyles />
      <BaseSubscriptionButton {...rest} />
    </div>
  );
}

/**
 * Layer 2 default UI: standalone subscription list with KnitDefaultStyles and knit-root applied.
 */
export function KnitSubscriptionList(props: SubscriptionListProps) {
  const [local, rest] = splitProps(props, ["class", "className"]);
  return (
    <div class={cn("knit-root", local.class, local.className)}>
      <KnitDefaultStyles />
      <BaseSubscriptionList {...rest} />
    </div>
  );
}
