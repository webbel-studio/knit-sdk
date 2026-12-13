"use client";

import type { KnitAttachment, KnitPost, KnitUserProfile } from "@webbel/knit-core";
import type { KnitEditorVariant } from "@webbel/knit-editor";
import { type ReactNode, useCallback, useState } from "react";
import { useKnitCustomization, useKnitLocale, useKnitMessages } from "../context/KnitProvider";
import { Composer, useComposerContext } from "../primitives/Composer";
import { PostThread, usePostThreadContext } from "../primitives/PostThread";
import { cn } from "../utils/cn";
import { formatDate, getInitials } from "../utils/format";
import {
  type KnitCountLabel,
  type KnitLabel,
  isHiddenLabel,
  resolveButtonLabel,
  resolveCountLabel,
  resolveLabel,
} from "../utils/labels";
import { KnitActionMenu } from "./KnitActionMenu";
import { KnitDefaultStyles } from "./KnitDefaultStyles";
import { KnitImageLightbox } from "./KnitImageLightbox";
import { KnitMarkdown } from "./KnitMarkdown";
import { KnitPoweredBy } from "./KnitPoweredBy";
import { KnitProfileModal } from "./KnitProfileModal";
import { KnitReportModal } from "./KnitReportModal";
import { KnitSpaceWritePaused } from "./KnitSpaceWritePaused";
import {
  type KnitThreadItemProps,
  type KnitUIComponents,
  useKnitUIComponents,
} from "./customization";

export function KnitThreadItem({
  post,
  depth,
  canReply,
  canEdit,
  canDelete,
  canReport,
  canBlockAuthor,
  onReply,
  onEdit,
  onDelete,
  onReport,
  onBlockAuthor,
  onAuthorClick,
  onImageClick,
  markdownComponents,
}: KnitThreadItemProps) {
  const m = useKnitMessages();
  const locale = useKnitLocale();

  if (post.isDeleted) {
    return (
      <>
        <KnitDefaultStyles />
        <div
          className={cn(
            "knit-comment-item knit-comment-deleted",
            depth > 0 && "knit-comment-reply",
          )}
        >
          <p className="knit-comment-deleted-label">
            {post.status === "pending" ? m.comments.pendingPlaceholder : m.comments.deletedComment}
          </p>
        </div>
      </>
    );
  }

  const isEdited = post.updatedAt !== post.createdAt;
  const author = post.author;

  return (
    <>
      <KnitDefaultStyles />
      <article className={cn("knit-comment-item", depth > 0 && "knit-comment-reply")}>
        <header className="knit-comment-header">
          <div className="knit-comment-author-meta">
            {author ? (
              <button
                type="button"
                className="knit-author-trigger"
                onClick={() => onAuthorClick?.(author)}
              >
                <span className="knit-avatar knit-avatar-sm">
                  {author.image ? (
                    <img src={author.image} alt={author.name} />
                  ) : (
                    <span>{getInitials(author.name)}</span>
                  )}
                </span>
                <span className="knit-post-author">{author.name}</span>
                {author.handle ? <span className="knit-post-handle">@{author.handle}</span> : null}
              </button>
            ) : (
              <span className="knit-post-author">{m.comments.deletedUser}</span>
            )}
            {post.status === "pending" ? (
              <span className="knit-badge-pending">{m.comments.pendingBadge}</span>
            ) : null}
          </div>

          <KnitActionMenu
            items={[
              ...(canEdit && onEdit
                ? [{ key: "edit", label: m.common.edit, onSelect: () => onEdit(post) }]
                : []),
              ...(canDelete && onDelete
                ? [
                    {
                      key: "delete",
                      label: m.common.delete,
                      onSelect: () => onDelete(post),
                      danger: true,
                    },
                  ]
                : []),
              ...(canBlockAuthor && onBlockAuthor
                ? [
                    {
                      key: "block",
                      label: m.comments.block,
                      onSelect: () => onBlockAuthor(post),
                      danger: true,
                    },
                  ]
                : []),
              ...(canReport && onReport
                ? [{ key: "report", label: m.comments.report, onSelect: () => onReport(post) }]
                : []),
            ]}
          />
        </header>

        {post.body ? (
          <div className="knit-comment-body">
            <KnitMarkdown
              content={post.body}
              components={markdownComponents}
              onImageClick={(src, alt) =>
                onImageClick?.({
                  id: src,
                  key: src,
                  url: src,
                  contentType: "image/png",
                  size: 0,
                  alt,
                })
              }
            />
          </div>
        ) : null}

        {post.attachments.length > 0 ? (
          <div
            className={cn(
              "knit-attachments-grid",
              post.attachments.length === 1 && "knit-attachments-single",
            )}
          >
            {post.attachments.map((att) => (
              <button
                key={att.id}
                type="button"
                className="knit-attachment-item"
                onClick={() => onImageClick?.(att)}
              >
                <img src={att.url} alt={att.alt ?? ""} loading="lazy" />
              </button>
            ))}
          </div>
        ) : null}

        <footer className="knit-comment-footer">
          <div className="knit-post-footer-meta">
            <time className="knit-comment-time" dateTime={post.createdAt}>
              {formatDate(post.createdAt, locale)}
            </time>
            {isEdited ? <span className="knit-badge-muted">{m.common.edited}</span> : null}
          </div>
          {canReply && onReply ? (
            <button
              type="button"
              className="knit-btn knit-btn-ghost knit-btn-xs"
              onClick={() => onReply(post)}
            >
              {m.comments.reply}
            </button>
          ) : null}
        </footer>
      </article>
    </>
  );
}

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

