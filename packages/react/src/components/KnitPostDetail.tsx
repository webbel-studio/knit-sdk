"use client";

import type { KnitActivePost, KnitAttachment, KnitUserProfile } from "@webbel/knit-core";
import type { KnitEditorVariant } from "@webbel/knit-editor";
import { cn, getInitials, resolvePostHref } from "@webbel/knit-ui-shared";
import { type ReactNode, Suspense, lazy, useEffect, useMemo, useState } from "react";
import {
  useKnitCustomization,
  useKnitMessages,
  useKnitOwnerPanel,
  useKnitSession,
  useKnitSite,
  useKnitSpaces,
} from "../context/KnitProvider";
import { isKnitSpacePlanLocked } from "../hooks/useKnitPlanFeatures";
import { useOnSessionChange } from "../hooks/useOnSessionChange";
import { Auth } from "../primitives/Auth";
import { OwnerPanel } from "../primitives/OwnerPanel";
import { PostDetail, usePostDetailContext } from "../primitives/PostDetail";
import { SiteAdmin } from "../primitives/SiteAdmin";
import { SubscriptionButton } from "../primitives/SubscriptionButton";
import { type KnitLabel, isHiddenLabel, resolveLabel } from "../utils/labels";
import { KnitDefaultStyles } from "./KnitDefaultStyles";
import { KnitGearIcon } from "./KnitGearIcon";
import { KnitImageLightbox } from "./KnitImageLightbox";
import { KnitLazyBoundary } from "./KnitLazyBoundary";
import { KnitPostCard } from "./KnitPostList";
import { KnitThreadSection } from "./KnitThreadSection";
import {
  type KnitPostEditorFieldProps,
  type KnitUIComponents,
  useKnitUIComponents,
} from "./customization";

// The editor, the owner panel and the profile modal appear only after an action, so they are loaded
// lazily and stay out of the first load of read-only pages.
const loadPostEditor = () =>
  import("./KnitPostEditor").then((mod) => ({ default: mod.KnitPostEditor }));
const LazyPostEditor = lazy(loadPostEditor);
const LazyOwnerPanel = lazy(() =>
  import("./KnitOwnerPanel").then((mod) => ({ default: mod.KnitOwnerPanel })),
);
const LazyProfileModal = lazy(() =>
  import("./KnitProfileModal").then((mod) => ({ default: mod.KnitProfileModal })),
);

export interface KnitPostDetailProps {
  initialPost: KnitActivePost;
  /**
   * Where the back link goes, and where the page moves after the post is deleted. The path depends on your site, so there is no default:
   * without it the back link is hidden and, after a delete, the page goes back in history.
   */
  backHref?: string;
  /** Base path for individual posts, safe to pass from a Server Component. No default: without it (and `getPostHref`), no post links are built */
  postBasePath?: string;
  getPostHref?: (slug: string) => string;
  onSlugChange?: (nextSlug: string, post: KnitActivePost) => void;
  onDeleted?: () => void;
  /** Show the thread section automatically (default: false. When true, it follows the post state) */
  showThread?: boolean;
  /** Show the subscribe (update notifications) button for this post (default: false) */
  showSubscribe?: boolean;
  /** Text of the back link. Takes precedence over `messages.postDetail.backToList`. `null` hides the link */
  backToList?: KnitLabel;
  /** Overrides parts of this detail view (`PostCard`, `PostEditor`, `ThreadItem`). Takes precedence over `UIProvider`. */
  components?: Pick<KnitUIComponents, "PostCard" | "PostEditor" | "ThreadItem">;
  /**
   * Field visibility, preset values and the draft button for the editor this view opens.
   * Forwarded to the default or custom `PostEditor`
   */
  postEditorProps?: KnitPostEditorFieldProps;
  /** Toolbar tools of the comment and reply editors in the thread (default: "compact"). See `resolveEditorTools` */
  commentEditorVariant?: KnitEditorVariant;
  className?: string;
  /** Slot for a custom thread section, etc. */
  children?: ReactNode;
}

