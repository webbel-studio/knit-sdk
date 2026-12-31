import { KNIT_EDITOR_DEFAULT_STYLES } from "@webbel/knit-editor/core";
import { createEffect } from "solid-js";
import { isServer, useAssets } from "solid-js/web";
import { useOptionalKnitStyleConfig } from "../context/KnitProvider";

export interface KnitEditorDefaultStylesProps {
  injectStyles?: boolean;
  styleNonce?: string;
}

/**
 * Injects the editor stylesheet as `<style data-knit-editor-styles>`.
 * - Server: emitted once per Provider into the document head through `useAssets`
 *   (SolidStart's `<Assets />` / `renderToString` assets), with the nonce when
 *   `styleNonce` is set. Outside a Provider it cannot deduplicate.
 * - Client: prepended to `document.head` once, unless a `style[data-knit-editor-styles]`
 *   already exists (the server-rendered one, another editor, or the CSS imported by hand),
 *   so the site's own stylesheets win on equal specificity.
 * Renders nothing in the component tree, so hydration is unaffected.
 */
export function KnitEditorDefaultStyles(props: KnitEditorDefaultStylesProps) {
  const config = useOptionalKnitStyleConfig();
  if (isServer && (props.injectStyles ?? true)) {
    const once = config.ssrEditorInjected;
    if (!once || !once.value) {
      if (once) once.value = true;
      const nonce = props.styleNonce;
      useAssets(() => (
        <style data-knit-editor-styles="" nonce={nonce}>
          {KNIT_EDITOR_DEFAULT_STYLES}
        </style>
      ));
    }
  }

  createEffect(() => {
    if (!(props.injectStyles ?? true)) return;
    if (document.querySelector("style[data-knit-editor-styles]")) return;
    const style = document.createElement("style");
    style.setAttribute("data-knit-editor-styles", "");
    if (props.styleNonce) style.setAttribute("nonce", props.styleNonce);
    style.textContent = KNIT_EDITOR_DEFAULT_STYLES;
    document.head.prepend(style);
  });

  return null;
}
