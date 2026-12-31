"use client";

import type {
  KnitActivePost,
  KnitAutoTagResolver,
  KnitCollectionSummary,
  KnitSpaceKey,
  KnitTagSummary,
} from "@webbel/knit-core";
import type { KnitEditorVariant } from "@webbel/knit-editor";
import { type ReactNode, useCallback, useId, useState } from "react";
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

interface KnitPostEditorBaseProps {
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
  children?: ReactNode;
}

/**
 * Props of `PostEditor`. Field visibility is exclusive: set `visibleFields` (allowlist, `[]` hides
 * every built-in field) or `hiddenFields` (denylist), not both. See
 * `KnitComposerFieldVisibilityOptions`
 */
export type KnitPostEditorProps = KnitPostEditorBaseProps & KnitComposerFieldVisibilityOptions;

function PostEditorInner({
  initialPost,
  collectionPrefix,
  editorVariant,
  onImageClick,
  titlePlaceholder,
  bodyPlaceholder,
  tagInputPlaceholder,
  showDraftButton,
  children,
}: {
  initialPost?: KnitActivePost | null;
  collectionPrefix?: string;
  editorVariant: KnitEditorVariant;
  onImageClick: (src: string, alt?: string) => void;
  titlePlaceholder?: string;
  bodyPlaceholder?: string;
  tagInputPlaceholder?: string;
  showDraftButton: boolean;
  children?: ReactNode;
}) {
  const {
    setCollection,
    effectiveCollection,
    normalizedLockedCollection,
    effectiveCollections,
    tagInput,
    activeAutoTags,
    dismissedAutoTags,
    manualTags,
    suggestedTags,
    addManualTag,
    removeManualTag,
    dismissAutoTag,
    restoreAutoTag,
    isSubmitting,
    planLocked,
    fieldVisibility,
    canEditExcerpt,
    canEditAdminFields,
  } = useComposerContext();

  const commentsToggleId = useId();
  const m = useKnitMessages();
  // Writers who are not site admins (members, readers) cannot set the slug, collection, tags, reply policy or draft
  // (the API ignores or rejects them), so do not show those fields. This keeps useless inputs hidden even in forms such as a `participants` space's post form
  const { can } = useKnitSession();
  const canAuthor = can("content");

  if (planLocked) {
    // The plan has paused writes to this space: a form would only end in 403 PLAN_LIMIT_SPACES
    return (
      <>
        <div className="knit-editor-header">
          <span className="knit-editor-title">
            {initialPost ? m.postEditor.editTitle : m.postEditor.newTitle}
          </span>
        </div>
        <KnitSpaceWritePaused />
      </>
    );
  }

  return (
    <>
      <div className="knit-editor-header">
        <span className="knit-editor-title">
          {initialPost ? m.postEditor.editTitle : m.postEditor.newTitle}
        </span>
      </div>

      {fieldVisibility.title ||
      (canAuthor && (fieldVisibility.slug || fieldVisibility.collection)) ? (
        <div className="knit-editor-fields">
          <Composer.TitleInput
            className="knit-input"
            placeholder={titlePlaceholder ?? m.postEditor.titlePlaceholder}
          />
          {canAuthor ? (
            <>
              <Composer.SlugInput
                className="knit-input knit-input-sm"
                placeholder={m.postEditor.slugPlaceholder}
              />

              {fieldVisibility.collection ? (
                <KnitCollectionPicker
                  value={effectiveCollection}
                  onChange={setCollection}
                  availableCollections={effectiveCollections}
                  lockedPrefix={normalizedLockedCollection ? undefined : collectionPrefix}
                  readOnly={Boolean(normalizedLockedCollection)}
                  disabled={isSubmitting}
                />
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}

      {children}

      <Composer.Editor
        variant={editorVariant}
        minHeight={200}
        maxHeight={520}
        autoResize
        placeholder={bodyPlaceholder ?? m.postEditor.bodyPlaceholder}
        allowUnauthenticatedUpload
        onImageClick={onImageClick}
      />

      {canAuthor ? (
        <>
          {!fieldVisibility.tags ? null : (
            <div className="knit-tag-editor">
              <div className="knit-tag-editor-header">
                <span className="knit-field-label">{m.postEditor.tagsLabel}</span>
                <span className="knit-dropzone-hint">{m.postEditor.tagsHint}</span>
              </div>

              <div className="knit-tag-list">
                {activeAutoTags.map((tag) => (
                  <span key={`auto-${tag}`} className="knit-tag-badge knit-tag-badge-auto">
                    <span>#{tag}</span>
                    <span className="knit-tag-auto-label">{m.postEditor.autoTagBadge}</span>
                    <button
                      type="button"
                      className="knit-chip-remove"
                      aria-label={m.postEditor.excludeAutoTagAriaLabel(tag)}
                      disabled={isSubmitting}
                      onClick={() => dismissAutoTag(tag)}
                    >
                      ×
                    </button>
                  </span>
                ))}

                {manualTags.map((tag) => (
                  <span key={`manual-${tag}`} className="knit-tag-badge knit-tag-badge-manual">
                    <span>#{tag}</span>
                    <button
                      type="button"
                      className="knit-chip-remove"
                      aria-label={m.postEditor.removeTagAriaLabel(tag)}
                      disabled={isSubmitting}
                      onClick={() => removeManualTag(tag)}
                    >
                      ×
                    </button>
                  </span>
                ))}

                <div className="knit-tag-input-wrap">
                  <Composer.TagInput
                    className="knit-tag-input"
                    placeholder={tagInputPlaceholder ?? m.postEditor.tagInputPlaceholder}
                  />
                  {tagInput.trim() ? (
                    <button
                      type="button"
                      className="knit-btn knit-btn-xs knit-btn-secondary"
                      disabled={isSubmitting}
                      onClick={() => addManualTag(tagInput)}
                    >
                      {m.common.add}
                    </button>
                  ) : null}
                </div>
              </div>

              {dismissedAutoTags.length > 0 ? (
                <div className="knit-tag-dismissed">
                  <span className="knit-collection-suggestions-label">
                    {m.postEditor.excludedAutoTagsLabel}
                  </span>
                  {dismissedAutoTags.map((tag) => (
                    <button
                      key={`dismissed-${tag}`}
                      type="button"
                      className="knit-suggestion-chip knit-suggestion-chip-muted"
                      onClick={() => restoreAutoTag(tag)}
                    >
                      {m.postEditor.restoreAutoTag(tag)}
                    </button>
                  ))}
                </div>
              ) : null}

              {suggestedTags.length > 0 ? (
                <div className="knit-collection-suggestions">
                  <span className="knit-collection-suggestions-label">
                    {m.postEditor.existingTagsLabel}
                  </span>
                  {suggestedTags.slice(0, 8).map((item) => (
                    <button
                      key={item.tag}
                      type="button"
                      className="knit-suggestion-chip"
                      onClick={() => addManualTag(item.tag)}
                    >
                      + #{item.tag}
                      <span className="knit-suggestion-count">{item.count}</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          )}

          {fieldVisibility.replyPolicy ? (
            <label htmlFor={commentsToggleId} className="knit-checkbox-row">
              <span>{m.postEditor.replyPolicyLabel}</span>
              <Composer.ReplyPolicySelect
                id={commentsToggleId}
                className="knit-input knit-select"
              />
            </label>
          ) : null}
          {(canEditExcerpt && fieldVisibility.excerpt) ||
          (canEditAdminFields && fieldVisibility.adminLabels) ? (
            <div className="knit-editor-fields">
              <Composer.ExcerptInput
                className="knit-input"
                placeholder={m.postEditor.excerptPlaceholder}
                aria-label={m.postEditor.excerptLabel}
              />
              <Composer.AdminLabelsInput
                className="knit-input knit-input-sm"
                placeholder={m.postEditor.adminLabelsPlaceholder}
                aria-label={m.postEditor.adminLabelsLabel}
              />
            </div>
          ) : null}
        </>
      ) : null}

      <Composer.Error className="knit-error" />

      <div className="knit-editor-actions">
        <Composer.Cancel className="knit-btn knit-btn-ghost">{m.common.cancel}</Composer.Cancel>
        {canAuthor && showDraftButton ? (
          <Composer.Submit status="draft" className="knit-btn knit-btn-secondary">
            {({ isSubmitting: busy }) => (busy ? m.common.saving : m.postEditor.saveDraft)}
          </Composer.Submit>
        ) : null}
        <Composer.Submit className="knit-btn knit-btn-primary">
          {({ isSubmitting: busy, isEditMode }) =>
            busy
              ? m.common.submitting
              : isEditMode
                ? m.postEditor.publishAndUpdate
                : m.postEditor.publish
          }
        </Composer.Submit>
      </div>
    </>
  );
}

export function KnitPostEditor({
  space,
  initialPost,
  defaultCollection,
  initialBody,
  editorVariant = "full",
  lockedCollection,
  collectionPrefix,
  availableCollections,
  availableTags,
  resolveAutoTags,
  visibleFields,
  hiddenFields,
  defaultValues,
  showDraftButton = true,
  onSaved,
  onCancel,
  titlePlaceholder,
  bodyPlaceholder,
  tagInputPlaceholder,
  children,
}: KnitPostEditorProps) {
  const [lightboxImage, setLightboxImage] = useState<{ src: string; alt?: string } | null>(null);

  const handlePreviewImageClick = useCallback((src: string, alt?: string) => {
    setLightboxImage({ src, alt });
  }, []);

  return (
    <>
      <KnitDefaultStyles />
      <Composer.Root
        space={space}
        initialPost={initialPost}
        defaultCollection={defaultCollection}
        initialBody={initialPost ? undefined : initialBody}
        lockedCollection={lockedCollection}
        collectionPrefix={collectionPrefix}
        availableCollections={availableCollections}
        availableTags={availableTags}
        resolveAutoTags={resolveAutoTags}
        {...normalizeFieldVisibilityOptions(visibleFields, hiddenFields)}
        defaultValues={defaultValues}
        onSaved={onSaved}
        onCancel={onCancel}
        className="knit-editor"
      >
        <PostEditorInner
          initialPost={initialPost}
          collectionPrefix={collectionPrefix}
          editorVariant={editorVariant}
          onImageClick={handlePreviewImageClick}
          titlePlaceholder={titlePlaceholder}
          bodyPlaceholder={bodyPlaceholder}
          tagInputPlaceholder={tagInputPlaceholder}
          showDraftButton={showDraftButton}
        >
          {children}
        </PostEditorInner>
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
