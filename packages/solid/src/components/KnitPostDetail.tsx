import type { KnitActivePost, KnitAttachment, KnitUserProfile } from "@webbel/knit-core";
import type { KnitEditorVariant } from "@webbel/knit-editor/core";
import { cn, getInitials, resolvePostHref } from "@webbel/knit-ui-shared";
import { type JSX, Show, createEffect, createMemo, createSignal, lazy, untrack } from "solid-js";
import { Dynamic } from "solid-js/web";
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
import { preloadKnitMarkdownEditor } from "../primitives/ComposerEditor";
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
const LazyPostEditor = lazy(() =>
  import("./KnitPostEditor").then((mod) => ({ default: mod.KnitPostEditor })),
);
const LazyOwnerPanel = lazy(() =>
  import("./KnitOwnerPanel").then((mod) => ({ default: mod.KnitOwnerPanel })),
);
const LazyProfileModal = lazy(() =>
  import("./KnitProfileModal").then((mod) => ({ default: mod.KnitProfileModal })),
);

export interface KnitPostDetailProps {
  /**
   * The post to show. It is read once per post id: when `initialPost.id` changes (client-side
   * navigation to another post) the whole detail is recreated, so the new post shows with a fresh
   * comment draft and editing state. A new object with the same id (a revalidation) keeps the
   * current state and is NOT applied. No manual keying is needed.
   */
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
  /** Show the subscribe button for this post (default: false) */
  showSubscribe?: boolean;
  /** Text of the back link. Takes precedence over `messages.postDetail.backToList`. `null` hides the link */
  backToList?: KnitLabel;
  /** Overrides parts of this detail view (`PostCard`, `PostEditor`, `ThreadItem`). Takes precedence over `UIProvider`. */
  components?: Pick<KnitUIComponents, "PostCard" | "PostEditor" | "ThreadItem">;
  /**
   * Field visibility, preset values and the draft button for the editor this detail view opens.
   * Forwarded to the default or custom `PostEditor`
   */
  postEditorProps?: KnitPostEditorFieldProps;
  /** Toolbar tools of the comment and reply editors in the thread (default: "compact"). See `resolveEditorTools` */
  commentEditorVariant?: KnitEditorVariant;
  class?: string;
  /** Also accepted for copy-paste parity with React; merged into `class` */
  className?: string;
  /** Slot for a custom thread section, etc. */
  children?: JSX.Element;
}

type PostDetailInnerProps = Omit<
  KnitPostDetailProps,
  "initialPost" | "showThread" | "showSubscribe"
> & {
  showThread: boolean;
  showSubscribe: boolean;
};

