import type { KnitActivePost, KnitSessionUser, KnitSpaceKey } from "@webbel/knit-core";
import { resolveKnitErrorMessage } from "@webbel/knit-ui-shared";
import { type Setter, createSignal, onMount, untrack } from "solid-js";
import {
  useKnitClient,
  useKnitMessages,
  useKnitSession,
  useKnitSpaces,
} from "../context/KnitProvider";
import { type MaybeAccessor, resolveAccessor } from "../utils/accessor";
import { useExclusiveRun } from "./useExclusiveRun";
import { useOnSessionChange } from "./useOnSessionChange";

export interface UseKnitPostDetailOptions<P extends KnitActivePost = KnitActivePost> {
  /**
   * Post to show. Pass what `getPostBySlug` returned: the result's `post` is typed as the same type.
   * The post can become headline-only (`locked`) when the session changes, so keep `locked` in the type you pass.
   * It is read once, when the hook is created: a later change of this option (a new post id after a
   * client-side route change) is not applied. `PostDetail` from `/ui` recreates itself when the id
   * changes; with the hook or `PostDetail.Root`, key the part that uses it, for example
   * `<Show keyed when={post.id}>`. (React has the same read-once behavior, so this is not a Solid difference.)
   */
  initialPost: P;
  onSlugChange?: (nextSlug: string, post: KnitActivePost) => void;
  onDeleted?: () => void;
}

export interface UseKnitPostDetailResult<P extends KnitActivePost = KnitActivePost> {
  /** The post being shown (typed as `initialPost`) */
  post: P;
  setPost: Setter<KnitActivePost>;
  isBusy: boolean;
  error: string | null;
  deletePost: () => Promise<boolean>;
  toggleStatus: () => Promise<KnitActivePost | null>;
  applySavedPost: (saved: KnitActivePost) => { slugChanged: boolean; post: KnitActivePost };
  syncAuthorProfile: (updated: KnitSessionUser) => void;
  syncCommentCount: (count: number) => void;
}

/** Display of a post that became unreadable: clears title, excerpt, body, attachments, classification and author name, leaving only the headline form (locked) */
function maskedPost(prev: KnitActivePost): KnitActivePost {
  // Admin labels are returned to admins only. Do not keep them (remove the key itself so it works for types without it)
  const rest: KnitActivePost & { adminLabels?: string[] } = { ...prev };
  rest.adminLabels = undefined;
  return {
    ...rest,
    title: null,
    excerpt: null,
    body: "",
    attachments: [],
    tags: [],
    collection: "default",
    replyCount: 0,
    author: {
      id: prev.author.id,
      name: "",
      handle: null,
      image: null,
      bio: "",
      websiteUrl: null,
      isDeleted: prev.author.isDeleted,
    },
    // A headline-only post has no readable fields
    fields: {},
    locked: true,
  };
}

/**
 * State of one post page: the post itself, busy flag, delete / publish toggle, and the
 * session-change handling that hides or restores what the viewer may read.
 * Returns a getter object: read the fields inside JSX, effects or memos, and do not destructure it.
 * `options` may be an accessor (`initialPost` is read once).
 */
