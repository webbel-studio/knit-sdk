"use client";

import { useEffect } from "react";
import { useKnitMessages } from "../context/KnitProvider";
import { KnitDefaultStyles } from "./KnitDefaultStyles";

export interface KnitImageLightboxProps {
  src: string;
  alt?: string;
  onClose: () => void;
}

export function KnitImageLightbox({ src, alt, onClose }: KnitImageLightboxProps) {
  const m = useKnitMessages();
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <>
      <KnitDefaultStyles />
      <dialog open className="knit-lightbox-backdrop" aria-label={m.lightbox.dialogAriaLabel}>
        <button
          type="button"
          className="knit-lightbox-dismiss"
          onClick={onClose}
          aria-label={m.lightbox.closeBackdropAriaLabel}
        />
        <div className="knit-lightbox-content">
          <button
            type="button"
            className="knit-lightbox-close"
            onClick={onClose}
            aria-label={m.common.close}
          >
            ✕
          </button>
          <img src={src} alt={alt ?? ""} className="knit-lightbox-img" />
          {alt ? <p className="knit-lightbox-caption">{alt}</p> : null}
        </div>
      </dialog>
    </>
  );
}
