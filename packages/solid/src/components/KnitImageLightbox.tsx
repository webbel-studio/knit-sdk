import { Show, onCleanup, onMount } from "solid-js";
import { useKnitMessages } from "../context/KnitProvider";
import { KnitDefaultStyles } from "./KnitDefaultStyles";

export interface KnitImageLightboxProps {
  src: string;
  alt?: string;
  onClose: () => void;
}

export function KnitImageLightbox(props: KnitImageLightboxProps) {
  const m = useKnitMessages();
  onMount(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") props.onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    onCleanup(() => window.removeEventListener("keydown", onKeyDown));
  });

  return (
    <>
      <KnitDefaultStyles />
      <dialog open class="knit-lightbox-backdrop" aria-label={m.lightbox.dialogAriaLabel}>
        <button
          type="button"
          class="knit-lightbox-dismiss"
          onClick={() => props.onClose()}
          aria-label={m.lightbox.closeBackdropAriaLabel}
        />
        <div class="knit-lightbox-content">
          <button
            type="button"
            class="knit-lightbox-close"
            onClick={() => props.onClose()}
            aria-label={m.common.close}
          >
            ✕
          </button>
          <img src={props.src} alt={props.alt ?? ""} class="knit-lightbox-img" />
          <Show when={props.alt}>
            <p class="knit-lightbox-caption">{props.alt}</p>
          </Show>
        </div>
      </dialog>
    </>
  );
}
