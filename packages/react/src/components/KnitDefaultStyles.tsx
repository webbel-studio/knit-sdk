"use client";

import { KNIT_DEFAULT_STYLES } from "@webbel/knit-ui-shared";
import { useEffect } from "react";
import { useOptionalKnitStyleConfig } from "../context/KnitProvider";

/**
 * Component that injects styles automatically for the tier-2 standard UI.
 * - Normally: React 19 Stylesheet Hoisting (`href` + `precedence`) emits it once in <head> during SSR, deduplicated.
 * - With `styleNonce`: React 19 precedence styles ask for a nonce on the render option side and drop the attribute, so
 *   SSR emits it once per Provider via a ref, and the client checks document.head and injects it once without duplicates.
 */
export function KnitDefaultStyles() {
  const { injectStyles, styleNonce, ssrNonceInjectedRef } = useOptionalKnitStyleConfig();

  useEffect(() => {
    if (!injectStyles || !styleNonce || typeof document === "undefined") return;
    if (document.querySelector("style[data-knit-styles]")) return;
    const style = document.createElement("style");
    style.setAttribute("data-knit-styles", "");
    style.setAttribute("nonce", styleNonce);
    style.textContent = KNIT_DEFAULT_STYLES;
    // First in <head>, so on equal specificity the site's own stylesheets win
    document.head.prepend(style);
  }, [injectStyles, styleNonce]);

  if (!injectStyles) return null;

  if (styleNonce) {
    if (typeof window === "undefined") {
      if (ssrNonceInjectedRef) {
        if (ssrNonceInjectedRef.current) return null;
        ssrNonceInjectedRef.current = true;
      }
      return (
        <style data-knit-styles="" nonce={styleNonce}>
          {KNIT_DEFAULT_STYLES}
        </style>
      );
    }
    return null;
  }

  return (
    <style href="knit-default-styles" precedence="knit-default" data-knit-styles="">
      {KNIT_DEFAULT_STYLES}
    </style>
  );
}
