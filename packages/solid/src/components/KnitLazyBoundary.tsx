import { ErrorBoundary, type JSX, Show, Suspense, onCleanup, onMount } from "solid-js";
import { useKnitMessages } from "../context/KnitProvider";
import { KnitDefaultStyles } from "./KnitDefaultStyles";

export interface KnitLazyBoundaryProps {
  /**
   * `modal` is for lazy UI that opens over the page: it shows nothing while loading and renders the
   * failure as a dialog. `inline` (default) shows the loading text while loading.
   */
  variant?: "inline" | "modal";
  /** Closes the lazy UI, so the reader can get back to what was there before */
  onClose: () => void;
  children?: JSX.Element;
}

/**
 * Keeps a failure of lazily loaded UI (a chunk that is gone after a deploy, a dropped connection)
 * from reaching the host app, and shows the loading state of the chunk. It also catches render
 * errors of that UI, so wrap only the lazy part.
 * There is no retry button: reloading the page is the recovery (a failed dynamic import is also
 * cached by the browser's module map, so re-importing the same URL would fail again).
 * Keep this statically imported (it has to be there when a chunk is not).
 */
export function KnitLazyBoundary(props: KnitLazyBoundaryProps) {
  const m = useKnitMessages();
  return (
    <ErrorBoundary
      fallback={() => <LoadFailed variant={props.variant} onClose={() => props.onClose()} />}
    >
      <Suspense
        fallback={
          props.variant === "modal" ? null : (
            <p class="knit-root knit-muted" aria-busy="true">
              {m.common.loading}
            </p>
          )
        }
      >
        {props.children}
      </Suspense>
    </ErrorBoundary>
  );
}

function LoadFailed(props: Pick<KnitLazyBoundaryProps, "variant" | "onClose">) {
  const m = useKnitMessages();
  const isModal = () => props.variant === "modal";

  onMount(() => {
    if (!isModal()) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") props.onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    onCleanup(() => window.removeEventListener("keydown", onKeyDown));
  });

  const content = (
    <>
      <p class="knit-error" role="alert">
        {m.common.loadFailed}
      </p>
      <button
        type="button"
        class="knit-btn knit-btn-primary knit-btn-sm"
        onClick={() => window.location.reload()}
      >
        {m.common.reload}
      </button>{" "}
      <button
        type="button"
        class="knit-btn knit-btn-secondary knit-btn-sm"
        onClick={() => props.onClose()}
      >
        {m.common.close}
      </button>
    </>
  );

  return (
    <>
      <KnitDefaultStyles />
      <Show when={isModal()} fallback={<div class="knit-root">{content}</div>}>
        <dialog open class="knit-modal-backdrop" aria-label={m.common.loadFailed}>
          <button
            type="button"
            class="knit-modal-dismiss"
            onClick={() => props.onClose()}
            aria-label={m.common.close}
            tabIndex={-1}
          />
          <div class="knit-modal-panel">{content}</div>
        </dialog>
      </Show>
    </>
  );
}
