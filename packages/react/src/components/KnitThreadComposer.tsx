"use client";

import type { KnitAttachment } from "@webbel/knit-core";
import type { KnitEditorVariant } from "@webbel/knit-editor";
import { type ReactNode, useCallback, useState } from "react";
import { useKnitMessages } from "../context/KnitProvider";
import { Composer, useComposerContext } from "../primitives/Composer";
import { resolveButtonLabel } from "../utils/labels";
import { KnitDefaultStyles } from "./KnitDefaultStyles";
import { KnitImageLightbox } from "./KnitImageLightbox";

export interface KnitThreadComposerProps {
  postId: string;
  parentId?: string | null;
  editTargetId?: string | null;
  initialBody?: string;
  initialAttachments?: KnitAttachment[];
  placeholder?: string;
  /** Text of the submit button. Defaults to `messages.comments.submit` */
  submitLabel?: ReactNode;
  /** Text of the submit button for a signed-out reader. Defaults to `messages.comments.loginToComment` */
  loginToComment?: ReactNode;
  isEditMode?: boolean;
  onSubmit: (payload: { body: string; attachments: KnitAttachment[] }) => Promise<void>;
  onCancel?: () => void;
  /** Toolbar tools of the comment and reply editors (default: "compact"). See `resolveEditorTools` */
  editorVariant?: KnitEditorVariant;
}

function ThreadComposerUnauthHint() {
  const { isAuthenticated } = useComposerContext();
  const m = useKnitMessages();
  if (isAuthenticated) return null;
  return <span className="knit-muted">{m.comments.loginPreservesDraft}</span>;
}

export function KnitThreadComposer({
  postId,
  parentId = null,
  editTargetId = null,
  initialBody,
  initialAttachments,
  placeholder,
  submitLabel,
  loginToComment,
  isEditMode = false,
  onSubmit,
  onCancel,
  editorVariant = "compact",
}: KnitThreadComposerProps) {
  const m = useKnitMessages();
  const effectivePlaceholder = placeholder ?? m.comments.placeholder;
  const [lightboxImage, setLightboxImage] = useState<{ src: string; alt?: string } | null>(null);

  const handlePreviewImageClick = useCallback((src: string, alt?: string) => {
    setLightboxImage({ src, alt });
  }, []);

  return (
    <>
      <KnitDefaultStyles />
      <Composer.Root
        parentId={parentId ?? postId}
        editTargetId={isEditMode ? (editTargetId ?? "__edit__") : null}
        initialBody={initialBody}
        initialAttachments={initialAttachments}
        persistDraft={!isEditMode}
        draftScope={{ postId, parentId }}
        onSubmit={async (payload) => {
          await onSubmit({ body: payload.body, attachments: payload.attachments });
          return undefined;
        }}
        onCancel={onCancel}
        className="knit-comment-composer"
      >
        <Composer.BlockedFallback>
          <p className="knit-muted">{m.comments.blockedNotice}</p>
        </Composer.BlockedFallback>

        <Composer.Content>
          <Composer.RestoredNotice>
            <p className="knit-draft-restored-hint">{m.comments.restoredDraftNotice}</p>
          </Composer.RestoredNotice>

          <Composer.Editor
            variant={editorVariant}
            minHeight={parentId ? 92 : 120}
            maxHeight={320}
            autoResize
            placeholder={effectivePlaceholder}
            onImageClick={handlePreviewImageClick}
          />

          <Composer.Error className="knit-error" />

          <div className="knit-comment-composer-footer">
            <div className="knit-comment-composer-tools">
              <ThreadComposerUnauthHint />
            </div>

            <div className="knit-comment-composer-actions">
              <Composer.Cancel className="knit-btn knit-btn-ghost knit-btn-sm">
                {m.common.cancel}
              </Composer.Cancel>
              <Composer.Submit className="knit-btn knit-btn-primary knit-btn-sm">
                {({ isAuthenticated, isSubmitting, isAuthenticating }) =>
                  isAuthenticated
                    ? isSubmitting
                      ? m.common.submitting
                      : resolveButtonLabel(submitLabel, m.comments.submit)
                    : isAuthenticating
                      ? m.common.authenticating
                      : resolveButtonLabel(loginToComment, m.comments.loginToComment)
                }
              </Composer.Submit>
            </div>
          </div>
        </Composer.Content>
      </Composer.Root>

      {lightboxImage ? (
        <KnitImageLightbox
          src={lightboxImage.src}
          alt={lightboxImage.alt}
          onClose={() => setLightboxImage(null)}
        />
      ) : null}
    </>
  );
}
