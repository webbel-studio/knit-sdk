"use client";

import { type ReactNode, useEffect } from "react";
import { useKnitMessages } from "../context/KnitProvider";
import { LazyErrorBoundary } from "../utils/LazyErrorBoundary";
import { KnitDefaultStyles } from "./KnitDefaultStyles";

export interface KnitLazyBoundaryProps {
  /** `modal` shows the fallback as a dialog, for lazy UI that opens over the page */
  variant?: "inline" | "modal";
  /** Closes the lazy UI, so the reader can get back to what was there before */
  onClose: () => void;
  children: ReactNode;
}

/** `LazyErrorBoundary` with the default UI's "couldn't be loaded" message */
export function KnitLazyBoundary({ variant, onClose, children }: KnitLazyBoundaryProps) {
  return (
    <LazyErrorBoundary fallback={<LoadFailed variant={variant} onClose={onClose} />}>
      {children}
    </LazyErrorBoundary>
  );
}

function LoadFailed({ variant, onClose }: Pick<KnitLazyBoundaryProps, "variant" | "onClose">) {
  const m = useKnitMessages().common;
  const isModal = variant === "modal";

  useEffect(() => {
    if (!isModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isModal, onClose]);

  const content = (
    <>
      <p className="knit-error" role="alert">
        {m.loadFailed}
      </p>
      <button
        type="button"
        className="knit-btn knit-btn-primary knit-btn-sm"
        onClick={() => window.location.reload()}
      >
        {m.reload}
      </button>{" "}
      <button type="button" className="knit-btn knit-btn-secondary knit-btn-sm" onClick={onClose}>
        {m.close}
      </button>
    </>
  );

  return (
    <>
      <KnitDefaultStyles />
      {isModal ? (
        <dialog open className="knit-modal-backdrop" aria-label={m.loadFailed}>
          <button
            type="button"
            className="knit-modal-dismiss"
            onClick={onClose}
            aria-label={m.close}
            tabIndex={-1}
          />
          <div className="knit-modal-panel">{content}</div>
        </dialog>
      ) : (
        <div>{content}</div>
      )}
    </>
  );
}
