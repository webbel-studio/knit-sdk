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
import {
  For,
  type JSX,
  Show,
  createEffect,
  createMemo,
  createSignal,
  lazy,
  onCleanup,
} from "solid-js";
import { Dynamic } from "solid-js/web";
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
import { preloadKnitMarkdownEditor } from "../primitives/ComposerEditor";
import { OwnerPanel } from "../primitives/OwnerPanel";
import { PostList, usePostListContext } from "../primitives/PostList";
import { SiteAdmin, useSiteAdminContext } from "../primitives/SiteAdmin";
import { SubscriptionButton } from "../primitives/SubscriptionButton";
import { type KnitLabel, isHiddenLabel, resolveButtonLabel, resolveLabel } from "../utils/labels";
import { KnitActionMenu, type KnitActionMenuItem } from "./KnitActionMenu";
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
const LazyPostEditor = lazy(() =>
  import("./KnitPostEditor").then((mod) => ({ default: mod.KnitPostEditor })),
);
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

export function KnitPostCard(props: KnitPostCardProps) {
  const m = useKnitMessages();
  const locale = useKnitLocale();
  const isEdited = () => props.post.updatedAt !== props.post.createdAt && !props.post.locked;
  const showCollection = () =>
    (props.showCollection ?? true) &&
    !props.post.locked &&
    Boolean(props.post.collection) &&
    props.post.collection !== DEFAULT_KNIT_COLLECTION;
  // A locked post has no body: nothing is ever derived from it
  const isExcerpt = () => (props.bodyDisplay ?? "full") === "excerpt" && !props.post.locked;
  const adminExcerpt = () => props.post.excerpt?.trim() ?? "";
  // The body is parsed only for what the card lacks: the text (no admin excerpt) or an image (no attachments)
  const needsSummary = () =>
    isExcerpt() && (!adminExcerpt() || props.post.attachments.length === 0);
  const maxLength = () => normalizeExcerptLength(props.excerptLength ?? DEFAULT_EXCERPT_LENGTH);
  const summary = createMemo(() =>
    needsSummary() ? summarizeMarkdown(props.post.body, maxLength()) : null,
  );
  const excerptText = () => {
    if (!isExcerpt()) return undefined;
    const ae = adminExcerpt();
    return ae ? truncateExcerpt(ae, maxLength()) : summary()?.text;
  };
  // Attachments already give the card an image
  const leadImage = () => (props.post.attachments.length === 0 ? summary()?.image : undefined);

  const menuItems = (): KnitActionMenuItem[] => {
    const post = props.post;
    return [
      ...(props.onToggleStatus
        ? [
            {
              key: "toggle",
              label: post.status === "draft" ? m.postList.publish : m.postList.unpublish,
              onSelect: () => props.onToggleStatus?.(post),
            },
          ]
        : []),
      ...(props.onEdit
        ? [{ key: "edit", label: m.common.edit, onSelect: () => props.onEdit?.(post) }]
        : []),
      ...(props.onDelete
        ? [
            {
              key: "delete",
              label: m.common.delete,
              onSelect: () => props.onDelete?.(post),
              danger: true,
            },
          ]
        : []),
    ];
  };

  return (
    <>
      <KnitDefaultStyles />
      <article
        class={cn("knit-post-card", props.post.status === "draft" && "knit-post-card-draft")}
      >
        <header class="knit-post-header">
          <div class="knit-post-meta">
            <Show
              when={props.onAuthorClick && !props.post.locked}
              fallback={
                <>
                  <span class="knit-post-author">{props.post.author.name}</span>
                  <Show when={props.post.author.handle}>
                    <span class="knit-post-handle">@{props.post.author.handle}</span>
                  </Show>
                </>
              }
            >
              <button
                type="button"
                class="knit-author-trigger"
                onClick={() => props.onAuthorClick?.(props.post.author)}
              >
                <span class="knit-avatar knit-avatar-sm">
                  <Show
                    when={props.post.author.image}
                    fallback={<span>{getInitials(props.post.author.name)}</span>}
                  >
                    {(image) => <img src={image()} alt={props.post.author.name} />}
                  </Show>
                </span>
                <span class="knit-post-author">{props.post.author.name}</span>
                <Show when={props.post.author.handle}>
                  <span class="knit-post-handle">@{props.post.author.handle}</span>
                </Show>
              </button>
            </Show>
            <Show when={props.post.status === "draft"}>
              <span class="knit-badge-draft">{m.common.draft}</span>
            </Show>
          </div>

          <Show when={props.onToggleStatus || props.onEdit || props.onDelete}>
            <KnitActionMenu items={menuItems()} />
          </Show>
        </header>

        <Show when={props.post.title}>
          {(title) => (
            <h2 class="knit-post-title">
              <Show when={props.postHref} fallback={title()}>
                {(href) => (
                  <a href={href()} class="knit-post-title-link">
                    {title()}
                  </a>
                )}
              </Show>
            </h2>
          )}
        </Show>

        <Show
          when={!props.post.locked}
          fallback={
            // Headline only: the body is not returned. Show only the admin-written excerpt, if any
            <div class="knit-post-locked">
              <p class="knit-post-locked-label">
                🔒{" "}
                {
                  // Headline only in a members-only space. Do not show "Members only" for `participants` spaces or hidden drafts
                  props.post.status === "published" &&
                  (props.post.readableBy ?? "members") === "members"
                    ? m.postList.lockedLabel
                    : m.postList.unavailableLabel
                }
              </p>
              <Show when={props.post.excerpt}>
                <p class="knit-post-excerpt">{props.post.excerpt}</p>
              </Show>
            </div>
          }
        >
          <Show
            when={isExcerpt()}
            fallback={
              <KnitMarkdown
                content={props.post.body}
                components={props.markdownComponents}
                onImageClick={(src, alt) => props.onImageClick?.(toBodyImageAttachment(src, alt))}
              />
            }
          >
            <Show when={excerptText()}>
              <p class="knit-post-excerpt">{excerptText()}</p>
            </Show>
          </Show>
        </Show>

        <Show when={leadImage()}>
          {(img) => (
            <div class="knit-attachments-grid knit-attachments-single">
              <button
                type="button"
                class="knit-attachment-item"
                onClick={() => props.onImageClick?.(toBodyImageAttachment(img().url, img().alt))}
              >
                <img src={img().url} alt={img().alt ?? ""} loading="lazy" />
              </button>
            </div>
          )}
        </Show>

        <Show when={!props.post.locked && props.post.attachments.length > 0}>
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

        <Show when={props.post.adminLabels && props.post.adminLabels.length > 0}>
          {/* Admin labels: the API returns them to site admins only (readers never see them) */}
          <ul class="knit-post-admin-labels" aria-label={m.postEditor.adminLabelsLabel}>
            <For each={props.post.adminLabels}>
              {(label) => <li class="knit-post-admin-label">{label}</li>}
            </For>
          </ul>
        </Show>

        <Show when={!props.post.locked && props.post.tags && props.post.tags.length > 0}>
          <div class="knit-post-tags">
            <For each={props.post.tags}>
              {(tag) => (
                <Show when={props.onTagClick} fallback={<span class="knit-post-tag">#{tag}</span>}>
                  <button
                    type="button"
                    class="knit-post-tag knit-post-tag-clickable"
                    onClick={() => props.onTagClick?.(tag)}
                  >
                    #{tag}
                  </button>
                </Show>
              )}
            </For>
          </div>
        </Show>

        <footer class="knit-post-footer">
          <Show
            when={
              props.postHref && ((props.showReadMore ?? true) || (isExcerpt() && !props.post.title))
                ? props.postHref
                : undefined
            }
          >
            {(href) => (
              <a href={href()} class="knit-post-permalink">
                {m.postList.viewDetail}
              </a>
            )}
          </Show>
          <div class="knit-post-footer-meta">
            <time dateTime={props.post.publishedAt ?? props.post.createdAt}>
              {formatDate(props.post.publishedAt ?? props.post.createdAt, locale())}
            </time>
            <Show when={showCollection()}>
              <Show
                when={props.onCollectionClick}
                fallback={<span class="knit-badge-collection">{props.post.collection}</span>}
              >
                <button
                  type="button"
                  class="knit-badge-collection knit-badge-clickable"
                  onClick={() => props.onCollectionClick?.(props.post.collection)}
                >
                  {props.post.collection}
                </button>
              </Show>
            </Show>
            <Show when={isEdited()}>
              <span class="knit-badge-muted">{m.common.edited}</span>
            </Show>
          </div>
          <Show
            when={
              props.showCommentCount &&
              !props.post.locked &&
              typeof props.post.replyCount === "number"
            }
          >
            <Show
              when={props.postHref && props.linkCommentCount ? props.postHref : undefined}
              fallback={
                <span class="knit-post-comment-count">
                  {m.postList.commentCount(props.post.replyCount ?? 0)}
                </span>
              }
            >
              {(href) => (
                <a
                  href={`${href()}#comments`}
                  class="knit-post-comment-count knit-post-comment-link"
                >
                  {m.postList.commentCount(props.post.replyCount ?? 0)}
                </a>
              )}
            </Show>
          </Show>
        </footer>
      </article>
    </>
  );
}

export function KnitEmptyState(props: KnitEmptyStateProps) {
  const m = useKnitMessages();
  return (
    <>
      <KnitDefaultStyles />
      <div class="knit-empty-state">
        <p class="knit-empty-title">{m.postList.emptyTitle}</p>
        <Show
          when={props.isOwner}
          fallback={<p class="knit-empty-desc">{m.postList.emptyVisitorDesc}</p>}
        >
          <p class="knit-empty-desc">{m.postList.emptyOwnerDesc}</p>
          <Show when={props.onCreateClick}>
            <button
              type="button"
              class="knit-btn knit-btn-primary"
              onClick={() => props.onCreateClick?.()}
            >
              {m.postList.emptyOwnerCta}
            </button>
          </Show>
        </Show>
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
  /** Show the subscribe (update notifications) button in the toolbar (default: false) */
  showSubscribe?: boolean;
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
  /** Overrides parts of this list (`PostCard`, `EmptyState`, `PostEditor`). Takes precedence over `UIProvider`. */
  components?: Pick<KnitUIComponents, "PostCard" | "EmptyState" | "PostEditor">;
  /**
   * Field visibility, preset values and the draft button for the editor this list opens
   * (new posts and edits). Forwarded to the default or custom `PostEditor`
   */
  postEditorProps?: KnitPostEditorFieldProps;
  class?: string;
  /** Also accepted for copy-paste parity with React; merged into `class` */
  className?: string;
  /**
   * Heading in the toolbar, shown only while no one is signed in (a signed-in reader sees their
   * own chip instead). Defaults to the site name, then `messages.postList.defaultTitle`.
   * `null` hides it
   */
  title?: KnitLabel;
  /** Text of the new-post button. Takes precedence over `messages.postList.newPost` */
  newPost?: JSX.Element;
  /** Text of the load-more button. Takes precedence over `messages.postList.loadMore` */
  loadMore?: JSX.Element;
  /**
   * Text of the "all" filter pill. Takes precedence over `messages.postList.allCollections`
   * (and over `messages.postList.prefixAllCollections` under `collectionPrefix`)
   */
  allCollections?: JSX.Element;
}

type PostListInnerProps = Omit<
  KnitPostListProps,
  | "space"
  | "initialPosts"
  | "initialCollections"
  | "collection"
  | "collectionPrefix"
  | "tag"
  | "pageSize"
> & {
  showToolbar: boolean;
  showSubscribe: boolean;
  showReadMore: boolean;
  bodyDisplay: KnitPostBodyDisplay;
  excerptLength: number;
  showCommentCount: boolean;
  linkCommentCount: boolean;
};

function PostListInner(props: PostListInnerProps) {
  const site = useKnitSite();
  const session = useKnitSession();
  // Who can write posts here (owner, developer, editor, writer) and who can touch other people's posts
  const canAuthor = () => session.can("content");
  const canEditOthers = () => session.can("content-others");
  const spacesState = useKnitSpaces();
  // The plan has paused writes to this post's space: creating and updating are refused (403 PLAN_LIMIT_SPACES), deleting is not
  const isWritePaused = (p: { space: string }) =>
    isKnitSpacePlanLocked(site(), spacesState.getSpace(p.space));
  // A non-admin writer (the author in a space writable by non-admins) can edit and delete their own posts
  // A headline-only (locked) post has no body. Show no edit, delete or publish toggle, owner included (so it is not overwritten with an empty body)
  const canModifyPost = (p: KnitActivePost) =>
    p.locked !== true &&
    (canEditOthers() ||
      (session.user !== null &&
        p.authorId === session.user.id &&
        (canAuthor() || (spacesState.getSpace(p.space)?.writableBy ?? "admins") !== "admins")));
  // Editing drafts is for site admins only (the API refuses edits to a demoted editor's drafts. Deleting is allowed)
  const canEditPost = (p: KnitActivePost) =>
    canModifyPost(p) && !isWritePaused(p) && (session.can("content") || p.status === "published");
  const customization = useKnitCustomization();
  const components = useKnitUIComponents(() => props.components);
  const m = useKnitMessages();
  const titleLabel = () =>
    resolveLabel<KnitLabel>(props.title, site()?.name ?? m.postList.defaultTitle);

  const list = usePostListContext();
  const writesPaused = () => isKnitSpacePlanLocked(site(), spacesState.getSpace(list.space));
  // Wait until spaces load when a space is specified so it does not briefly fall back to site subscription.
  const subscribeButton = () => {
    const space = list.space;
    if (space && spacesState.spaces === null) return null;
    const activeSpace = space ? spacesState.getSpace(space) : null;
    if (activeSpace?.id) {
      return (
        <SubscriptionButton
          targetType="space"
          targetId={activeSpace.id}
          spaceKey={activeSpace.key}
        />
      );
    }
    const siteId = site()?.id;
    if (!space && siteId) return <SubscriptionButton targetType="site" targetId={siteId} />;
    return null;
  };
  // Who can start a new root post here: site writers, any signed-in reader when the space is `signedIn`-writable,
  // or a member (audience) when it is `members`-writable (a blocked reader cannot post: the API returns 403 USER_BLOCKED)
  const canCreate = () => {
    const writableBy = spacesState.getSpace(list.space)?.writableBy;
    return (
      canAuthor() ||
      (session.isAuthenticated &&
        !session.user?.isBlocked &&
        (writableBy === "signedIn" ||
          (writableBy === "members" && session.user?.isAudience === true)))
    );
  };
  // Fetch the default editor ahead of the click so "new post" opens without waiting. Visitors who cannot
  // post, paused spaces and sites that replace the editor never do. A failed prefetch is not an error: the
  // click loads it again
  createEffect(() => {
    if (canCreate() && !writesPaused() && !session.user?.isBlocked && !components.PostEditor) {
      void LazyPostEditor.preload().catch(() => {});
      preloadKnitMarkdownEditor();
    }
  });

  const admin = useSiteAdminContext();
  const ownerPanel = useKnitOwnerPanel();

  const [showComposer, setShowComposer] = createSignal(false);
  const [editingPost, setEditingPost] = createSignal<KnitActivePost | null>(null);
  const [lightbox, setLightbox] = createSignal<{ src: string; alt?: string } | null>(null);
  const [activeProfile, setActiveProfile] = createSignal<KnitUserProfile | null>(null);
  const [toast, setToast] = createSignal<string | null>(null);

  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => {
    if (toastTimer) clearTimeout(toastTimer);
  });
  const showToast = (message: string) => {
    setToast(message);
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3500);
  };

  createEffect(() => {
    if (!canCreate()) {
      setShowComposer(false);
      setEditingPost(null);
    }
  });

  // If the reader logs out, switches user or is blocked while editing their post, close the edit form
  useOnSessionChange(() => {
    setEditingPost(null);
    setLightbox(null);
    setActiveProfile(null);
  });

  const handleSaved = (saved: KnitActivePost) => {
    const isEdit = Boolean(editingPost());
    list.upsertPost(saved, isEdit);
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
    const deleted = await list.deletePost(target.id);
    if (deleted) showToast(m.postList.toastPostDeleted);
  };

  const handleToggleStatus = async (target: KnitActivePost) => {
    const updated = await list.togglePostStatus(target);
    if (updated) {
      showToast(
        updated.status === "published"
          ? m.postList.toastPostPublished
          : m.postList.toastPostUnpublished,
      );
    }
  };

  const error = () => list.error ?? admin.error;

  return (
    <>
      <KnitDefaultStyles />
      <section class={cn("knit-root knit-post-list-root", props.class, props.className)}>
        <Show when={props.showToolbar}>
          <div class="knit-toolbar">
            <div class="knit-toolbar-left">
              <Show
                when={session.isAuthenticated && session.user}
                fallback={
                  <Show when={!isHiddenLabel(titleLabel())}>
                    <span class="knit-muted">{titleLabel()}</span>
                  </Show>
                }
              >
                {(user) => (
                  <button
                    type="button"
                    class="knit-user-chip knit-author-trigger"
                    onClick={() => setActiveProfile(user())}
                  >
                    <span class="knit-avatar knit-avatar-sm">
                      <Show when={user().image} fallback={<span>{getInitials(user().name)}</span>}>
                        {(image) => <img src={image()} alt={user().name} />}
                      </Show>
                    </span>
                    <span>{user().name}</span>
                    <Show when={session.isOwner}>
                      <span class="knit-badge-owner">Owner</span>
                    </Show>
                  </button>
                )}
              </Show>
              {/* The collection the list targets is management info, so show it to the owner only */}
              <Show when={session.isOwner}>
                <Show
                  when={list.fixedCollection}
                  fallback={
                    <Show when={list.normalizedPrefix}>
                      <span class="knit-badge-collection">{list.normalizedPrefix}/*</span>
                    </Show>
                  }
                >
                  <span class="knit-badge-collection">{list.fixedCollection}</span>
                </Show>
              </Show>
            </div>

            <div class="knit-toolbar-actions">
              <Show when={props.showSubscribe}>{subscribeButton()}</Show>
              <Show when={canCreate() && !writesPaused()}>
                <button
                  type="button"
                  class="knit-btn knit-btn-primary knit-btn-sm"
                  onClick={() => {
                    setEditingPost(null);
                    setShowComposer((prev) => !prev);
                  }}
                >
                  {showComposer()
                    ? m.common.close
                    : resolveButtonLabel(props.newPost, m.postList.newPost)}
                </button>
              </Show>
              <OwnerPanel.Trigger
                class="knit-owner-trigger"
                aria-label={m.ownerPanel.triggerAriaLabel}
              >
                {(state) => (
                  <>
                    <KnitGearIcon />
                    <Show when={state.hasAttention}>
                      <span class="knit-owner-trigger-dot" aria-hidden="true" />
                    </Show>
                  </>
                )}
              </OwnerPanel.Trigger>

              <Auth.Trigger mode="login" class="knit-btn knit-btn-secondary knit-btn-sm">
                {(state) => (state.isAuthenticating ? m.common.authenticating : m.common.login)}
              </Auth.Trigger>
              <Auth.Trigger mode="logout" class="knit-btn knit-btn-ghost knit-btn-sm">
                {m.common.logout}
              </Auth.Trigger>
            </div>
          </div>
        </Show>

        <Show when={list.showFilterBar}>
          <section class="knit-filter-bar" aria-label={m.postList.filterBarAriaLabel}>
            <Show when={!list.fixedCollection && list.filterableCollections.length > 0}>
              <div class="knit-filter-group">
                <button
                  type="button"
                  class={cn(
                    "knit-filter-pill",
                    list.selectedCollection === null && "knit-filter-pill-active",
                  )}
                  onClick={() => list.selectCollection(null)}
                >
                  {resolveButtonLabel(
                    props.allCollections,
                    list.normalizedPrefix
                      ? m.postList.prefixAllCollections(list.normalizedPrefix)
                      : m.postList.allCollections,
                  )}
                </button>
                <For each={list.filterableCollections}>
                  {(item) => {
                    const normalized = normalizeCollection(item.collection);
                    const isActive = () => list.selectedCollection === normalized;
                    return (
                      <button
                        type="button"
                        class={cn("knit-filter-pill", isActive() && "knit-filter-pill-active")}
                        onClick={() => list.selectCollection(isActive() ? null : normalized)}
                      >
                        <span>
                          {formatSubCollectionLabel(
                            normalized,
                            list.normalizedPrefix,
                            m.postList.prefixDirectCollection,
                          )}
                        </span>
                        <span class="knit-suggestion-count">{item.count}</span>
                      </button>
                    );
                  }}
                </For>
              </div>
            </Show>

            <Show when={list.selectedTag}>
              {(selectedTag) => (
                <div class="knit-filter-active-tag">
                  <span class="knit-muted">{m.postList.tagFilterLabel}</span>
                  <button
                    type="button"
                    class="knit-filter-pill knit-filter-pill-active"
                    onClick={() => list.selectTag(null)}
                  >
                    #{selectedTag()} ×
                  </button>
                </div>
              )}
            </Show>
          </section>
        </Show>

        <Show when={toast()}>
          <output class="knit-toast">{toast()}</output>
        </Show>
        <Show when={error()}>
          <p class="knit-error">{error()}</p>
        </Show>

        <Show when={writesPaused() && session.canManageSite}>
          <KnitSpaceWritePaused />
        </Show>

        <Show when={canCreate() && showComposer() && !editingPost() && !writesPaused()}>
          <div class="knit-composer-wrap">
            <KnitLazyBoundary onClose={() => setShowComposer(false)}>
              <Dynamic
                component={components.PostEditor ?? LazyPostEditor}
                {...props.postEditorProps}
                space={list.space}
                lockedCollection={list.fixedCollection ?? undefined}
                collectionPrefix={list.normalizedPrefix ?? undefined}
                defaultCollection={list.selectedCollection ?? list.normalizedPrefix ?? undefined}
                availableCollections={list.collections}
                availableTags={list.tags}
                resolveAutoTags={props.resolveAutoTags}
                onSaved={handleSaved}
                onCancel={() => setShowComposer(false)}
              />
            </KnitLazyBoundary>
          </div>
        </Show>

        <PostList.Loading>
          <p class="knit-muted">{m.common.loading}</p>
        </PostList.Loading>

        <PostList.Empty>
          <Dynamic
            component={components.EmptyState ?? KnitEmptyState}
            // `isOwner` of the empty state means "can write posts here" (site writers, or any signed-in reader in a `signedIn`-writable space)
            isOwner={canCreate()}
            onCreateClick={canCreate() && !writesPaused() ? () => setShowComposer(true) : undefined}
          />
        </PostList.Empty>

        <Show when={list.posts.length > 0}>
          <div class="knit-post-list">
            <PostList.Feed>
              {(post) => (
                <Show
                  when={editingPost()?.id === post.id}
                  fallback={
                    <Dynamic
                      component={components.PostCard ?? KnitPostCard}
                      // Show admin labels to site admins only (also not values left after logout or a failed refetch)
                      post={session.canManageSite ? post : { ...post, adminLabels: undefined }}
                      postHref={resolvePostHref(post.slug ?? post.id, {
                        postBasePath: props.postBasePath,
                        getPostHref: props.getPostHref,
                      })}
                      isOwner={session.isOwner}
                      showCollection={!list.fixedCollection}
                      showReadMore={props.showReadMore}
                      bodyDisplay={props.bodyDisplay}
                      excerptLength={props.excerptLength}
                      showCommentCount={props.showCommentCount}
                      linkCommentCount={props.linkCommentCount}
                      // A blocked reader can delete their own posts but not edit them (the API returns 403 USER_BLOCKED)
                      onEdit={
                        canEditPost(post) && !session.user?.isBlocked
                          ? (p: KnitActivePost) => setEditingPost(p)
                          : undefined
                      }
                      onDelete={
                        canModifyPost(post)
                          ? (p: KnitActivePost) => void handleDelete(p)
                          : undefined
                      }
                      onToggleStatus={
                        canAuthor() && canModifyPost(post) && !isWritePaused(post)
                          ? (p: KnitActivePost) => void handleToggleStatus(p)
                          : undefined
                      }
                      onImageClick={(att: KnitAttachment) =>
                        setLightbox({ src: att.url, alt: att.alt })
                      }
                      onAuthorClick={(author: KnitUserProfile) => setActiveProfile(author)}
                      onTagClick={(clickedTag: string) =>
                        list.selectTag(
                          list.selectedTag?.toLowerCase() === clickedTag.toLowerCase()
                            ? null
                            : clickedTag,
                        )
                      }
                      onCollectionClick={
                        !list.fixedCollection
                          ? (clickedCol: string) => {
                              const normalized = normalizeCollection(clickedCol);
                              if (
                                !list.normalizedPrefix ||
                                matchesCollectionPrefix(normalized, list.normalizedPrefix)
                              ) {
                                list.selectCollection(
                                  list.selectedCollection === normalized ? null : normalized,
                                );
                              }
                            }
                          : undefined
                      }
                      markdownComponents={customization.markdownComponents}
                    />
                  }
                >
                  <KnitLazyBoundary onClose={() => setEditingPost(null)}>
                    <Dynamic
                      component={components.PostEditor ?? LazyPostEditor}
                      {...props.postEditorProps}
                      space={list.space}
                      initialPost={post}
                      lockedCollection={list.fixedCollection ?? undefined}
                      collectionPrefix={list.normalizedPrefix ?? undefined}
                      availableCollections={list.collections}
                      availableTags={list.tags}
                      resolveAutoTags={props.resolveAutoTags}
                      onSaved={handleSaved}
                      onCancel={() => setEditingPost(null)}
                    />
                  </KnitLazyBoundary>
                </Show>
              )}
            </PostList.Feed>
          </div>
        </Show>

        <Show when={list.hasMore}>
          <div class="knit-pagination">
            <PostList.LoadMore class="knit-btn knit-btn-secondary">
              {(state) =>
                state.isLoading
                  ? m.common.loading
                  : resolveButtonLabel(props.loadMore, m.postList.loadMore)
              }
            </PostList.LoadMore>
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
                  void list.reload();
                }}
              />
            </KnitLazyBoundary>
          )}
        </Show>

        {/* The owner panel registers itself as the host when it mounts. Do not call useIsOwnerPanelHost here: this component would register first and the panel would never become the host */}
        <Show when={ownerPanel.isOpen}>
          <KnitLazyBoundary variant="modal" onClose={() => ownerPanel.close()}>
            <LazyOwnerPanel postBasePath={props.postBasePath} getPostHref={props.getPostHref} />
          </KnitLazyBoundary>
        </Show>
      </section>
    </>
  );
}

export function KnitPostList(props: KnitPostListProps) {
  return (
    <PostList.Root
      space={props.space}
      initialPosts={props.initialPosts}
      initialCollections={props.initialCollections}
      collection={props.collection}
      collectionPrefix={props.collectionPrefix}
      tag={props.tag}
      pageSize={props.pageSize ?? 10}
    >
      <SiteAdmin.Root enableAdminShortcut>
        <PostListInner
          resolveAutoTags={props.resolveAutoTags}
          postBasePath={props.postBasePath}
          getPostHref={props.getPostHref}
          showToolbar={props.showToolbar ?? true}
          showSubscribe={props.showSubscribe ?? false}
          showReadMore={props.showReadMore ?? true}
          bodyDisplay={props.bodyDisplay ?? "full"}
          excerptLength={normalizeExcerptLength(props.excerptLength ?? DEFAULT_EXCERPT_LENGTH)}
          showCommentCount={props.showCommentCount ?? false}
          linkCommentCount={props.linkCommentCount ?? false}
          components={props.components}
          class={props.class}
          className={props.className}
          title={props.title}
          newPost={props.newPost}
          loadMore={props.loadMore}
          allCollections={props.allCollections}
        />
      </SiteAdmin.Root>
    </PostList.Root>
  );
}
