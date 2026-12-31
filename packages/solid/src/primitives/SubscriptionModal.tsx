import { type JSX, createUniqueId, onCleanup, onMount } from "solid-js";
import { useKnitMessages } from "../context/KnitProvider";

/**
 * Frame of the subscription dialog. It is statically imported so that a click on the bell answers
 * at once; the content is loaded lazily inside it.
 *
 * Opened with `showModal()`: the browser keeps the focus inside, makes the page behind inert and
 * draws it in the top layer, so a host ancestor with `transform` or `overflow` cannot clip it.
 * Closing is always possible, also while a request is in flight.
 */
export function SubscriptionModal(props: { onClose: () => void; children?: JSX.Element }) {
  const messages = useKnitMessages();
  const m = () => messages.subscriptions;
  let dialogEl: HTMLDialogElement | undefined;
  let panelEl: HTMLDivElement | undefined;
  // A click closes only if it also started on the backdrop (not a text selection dragged out).
  let pressedBackdrop = false;
  let unmounting = false;
  const titleId = createUniqueId();

  onMount(() => {
    const dialog = dialogEl;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    panelEl?.focus();
    // The control that was used may be gone after an update (register, try again, a push row).
    const observer = new MutationObserver(() => {
      if (dialog.open && !dialog.contains(document.activeElement)) {
        panelEl?.focus();
      }
    });
    observer.observe(dialog, { childList: true, subtree: true });
    onCleanup(() => {
      observer.disconnect();
      unmounting = true;
      if (dialog.open) dialog.close();
      unmounting = false;
    });
  });

  return (
    <dialog
      ref={(el) => {
        dialogEl = el;
      }}
      class="knit-modal-backdrop knit-sub-modal"
      // Without a stylesheet the browser pads a dialog, and a click on that padding would count as
      // one on the backdrop. The styled dialog keeps its distance with a margin on the panel.
      style={{ padding: "0" }}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        props.onClose();
      }}
      // The browser may close it without a cancelable event (Escape pressed twice).
      onClose={() => {
        if (!unmounting && !dialogEl?.open) props.onClose();
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        props.onClose();
      }}
      onPointerDown={(e) => {
        pressedBackdrop = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && pressedBackdrop) props.onClose();
      }}
    >
      {/* flow-root: without a stylesheet the margins of the content would otherwise leave
          a strip of bare dialog around the panel, which counts as the backdrop */}
      <div
        ref={(el) => {
          panelEl = el;
        }}
        tabIndex={-1}
        class="knit-modal-panel knit-sub-dialog"
        style={{ display: "flow-root" }}
      >
        <header class="knit-modal-header">
          <h3 id={titleId} class="knit-modal-title">
            {m().dialogTitle}
          </h3>
          <button
            type="button"
            class="knit-btn knit-btn-ghost knit-btn-xs knit-sub-close"
            aria-label={m().closeBackdropAriaLabel}
            onClick={() => props.onClose()}
          >
            ✕
          </button>
        </header>
        <div class="knit-modal-body knit-sub-dialog-body">{props.children}</div>
      </div>
    </dialog>
  );
}
