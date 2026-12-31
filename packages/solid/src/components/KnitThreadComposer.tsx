import type { KnitActivePost, KnitAttachment } from "@webbel/knit-core";
import type { KnitEditorVariant } from "@webbel/knit-editor/core";
import { type JSX, Show, createSignal } from "solid-js";
import { useKnitMessages } from "../context/KnitProvider";
import { Composer, useComposerContext } from "../primitives/Composer";
import { ComposerEditorEager } from "../primitives/ComposerEditorEager";
import { resolveButtonLabel } from "../utils/labels";
import { KnitDefaultStyles } from "./KnitDefaultStyles";
import { KnitImageLightbox } from "./KnitImageLightbox";

export interface KnitThreadComposerProps {
  postId: string;
  parentId?: string | null;
  /** Existing reply being edited (edit mode) */
  initialPost?: KnitActivePost | null;
  initialBody?: string;
  initialAttachments?: KnitAttachment[];
  placeholder?: string;
  /** Text of the submit button. Defaults to `messages.comments.submit` */
  submitLabel?: JSX.Element;
  /** Text of the submit button for a signed-out reader. Defaults to `messages.comments.loginToComment` */
  loginToComment?: JSX.Element;
  isEditMode?: boolean;
  onSubmit: (payload: { body: string; attachments: KnitAttachment[] }) => Promise<void>;
  onCancel?: () => void;
  /** Toolbar tools of the comment and reply editors (default: "compact"). See `resolveEditorTools` */
  editorVariant?: KnitEditorVariant;
}

function ThreadComposerUnauthHint() {
  const composer = useComposerContext();
  const m = useKnitMessages();
  return (
    <Show when={!composer.isAuthenticated}>
      <span class="knit-muted">{m.comments.loginPreservesDraft}</span>
    </Show>
  );
}

export function KnitThreadComposer(props: KnitThreadComposerProps) {
  const m = useKnitMessages();
  const [lightboxImage, setLightboxImage] = createSignal<{ src: string; alt?: string } | null>(
    null,
  );

  const handlePreviewImageClick = (src: string, alt?: string) => {
    setLightboxImage({ src, alt });
  };

  return (
    <>
      <KnitDefaultStyles />
      <Composer.Root
        parentId={props.parentId ?? props.postId}
        initialPost={props.isEditMode ? (props.initialPost ?? null) : null}
        initialBody={props.initialBody}
        initialAttachments={props.initialAttachments}
        persistDraft={!props.isEditMode}
        draftScope={{ postId: props.postId, parentId: props.parentId ?? null }}
        onSubmit={async (payload) => {
          await props.onSubmit({ body: payload.body, attachments: payload.attachments });
          return undefined;
        }}
        onCancel={props.onCancel}
        class="knit-comment-composer"
      >
        <Composer.BlockedFallback>
          <p class="knit-muted">{m.comments.blockedNotice}</p>
        </Composer.BlockedFallback>

        <Composer.Content>
          <Composer.RestoredNotice>
            <p class="knit-draft-restored-hint">{m.comments.restoredDraftNotice}</p>
          </Composer.RestoredNotice>

          <ComposerEditorEager
            variant={props.editorVariant ?? "compact"}
            minHeight={props.parentId ? 92 : 120}
            maxHeight={320}
            autoResize
            placeholder={props.placeholder ?? m.comments.placeholder}
            onImageClick={handlePreviewImageClick}
          />

          <Composer.Error class="knit-error" />

          <div class="knit-comment-composer-footer">
            <div class="knit-comment-composer-tools">
              <ThreadComposerUnauthHint />
            </div>

            <div class="knit-comment-composer-actions">
              <Composer.Cancel class="knit-btn knit-btn-ghost knit-btn-sm">
                {m.common.cancel}
              </Composer.Cancel>
              <Composer.Submit class="knit-btn knit-btn-primary knit-btn-sm">
                {(state) =>
                  state.isAuthenticated
                    ? state.isSubmitting
                      ? m.common.submitting
                      : resolveButtonLabel(props.submitLabel, m.comments.submit)
                    : state.isAuthenticating
                      ? m.common.authenticating
                      : resolveButtonLabel(props.loginToComment, m.comments.loginToComment)
                }
              </Composer.Submit>
            </div>
          </div>
        </Composer.Content>
      </Composer.Root>

      <Show when={lightboxImage()}>
        {(image) => (
          <KnitImageLightbox
            src={image().src}
            alt={image().alt}
            onClose={() => setLightboxImage(null)}
          />
        )}
      </Show>
    </>
  );
}
