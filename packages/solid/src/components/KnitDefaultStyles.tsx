import { KNIT_DEFAULT_STYLES } from "@webbel/knit-ui-shared";
import { onMount } from "solid-js";
import { isServer, useAssets } from "solid-js/web";
import { useOptionalKnitStyleConfig } from "../context/KnitProvider";

/**
 * Injects the default stylesheet for the tier-2 standard UI as `<style data-knit-styles>`.
 * - Server: emitted once per Provider into the document head through `useAssets` (SolidStart's
 *   `<Assets />` / `renderToString` assets), with the nonce when `styleNonce` is set.
 * - Client: prepended to `document.head` on mount, unless a `style[data-knit-styles]` already exists
 *   (the server-rendered one, another Provider, or `@webbel/knit-solid/styles.css` imported by hand),
 *   so the site's own stylesheets win on equal specificity.
 * Renders nothing in the component tree, so hydration is unaffected.
 */
export function KnitDefaultStyles() {
  const config = useOptionalKnitStyleConfig();

  if (isServer && config.injectStyles()) {
    const once = config.ssrInjected;
    if (!once || !once.value) {
      if (once) once.value = true;
      const nonce = config.styleNonce();
      useAssets(() => (
        <style data-knit-styles="" nonce={nonce}>
          {KNIT_DEFAULT_STYLES}
        </style>
      ));
    }
  }

  onMount(() => {
    if (!config.injectStyles()) return;
    if (document.querySelector("style[data-knit-styles]")) return;
    const style = document.createElement("style");
    style.setAttribute("data-knit-styles", "");
    const nonce = config.styleNonce();
    if (nonce) style.setAttribute("nonce", nonce);
    style.textContent = KNIT_DEFAULT_STYLES;
    document.head.prepend(style);
  });

  return null;
}
