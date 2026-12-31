import type { KnitActivePost, KnitAttachment, KnitPost, KnitUserProfile } from "@webbel/knit-core";
import type { KnitEditorVariant } from "@webbel/knit-editor/core";
import { cn, formatDate, getInitials } from "@webbel/knit-ui-shared";
import { For, type JSX, Show, createSignal, lazy, onCleanup } from "solid-js";
import { Dynamic } from "solid-js/web";
import { useKnitCustomization, useKnitLocale, useKnitMessages } from "../context/KnitProvider";
import { PostThread, usePostThreadContext } from "../primitives/PostThread";
import {
  type KnitCountLabel,
  type KnitLabel,
  isHiddenLabel,
  resolveButtonLabel,
  resolveCountLabel,
  resolveLabel,
} from "../utils/labels";
import { KnitActionMenu, type KnitActionMenuItem } from "./KnitActionMenu";
import { KnitDefaultStyles } from "./KnitDefaultStyles";
import { KnitImageLightbox } from "./KnitImageLightbox";
import { KnitLazyBoundary } from "./KnitLazyBoundary";
import { KnitMarkdown } from "./KnitMarkdown";
import { KnitPoweredBy } from "./KnitPoweredBy";
import { KnitSpaceWritePaused } from "./KnitSpaceWritePaused";
import { KnitThreadComposer } from "./KnitThreadComposer";
import {
  type KnitThreadItemProps,
  type KnitUIComponents,
  useKnitUIComponents,
} from "./customization";

// The profile and report modals appear only after an action, so they are loaded lazily. The comment
// editor is part of the first render when comments are open, so it is NOT lazy: the server HTML would
// not match what the client renders once the chunk arrives (hydration mismatch).
const LazyProfileModal = lazy(() =>
  import("./KnitProfileModal").then((mod) => ({ default: mod.KnitProfileModal })),
);
const LazyReportModal = lazy(() =>
  import("./KnitReportModal").then((mod) => ({ default: mod.KnitReportModal })),
);