/** Maximum number of levels that get reply indentation */
const KNIT_MAX_VISUAL_INDENT = 3;

export interface KnitThreadSectionProps {
  post: KnitPost;
  /** How many reply levels to show. It cannot exceed the space setting (`min(maxDepth, space value)`). Defaults to the space value */
  maxDepth?: number;
  refreshKey?: number;
  onAuthorClick?: (author: KnitUserProfile) => void;
  onReplyCountChange?: (count: number) => void;
  /** Overrides parts of this thread (`ThreadItem`). Takes precedence over `UIProvider`. */
  components?: Pick<KnitUIComponents, "ThreadItem">;
  /** Toolbar tools of the comment and reply editors (default: "compact"). See `resolveEditorTools` */
  editorVariant?: KnitEditorVariant;
  /** `id` of the section (default: "comments", the target of the comment-count link). Set it when a page has more than one thread */
  id?: string;
  className?: string;
  /**
   * Heading of the section. Pass a function to show the number of comments.
   * Takes precedence over `messages.comments.title`. `null` hides the heading
   */
  title?: KnitCountLabel;
  /** Shown when there are no comments. Takes precedence over `messages.comments.empty`. `null` hides it */
  empty?: KnitLabel;
  /** Submit button text for a signed-out reader, in the new-comment box and in reply boxes. Takes precedence over `messages.comments.loginToComment` */
  loginToComment?: ReactNode;
  /** Placeholder of the new-comment box (not replies or edits). Takes precedence over `messages.comments.placeholder` */
  placeholder?: string;
  /** Submit button text of the new-comment box (not replies or edits). Takes precedence over `messages.comments.submit` */
  submitLabel?: ReactNode;
}

type ThreadSectionTexts = Pick<
  KnitThreadSectionProps,
  "title" | "empty" | "loginToComment" | "placeholder" | "submitLabel"
>;

