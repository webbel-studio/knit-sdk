import type {
  KnitActivePost,
  KnitAutoTagResolver,
  KnitCollectionSummary,
  KnitSpaceKey,
  KnitTagSummary,
} from "@webbel/knit-core";
import type { KnitEditorVariant } from "@webbel/knit-editor/core";
import { For, type JSX, Show, createSignal, createUniqueId } from "solid-js";
import { useKnitMessages, useKnitSession } from "../context/KnitProvider";
import {
  type KnitComposerDefaultValues,
  type KnitComposerFieldVisibilityOptions,
  normalizeFieldVisibilityOptions,
} from "../hooks/useKnitComposer";
import { Composer, useComposerContext } from "../primitives/Composer";
import { KnitCollectionPicker } from "./KnitCollectionPicker";
import { KnitDefaultStyles } from "./KnitDefaultStyles";
import { KnitImageLightbox } from "./KnitImageLightbox";
import { KnitSpaceWritePaused } from "./KnitSpaceWritePaused";

export type KnitPostEditorProps = {
  /** Key of the space to post to. Required for new posts (the existing post's space when editing) */
  space?: KnitSpaceKey;
  initialPost?: KnitActivePost | null;
  /** Initial collection for a new post */
  defaultCollection?: string;
  /** Toolbar tools of the body editor (default: "full"). See `resolveEditorTools` */
  editorVariant?: KnitEditorVariant;
  /** Initial Markdown body for a new post (ignored when `initialPost` is given) */
  initialBody?: string;
  /** Locks the collection when set, making it read-only */
  lockedCollection?: string;
  /** Locks the parent hierarchy when set, so only sub-levels under it can be built */
  collectionPrefix?: string;
  /** Existing collection candidates (fetched from /v1/collections if omitted) */
  availableCollections?: KnitCollectionSummary[];
  /** Existing tag candidates (fetched from /v1/collections if omitted) */
  availableTags?: KnitTagSummary[];
  /** Custom auto-tag function */
  resolveAutoTags?: KnitAutoTagResolver;
  /** Preset values for a new post (ignored when editing). See `KnitComposerDefaultValues` */
  defaultValues?: KnitComposerDefaultValues;
  /** Whether to show the save-as-draft button (default: true). Site admins only, as before */
  showDraftButton?: boolean;
  onSaved: (post: KnitActivePost) => void;
  onCancel?: () => void;
  /** Placeholder of the title input. Takes precedence over `messages.postEditor.titlePlaceholder` */
  titlePlaceholder?: string;
  /** Placeholder of the body editor. Takes precedence over `messages.postEditor.bodyPlaceholder` */
  bodyPlaceholder?: string;
  /** Placeholder of the tag input. Takes precedence over `messages.postEditor.tagInputPlaceholder` */
  tagInputPlaceholder?: string;
  /**
   * Content drawn between the title/slug fields and the body. Add inputs for the post type's user-defined fields (`Composer.Field`), etc.
   * Rendered inside the `<form>`, so give buttons in it `type="button"`
   */
  children?: JSX.Element;
} & KnitComposerFieldVisibilityOptions;

interface PostEditorInnerProps {
  initialPost?: KnitActivePost | null;
  collectionPrefix?: string;
  editorVariant: KnitEditorVariant;
  showDraftButton: boolean;
  onImageClick: (src: string, alt?: string) => void;
  titlePlaceholder?: string;
  bodyPlaceholder?: string;
  tagInputPlaceholder?: string;
  children?: JSX.Element;
}