export function KnitThreadItem(props: KnitThreadItemProps) {
  const m = useKnitMessages();
  const locale = useKnitLocale();

  const menuItems = (): KnitActionMenuItem[] => {
    const post = props.post;
    return [
      ...(props.canEdit && props.onEdit
        ? [{ key: "edit", label: m.common.edit, onSelect: () => props.onEdit?.(post) }]
        : []),
      ...(props.canDelete && props.onDelete
        ? [
            {
              key: "delete",
              label: m.common.delete,
              onSelect: () => props.onDelete?.(post),
              danger: true,
            },
          ]
        : []),
      ...(props.canBlockAuthor && props.onBlockAuthor
        ? [
            {
              key: "block",
              label: m.comments.block,
              onSelect: () => props.onBlockAuthor?.(post),
              danger: true,
            },
          ]
        : []),
      ...(props.canReport && props.onReport
        ? [{ key: "report", label: m.comments.report, onSelect: () => props.onReport?.(post) }]
        : []),
    ];
  };

  return (
    <>
      <KnitDefaultStyles />
      <Show
        when={!props.post.isDeleted}
        fallback={
          <div
            class={cn(
              "knit-comment-item knit-comment-deleted",
              props.depth > 0 && "knit-comment-reply",
            )}
          >
            <p class="knit-comment-deleted-label">
              {props.post.status === "pending"
                ? m.comments.pendingPlaceholder
                : m.comments.deletedComment}
            </p>
          </div>
        }
      >
        <article class={cn("knit-comment-item", props.depth > 0 && "knit-comment-reply")}>
          <header class="knit-comment-header">
            <div class="knit-comment-author-meta">
              <Show
                when={props.post.author}
                fallback={<span class="knit-post-author">{m.comments.deletedUser}</span>}
              >
                {(author) => (
                  <button
                    type="button"
                    class="knit-author-trigger"
                    onClick={() => props.onAuthorClick?.(author())}
                  >
                    <span class="knit-avatar knit-avatar-sm">
                      <Show
                        when={author().image}
                        fallback={<span>{getInitials(author().name)}</span>}
                      >
                        {(image) => <img src={image()} alt={author().name} />}
                      </Show>
                    </span>
                    <span class="knit-post-author">{author().name}</span>
                    <Show when={author().handle}>
                      <span class="knit-post-handle">@{author().handle}</span>
                    </Show>
                  </button>
                )}
              </Show>
              <Show when={props.post.status === "pending"}>
                <span class="knit-badge-pending">{m.comments.pendingBadge}</span>
              </Show>
            </div>

            <KnitActionMenu items={menuItems()} />
          </header>

          <Show when={props.post.body}>
            {(body) => (
              <div class="knit-comment-body">
                <KnitMarkdown
                  content={body()}
                  components={props.markdownComponents}
                  onImageClick={(src, alt) =>
                    props.onImageClick?.({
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
            )}
          </Show>

          <Show when={props.post.attachments.length > 0}>
            <div
              class={cn(
                "knit-attachments-grid",
                props.post.attachments.length === 1 && "knit-attachments-single",
              )}
            >
              <For each={props.post.attachments}>
                {(att) => (
                  <button
                    type="button"
                    class="knit-attachment-item"
                    onClick={() => props.onImageClick?.(att)}
                  >
                    <img src={att.url} alt={att.alt ?? ""} loading="lazy" />
                  </button>
                )}
              </For>
            </div>
          </Show>

          <footer class="knit-comment-footer">
            <div class="knit-post-footer-meta">
              <time class="knit-comment-time" dateTime={props.post.createdAt}>
                {formatDate(props.post.createdAt, locale())}
              </time>
              <Show when={props.post.updatedAt !== props.post.createdAt}>
                <span class="knit-badge-muted">{m.common.edited}</span>
              </Show>
            </div>
            <Show when={props.canReply && props.onReply}>
              <button
                type="button"
                class="knit-btn knit-btn-ghost knit-btn-xs"
                onClick={() => props.onReply?.(props.post)}
              >
                {m.comments.reply}
              </button>
            </Show>
          </footer>
        </article>
      </Show>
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
  class?: string;
  /** Also accepted for copy-paste parity with React; merged into `class` */
  className?: string;
  /**
   * Heading of the section. Pass a function to show the number of comments.
   * Takes precedence over `messages.comments.title`. `null` hides the heading
   */
  title?: KnitCountLabel;
  /** Shown when there are no comments. Takes precedence over `messages.comments.empty`. `null` hides it */
  empty?: KnitLabel;
  /** Submit button text for a signed-out reader, in the new-comment box and in reply boxes. Takes precedence over `messages.comments.loginToComment` */
  loginToComment?: JSX.Element;
  /** Placeholder of the new-comment box (not replies or edits). Takes precedence over `messages.comments.placeholder` */
  placeholder?: string;
  /** Submit button text of the new-comment box (not replies or edits). Takes precedence over `messages.comments.submit` */
  submitLabel?: JSX.Element;
}

type ThreadSectionInnerProps = Omit<
  KnitThreadSectionProps,
  "maxDepth" | "refreshKey" | "onReplyCountChange"
>;

function ThreadSectionInner(props: ThreadSectionInnerProps) {
  const customization = useKnitCustomization();
  const components = useKnitUIComponents(() => props.components);
  const m = useKnitMessages();
  const thread = usePostThreadContext();

  const [toast, setToast] = createSignal<string | null>(null);
  const [lightbox, setLightbox] = createSignal<{ src: string; alt?: string } | null>(null);
  const [activeProfile, setActiveProfile] = createSignal<KnitUserProfile | null>(null);
  const [reportingComment, setReportingComment] = createSignal<KnitPost | null>(null);

  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => {
    if (toastTimer) clearTimeout(toastTimer);
  });
  const showToast = (message: string) => {
    setToast(message);
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3000);
  };

  const handleOpenAuthor = (author: KnitUserProfile) => {
    if (props.onAuthorClick) props.onAuthorClick(author);
    else setActiveProfile(author);
  };

  const handleCreateComment = async (
    payload: { body: string; attachments: KnitAttachment[] },
    parentId: string | null = null,
    onDone?: () => void,
  ) => {
    await thread.createReply(payload, parentId);
    onDone?.();
    showToast(parentId ? m.comments.toastReplied : m.comments.toastPosted);
  };

  const handleUpdateComment = async (
    commentId: string,
    payload: { body: string; attachments: KnitAttachment[] },
    onDone?: () => void,
  ) => {
    await thread.updateReply(commentId, payload);
    onDone?.();
    showToast(m.comments.toastUpdated);
  };

  const handleDeleteComment = async (target: KnitPost) => {
    if (!window.confirm(m.comments.confirmDelete)) return;
    const deleted = await thread.deleteReply(target.id);
    if (deleted) showToast(m.comments.toastDeleted);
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
    const blocked = await thread.blockAuthor(target.authorId);
    if (blocked) showToast(m.comments.toastBlocked(targetName));
  };

  const headingLabel = () => resolveCountLabel(props.title, m.comments.title, thread.totalCount);
  const emptyLabel = () => resolveLabel<KnitLabel>(props.empty, m.comments.empty);

  return (
    <>
      <KnitDefaultStyles />
      <section
        id={props.id ?? "comments"}
        class={cn("knit-root knit-comments-section", props.class, props.className)}
        aria-label={m.comments.sectionAriaLabel}
      >
        <Show when={!isHiddenLabel(headingLabel())}>
          <header class="knit-comments-header">
            <h3 class="knit-comments-title">{headingLabel()}</h3>
          </header>
        </Show>

        <Show when={toast()}>
          <output class="knit-toast">{toast()}</output>
        </Show>
        <PostThread.Error class="knit-error" />

        <PostThread.Open>
          <KnitThreadComposer
            editorVariant={props.editorVariant}
            postId={props.post.id}
            placeholder={props.placeholder}
            submitLabel={resolveButtonLabel(props.submitLabel, m.comments.submit)}
            loginToComment={props.loginToComment}
            onSubmit={(payload) => handleCreateComment(payload, null)}
          />
        </PostThread.Open>
        <PostThread.PlanLocked>
          <KnitSpaceWritePaused />
        </PostThread.PlanLocked>
        <PostThread.Closed>
          <p class="knit-comments-closed">{m.comments.closedNotice}</p>
        </PostThread.Closed>
        <PostThread.Approval>
          <p class="knit-muted knit-comments-approval-notice">{m.comments.approvalNotice}</p>
        </PostThread.Approval>

        <PostThread.Loading>
          <p class="knit-muted">{m.comments.loading}</p>
        </PostThread.Loading>

        <PostThread.Empty>
          <Show when={!isHiddenLabel(emptyLabel())}>
            <div class="knit-muted knit-comments-empty">{emptyLabel()}</div>
          </Show>
        </PostThread.Empty>

        <Show when={!thread.isLoading && thread.tree.length > 0}>
          <div class="knit-comment-list">
            <PostThread.List>
              {(node, ctx) => (
                <div class="knit-comment-thread">
                  <Show
                    when={ctx.isEditing}
                    fallback={
                      <Dynamic
                        component={components.ThreadItem ?? KnitThreadItem}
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
                        onDelete={(c: KnitPost) => void handleDeleteComment(c)}
                        onReport={(c: KnitPost) => setReportingComment(c)}
                        onBlockAuthor={(c: KnitPost) => void handleBlockAuthor(c)}
                        onAuthorClick={handleOpenAuthor}
                        onImageClick={(att: KnitAttachment) =>
                          setLightbox({ src: att.url, alt: att.alt })
                        }
                        markdownComponents={customization.markdownComponents}
                      />
                    }
                  >
                    <div
                      class={cn("knit-comment-edit-wrap", ctx.depth > 0 && "knit-comment-reply")}
                    >
                      <KnitThreadComposer
                        editorVariant={props.editorVariant}
                        postId={props.post.id}
                        parentId={node.parentId === props.post.id ? null : node.parentId}
                        initialPost={node as KnitActivePost}
                        submitLabel={m.comments.editSubmit}
                        isEditMode
                        onSubmit={(payload) =>
                          handleUpdateComment(node.id, payload, ctx.cancelEdit)
                        }
                        onCancel={ctx.cancelEdit}
                      />
                    </div>
                  </Show>

                  <Show when={ctx.isReplying}>
                    <div class="knit-comment-reply-composer">
                      <KnitThreadComposer
                        editorVariant={props.editorVariant}
                        postId={props.post.id}
                        parentId={node.id}
                        placeholder={m.comments.replyPlaceholder(
                          node.author && !node.author.isDeleted
                            ? node.author.name
                            : m.comments.replyDefaultTarget,
                        )}
                        submitLabel={m.comments.replySubmit}
                        loginToComment={props.loginToComment}
                        onSubmit={(payload) =>
                          handleCreateComment(payload, node.id, ctx.closeReply)
                        }
                        onCancel={ctx.closeReply}
                      />
                    </div>
                  </Show>

                  <Show when={node.replies && node.replies.length > 0}>
                    <div
                      class={cn(
                        "knit-comment-replies",
                        // Cap the visual indent at a fixed number of levels so narrow screens do not break (the data depth is unchanged)
                        ctx.depth >= KNIT_MAX_VISUAL_INDENT - 1 && "knit-comment-replies-flat",
                      )}
                    >
                      {ctx.renderChildren()}
                    </div>
                  </Show>
                </div>
              )}
            </PostThread.List>
          </div>
        </Show>

        <KnitPoweredBy />

        <Show when={lightbox()}>
          {(image) => (
            <KnitImageLightbox
              src={image().src}
              alt={image().alt}
              onClose={() => setLightbox(null)}
            />
          )}
        </Show>

        <Show when={activeProfile()}>
          {(profile) => (
            <KnitLazyBoundary variant="modal" onClose={() => setActiveProfile(null)}>
              <LazyProfileModal
                userId={profile().id}
                initialProfile={profile()}
                onClose={() => setActiveProfile(null)}
                onProfileUpdated={() => {
                  void thread.reload();
                }}
              />
            </KnitLazyBoundary>
          )}
        </Show>

        <Show when={reportingComment()}>
          {(comment) => (
            <KnitLazyBoundary variant="modal" onClose={() => setReportingComment(null)}>
              <LazyReportModal
                comment={comment()}
                onClose={() => setReportingComment(null)}
                onReported={() => {
                  showToast(m.comments.toastReported);
                }}
              />
            </KnitLazyBoundary>
          )}
        </Show>
      </section>
    </>
  );
}

export function KnitThreadSection(props: KnitThreadSectionProps) {
  return (
    <PostThread.Root
      post={props.post}
      maxDepth={props.maxDepth}
      refreshKey={props.refreshKey ?? 0}
      onCountChange={props.onReplyCountChange}
    >
      <ThreadSectionInner
        post={props.post}
        onAuthorClick={props.onAuthorClick}
        components={props.components}
        editorVariant={props.editorVariant}
        id={props.id}
        class={props.class}
        className={props.className}
        title={props.title}
        empty={props.empty}
        loginToComment={props.loginToComment}
        placeholder={props.placeholder}
        submitLabel={props.submitLabel}
      />
    </PostThread.Root>
  );
}