function PostDetailInner(props: PostDetailInnerProps) {
  const site = useKnitSite();
  const session = useKnitSession();
  const spacesState = useKnitSpaces();
  const customization = useKnitCustomization();
  const components = useKnitUIComponents(() => props.components);
  const threadComponents = createMemo(() =>
    props.components?.ThreadItem ? { ThreadItem: props.components.ThreadItem } : undefined,
  );
  const m = useKnitMessages();

  const detail = usePostDetailContext();

  // A non-admin writer (the author in a space writable by non-admins) can edit and delete their own posts
  // A headline-only (locked) post has no body. Show no edit, delete or publish toggle, owner included
  // (so the original body, attachments and classification are not overwritten with an empty body. This form can remain before a refetch completes or after it fails)
  // The plan has paused writes to this post's space: editing and publishing are refused (403 PLAN_LIMIT_SPACES), deleting is not
  const writesPaused = () => isKnitSpacePlanLocked(site(), spacesState.getSpace(detail.post.space));
  const canModify = () =>
    detail.post.locked !== true &&
    (session.can("content-others") ||
      (session.user !== null &&
        detail.post.authorId === session.user.id &&
        (session.can("content") ||
          (spacesState.getSpace(detail.post.space)?.writableBy ?? "admins") !== "admins")));
  // Editing drafts is for site admins only. The API refuses edits to a demoted editor's drafts (deleting is allowed), so show no button
  const canEdit = () =>
    canModify() &&
    !writesPaused() &&
    (session.can("content") || detail.post.status === "published");
  // Fetch the default editor ahead of the click so "edit" opens without waiting. Read-only visitors and
  // sites that replace the editor never do. A failed prefetch is not an error: the click loads it again
  createEffect(() => {
    if (canEdit() && !session.user?.isBlocked && !components.PostEditor) {
      void LazyPostEditor.preload().catch(() => {});
      preloadKnitMarkdownEditor();
    }
  });
  const [isEditing, setIsEditing] = createSignal(false);
  const [lightbox, setLightbox] = createSignal<{ src: string; alt?: string } | null>(null);
  const [activeProfile, setActiveProfile] = createSignal<KnitUserProfile | null>(null);
  // Close if the user logs out, switches or is blocked while editing (do not reopen by itself on re-login).
  // Also close the open image zoom and profile (do not keep what the previous viewer could see)
  useOnSessionChange(() => {
    setIsEditing(false);
    setLightbox(null);
    setActiveProfile(null);
  });
  const [commentsRefreshKey, setCommentsRefreshKey] = createSignal(0);
  const [toast, setToast] = createSignal<string | null>(null);

  const ownerPanel = useKnitOwnerPanel();

  const backToListLabel = () => resolveLabel<KnitLabel>(props.backToList, m.postDetail.backToList);

  const handleDelete = async () => {
    if (!window.confirm(m.postList.confirmDeletePost)) return;
    const deleted = await detail.deletePost();
    if (deleted && !props.onDeleted) {
      if (props.backHref) window.location.href = props.backHref;
      else window.history.back();
    }
  };

  const handleToggleStatus = async () => {
    const updated = await detail.toggleStatus();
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
      <div class={cn("knit-root knit-post-detail", props.class, props.className)}>
        <div class="knit-detail-nav">
          <Show
            when={props.backHref && !isHiddenLabel(backToListLabel()) ? props.backHref : undefined}
            fallback={
              // Keeps the session controls on the right (the nav spreads its children apart)
              <span />
            }
          >
            {(href) => (
              <a href={href()} class="knit-post-permalink">
                {backToListLabel()}
              </a>
            )}
          </Show>

          <div class="knit-detail-session">
            <Show
              when={session.isAuthenticated && session.user}
              fallback={
                <Auth.Trigger mode="login" class="knit-btn knit-btn-secondary knit-btn-xs">
                  {(state) => (state.isAuthenticating ? m.common.authenticating : m.common.login)}
                </Auth.Trigger>
              }
            >
              {(user) => (
                <>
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
                  <Auth.Trigger mode="logout" class="knit-btn knit-btn-ghost knit-btn-xs">
                    {m.common.logout}
                  </Auth.Trigger>
                </>
              )}
            </Show>
          </div>
        </div>

        <Show when={toast()}>
          <output class="knit-toast">{toast()}</output>
        </Show>
        <PostDetail.Error class="knit-error" />

        <Show
          when={
            isEditing() && (canEdit() || detail.post.locked === true) && !session.user?.isBlocked
          }
          fallback={
            <Dynamic
              component={components.PostCard ?? KnitPostCard}
              post={
                session.canManageSite ? detail.post : { ...detail.post, adminLabels: undefined }
              }
              isOwner={session.isOwner}
              showCollection={false}
              // A blocked reader can delete their own posts but not edit them (the API returns 403 USER_BLOCKED)
              onEdit={canEdit() && !session.user?.isBlocked ? () => setIsEditing(true) : undefined}
              onDelete={canModify() ? () => void handleDelete() : undefined}
              onToggleStatus={
                session.can("content") && canModify() && !writesPaused()
                  ? () => void handleToggleStatus()
                  : undefined
              }
              onImageClick={(att: KnitAttachment) => setLightbox({ src: att.url, alt: att.alt })}
              onAuthorClick={(author: KnitUserProfile) => setActiveProfile(author)}
              markdownComponents={customization.markdownComponents}
            />
          }
        >
          <KnitLazyBoundary onClose={() => setIsEditing(false)}>
            <Dynamic
              component={components.PostEditor ?? LazyPostEditor}
              {...props.postEditorProps}
              initialPost={detail.post}
              onSaved={(saved: KnitActivePost) => {
                const { slugChanged } = detail.applySavedPost(saved);
                setIsEditing(false);
                setToast(m.postList.toastPostUpdated);
                if (slugChanged && !props.onSlugChange && saved.slug) {
                  const nextHref = resolvePostHref(saved.slug, {
                    postBasePath: props.postBasePath,
                    getPostHref: props.getPostHref,
                  });
                  if (nextHref) window.history.replaceState(null, "", nextHref);
                }
              }}
              onCancel={() => setIsEditing(false)}
            />
          </KnitLazyBoundary>
        </Show>

        <Show
          when={props.showSubscribe && !detail.post.locked && detail.post.status === "published"}
        >
          <div class="knit-detail-subscribe">
            <SubscriptionButton
              targetType="post"
              targetId={detail.post.id}
              isOwnPost={detail.post.author.id === session.user?.id}
              spaceKey={detail.post.space}
              postStatus={detail.post.status}
            />
          </div>
        </Show>

        <Show when={props.showThread && !detail.post.locked}>
          <KnitThreadSection
            post={detail.post}
            refreshKey={commentsRefreshKey()}
            onAuthorClick={(author) => setActiveProfile(author)}
            onReplyCountChange={detail.syncCommentCount}
            components={threadComponents()}
            editorVariant={props.commentEditorVariant}
          />
        </Show>

        {props.children}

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
                onProfileUpdated={(updated) => {
                  detail.syncAuthorProfile(updated);
                  setCommentsRefreshKey((k) => k + 1);
                }}
                onAccountDeleted={() => {
                  setCommentsRefreshKey((k) => k + 1);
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
      </div>
    </>
  );
}

export function KnitPostDetail(props: KnitPostDetailProps) {
  // A different post id (a client-side route change such as /blog/a -> /blog/b) rebuilds the whole
  // detail, so the new post and a fresh draft/editing state show. The same id with a new object
  // (revalidation) keeps the current subtree: the post state is read from `initialPost` only once.
  const postId = createMemo(() => props.initialPost.id);
  return (
    <Show when={postId()} keyed>
      {/* The parameter makes Show call this as a render function (a zero-argument child would not be re-run) */}
      {(_id) => (
        <PostDetail.Root
          initialPost={untrack(() => props.initialPost)}
          onSlugChange={props.onSlugChange}
          onDeleted={props.onDeleted}
        >
          <SiteAdmin.Root>
            <PostDetailInner
              backHref={props.backHref}
              postBasePath={props.postBasePath}
              getPostHref={props.getPostHref}
              onSlugChange={props.onSlugChange}
              onDeleted={props.onDeleted}
              showThread={props.showThread ?? false}
              showSubscribe={props.showSubscribe ?? false}
              backToList={props.backToList}
              components={props.components}
              postEditorProps={props.postEditorProps}
              commentEditorVariant={props.commentEditorVariant}
              class={props.class}
              className={props.className}
            >
              {props.children}
            </PostDetailInner>
          </SiteAdmin.Root>
        </PostDetail.Root>
      )}
    </Show>
  );
}
