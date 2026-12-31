"use client";

import { useEffect } from "react";
import { KNIT_EDITOR_DEFAULT_STYLES } from "../styles/editorCssText";

export interface KnitEditorDefaultStylesProps {
  injectStyles?: boolean;
  styleNonce?: string;
}

export function KnitEditorDefaultStyles({
  injectStyles = true,
  styleNonce,
}: KnitEditorDefaultStylesProps) {
  useEffect(() => {
    if (!injectStyles || !styleNonce || typeof document === "undefined") return;
    if (document.querySelector("style[data-knit-editor-styles]")) return;
    const style = document.createElement("style");
    style.setAttribute("data-knit-editor-styles", "");
    style.setAttribute("nonce", styleNonce);
    style.textContent = KNIT_EDITOR_DEFAULT_STYLES;
    // First in <head>, so on equal specificity the site's own stylesheets win
    document.head.prepend(style);
  }, [injectStyles, styleNonce]);

  if (!injectStyles) return null;

  if (styleNonce) {
    if (typeof window === "undefined") {
      return (
        <style data-knit-editor-styles="" nonce={styleNonce}>
          {KNIT_EDITOR_DEFAULT_STYLES}
        </style>
      );
    }
    return null;
  }

  return (
    <style href="knit-editor-default-styles" precedence="knit-editor" data-knit-editor-styles="">
      {KNIT_EDITOR_DEFAULT_STYLES}
    </style>
  );
}