function PostDetailInner({
  backHref,
  postBasePath,
  getPostHref,
  onSlugChange,
  onDeleted,
  showThread,
  showSubscribe,
  backToList,
  components: componentsProp,
  postEditorProps,
  commentEditorVariant,
  className,
  children,
}: {
  backHref?: string;
  postBasePath?: string;
  getPostHref?: (slug: string) => string;
  onSlugChange?: (nextSlug: string, post: KnitActivePost) => void;
  onDeleted?: () => void;
  showThread: boolean;
  showSubscribe: boolean;
  backToList?: KnitLabel;
  components?: Pick<KnitUIComponents, "PostCard" | "PostEditor" | "ThreadItem">;
  postEditorProps?: KnitPostEditorFieldProps;
  commentEditorVariant?: KnitEditorVariant;
  className?: string;
  children?: ReactNode;
}) {
  const site = useKnitSite();
  const { user, isAuthenticated, isOwner, canManageSite, can } = useKnitSession();
  const { getSpace } = useKnitSpaces();
  const { markdownComponents } = useKnitCustomization();
  const components = useKnitUIComponents(componentsProp);
  const threadComponents = useMemo(
    () => (componentsProp?.ThreadItem ? { ThreadItem: componentsProp.ThreadItem } : undefined),
    [componentsProp?.ThreadItem],
  );
  const m = useKnitMessages();

  const { post, deletePost, toggleStatus, applySavedPost, syncAuthorProfile, syncCommentCount } =
    usePostDetailContext();

  // A non-admin writer (the author in a space writable by non-admins) can edit and delete their own posts
  // A headline-only (locked) post has no body. Show no edit, delete or publish toggle, owner included
  // (so the original body, attachments and classification are not overwritten with an empty body. This form can remain before a refetch completes or after it fails)
  // The plan has paused writes to this post's space: editing and publishing are refused (403 PLAN_LIMIT_SPACES), deleting is not
  const writesPaused = isKnitSpacePlanLocked(site, getSpace(post.space));
  const canModify =
    post.locked !== true &&
    (can("content-others") ||
      (user !== null &&
        post.authorId === user.id &&
        (can("content") || (getSpace(post.space)?.writableBy ?? "admins") !== "admins")));
  // Editing drafts is for site admins only. The API refuses edits to a demoted editor's drafts (deleting is allowed), so show no button
  const canEdit = canModify && !writesPaused && (can("content") || post.status === "published");
  // Fetch the default editor ahead of the click so "edit" opens without waiting. Read-only visitors and
  // sites that replace the editor never do. A failed prefetch is not an error: the click loads it again
  const prefetchEditor = canEdit && !user?.isBlocked && !components?.PostEditor;
  useEffect(() => {
    if (prefetchEditor) loadPostEditor().catch(() => {});
  }, [prefetchEditor]);
  const [isEditing, setIsEditing] = useState(false);
  const [lightbox, setLightbox] = useState<{ src: string; alt?: string } | null>(null);
  const [activeProfile, setActiveProfile] = useState<KnitUserProfile | null>(null);
  // Close if the user logs out, switches or is blocked while editing (do not reopen by itself on re-login).
  // Also close the open image zoom and profile (do not keep what the previous viewer could see)
  useOnSessionChange(() => {
    setIsEditing(false);
    setLightbox(null);
    setActiveProfile(null);
  });
  const [commentsRefreshKey, setCommentsRefreshKey] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  const { isOpen: isOwnerPanelOpen, close: closeOwnerPanel } = useKnitOwnerPanel();
  const PostCardComponent = components?.PostCard ?? KnitPostCard;
  const PostEditorComponent = components?.PostEditor ?? LazyPostEditor;

  const backToListLabel = resolveLabel<KnitLabel>(backToList, m.postDetail.backToList);

  const handleDelete = async () => {
    if (!window.confirm(m.postList.confirmDeletePost)) return;
    const deleted = await deletePost();
    if (deleted && !onDeleted) {
      if (backHref) window.location.href = backHref;
      else window.history.back();
    }
  };

  const handleToggleStatus = async () => {
    const updated = await toggleStatus();
    if (updated) {
      setToast(
        updated.status === "published"
          ? m.postList.toastPostPublished
          : m.postList.toastPostUnpublished,
      );
    }
  };

  return (
    <>
      <KnitDefaultStyles />
      <div className={cn("knit-root knit-post-detail", className)}>
        <div className="knit-detail-nav">
          {backHref && !isHiddenLabel(backToListLabel) ? (
            <a href={backHref} className="knit-post-permalink">
              {backToListLabel}
            </a>
          ) : (
            // Keeps the session controls on the right (the nav spreads its children apart)
            <span />
          )}

          <div className="knit-detail-session">
            {isAuthenticated && user ? (
              <>
                <button
                  type="button"
                  className="knit-user-chip knit-author-trigger"
                  onClick={() => setActiveProfile(user)}
                >
                  <span className="knit-avatar knit-avatar-sm">
                    {user.image ? (
                      <img src={user.image} alt={user.name} />
                    ) : (
                      <span>{getInitials(user.name)}</span>
                    )}
                  </span>
                  <span>{user.name}</span>
                  {isOwner ? <span className="knit-badge-owner">Owner</span> : null}
                </button>
                <OwnerPanel.Trigger
                  className="knit-owner-trigger"
                  aria-label={m.ownerPanel.triggerAriaLabel}
                >
                  {({ hasAttention }) => (
                    <>
                      <KnitGearIcon />
                      {hasAttention ? (
                        <span className="knit-owner-trigger-dot" aria-hidden="true" />
                      ) : null}
                    </>
                  )}
                </OwnerPanel.Trigger>
                <Auth.Trigger mode="logout" className="knit-btn knit-btn-ghost knit-btn-xs">
                  {m.common.logout}
                </Auth.Trigger>
              </>
            ) : (
              <Auth.Trigger mode="login" className="knit-btn knit-btn-secondary knit-btn-xs">
                {({ isAuthenticating }) =>
                  isAuthenticating ? m.common.authenticating : m.common.login
                }
              </Auth.Trigger>
            )}
          </div>
        </div>

        {toast ? <output className="knit-toast">{toast}</output> : null}
        <PostDetail.Error className="knit-error" />

        {isEditing && canEdit && !user?.isBlocked ? (
          <KnitLazyBoundary onClose={() => setIsEditing(false)}>
            <Suspense fallback={null}>
              <PostEditorComponent
                {...postEditorProps}
                initialPost={post}
                onSaved={(saved) => {
                  const { slugChanged } = applySavedPost(saved);
                  setIsEditing(false);
                  setToast(m.postList.toastPostUpdated);
                  if (slugChanged && !onSlugChange && saved.slug) {
                    const nextHref = resolvePostHref(saved.slug, { postBasePath, getPostHref });
                    if (nextHref) {
                      window.history.replaceState(null, "", nextHref);
                    }
                  }
                }}
                onCancel={() => setIsEditing(false)}
              />
            </Suspense>
          </KnitLazyBoundary>
        ) : (
          <PostCardComponent
            post={canManageSite ? post : { ...post, adminLabels: undefined }}
            isOwner={isOwner}
            showCollection={false}
            // A blocked reader can delete their own posts but not edit them (the API returns 403 USER_BLOCKED)
            onEdit={canEdit && !user?.isBlocked ? () => setIsEditing(true) : undefined}
            onDelete={canModify ? () => void handleDelete() : undefined}
            onToggleStatus={
              can("content") && canModify && !writesPaused
                ? () => void handleToggleStatus()
                : undefined
            }
            onImageClick={(att: KnitAttachment) => setLightbox({ src: att.url, alt: att.alt })}
            onAuthorClick={(author) => setActiveProfile(author)}
            markdownComponents={markdownComponents}
          />
        )}

        {showSubscribe && !post.locked && post.status === "published" ? (
          <div className="knit-detail-subscribe">
            <SubscriptionButton
              targetType="post"
              targetId={post.id}
              isOwnPost={post.author.id === user?.id}
              spaceKey={post.space}
              postStatus={post.status}
            />
          </div>
        ) : null}

        {showThread && !post.locked ? (
          <KnitThreadSection
            post={post}
            refreshKey={commentsRefreshKey}
            onAuthorClick={(author) => setActiveProfile(author)}
            onReplyCountChange={syncCommentCount}
            components={threadComponents}
            editorVariant={commentEditorVariant}
          />
        ) : null}

        {children}

        {lightbox ? (
          <KnitImageLightbox
            src={lightbox.src}
            alt={lightbox.alt}
            onClose={() => setLightbox(null)}
          />
        ) : null}

        {activeProfile ? (
          <KnitLazyBoundary variant="modal" onClose={() => setActiveProfile(null)}>
            <Suspense fallback={null}>
              <LazyProfileModal
                userId={activeProfile.id}
                initialProfile={activeProfile}
                onClose={() => setActiveProfile(null)}
                onProfileUpdated={(updated) => {
                  syncAuthorProfile(updated);
                  setCommentsRefreshKey((k) => k + 1);
                }}
                onAccountDeleted={() => {
                  setCommentsRefreshKey((k) => k + 1);
                }}
              />
            </Suspense>
          </KnitLazyBoundary>
        ) : null}

        {/* The owner panel registers itself as the host when it mounts. Do not call useIsOwnerPanelHost here: this component would register first and the panel would never become the host */}
        {isOwnerPanelOpen ? (
          <KnitLazyBoundary variant="modal" onClose={closeOwnerPanel}>
            <Suspense fallback={null}>
              <LazyOwnerPanel postBasePath={postBasePath} getPostHref={getPostHref} />
            </Suspense>
          </KnitLazyBoundary>
        ) : null}
      </div>
    </>
  );
}

export function KnitPostDetail({
  initialPost,
  backHref,
  postBasePath,
  getPostHref,
  onSlugChange,
  onDeleted,
  showThread = false,
  showSubscribe = false,
  backToList,
  components,
  postEditorProps,
  commentEditorVariant,
  className,
  children,
}: KnitPostDetailProps) {
  return (
    <PostDetail.Root initialPost={initialPost} onSlugChange={onSlugChange} onDeleted={onDeleted}>
      <SiteAdmin.Root>
        <PostDetailInner
          backHref={backHref}
          postBasePath={postBasePath}
          getPostHref={getPostHref}
          onSlugChange={onSlugChange}
          onDeleted={onDeleted}
          showThread={showThread}
          showSubscribe={showSubscribe}
          backToList={backToList}
          components={components}
          postEditorProps={postEditorProps}
          commentEditorVariant={commentEditorVariant}
          className={className}
        >
          {children}
        </PostDetailInner>
      </SiteAdmin.Root>
    </PostDetail.Root>
  );
}