function PostEditorInner(props: PostEditorInnerProps) {
  const composer = useComposerContext();
  const commentsToggleId = createUniqueId();
  const m = useKnitMessages();
  // Writers who are not site admins (members, readers) cannot set the slug, collection, tags, reply policy or draft
  // (the API ignores or rejects them), so do not show those fields. This keeps useless inputs hidden even in forms such as a `participants` space's post form
  const session = useKnitSession();
  const canAuthor = () => session.can("content");

  const showTopFields = () =>
    composer.fieldVisibility.title ||
    (canAuthor() && (composer.fieldVisibility.slug || composer.fieldVisibility.collection));

  return (
    <>
      <div class="knit-editor-header">
        <span class="knit-editor-title">
          {props.initialPost ? m.postEditor.editTitle : m.postEditor.newTitle}
        </span>
      </div>
      <Show
        when={!composer.planLocked}
        fallback={
          // The plan has paused writes to this space: a form would only end in 403 PLAN_LIMIT_SPACES
          <KnitSpaceWritePaused />
        }
      >
        <Show when={showTopFields()}>
          <div class="knit-editor-fields">
            <Show when={composer.fieldVisibility.title}>
              <Composer.TitleInput
                class="knit-input"
                placeholder={props.titlePlaceholder ?? m.postEditor.titlePlaceholder}
              />
            </Show>
            <Show when={canAuthor()}>
              <Show when={composer.fieldVisibility.slug}>
                <Composer.SlugInput
                  class="knit-input knit-input-sm"
                  placeholder={m.postEditor.slugPlaceholder}
                />
              </Show>

              <Show when={composer.fieldVisibility.collection}>
                <KnitCollectionPicker
                  value={composer.effectiveCollection}
                  onChange={composer.setCollection}
                  availableCollections={composer.effectiveCollections}
                  lockedPrefix={
                    composer.normalizedLockedCollection ? undefined : props.collectionPrefix
                  }
                  readOnly={Boolean(composer.normalizedLockedCollection)}
                  disabled={composer.isSubmitting}
                />
              </Show>
            </Show>
          </div>
        </Show>

        {props.children}

        <Composer.Editor
          variant={props.editorVariant}
          minHeight={200}
          maxHeight={520}
          autoResize
          placeholder={props.bodyPlaceholder ?? m.postEditor.bodyPlaceholder}
          allowUnauthenticatedUpload
          onImageClick={props.onImageClick}
        />

        <Show when={canAuthor()}>
          <Show when={composer.fieldVisibility.tags}>
            <div class="knit-tag-editor">
              <div class="knit-tag-editor-header">
                <span class="knit-field-label">{m.postEditor.tagsLabel}</span>
                <span class="knit-dropzone-hint">{m.postEditor.tagsHint}</span>
              </div>

              <div class="knit-tag-list">
                <For each={composer.activeAutoTags}>
                  {(tag) => (
                    <span class="knit-tag-badge knit-tag-badge-auto">
                      <span>#{tag}</span>
                      <span class="knit-tag-auto-label">{m.postEditor.autoTagBadge}</span>
                      <button
                        type="button"
                        class="knit-chip-remove"
                        aria-label={m.postEditor.excludeAutoTagAriaLabel(tag)}
                        disabled={composer.isSubmitting}
                        onClick={() => composer.dismissAutoTag(tag)}
                      >
                        ×
                      </button>
                    </span>
                  )}
                </For>

                <For each={composer.manualTags}>
                  {(tag) => (
                    <span class="knit-tag-badge knit-tag-badge-manual">
                      <span>#{tag}</span>
                      <button
                        type="button"
                        class="knit-chip-remove"
                        aria-label={m.postEditor.removeTagAriaLabel(tag)}
                        disabled={composer.isSubmitting}
                        onClick={() => composer.removeManualTag(tag)}
                      >
                        ×
                      </button>
                    </span>
                  )}
                </For>

                <div class="knit-tag-input-wrap">
                  <Composer.TagInput
                    class="knit-tag-input"
                    placeholder={props.tagInputPlaceholder ?? m.postEditor.tagInputPlaceholder}
                  />
                  <Show when={composer.tagInput.trim()}>
                    <button
                      type="button"
                      class="knit-btn knit-btn-xs knit-btn-secondary"
                      disabled={composer.isSubmitting}
                      onClick={() => composer.addManualTag(composer.tagInput)}
                    >
                      {m.common.add}
                    </button>
                  </Show>
                </div>
              </div>

              <Show when={composer.dismissedAutoTags.length > 0}>
                <div class="knit-tag-dismissed">
                  <span class="knit-collection-suggestions-label">
                    {m.postEditor.excludedAutoTagsLabel}
                  </span>
                  <For each={composer.dismissedAutoTags}>
                    {(tag) => (
                      <button
                        type="button"
                        class="knit-suggestion-chip knit-suggestion-chip-muted"
                        onClick={() => composer.restoreAutoTag(tag)}
                      >
                        {m.postEditor.restoreAutoTag(tag)}
                      </button>
                    )}
                  </For>
                </div>
              </Show>

              <Show when={composer.suggestedTags.length > 0}>
                <div class="knit-collection-suggestions">
                  <span class="knit-collection-suggestions-label">
                    {m.postEditor.existingTagsLabel}
                  </span>
                  <For each={composer.suggestedTags.slice(0, 8)}>
                    {(item) => (
                      <button
                        type="button"
                        class="knit-suggestion-chip"
                        onClick={() => composer.addManualTag(item.tag)}
                      >
                        + #{item.tag}
                        <span class="knit-suggestion-count">{item.count}</span>
                      </button>
                    )}
                  </For>
                </div>
              </Show>
            </div>
          </Show>

          <Show when={composer.fieldVisibility.replyPolicy}>
            <label for={commentsToggleId} class="knit-checkbox-row">
              <span>{m.postEditor.replyPolicyLabel}</span>
              <Composer.ReplyPolicySelect id={commentsToggleId} class="knit-input knit-select" />
            </label>
          </Show>
          <Show when={composer.fieldVisibility.excerpt || composer.fieldVisibility.adminLabels}>
            <div class="knit-editor-fields">
              <Show when={composer.fieldVisibility.excerpt}>
                <Composer.ExcerptInput
                  class="knit-input"
                  placeholder={m.postEditor.excerptPlaceholder}
                  aria-label={m.postEditor.excerptLabel}
                />
              </Show>
              <Show when={composer.fieldVisibility.adminLabels}>
                <Composer.AdminLabelsInput
                  class="knit-input knit-input-sm"
                  placeholder={m.postEditor.adminLabelsPlaceholder}
                  aria-label={m.postEditor.adminLabelsLabel}
                />
              </Show>
            </div>
          </Show>
        </Show>

        <Composer.Error class="knit-error" />

        <div class="knit-editor-actions">
          <Composer.Cancel class="knit-btn knit-btn-ghost">{m.common.cancel}</Composer.Cancel>
          <Show when={canAuthor() && props.showDraftButton}>
            <Composer.Submit status="draft" class="knit-btn knit-btn-secondary">
              {(state) => (state.isSubmitting ? m.common.saving : m.postEditor.saveDraft)}
            </Composer.Submit>
          </Show>
          <Composer.Submit class="knit-btn knit-btn-primary">
            {(state) =>
              state.isSubmitting
                ? m.common.submitting
                : state.isEditMode
                  ? m.postEditor.publishAndUpdate
                  : m.postEditor.publish
            }
          </Composer.Submit>
        </div>
      </Show>
    </>
  );
}

