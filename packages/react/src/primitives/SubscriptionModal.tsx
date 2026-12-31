"use client";

import { type ReactNode, useEffect, useId, useRef } from "react";
import { useKnitMessages } from "../context/KnitProvider";

/**
 * Frame of the subscription dialog. It is statically imported so that a click on the bell answers
 * at once; the content is loaded lazily inside it.
 *
 * Opened with `showModal()`: the browser keeps the focus inside, makes the page behind inert and
 * draws it in the top layer, so a host ancestor with `transform` or `overflow` cannot clip it.
 * Closing is always possible, also while a request is in flight.
 */
export function SubscriptionModal({
  onClose,
  children,
}: {
  onClose: () => void;
  children: ReactNode;
}) {
  const m = useKnitMessages().subscriptions;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  // A click closes only if it also started on the backdrop (not a text selection dragged out).
  const pressedBackdrop = useRef(false);
  const unmounting = useRef(false);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    panelRef.current?.focus();
    return () => {
      unmounting.current = true;
      dialog.close();
      unmounting.current = false;
    };
  }, []);

  // The control that was used may be gone after the update (register, try again, a push row).
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog?.open && !dialog.contains(document.activeElement)) panelRef.current?.focus();
  });

  return (
    <dialog
      ref={dialogRef}
      className="knit-modal-backdrop knit-sub-modal"
      // Without a stylesheet the browser pads a dialog, and a click on that padding would count as
      // one on the backdrop. The styled dialog keeps its distance with a margin on the panel.
      style={{ padding: 0 }}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      // The browser may close it without a cancelable event (Escape pressed twice). The checks skip
      // the event of the close() in the effect cleanup: the effect runs twice in Strict Mode.
      onClose={() => {
        if (!unmounting.current && !dialogRef.current?.open) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        onClose();
      }}
      onPointerDown={(e) => {
        pressedBackdrop.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && pressedBackdrop.current) onClose();
      }}
    >
      {/* flow-root: without a stylesheet the margins of the content would otherwise leave
          a strip of bare dialog around the panel, which counts as the backdrop */}
      <div
        ref={panelRef}
        tabIndex={-1}
        className="knit-modal-panel knit-sub-dialog"
        style={{ display: "flow-root" }}
      >
        <header className="knit-modal-header">
          <h3 id={titleId} className="knit-modal-title">
            {m.dialogTitle}
          </h3>
          <button
            type="button"
            className="knit-btn knit-btn-ghost knit-btn-xs knit-sub-close"
            aria-label={m.closeBackdropAriaLabel}
            onClick={onClose}
          >
            ✕
          </button>
        </header>
        <div className="knit-modal-body knit-sub-dialog-body">{children}</div>
      </div>
    </dialog>
  );
}
