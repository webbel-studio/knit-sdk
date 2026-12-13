"use client";

import type { KnitActivePost, KnitSessionUser, KnitSpaceKey } from "@webbel/knit-core";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  useKnitClient,
  useKnitMessages,
  useKnitSession,
  useKnitSpaces,
} from "../context/KnitProvider";
import { resolveKnitErrorMessage } from "../utils/errors";
import { useExclusiveRun } from "./useExclusiveRun";
import { useOnSessionChange } from "./useOnSessionChange";

export interface UseKnitPostDetailOptions<P extends KnitActivePost = KnitActivePost> {
  /**
   * Post to show. Pass what `getPostBySlug` returned: the result's `post` is typed as the same type.
   * The post can become headline-only (`locked`) when the session changes, so keep `locked` in the type you pass
   */
  initialPost: P;
  onSlugChange?: (nextSlug: string, post: KnitActivePost) => void;
  onDeleted?: () => void;
}

export interface UseKnitPostDetailResult<P extends KnitActivePost = KnitActivePost> {
  /** The post being shown (typed as `initialPost`) */
  post: P;
  setPost: React.Dispatch<React.SetStateAction<KnitActivePost>>;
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

export function useKnitPostDetail<P extends KnitActivePost = KnitActivePost>({
  initialPost,
  onSlugChange,
  onDeleted,
}: UseKnitPostDetailOptions<P>): UseKnitPostDetailResult<P> {
  const client = useKnitClient();
  const messages = useKnitMessages();
  const { errors } = messages;
  const [post, setPost] = useState<KnitActivePost>(initialPost);
  const { user, canManageSite } = useKnitSession();
  const userId = user?.id ?? null;
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Refetching on session changes (login, logout, user switch, block) is handled by useOnSessionChange.
  // - After reading as a member or participant, if the user logs out or switches, do not leave the previous user's body on screen.
  //   Hide the content immediately without waiting for the network, re-read under the new session, and restore the body if readable (stay hidden if not)
  // - If the user logs in after opening a headline-only (locked) post, refetch so the body appears without a reload
  // Responses are checked by generation number (the next session change discards the previous re-read). Post state is read via a ref
  const postRef = useRef(post);
  postRef.current = post;
  const sessionGenRef = useRef(0);
  const refetch = useCallback(
    (gen: number) => {
      const { slug, id, space } = postRef.current;
      client
        // Re-read with the post's space as returned by the server (may be a key not in the `.d.ts`)
        .getPostBySlug(slug ?? id, { space: space as KnitSpaceKey })
        .then((res) => {
          if (gen === sessionGenRef.current) setPost(res.post);
        })
        .catch(() => {
          // Not readable, so stay headline-only (or hidden)
        });
    },
    [client],
  );
  // Admin labels and excerpt are returned to admins only. If an admin opens a post fetched while signed out (e.g. SSR),
  // refetch it with them included (so editing does not overwrite existing labels that were not visible)
  const canManageRef = useRef(canManageSite);
  canManageRef.current = canManageSite;
  const needsAdminFields = () =>
    canManageRef.current &&
    postRef.current.adminLabels === undefined &&
    postRef.current.locked !== true;
  // On first open, if already signed in, refetch once (SSR fetches while signed out)
  // biome-ignore lint/correctness/useExhaustiveDependencies: only once on open
  useEffect(() => {
    if (userId === null) return;
    if (postRef.current.locked === true || needsAdminFields()) refetch(sessionGenRef.current);
  }, []);
  const { getSpace } = useKnitSpaces();
  const lastUserIdRef = useRef(userId);
  useOnSessionChange(() => {
    const previous = lastUserIdRef.current;
    lastUserIdRef.current = userId;
    const gen = ++sessionGenRef.current;
    const current = postRef.current;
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
      (previous !== userId || !canManageRef.current) &&
      current.adminLabels !== undefined
    ) {
      setPost({ ...current, adminLabels: undefined });
      postRef.current = { ...current, adminLabels: undefined };
    }
    // Refetch right after hiding, when still locked while signed in (locked while signed out is correct, as it is unreadable),
    // and when an admin has a form without labels open
    if (masking || (userId !== null && (current.locked === true || needsAdminFields()))) {
      refetch(gen);
    }
  });

  const busyGuard = useExclusiveRun();

  const deletePost = useCallback(async (): Promise<boolean> => {
    if (!busyGuard.enter()) return false;
    setIsBusy(true);
    setError(null);
    try {
      await client.deletePost(post.id);
      onDeleted?.();
      return true;
    } catch (err) {
      setError(resolveKnitErrorMessage(err, messages, { fallback: errors.postDeleteFailed }));
      return false;
    } finally {
      setIsBusy(false);
      busyGuard.leave();
    }
  }, [client, errors, messages, busyGuard, onDeleted, post.id]);

  const toggleStatus = useCallback(async (): Promise<KnitActivePost | null> => {
    if (!busyGuard.enter()) return null;
    const nextStatus = post.status === "draft" ? "published" : "draft";
    setIsBusy(true);
    setError(null);
    try {
      const res = await client.updatePost(post.id, { status: nextStatus });
      setPost(res.post);
      return res.post;
    } catch (err) {
      setError(resolveKnitErrorMessage(err, messages, { fallback: errors.postStatusChangeFailed }));
      return null;
    } finally {
      setIsBusy(false);
      busyGuard.leave();
    }
  }, [client, errors, messages, busyGuard, post.id, post.status]);

  const applySavedPost = useCallback(
    (saved: KnitActivePost) => {
      const slugChanged = saved.slug !== post.slug;
      setPost(saved);
      if (slugChanged && saved.slug) {
        onSlugChange?.(saved.slug, saved);
      }
      return { slugChanged, post: saved };
    },
    [onSlugChange, post.slug],
  );

  const syncAuthorProfile = useCallback((updated: KnitSessionUser) => {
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
  }, []);

  const syncCommentCount = useCallback((count: number) => {
    setPost((prev) => (prev.replyCount === count ? prev : { ...prev, replyCount: count }));
  }, []);

  return {
    post: post as P,
    setPost,
    isBusy,
    error,
    deletePost,
    toggleStatus,
    applySavedPost,
    syncAuthorProfile,
    syncCommentCount,
  };
}
