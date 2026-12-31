import { cn } from "@webbel/knit-ui-shared";
import { Show } from "solid-js";
import { useKnitMessages, useKnitSession } from "../context/KnitProvider";
import { KnitUpgradeNotice } from "./KnitUpgradeNotice";

/**
 * Shown where writing to a space is paused by the plan (a non-public space on a site that moved down to Free).
 * Only site admins get the plan explanation and the upgrade link. Readers and other writers can't change the plan,
 * so they only see that writing is paused.
 */
export function KnitSpaceWritePaused(props: { class?: string; className?: string }) {
  const m = useKnitMessages();
  const session = useKnitSession();

  return (
    <Show
      when={session.canManageSite}
      fallback={
        <output class={cn("knit-muted", props.class, props.className)}>
          {m.upgrade.spacePausedNotice}
        </output>
      }
    >
      <KnitUpgradeNotice
        title={m.upgrade.spaceWriteTitle}
        class={props.class}
        className={props.className}
      >
        {m.upgrade.spaceWriteBody}
      </KnitUpgradeNotice>
    </Show>
  );
}