export function KnitPostEditor(props: KnitPostEditorProps) {
  const [lightboxImage, setLightboxImage] = createSignal<{ src: string; alt?: string } | null>(
    null,
  );

  const handlePreviewImageClick = (src: string, alt?: string) => {
    setLightboxImage({ src, alt });
  };

  const fieldVisibilityOptions = () =>
    normalizeFieldVisibilityOptions(props.visibleFields, props.hiddenFields);

  return (
    <>
      <KnitDefaultStyles />
      <Composer.Root
        space={props.space}
        initialPost={props.initialPost}
        defaultCollection={props.defaultCollection}
        initialBody={props.initialPost ? undefined : props.initialBody}
        lockedCollection={props.lockedCollection}
        collectionPrefix={props.collectionPrefix}
        availableCollections={props.availableCollections}
        availableTags={props.availableTags}
        resolveAutoTags={props.resolveAutoTags}
        defaultValues={props.defaultValues}
        {...fieldVisibilityOptions()}
        onSaved={props.onSaved}
        onCancel={props.onCancel}
        class="knit-editor"
      >
        <PostEditorInner
          initialPost={props.initialPost}
          collectionPrefix={props.collectionPrefix}
          editorVariant={props.editorVariant ?? "full"}
          showDraftButton={props.showDraftButton ?? true}
          onImageClick={handlePreviewImageClick}
          titlePlaceholder={props.titlePlaceholder}
          bodyPlaceholder={props.bodyPlaceholder}
          tagInputPlaceholder={props.tagInputPlaceholder}
        >
          {props.children}
        </PostEditorInner>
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
