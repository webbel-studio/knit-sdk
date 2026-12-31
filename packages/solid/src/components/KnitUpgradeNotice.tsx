import { cn } from "@webbel/knit-ui-shared";
import { type JSX, Show } from "solid-js";
import { useKnitMessages, useKnitSession, useKnitSite } from "../context/KnitProvider";
import { KnitDefaultStyles } from "./KnitDefaultStyles";

export interface KnitUpgradeNoticeProps {
  /** Heading (optional) */
  title?: string;
  /** What is unavailable, and what upgrading unlocks */
  children?: JSX.Element;
  class?: string;
  /** Also accepted for copy-paste parity with React; merged into `class` */
  className?: string;
}

/**
 * Lock and upgrade notice for a site whose plan lacks a feature.
 * The owner gets a link to `site.upgradeUrl` (the plan page in the Console; no link when it is missing).
 * Editors are asked to contact the owner, because only the owner can change the plan.
 */
export function KnitUpgradeNotice(props: KnitUpgradeNoticeProps) {
  const m = useKnitMessages();
  const session = useKnitSession();
  const site = useKnitSite();

  return (
    <div class={cn("knit-upgrade", props.class, props.className)} data-testid="knit-upgrade-notice">
      <KnitDefaultStyles />
      <svg
        class="knit-upgrade-icon"
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <rect x="4" y="11" width="16" height="10" rx="2" />
        <path d="M8 11V7a4 4 0 0 1 8 0v4" />
      </svg>
      <div class="knit-upgrade-body">
        <Show when={props.title}>
          <strong>{props.title}</strong>
        </Show>
        <p class="knit-muted">{props.children}</p>
        <Show when={session.isOwner} fallback={<p class="knit-muted">{m.upgrade.askOwner}</p>}>
          <Show when={site()?.upgradeUrl}>
            {(upgradeUrl) => (
              <a
                class="knit-btn knit-btn-primary knit-btn-sm"
                href={upgradeUrl()}
                target="_blank"
                rel="noopener noreferrer"
              >
                {m.upgrade.button}
              </a>
            )}
          </Show>
        </Show>
      </div>
    </div>
  );
}