function ThreadSectionInner({
  post,
  onAuthorClick,
  components: componentsProp,
  editorVariant,
  id = "comments",
  className,
  title,
  empty,
  loginToComment,
  placeholder,
  submitLabel,
}: {
  post: KnitPost;
  onAuthorClick?: (author: KnitUserProfile) => void;
  components?: Pick<KnitUIComponents, "ThreadItem">;
  editorVariant?: KnitEditorVariant;
  id?: string;
  className?: string;
} & ThreadSectionTexts) {
  const { markdownComponents } = useKnitCustomization();
  const components = useKnitUIComponents(componentsProp);
  const m = useKnitMessages();
  const {
    tree,
    isLoading,
    totalCount,
    reload,
    createReply,
    updateReply,
    deleteReply,
    blockAuthor,
  } = usePostThreadContext();

  const [toast, setToast] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{ src: string; alt?: string } | null>(null);
  const [activeProfile, setActiveProfile] = useState<KnitUserProfile | null>(null);
  const [reportingComment, setReportingComment] = useState<KnitPost | null>(null);

  const ThreadItemComponent = components?.ThreadItem ?? KnitThreadItem;

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3000);
  }, []);

  const handleOpenAuthor = (author: KnitUserProfile) => {
    if (onAuthorClick) {
      onAuthorClick(author);
    } else {
      setActiveProfile(author);
    }
  };

  const handleCreateComment = async (
    payload: { body: string; attachments: KnitAttachment[] },
    parentId: string | null = null,
    onDone?: () => void,
  ) => {
    await createReply(payload, parentId);
    onDone?.();
    showToast(parentId ? m.comments.toastReplied : m.comments.toastPosted);
  };

  const handleUpdateComment = async (
    commentId: string,
    payload: { body: string; attachments: KnitAttachment[] },
    onDone?: () => void,
  ) => {
    await updateReply(commentId, payload);
    onDone?.();
    showToast(m.comments.toastUpdated);
  };

  const handleDeleteComment = async (target: KnitPost) => {
    if (!window.confirm(m.comments.confirmDelete)) return;
    const deleted = await deleteReply(target.id);
    if (deleted) {
      showToast(m.comments.toastDeleted);
    }
  };

  const handleBlockAuthor = async (target: KnitPost) => {
    if (!target.authorId) return;
    const targetName = target.author?.name ?? m.comments.fallbackUserName;
    if (
      !window.confirm(
        `${m.comments.confirmBlock(targetName)}\n\n${m.moderation.blockPendingNotice}`,
      )
    ) {
      return;
    }
    const blocked = await blockAuthor(target.authorId);
    if (blocked) {
      showToast(m.comments.toastBlocked(targetName));
    }
  };

  const headingLabel = resolveCountLabel(title, m.comments.title, totalCount);
  const emptyLabel = resolveLabel<KnitLabel>(empty, m.comments.empty);

  return (
    <>
      <KnitDefaultStyles />
      <section
        id={id}
        className={cn("knit-root knit-comments-section", className)}
        aria-label={m.comments.sectionAriaLabel}
      >
        {isHiddenLabel(headingLabel) ? null : (
          <header className="knit-comments-header">
            <h3 className="knit-comments-title">{headingLabel}</h3>
          </header>
        )}

        {toast ? <output className="knit-toast">{toast}</output> : null}
        <PostThread.Error className="knit-error" />

        <PostThread.Open>
          <KnitThreadComposer
            editorVariant={editorVariant}
            postId={post.id}
            placeholder={placeholder}
            submitLabel={resolveButtonLabel(submitLabel, m.comments.submit)}
            loginToComment={loginToComment}
            onSubmit={(payload) => handleCreateComment(payload, null)}
          />
        </PostThread.Open>
        <PostThread.PlanLocked>
          <KnitSpaceWritePaused />
        </PostThread.PlanLocked>
        <PostThread.Closed>
          <p className="knit-comments-closed">{m.comments.closedNotice}</p>
        </PostThread.Closed>
        <PostThread.Approval>
          <p className="knit-muted knit-comments-approval-notice">{m.comments.approvalNotice}</p>
        </PostThread.Approval>

        <PostThread.Loading>
          <p className="knit-muted">{m.comments.loading}</p>
        </PostThread.Loading>

        <PostThread.Empty>
          {isHiddenLabel(emptyLabel) ? null : (
            <div className="knit-muted knit-comments-empty">{emptyLabel}</div>
          )}
        </PostThread.Empty>

        {!isLoading && tree.length > 0 ? (
          <div className="knit-comment-list">
            <PostThread.List>
              {(node, ctx) => (
                <div key={node.id} className="knit-comment-thread">
                  {ctx.isEditing ? (
                    <div
                      className={cn(
                        "knit-comment-edit-wrap",
                        ctx.depth > 0 && "knit-comment-reply",
                      )}
                    >
                      <KnitThreadComposer
                        editorVariant={editorVariant}
                        postId={post.id}
                        parentId={node.parentId === post.id ? null : node.parentId}
                        editTargetId={node.id}
                        initialBody={node.body ?? ""}
                        initialAttachments={node.attachments}
                        submitLabel={m.comments.editSubmit}
                        isEditMode
                        onSubmit={(payload) =>
                          handleUpdateComment(node.id, payload, ctx.cancelEdit)
                        }
                        onCancel={ctx.cancelEdit}
                      />
                    </div>
                  ) : (
                    <ThreadItemComponent
                      post={node}
                      depth={ctx.depth}
                      maxDepth={ctx.maxDepth}
                      canReply={ctx.permissions.canReply}
                      canEdit={ctx.permissions.canEdit}
                      canDelete={ctx.permissions.canDelete}
                      canReport={ctx.permissions.canReport}
                      canBlockAuthor={ctx.permissions.canBlockAuthor}
                      onReply={ctx.toggleReply}
                      onEdit={ctx.startEdit}
                      onDelete={(c) => void handleDeleteComment(c)}
                      onReport={(c) => setReportingComment(c)}
                      onBlockAuthor={(c) => void handleBlockAuthor(c)}
                      onAuthorClick={handleOpenAuthor}
                      onImageClick={(att) => setLightbox({ src: att.url, alt: att.alt })}
                      markdownComponents={markdownComponents}
                    />
                  )}

                  {ctx.isReplying ? (
                    <div className="knit-comment-reply-composer">
                      <KnitThreadComposer
                        editorVariant={editorVariant}
                        postId={post.id}
                        parentId={node.id}
                        placeholder={m.comments.replyPlaceholder(
                          node.author && !node.author.isDeleted
                            ? node.author.name
                            : m.comments.replyDefaultTarget,
                        )}
                        submitLabel={m.comments.replySubmit}
                        loginToComment={loginToComment}
                        onSubmit={(payload) =>
                          handleCreateComment(payload, node.id, ctx.closeReply)
                        }
                        onCancel={ctx.closeReply}
                      />
                    </div>
                  ) : null}

                  {node.replies && node.replies.length > 0 ? (
                    <div
                      className={cn(
                        "knit-comment-replies",
                        // Cap the visual indent at a fixed number of levels so narrow screens do not break (the data depth is unchanged)
                        ctx.depth >= KNIT_MAX_VISUAL_INDENT - 1 && "knit-comment-replies-flat",
                      )}
                    >
                      {ctx.renderChildren()}
                    </div>
                  ) : null}
                </div>
              )}
            </PostThread.List>
          </div>
        ) : null}

        <KnitPoweredBy />

        {lightbox ? (
          <KnitImageLightbox
            src={lightbox.src}
            alt={lightbox.alt}
            onClose={() => setLightbox(null)}
          />
        ) : null}

        {activeProfile ? (
          <KnitProfileModal
            userId={activeProfile.id}
            initialProfile={activeProfile}
            onClose={() => setActiveProfile(null)}
            onProfileUpdated={() => {
              void reload();
            }}
          />
        ) : null}

        {reportingComment ? (
          <KnitReportModal
            comment={reportingComment}
            onClose={() => setReportingComment(null)}
            onReported={() => {
              showToast(m.comments.toastReported);
            }}
          />
        ) : null}
      </section>
    </>
  );
}

export function KnitThreadSection({
  post,
  maxDepth,
  refreshKey = 0,
  onAuthorClick,
  onReplyCountChange,
  components,
  editorVariant,
  id = "comments",
  className,
  title,
  empty,
  loginToComment,
  placeholder,
  submitLabel,
}: KnitThreadSectionProps) {
  return (
    <PostThread.Root
      post={post}
      maxDepth={maxDepth}
      refreshKey={refreshKey}
      onCountChange={onReplyCountChange}
    >
      <ThreadSectionInner
        post={post}
        onAuthorClick={onAuthorClick}
        components={components}
        editorVariant={editorVariant}
        id={id}
        className={className}
        title={title}
        empty={empty}
        loginToComment={loginToComment}
        placeholder={placeholder}
        submitLabel={submitLabel}
      />
    </PostThread.Root>
  );
}
