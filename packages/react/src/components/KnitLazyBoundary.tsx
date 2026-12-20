"use client";

import { Component, type ReactNode, useEffect } from "react";
import { useKnitMessages } from "../context/KnitProvider";
import { KnitDefaultStyles } from "./KnitDefaultStyles";

export interface KnitLazyBoundaryProps {
  /** `modal` shows the fallback as a dialog, for lazy UI that opens over the page */
  variant?: "inline" | "modal";
  /** Closes the lazy UI, so the reader can get back to what was there before */
  onClose: () => void;
  children: ReactNode;
}

/**
 * Keeps a failure of lazily loaded UI (a chunk that is gone after a deploy, a dropped connection)
 * from reaching the host app. It also catches render errors of that UI, so wrap only the lazy part.
 * There is no retry: `React.lazy` keeps a rejected import, so only reloading the page recovers.
 * Keep this statically imported (it has to be there when a chunk is not).
 */
export class KnitLazyBoundary extends Component<KnitLazyBoundaryProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return <LoadFailed variant={this.props.variant} onClose={this.props.onClose} />;
  }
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
