"use client";

import {
  DEFAULT_KNIT_COLLECTION,
  type KnitActivePost,
  type KnitAttachment,
  type KnitAutoTagResolver,
  type KnitCollectionsResponse,
  type KnitPaginatedResponse,
  type KnitSpaceKey,
  type KnitUserProfile,
  normalizeCollection,
} from "@webbel/knit-core";
import {
  DEFAULT_EXCERPT_LENGTH,
  cn,
  formatDate,
  getInitials,
  normalizeExcerptLength,
  resolvePostHref,
  summarizeMarkdown,
  truncateExcerpt,
} from "@webbel/knit-ui-shared";
import { type ReactNode, Suspense, lazy, useCallback, useEffect, useMemo, useState } from "react";
import {
  useKnitCustomization,
  useKnitLocale,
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
import { PostList, usePostListContext } from "../primitives/PostList";
import { SiteAdmin, useSiteAdminContext } from "../primitives/SiteAdmin";
import { SubscriptionButton } from "../primitives/SubscriptionButton";
import { type KnitLabel, isHiddenLabel, resolveButtonLabel, resolveLabel } from "../utils/labels";
import { KnitActionMenu } from "./KnitActionMenu";
import { KnitDefaultStyles } from "./KnitDefaultStyles";
import { KnitGearIcon } from "./KnitGearIcon";
import { KnitImageLightbox } from "./KnitImageLightbox";
import { KnitLazyBoundary } from "./KnitLazyBoundary";
import { KnitMarkdown } from "./KnitMarkdown";
import { KnitPoweredBy } from "./KnitPoweredBy";
import { KnitSpaceWritePaused } from "./KnitSpaceWritePaused";
import {
  type KnitEmptyStateProps,
  type KnitPostBodyDisplay,
  type KnitPostCardProps,
  type KnitPostEditorFieldProps,
  type KnitUIComponents,
  useKnitUIComponents,
} from "./customization";

// The editor, the owner panel and the profile modal appear only after an action (pressing "new post",
// opening the panel, clicking a profile). Loading them lazily keeps them out of the first load of
// read-only sites.
const loadPostEditor = () =>
  import("./KnitPostEditor").then((mod) => ({ default: mod.KnitPostEditor }));
const LazyPostEditor = lazy(loadPostEditor);
const LazyOwnerPanel = lazy(() =>
  import("./KnitOwnerPanel").then((mod) => ({ default: mod.KnitOwnerPanel })),
);
const LazyProfileModal = lazy(() =>
  import("./KnitProfileModal").then((mod) => ({ default: mod.KnitProfileModal })),
);

function matchesCollectionPrefix(collection: string, prefix: string): boolean {
  return collection === prefix || collection.startsWith(`${prefix}/`);
}

function formatSubCollectionLabel(
  collection: string,
  prefix: string | null,
  formatDirect: (prefix: string) => string,
): string {
  if (!prefix) return collection;
  if (collection === prefix) return formatDirect(prefix);
  if (collection.startsWith(`${prefix}/`)) {
    return collection.slice(prefix.length + 1);
  }
  return collection;
}

/** An image written in the body, in the shape `onImageClick` takes */
function toBodyImageAttachment(src: string, alt?: string): KnitAttachment {
  return { id: src, key: src, url: src, contentType: "image/png", size: 0, alt };
}

export function KnitPostCard({
  post,
  postHref,
  onEdit,
  onDelete,
  onToggleStatus,
  onImageClick,
  onTagClick,
  onCollectionClick,
  onAuthorClick,
  markdownComponents,
  showCollection: showCollectionProp = true,
  showReadMore = true,
  showCommentCount = false,
  linkCommentCount = false,
  bodyDisplay = "full",
  excerptLength = DEFAULT_EXCERPT_LENGTH,
}: KnitPostCardProps) {
  const m = useKnitMessages();
  const locale = useKnitLocale();
  const isEdited = post.updatedAt !== post.createdAt && !post.locked;
  const showCollection =
    showCollectionProp &&
    !post.locked &&
    post.collection &&
    post.collection !== DEFAULT_KNIT_COLLECTION;
  // A locked post has no body: nothing is ever derived from it
  const isExcerpt = bodyDisplay === "excerpt" && !post.locked;
  const adminExcerpt = post.excerpt?.trim();
  // The body is parsed only for what the card lacks: the text (no admin excerpt) or an image (no attachments)
  const needsSummary = isExcerpt && (!adminExcerpt || post.attachments.length === 0);
  const maxLength = normalizeExcerptLength(excerptLength);
  const summary = useMemo(
    () => (needsSummary ? summarizeMarkdown(post.body, maxLength) : null),
    [needsSummary, post.body, maxLength],
  );
  const excerptText = isExcerpt
    ? adminExcerpt
      ? truncateExcerpt(adminExcerpt, maxLength)
      : summary?.text
    : undefined;
  // Attachments already give the card an image
  const leadImage = post.attachments.length === 0 ? summary?.image : undefined;

  return (
    <>
      <KnitDefaultStyles />
      <article className={cn("knit-post-card", post.status === "draft" && "knit-post-card-draft")}>
        <header className="knit-post-header">
          <div className="knit-post-meta">
            {onAuthorClick && !post.locked ? (
              <button
                type="button"
                className="knit-author-trigger"
                onClick={() => onAuthorClick(post.author)}
              >
                <span className="knit-avatar knit-avatar-sm">
                  {post.author.image ? (
                    <img src={post.author.image} alt={post.author.name} />
                  ) : (
                    <span>{getInitials(post.author.name)}</span>
                  )}
                </span>
                <span className="knit-post-author">{post.author.name}</span>
                {post.author.handle ? (
                  <span className="knit-post-handle">@{post.author.handle}</span>
                ) : null}
              </button>
            ) : (
              <>
                <span className="knit-post-author">{post.author.name}</span>
                {post.author.handle ? (
                  <span className="knit-post-handle">@{post.author.handle}</span>
                ) : null}
              </>
            )}
            {post.status === "draft" ? (
              <span className="knit-badge-draft">{m.common.draft}</span>
            ) : null}
          </div>

          {onToggleStatus || onEdit || onDelete ? (
            <KnitActionMenu
              items={[
                ...(onToggleStatus
                  ? [
                      {
                        key: "toggle",
                        label: post.status === "draft" ? m.postList.publish : m.postList.unpublish,
                        onSelect: () => onToggleStatus(post),
                      },
                    ]
                  : []),
                ...(onEdit
                  ? [{ key: "edit", label: m.common.edit, onSelect: () => onEdit(post) }]
                  : []),
                ...(onDelete
                  ? [
                      {
                        key: "delete",
                        label: m.common.delete,
                        onSelect: () => onDelete(post),
                        danger: true,
                      },
                    ]
                  : []),
              ]}
            />
          ) : null}
        </header>

        {post.title ? (
          <h2 className="knit-post-title">
            {postHref ? (
              <a href={postHref} className="knit-post-title-link">
                {post.title}
              </a>
            ) : (
              post.title
            )}
          </h2>
        ) : null}

        {post.locked ? (
          // Headline only: the body is not returned. Show only the admin-written excerpt, if any
          <div className="knit-post-locked">
            <p className="knit-post-locked-label">
              🔒{" "}
              {
                // Headline only in a members-only space. Do not show "Members only" for `participants` spaces or hidden drafts
                post.status === "published" && (post.readableBy ?? "members") === "members"
                  ? m.postList.lockedLabel
                  : m.postList.unavailableLabel
              }
            </p>
            {post.excerpt ? <p className="knit-post-excerpt">{post.excerpt}</p> : null}
          </div>
        ) : isExcerpt ? (
          excerptText ? (
            <p className="knit-post-excerpt">{excerptText}</p>
          ) : null
        ) : (
          <KnitMarkdown
            content={post.body}
            components={markdownComponents}
            onImageClick={(src, alt) => onImageClick?.(toBodyImageAttachment(src, alt))}
          />
        )}

        {leadImage ? (
          <div className="knit-attachments-grid knit-attachments-single">
            <button
              type="button"
              className="knit-attachment-item"
              onClick={() => onImageClick?.(toBodyImageAttachment(leadImage.url, leadImage.alt))}
            >
              <img src={leadImage.url} alt={leadImage.alt ?? ""} loading="lazy" />
            </button>
          </div>
        ) : null}

        {!post.locked && post.attachments.length > 0 ? (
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

        {post.adminLabels && post.adminLabels.length > 0 ? (
          // Admin labels: the API returns them to site admins only (readers never see them)
          <ul className="knit-post-admin-labels" aria-label={m.postEditor.adminLabelsLabel}>
            {post.adminLabels.map((label) => (
              <li key={label} className="knit-post-admin-label">
                {label}
              </li>
            ))}
          </ul>
        ) : null}

        {!post.locked && post.tags && post.tags.length > 0 ? (
          <div className="knit-post-tags">
            {post.tags.map((tag) =>
              onTagClick ? (
                <button
                  key={tag}
                  type="button"
                  className="knit-post-tag knit-post-tag-clickable"
                  onClick={() => onTagClick(tag)}
                >
                  #{tag}
                </button>
              ) : (
                <span key={tag} className="knit-post-tag">
                  #{tag}
                </span>
              ),
            )}
          </div>
        ) : null}

        <footer className="knit-post-footer">
          {postHref && (showReadMore || (isExcerpt && !post.title)) ? (
            <a href={postHref} className="knit-post-permalink">
              {m.postList.viewDetail}
            </a>
          ) : null}
          <div className="knit-post-footer-meta">
            <time dateTime={post.publishedAt ?? post.createdAt}>
              {formatDate(post.publishedAt ?? post.createdAt, locale)}
            </time>
            {showCollection ? (
              onCollectionClick ? (
                <button
                  type="button"
                  className="knit-badge-collection knit-badge-clickable"
                  onClick={() => onCollectionClick(post.collection)}
                >
                  {post.collection}
                </button>
              ) : (
                <span className="knit-badge-collection">{post.collection}</span>
              )
            ) : null}
            {isEdited ? <span className="knit-badge-muted">{m.common.edited}</span> : null}
          </div>
          {showCommentCount && !post.locked && typeof post.replyCount === "number" ? (
            postHref && linkCommentCount ? (
              <a
                href={`${postHref}#comments`}
                className="knit-post-comment-count knit-post-comment-link"
              >
                {m.postList.commentCount(post.replyCount)}
              </a>
            ) : (
              <span className="knit-post-comment-count">
                {m.postList.commentCount(post.replyCount)}
              </span>
            )
          ) : null}
        </footer>
      </article>
    </>
  );
}

export function KnitEmptyState({ isOwner, onCreateClick }: KnitEmptyStateProps) {
  const m = useKnitMessages();
  return (
    <>
      <KnitDefaultStyles />
      <div className="knit-empty-state">
        <p className="knit-empty-title">{m.postList.emptyTitle}</p>
        {isOwner ? (
          <>
            <p className="knit-empty-desc">{m.postList.emptyOwnerDesc}</p>
            {onCreateClick ? (
              <button type="button" className="knit-btn knit-btn-primary" onClick={onCreateClick}>
                {m.postList.emptyOwnerCta}
              </button>
            ) : null}
          </>
        ) : (
          <p className="knit-empty-desc">{m.postList.emptyVisitorDesc}</p>
        )}
      </div>
    </>
  );
}

export interface KnitPostListProps {
  /** Key of the space to show (required). Spaces are created in the Console. A `default` space is created with the site */
  space: KnitSpaceKey;
  initialPosts?: KnitPaginatedResponse<KnitActivePost>;
  initialCollections?: KnitCollectionsResponse;
  /** Show only this collection, and attach it to new posts automatically (exact match, fixed) */
  collection?: string;
  /** Show everything under this parent hierarchy, with a sub-collection filter bar and a sub-hierarchy picker */
  collectionPrefix?: string;
  /** Initial tag filter */
  tag?: string;
  /** Custom auto-tag function for creating and editing posts */
  resolveAutoTags?: KnitAutoTagResolver;
  /** Base path for individual posts, safe to pass from a Server Component No default: without it (and `getPostHref`), no post links are built */
  postBasePath?: string;
  /** Use when passing a custom URL builder from a Client Component */
  getPostHref?: (slug: string) => string;
  /** Whether to show the auth and owner management toolbar (default: true) */
  showToolbar?: boolean;
  /**
   * Whether each card shows a "Read more" link to the post page (default: true). The title still links there.
   * With `bodyDisplay="excerpt"`, posts without a title show the link even when this is `false`
   */
  showReadMore?: boolean;
  /**
   * `"full"` (default) shows whole bodies, `"excerpt"` short plain-text excerpts. With `"excerpt"`, also pass
   * `postBasePath` or `getPostHref`, or readers cannot reach the full text. It changes the display only:
   * the body is still in the list data (and in the HTML if you pass `initialPosts`)
   */
  bodyDisplay?: KnitPostBodyDisplay;
  /**
   * Longest excerpt shown with `bodyDisplay="excerpt"` (default: 160), in code points, ellipsis included.
   * Applies to admin-written and body-built excerpts. Ignored in `"full"` mode. A value that is not a finite
   * number of 1 or more falls back to 160; fractions are floored. Locked posts are unaffected
   */
  excerptLength?: number;
  /** Whether each card shows its comment count (default: false) */
  showCommentCount?: boolean;
  /** Makes the comment count a link to the comments on the post page (default: false). Needs `showCommentCount` */
  linkCommentCount?: boolean;
  pageSize?: number;
  /** Show the subscribe (update notifications) button in the toolbar (default: false) */
  showSubscribe?: boolean;
  /** Overrides parts of this list (`PostCard`, `EmptyState`, `PostEditor`). Takes precedence over `UIProvider`. */
  components?: Pick<KnitUIComponents, "PostCard" | "EmptyState" | "PostEditor">;
  /**
   * Field visibility, preset values and the draft button for the editor this list opens
   * (new posts and edits). Forwarded to the default or custom `PostEditor`
   */
  postEditorProps?: KnitPostEditorFieldProps;
  className?: string;
  /**
   * Heading in the toolbar, shown only while no one is signed in (a signed-in reader sees their
   * own chip instead). Defaults to the site name, then `messages.postList.defaultTitle`.
   * `null` hides it
   */
  title?: KnitLabel;
  /** Text of the new-post button. Takes precedence over `messages.postList.newPost` */
  newPost?: ReactNode;
  /** Text of the load-more button. Takes precedence over `messages.postList.loadMore` */
  loadMore?: ReactNode;
  /**
   * Text of the "all" filter pill. Takes precedence over `messages.postList.allCollections`
   * (and over `messages.postList.prefixAllCollections` under `collectionPrefix`)
   */
  allCollections?: ReactNode;
}

type PostListTexts = Pick<KnitPostListProps, "title" | "newPost" | "loadMore" | "allCollections">;

function PostListInner({
  resolveAutoTags,
  postBasePath,
  getPostHref,
  showToolbar,
  showSubscribe,
  showReadMore,
  bodyDisplay,
  excerptLength,
  showCommentCount,
  linkCommentCount,
  components: componentsProp,
  postEditorProps,
  className,
  title,
  newPost,
  loadMore,
  allCollections,
}: {
  resolveAutoTags?: KnitAutoTagResolver;
  postBasePath?: string;
  getPostHref?: (slug: string) => string;
  showToolbar: boolean;
  showSubscribe: boolean;
  showReadMore: boolean;
  bodyDisplay: KnitPostBodyDisplay;
  excerptLength: number;
  showCommentCount: boolean;
  linkCommentCount: boolean;
  components?: Pick<KnitUIComponents, "PostCard" | "EmptyState" | "PostEditor">;
  postEditorProps?: KnitPostEditorFieldProps;
  className?: string;
} & PostListTexts) {
  const site = useKnitSite();
  const { user, isAuthenticated, isOwner, canManageSite, can } = useKnitSession();
  // Who can write posts here (owner, developer, editor, writer) and who can touch other people's posts
  const canAuthor = can("content");
  const canEditOthers = can("content-others");
  const { spaces, getSpace } = useKnitSpaces();
  // The plan has paused writes to this post's space: creating and updating are refused (403 PLAN_LIMIT_SPACES), deleting is not
  const isWritePaused = (p: { space: string }) => isKnitSpacePlanLocked(site, getSpace(p.space));
  // A non-admin writer (the author in a space writable by non-admins) can edit and delete their own posts
  // A headline-only (locked) post has no body. Show no edit, delete or publish toggle, owner included (so it is not overwritten with an empty body)
  const canModifyPost = (p: KnitActivePost) =>
    p.locked !== true &&
    (canEditOthers ||
      (user !== null &&
        p.authorId === user.id &&
        (canAuthor || (getSpace(p.space)?.writableBy ?? "admins") !== "admins")));
  // Editing drafts is for site admins only (the API refuses edits to a demoted editor's drafts. Deleting is allowed)
  const canEditPost = (p: KnitActivePost) =>
    canModifyPost(p) && !isWritePaused(p) && (can("content") || p.status === "published");
  const { markdownComponents } = useKnitCustomization();
  const components = useKnitUIComponents(componentsProp);
  const m = useKnitMessages();
  const titleLabel = resolveLabel<KnitLabel>(title, site?.name ?? m.postList.defaultTitle);

  const {
    space,
    posts,
    hasMore,
    error: postsError,
    collections,
    tags,
    fixedCollection,
    normalizedPrefix,
    filterableCollections,
    showFilterBar,
    selectedCollection,
    selectedTag,
    selectCollection,
    selectTag,
    reload,
    upsertPost,
    deletePost,
    togglePostStatus,
  } = usePostListContext();
  const writesPaused = isKnitSpacePlanLocked(site, getSpace(space));
  // Who can start a new root post here: site writers, any signed-in reader when the space is `signedIn`-writable,
  // or a member (audience) when it is `members`-writable (a blocked reader cannot post: the API returns 403 USER_BLOCKED)
  const writableBy = getSpace(space)?.writableBy;
  const canCreate =
    canAuthor ||
    (isAuthenticated &&
      !user?.isBlocked &&
      (writableBy === "signedIn" || (writableBy === "members" && user?.isAudience === true)));
  // Fetch the default editor ahead of the click so "new post" opens without waiting. Visitors who cannot
  // post, paused spaces and sites that replace the editor never do. A failed prefetch is not an error: the
  // click loads it again
  const prefetchEditor = canCreate && !writesPaused && !user?.isBlocked && !components?.PostEditor;
  useEffect(() => {
    if (prefetchEditor) loadPostEditor().catch(() => {});
  }, [prefetchEditor]);

  const { error: adminError } = useSiteAdminContext();
  const { isOpen: isOwnerPanelOpen, close: closeOwnerPanel } = useKnitOwnerPanel();

  const [showComposer, setShowComposer] = useState(false);
  const [editingPost, setEditingPost] = useState<KnitActivePost | null>(null);
  const [lightbox, setLightbox] = useState<{ src: string; alt?: string } | null>(null);
  const [activeProfile, setActiveProfile] = useState<KnitUserProfile | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3500);
  }, []);

  useEffect(() => {
    if (!canCreate) {
      setShowComposer(false);
      setEditingPost(null);
    }
  }, [canCreate]);

  // If the reader logs out, switches user or is blocked while editing their post, close the edit form
  useOnSessionChange(() => {
    setEditingPost(null);
    setLightbox(null);
    setActiveProfile(null);
  });

  const handleSaved = (saved: KnitActivePost) => {
    const isEdit = Boolean(editingPost);
    upsertPost(saved, isEdit);
    setShowComposer(false);
    setEditingPost(null);
    showToast(
      saved.status === "draft"
        ? m.postList.toastDraftSaved
        : isEdit
          ? m.postList.toastPostUpdated
          : m.postList.toastPostPublished,
    );
  };

  const handleDelete = async (target: KnitActivePost) => {
    if (!window.confirm(m.postList.confirmDeletePost)) return;
    const deleted = await deletePost(target.id);
    if (deleted) {
      showToast(m.postList.toastPostDeleted);
    }
  };

  const handleToggleStatus = async (target: KnitActivePost) => {
    const updated = await togglePostStatus(target);
    if (updated) {
      showToast(
        updated.status === "published"
          ? m.postList.toastPostPublished
          : m.postList.toastPostUnpublished,
      );
    }
  };

  const PostCardComponent = components?.PostCard ?? KnitPostCard;
  const PostEditorComponent = components?.PostEditor ?? LazyPostEditor;
  const EmptyStateComponent = components?.EmptyState ?? KnitEmptyState;
  const error = postsError ?? adminError;

  return (
    <>
      <KnitDefaultStyles />
      <section className={cn("knit-root knit-post-list-root", className)}>
        {showToolbar ? (
          <div className="knit-toolbar">
            <div className="knit-toolbar-left">
              {isAuthenticated && user ? (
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
              ) : isHiddenLabel(titleLabel) ? null : (
                <span className="knit-muted">{titleLabel}</span>
              )}
              {/* The collection the list targets is management info, so show it to the owner only */}
              {isOwner ? (
                fixedCollection ? (
                  <span className="knit-badge-collection">{fixedCollection}</span>
                ) : normalizedPrefix ? (
                  <span className="knit-badge-collection">{normalizedPrefix}/*</span>
                ) : null
              ) : null}
            </div>

            <div className="knit-toolbar-actions">
              {showSubscribe
                ? (() => {
                    // Wait until spaces load when a space is specified so it does not briefly fall back to site subscription.
                    if (space && spaces === null) return null;
                    const activeSpace = space ? getSpace(space) : null;
                    if (activeSpace?.id) {
                      return (
                        <SubscriptionButton
                          targetType="space"
                          targetId={activeSpace.id}
                          spaceKey={activeSpace.key}
                        />
                      );
                    }
                    if (!space && site?.id) {
                      return <SubscriptionButton targetType="site" targetId={site.id} />;
                    }
                    return null;
                  })()
                : null}
              {canCreate && !writesPaused ? (
                <button
                  type="button"
                  className="knit-btn knit-btn-primary knit-btn-sm"
                  onClick={() => {
                    setEditingPost(null);
                    setShowComposer((prev) => !prev);
                  }}
                >
                  {showComposer ? m.common.close : resolveButtonLabel(newPost, m.postList.newPost)}
                </button>
              ) : null}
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

              <Auth.Trigger mode="login" className="knit-btn knit-btn-secondary knit-btn-sm">
                {({ isAuthenticating }) =>
                  isAuthenticating ? m.common.authenticating : m.common.login
                }
              </Auth.Trigger>
              <Auth.Trigger mode="logout" className="knit-btn knit-btn-ghost knit-btn-sm">
                {m.common.logout}
              </Auth.Trigger>
            </div>
          </div>
        ) : null}

        {showFilterBar ? (
          <section className="knit-filter-bar" aria-label={m.postList.filterBarAriaLabel}>
            {!fixedCollection && filterableCollections.length > 0 ? (
              <div className="knit-filter-group">
                <button
                  type="button"
                  className={cn(
                    "knit-filter-pill",
                    selectedCollection === null && "knit-filter-pill-active",
                  )}
                  onClick={() => selectCollection(null)}
                >
                  {resolveButtonLabel(
                    allCollections,
                    normalizedPrefix
                      ? m.postList.prefixAllCollections(normalizedPrefix)
                      : m.postList.allCollections,
                  )}
                </button>
                {filterableCollections.map((item) => {
                  const normalized = normalizeCollection(item.collection);
                  const isActive = selectedCollection === normalized;
                  return (
                    <button
                      key={normalized}
                      type="button"
                      className={cn("knit-filter-pill", isActive && "knit-filter-pill-active")}
                      onClick={() => selectCollection(isActive ? null : normalized)}
                    >
                      <span>
                        {formatSubCollectionLabel(
                          normalized,
                          normalizedPrefix,
                          m.postList.prefixDirectCollection,
                        )}
                      </span>
                      <span className="knit-suggestion-count">{item.count}</span>
                    </button>
                  );
                })}
              </div>
            ) : null}

            {selectedTag ? (
              <div className="knit-filter-active-tag">
                <span className="knit-muted">{m.postList.tagFilterLabel}</span>
                <button
                  type="button"
                  className="knit-filter-pill knit-filter-pill-active"
                  onClick={() => selectTag(null)}
                >
                  #{selectedTag} ×
                </button>
              </div>
            ) : null}
          </section>
        ) : null}

        {toast ? <output className="knit-toast">{toast}</output> : null}
        {error ? <p className="knit-error">{error}</p> : null}

        {writesPaused && canManageSite ? <KnitSpaceWritePaused /> : null}

        {canCreate && showComposer && !editingPost && !writesPaused ? (
          <div className="knit-composer-wrap">
            <KnitLazyBoundary onClose={() => setShowComposer(false)}>
              <Suspense fallback={null}>
                <PostEditorComponent
                  {...postEditorProps}
                  space={space}
                  lockedCollection={fixedCollection ?? undefined}
                  collectionPrefix={normalizedPrefix ?? undefined}
                  defaultCollection={selectedCollection ?? normalizedPrefix ?? undefined}
                  availableCollections={collections}
                  availableTags={tags}
                  resolveAutoTags={resolveAutoTags}
                  onSaved={handleSaved}
                  onCancel={() => setShowComposer(false)}
                />
              </Suspense>
            </KnitLazyBoundary>
          </div>
        ) : null}

        <PostList.Loading>
          <p className="knit-muted">{m.common.loading}</p>
        </PostList.Loading>

        <PostList.Empty>
          <EmptyStateComponent
            // `isOwner` of the empty state means "can write posts here" (site writers, or any signed-in reader in a `signedIn`-writable space)
            isOwner={canCreate}
            onCreateClick={canCreate && !writesPaused ? () => setShowComposer(true) : undefined}
          />
        </PostList.Empty>

        {posts.length > 0 ? (
          <div className="knit-post-list">
            <PostList.Feed>
              {(post) =>
                editingPost?.id === post.id ? (
                  <KnitLazyBoundary key={post.id} onClose={() => setEditingPost(null)}>
                    <Suspense fallback={null}>
                      <PostEditorComponent
                        {...postEditorProps}
                        space={space}
                        initialPost={post}
                        lockedCollection={fixedCollection ?? undefined}
                        collectionPrefix={normalizedPrefix ?? undefined}
                        availableCollections={collections}
                        availableTags={tags}
                        resolveAutoTags={resolveAutoTags}
                        onSaved={handleSaved}
                        onCancel={() => setEditingPost(null)}
                      />
                    </Suspense>
                  </KnitLazyBoundary>
                ) : (
                  <PostCardComponent
                    key={post.id}
                    // Show admin labels to site admins only (also not values left after logout or a failed refetch)
                    post={canManageSite ? post : { ...post, adminLabels: undefined }}
                    postHref={resolvePostHref(post.slug ?? post.id, { postBasePath, getPostHref })}
                    isOwner={isOwner}
                    showCollection={!fixedCollection}
                    showReadMore={showReadMore}
                    bodyDisplay={bodyDisplay}
                    excerptLength={excerptLength}
                    showCommentCount={showCommentCount}
                    linkCommentCount={linkCommentCount}
                    // A blocked reader can delete their own posts but not edit them (the API returns 403 USER_BLOCKED)
                    onEdit={
                      canEditPost(post) && !user?.isBlocked ? (p) => setEditingPost(p) : undefined
                    }
                    onDelete={canModifyPost(post) ? (p) => void handleDelete(p) : undefined}
                    onToggleStatus={
                      canAuthor && canModifyPost(post) && !isWritePaused(post)
                        ? (p) => void handleToggleStatus(p)
                        : undefined
                    }
                    onImageClick={(att: KnitAttachment) =>
                      setLightbox({ src: att.url, alt: att.alt })
                    }
                    onAuthorClick={(author) => setActiveProfile(author)}
                    onTagClick={(clickedTag) =>
                      selectTag(
                        selectedTag?.toLowerCase() === clickedTag.toLowerCase() ? null : clickedTag,
                      )
                    }
                    onCollectionClick={
                      !fixedCollection
                        ? (clickedCol) => {
                            const normalized = normalizeCollection(clickedCol);
                            if (
                              !normalizedPrefix ||
                              matchesCollectionPrefix(normalized, normalizedPrefix)
                            ) {
                              selectCollection(
                                selectedCollection === normalized ? null : normalized,
                              );
                            }
                          }
                        : undefined
                    }
                    markdownComponents={markdownComponents}
                  />
                )
              }
            </PostList.Feed>
          </div>
        ) : null}

        {hasMore ? (
          <div className="knit-pagination">
            <PostList.LoadMore className="knit-btn knit-btn-secondary">
              {({ isLoading }) =>
                isLoading ? m.common.loading : resolveButtonLabel(loadMore, m.postList.loadMore)
              }
            </PostList.LoadMore>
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
          <KnitLazyBoundary variant="modal" onClose={() => setActiveProfile(null)}>
            <Suspense fallback={null}>
              <LazyProfileModal
                userId={activeProfile.id}
                initialProfile={activeProfile}
                onClose={() => setActiveProfile(null)}
                onProfileUpdated={() => {
                  void reload();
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
      </section>
    </>
  );
}

export function KnitPostList({
  space,
  initialPosts,
  initialCollections,
  collection,
  collectionPrefix,
  tag,
  resolveAutoTags,
  postBasePath,
  getPostHref,
  showToolbar = true,
  showSubscribe = false,
  showReadMore = true,
  bodyDisplay = "full",
  excerptLength = DEFAULT_EXCERPT_LENGTH,
  showCommentCount = false,
  linkCommentCount = false,
  pageSize = 10,
  components,
  postEditorProps,
  className,
  title,
  newPost,
  loadMore,
  allCollections,
}: KnitPostListProps) {
  return (
    <PostList.Root
      space={space}
      initialPosts={initialPosts}
      initialCollections={initialCollections}
      collection={collection}
      collectionPrefix={collectionPrefix}
      tag={tag}
      pageSize={pageSize}
    >
      <SiteAdmin.Root enableAdminShortcut>
        <PostListInner
          resolveAutoTags={resolveAutoTags}
          postBasePath={postBasePath}
          getPostHref={getPostHref}
          showToolbar={showToolbar}
          showSubscribe={showSubscribe}
          showReadMore={showReadMore}
          bodyDisplay={bodyDisplay}
          // Normalized here so that a custom `PostCard` gets the same length as the default one
          excerptLength={normalizeExcerptLength(excerptLength)}
          showCommentCount={showCommentCount}
          linkCommentCount={linkCommentCount}
          components={components}
          postEditorProps={postEditorProps}
          className={className}
          title={title}
          newPost={newPost}
          loadMore={loadMore}
          allCollections={allCollections}
        />
      </SiteAdmin.Root>
    </PostList.Root>
  );
}