export function useKnitPostDetail<P extends KnitActivePost = KnitActivePost>(
  options: MaybeAccessor<UseKnitPostDetailOptions<P>>,
): UseKnitPostDetailResult<P> {
  const o = () => resolveAccessor(options);
  const client = useKnitClient();
  const messages = useKnitMessages();
  const [post, setPost] = createSignal<KnitActivePost>(untrack(() => o().initialPost));
  const session = useKnitSession();
  const currentUserId = () => session.user?.id ?? null;
  const [isBusy, setIsBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  // Refetching on session changes (login, logout, user switch, block) is handled by useOnSessionChange.
  // - After reading as a member or participant, if the user logs out or switches, do not leave the previous user's body on screen.
  //   Hide the content immediately without waiting for the network, re-read under the new session, and restore the body if readable (stay hidden if not)
  // - If the user logs in after opening a headline-only (locked) post, refetch so the body appears without a reload
  // Responses are checked by generation number (the next session change discards the previous re-read)
  let sessionGen = 0;
  const refetch = (gen: number) => {
    const { id, space } = untrack(post);
    client
      // Re-read with the post's ID and space as returned by the server (may be a key not in the `.d.ts`)
      .getPost(id, { space: space as KnitSpaceKey })
      .then((res) => {
        if (gen === sessionGen) setPost(() => res.post);
      })
      .catch(() => {
        // Not readable, so stay headline-only (or hidden)
      });
  };
  // Admin labels and excerpt are returned to admins only. If an admin opens a post fetched while signed out (e.g. SSR),
  // refetch it with them included (so editing does not overwrite existing labels that were not visible)
  const needsAdminFields = () => {
    const current = untrack(post);
    return session.canManageSite && current.adminLabels === undefined && current.locked !== true;
  };
  // On first open, if already signed in, refetch once (SSR fetches while signed out)
  onMount(() => {
    if (currentUserId() === null) return;
    if (untrack(post).locked === true || needsAdminFields()) refetch(sessionGen);
  });
  const { getSpace } = useKnitSpaces();
  let lastUserId = untrack(currentUserId);
  useOnSessionChange(() => {
    const previous = lastUserId;
    const userId = currentUserId();
    lastUserId = userId;
    const gen = ++sessionGen;
    const current = post();
    // Safe to keep only when it is known to be a published post in a public space (hide when settings are not fetched yet, and for drafts)
    const isNonPublic =
      (current.readableBy ?? getSpace(current.space)?.readableBy) !== "public" ||
      current.status !== "published";
    // Hide only what the previous user could read. A user switch, block or admin permission change (promotion, demotion, removal)
    // can change what is readable (not hidden when a guest logs in)
    const masking = previous !== null && isNonPublic && current.locked !== true;
    if (masking) setPost(maskedPost);
    // Admin labels are returned to admins only. Do not leave them on screen (even for public posts) after logout, a user switch,
    // or the same user losing admin through demotion, removal or block. On promotion, refetch below
    else if (
      previous !== null &&
      (previous !== userId || !session.canManageSite) &&
      current.adminLabels !== undefined
    ) {
      setPost({ ...current, adminLabels: undefined });
    }
    // Refetch right after hiding, when still locked while signed in (locked while signed out is correct, as it is unreadable),
    // and when an admin has a form without labels open
    if (masking || (userId !== null && (current.locked === true || needsAdminFields()))) {
      refetch(gen);
    }
  });

  const busyGuard = useExclusiveRun();

  const deletePost = async (): Promise<boolean> => {
    if (!busyGuard.enter()) return false;
    setIsBusy(true);
    setError(null);
    try {
      await client.deletePost(post().id);
      o().onDeleted?.();
      return true;
    } catch (err) {
      setError(
        resolveKnitErrorMessage(err, messages, { fallback: messages.errors.postDeleteFailed }),
      );
      return false;
    } finally {
      setIsBusy(false);
      busyGuard.leave();
    }
  };

  const toggleStatus = async (): Promise<KnitActivePost | null> => {
    if (!busyGuard.enter()) return null;
    const current = post();
    const nextStatus = current.status === "draft" ? "published" : "draft";
    setIsBusy(true);
    setError(null);
    try {
      const res = await client.updatePost(current.id, { status: nextStatus });
      setPost(() => res.post);
      return res.post;
    } catch (err) {
      setError(
        resolveKnitErrorMessage(err, messages, {
          fallback: messages.errors.postStatusChangeFailed,
        }),
      );
      return null;
    } finally {
      setIsBusy(false);
      busyGuard.leave();
    }
  };

  const applySavedPost = (saved: KnitActivePost) => {
    const slugChanged = saved.slug !== post().slug;
    setPost(() => saved);
    if (slugChanged && saved.slug) {
      o().onSlugChange?.(saved.slug, saved);
    }
    return { slugChanged, post: saved };
  };

  const syncAuthorProfile = (updated: KnitSessionUser) => {
    setPost((prev) =>
      prev.authorId !== updated.id
        ? prev
        : {
            ...prev,
            author: {
              ...prev.author,
              name: updated.name,
              handle: updated.handle,
              image: updated.image,
              bio: updated.bio,
              websiteUrl: updated.websiteUrl,
            },
          },
    );
  };

  const syncCommentCount = (count: number) => {
    setPost((prev) => (prev.replyCount === count ? prev : { ...prev, replyCount: count }));
  };

  return {
    get post() {
      return post() as P;
    },
    setPost,
    get isBusy() {
      return isBusy();
    },
    get error() {
      return error();
    },
    deletePost,
    toggleStatus,
    applySavedPost,
    syncAuthorProfile,
    syncCommentCount,
  };
}
