"use client";

import { useKnitMessages, useKnitSite } from "../context/KnitProvider";

/**
 * Credit shown by the default UI.
 * Hidden only when the server returns `branding.required === false` (shown while unfetched or unset).
 * Plan checks are the server's job. This component only looks at the resulting flag
 */
export function KnitPoweredBy() {
  const site = useKnitSite();
  const m = useKnitMessages();

  if (site?.branding?.required === false) {
    return null;
  }

  return (
    <div className="knit-powered-by">
      <span>Powered by Knit</span>
      <span className="knit-post-dot">·</span>
      <a href="https://knit.webbel.net" target="_blank" rel="noopener noreferrer">
        {m.common.poweredByCta}
      </a>
    </div>
  );
}
