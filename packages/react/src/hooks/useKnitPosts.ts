"use client";

import {
  DEFAULT_KNIT_COLLECTION,
  type KnitActivePost,
  type KnitCollectionSummary,
  type KnitCollectionsResponse,
  type KnitPaginatedResponse,
  type KnitSpaceKey,
  type KnitSpaceRootPost,
  type KnitTagSummary,
  normalizeCollection,
  normalizeCollectionPrefix,
  normalizeTag,
} from "@webbel/knit-core";
import { resolveKnitErrorMessage } from "@webbel/knit-ui-shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  useKnitClient,
  useKnitMessages,
  useKnitModerationSignal,
  useKnitSession,
} from "../context/KnitProvider";
import { useSessionKey } from "./useOnSessionChange";

function matchesCollectionPrefix(collection: string, prefix: string): boolean {
  return collection === prefix || collection.startsWith(`${prefix}/`);
}

export interface UseKnitPostsOptions<S extends KnitSpaceKey = KnitSpaceKey> {
  /** Key of the space to read (required, no default) */
  space: S;
  /** Posts from SSR (`createKnitServerClient().listPosts`). Any space's root posts are accepted */
  initialPosts?: KnitPaginatedResponse<KnitActivePost>;
  initialCollections?: KnitCollectionsResponse;
  collection?: string;
  collectionPrefix?: string;
  tag?: string;
  pageSize?: number;
}

export interface UseKnitPostsResult<S extends KnitSpaceKey = KnitSpaceKey> {
  /** Key of the space being read */
  space: S;
  /** Root posts. The type follows the space's root type in the `.d.ts` (see `KnitSpaceRootPost`) */
  posts: KnitSpaceRootPost<S>[];
  hasMore: boolean;
  isLoading: boolean;
  error: string | null;
  collections: KnitCollectionSummary[];
  tags: KnitTagSummary[];
  fixedCollection: string | null;
  normalizedPrefix: string | null;
  filterableCollections: KnitCollectionSummary[];
  showFilterBar: boolean;
  selectedCollection: string | null;
  selectedTag: string | null;
  selectCollection: (nextCollection: string | null) => void;
  selectTag: (nextTag: string | null) => void;
  loadMore: () => Promise<void>;
  reload: () => Promise<void>;
  reloadCollections: () => Promise<void>;
  upsertPost: (saved: KnitActivePost, isEdit: boolean) => void;
  deletePost: (postId: string) => Promise<boolean>;
  togglePostStatus: (post: KnitActivePost) => Promise<KnitActivePost | null>;
}

export function useKnitPosts<S extends KnitSpaceKey>({
  space,
  initialPosts,
  initialCollections,
  collection,
  collectionPrefix,
  tag,
  pageSize = 10,
}: UseKnitPostsOptions<S>): UseKnitPostsResult<S> {
  const client = useKnitClient();
  const { can, user, canManageSite } = useKnitSession();
  // Members who can write posts see their drafts too (owner, developer, editor, writer)
  const isOwner = can("content");
  // What is readable changes with membership or participation. Refetch on login, logout and user switch
  const sessionUserId = user?.id ?? null;
  const sessionKey = useSessionKey();
  const messages = useKnitMessages();
  const { errors } = messages;
  const errorsRef = useRef(errors);
  errorsRef.current = errors;
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  const fixedCollection = useMemo(
    () => (collection ? normalizeCollection(collection) : null),
    [collection],
  );
  const normalizedPrefix = useMemo(
    () =>
      !fixedCollection && collectionPrefix ? normalizeCollectionPrefix(collectionPrefix) : null,
    [fixedCollection, collectionPrefix],
  );

  const [posts, setPosts] = useState<KnitActivePost[]>(
    // The state holds the broad type; the result is narrowed to the space's root type on return
    initialPosts?.items ?? [],
  );
  const loadedCountRef = useRef(posts.length);
  loadedCountRef.current = posts.length;
  // Cursor of the next page (the server does not count the posts)
  const [nextCursor, setNextCursor] = useState<string | null>(initialPosts?.nextCursor ?? null);
  const [hasMore, setHasMore] = useState(initialPosts?.hasMore ?? false);
  const [isLoading, setIsLoading] = useState(!initialPosts);
  const [error, setError] = useState<string | null>(null);
  const [collectionsData, setCollectionsData] = useState<KnitCollectionsResponse>(
    initialCollections ?? { collections: [], tags: [] },
  );
  const [selectedCollection, setSelectedCollection] = useState<string | null>(null);
  const [selectedTag, setSelectedTag] = useState<string | null>(() =>
    tag ? normalizeTag(tag) || null : null,
  );

  const requestSeqRef = useRef(0);
  // Advanced on every operation that rewrites the list. Keeps a stale silent refetch from overwriting a later result
  const listVersionRef = useRef(0);

  const collectionsSeqRef = useRef(0);
  const reloadCollections = useCallback(async () => {
    // Do not let a stale response (e.g. a fetch made while signed in arriving after logout) overwrite a newer result
    const seq = ++collectionsSeqRef.current;
    try {
      const res = await client.listCollections({
        space,
        status: isOwner ? "all" : "published",
      });
      if (seq !== collectionsSeqRef.current) return;
      setCollectionsData(res);
    } catch {
      if (seq !== collectionsSeqRef.current) return;
      // A collection count fetch failure is not fatal. But do not keep classifications the previous user could read
      // (e.g. someone without access reopens a members-only space)
      setCollectionsData({ collections: [], tags: [] });
    }
  }, [client, isOwner, space]);

  const loadPosts = useCallback(
    async (
      cursor: string | null,
      append = false,
      overrides?: { selectedCollection?: string | null; selectedTag?: string | null },
    ) => {
      const seq = ++requestSeqRef.current;
      listVersionRef.current++;
      const activeCollection =
        overrides && "selectedCollection" in overrides
          ? overrides.selectedCollection
          : selectedCollection;
      const activeTag =
        overrides && "selectedTag" in overrides ? overrides.selectedTag : selectedTag;

      setIsLoading(true);
      setError(null);
      try {
        const res = await client.listPosts({
          space,
          ...(cursor ? { cursor } : {}),
          pageSize,
          status: isOwner ? "all" : "published",
          ...(fixedCollection
            ? { collection: fixedCollection }
            : activeCollection
              ? { collection: activeCollection }
              : normalizedPrefix
                ? { collectionPrefix: normalizedPrefix }
                : {}),
          ...(activeTag ? { tag: activeTag } : {}),
        });
        if (seq !== requestSeqRef.current) return;
        // Posts added or moved while paging can show up again in a later page: keep the one already on screen
        setPosts((prev) => {
          if (!append) return res.items;
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...res.items.filter((p) => !seen.has(p.id))];
        });
        setNextCursor(res.nextCursor);
        setHasMore(res.hasMore);
      } catch (err) {
        if (seq !== requestSeqRef.current) return;
        // If refetching fails (e.g. 404 after logout), do not keep the list the previous user could read
        if (!append) {
          setPosts([]);
          setNextCursor(null);
          setHasMore(false);
        }
        setError(
          resolveKnitErrorMessage(err, messagesRef.current, {
            fallback: errorsRef.current.postsLoadFailed,
          }),
        );
      } finally {
        if (seq === requestSeqRef.current) {
          setIsLoading(false);
        }
      }
    },
    [
      client,
      space,
      pageSize,
      isOwner,
      fixedCollection,
      normalizedPrefix,
      selectedCollection,
      selectedTag,
    ],
  );

  const normalizedPropTag = useMemo(() => (tag ? normalizeTag(tag) || null : null), [tag]);
  const filterPropsKey = `${space}|${fixedCollection ?? ""}|${normalizedPrefix ?? ""}|${normalizedPropTag ?? ""}|${pageSize}`;

  const prevIsOwnerRef = useRef<boolean>(isOwner);
  const prevCanManageRef = useRef<boolean>(canManageSite);
  const isFirstRunRef = useRef(true);
  const postsRef = useRef(posts);
  postsRef.current = posts;
  const prevSessionKeyRef = useRef<string>(sessionKey);
  const prevSessionUserIdRef = useRef<string | null>(sessionUserId);
  const prevFilterPropsKeyRef = useRef<string>(filterPropsKey);
  // SSR fetches while signed out, so when a headline-only (locked) list is received while signed in, refetch the body first
  // Same for classifications and tags (do not leave members with no filter bar from an empty list fetched for non-members)
  const needsLockedRefetch =
    sessionUserId !== null && Boolean(initialPosts?.items.some((p) => p.locked === true));
  const hasHydratedInitialRef = useRef<boolean>(Boolean(initialPosts) && !needsLockedRefetch);
  const hasLoadedCollectionsRef = useRef<boolean>(
    Boolean(initialCollections) && !needsLockedRefetch,
  );

  useEffect(() => {
    // Refetch when the session changes (login, logout, user switch, block).
    // Hide the list, classifications and filters the previous user could read without waiting for the network (keep the current display when a guest logs in)
    const sessionChanged = prevSessionKeyRef.current !== sessionKey;
    const userChangedFlag = prevSessionUserIdRef.current !== sessionUserId;
    const hadIdentity = prevSessionUserIdRef.current !== null;
    // Also refetch when admin status changes (including when site permissions are confirmed later)
    const adminChanged = prevCanManageRef.current !== canManageSite;
    const ownerChanged = prevIsOwnerRef.current !== isOwner || sessionChanged || adminChanged;
    // If someone already signed in as an admin opens a list fetched while signed out (e.g. SSR initialPosts),
    // refetch it with admin labels included (so editing from the list does not overwrite existing labels that were not visible).
    // The refetch is issued once from this single place like the others (so a duplicate does not overwrite with a stale filter)
    const adminFieldsMissing =
      isFirstRunRef.current &&
      canManageSite &&
      sessionUserId !== null &&
      postsRef.current.some((p) => p.adminLabels === undefined && p.locked !== true);
    isFirstRunRef.current = false;
    prevCanManageRef.current = canManageSite;
    const filterPropsChanged = sessionChanged || prevFilterPropsKeyRef.current !== filterPropsKey;
    prevIsOwnerRef.current = isOwner;
    prevSessionKeyRef.current = sessionKey;
    prevSessionUserIdRef.current = sessionUserId;
    prevFilterPropsKeyRef.current = filterPropsKey;

    // If the same user was only promoted to admin, the current list just gains more readable items, so keep it and refetch
    const onlyPromoted = adminChanged && canManageSite && !userChangedFlag;
    if (sessionChanged && hadIdentity && !onlyPromoted) {
      setPosts([]);
      setNextCursor(null);
      setHasMore(false);
      setCollectionsData({ collections: [], tags: [] });
    }

    if (filterPropsChanged) {
      setSelectedCollection(null);
      setSelectedTag(normalizedPropTag);
      hasHydratedInitialRef.current = true;
      void loadPosts(null, false, { selectedCollection: null, selectedTag: normalizedPropTag });
    } else if (ownerChanged || adminFieldsMissing || !hasHydratedInitialRef.current) {
      hasHydratedInitialRef.current = true;
      void loadPosts(null, false);
    }
    if (ownerChanged || !hasLoadedCollectionsRef.current) {
      hasLoadedCollectionsRef.current = true;
      void reloadCollections();
    }
  }, [
    filterPropsKey,
    isOwner,
    loadPosts,
    normalizedPropTag,
    reloadCollections,
    sessionKey,
    sessionUserId,
    canManageSite,
  ]);

  const filterableCollections = useMemo(() => {
    if (fixedCollection) return [];
    if (normalizedPrefix) {
      return collectionsData.collections.filter((item) =>
        matchesCollectionPrefix(normalizeCollection(item.collection), normalizedPrefix),
      );
    }
    return collectionsData.collections;
  }, [collectionsData.collections, fixedCollection, normalizedPrefix]);

  const showFilterBar = useMemo(() => {
    if (selectedTag) return true;
    if (fixedCollection) return false;
    if (normalizedPrefix) return filterableCollections.length > 0;
    return (
      filterableCollections.length > 1 ||
      filterableCollections.some(
        (c) => normalizeCollection(c.collection) !== DEFAULT_KNIT_COLLECTION,
      )
    );
  }, [fixedCollection, normalizedPrefix, filterableCollections, selectedTag]);

  const selectCollection = useCallback(
    (nextCollection: string | null) => {
      setSelectedCollection(nextCollection);
      void loadPosts(null, false, { selectedCollection: nextCollection });
    },
    [loadPosts],
  );

  const selectTag = useCallback(
    (nextTag: string | null) => {
      const normalized = nextTag ? normalizeTag(nextTag) || null : null;
      setSelectedTag(normalized);
      void loadPosts(null, false, { selectedTag: normalized });
    },
    [loadPosts],
  );

  const postMatchesActiveFilters = useCallback(
    (post: KnitActivePost): boolean => {
      const col = normalizeCollection(post.collection);
      if (fixedCollection && col !== fixedCollection) return false;
      if (!fixedCollection && selectedCollection && col !== selectedCollection) return false;
      if (
        !fixedCollection &&
        !selectedCollection &&
        normalizedPrefix &&
        !matchesCollectionPrefix(col, normalizedPrefix)
      ) {
        return false;
      }
      if (selectedTag) {
        const target = selectedTag.toLowerCase();
        if (!(post.tags ?? []).some((t) => t.toLowerCase() === target)) return false;
      }
      return true;
    },
    [fixedCollection, normalizedPrefix, selectedCollection, selectedTag],
  );

  const upsertPost = useCallback(
    (saved: KnitActivePost, _isEdit: boolean) => {
      listVersionRef.current++;
      const matches = postMatchesActiveFilters(saved);
      setPosts((prev) => {
        const exists = prev.some((p) => p.id === saved.id);
        if (!matches) {
          return prev.filter((p) => p.id !== saved.id);
        }
        if (exists) {
          return prev.map((p) => (p.id === saved.id ? saved : p));
        }
        return [saved, ...prev];
      });
      void reloadCollections();
    },
    [postMatchesActiveFilters, reloadCollections],
  );

  const deletePost = useCallback(
    async (postId: string): Promise<boolean> => {
      setError(null);
      try {
        await client.deletePost(postId);
        listVersionRef.current++;
        setPosts((prev) => prev.filter((p) => p.id !== postId));
        void reloadCollections();
        return true;
      } catch (err) {
        setError(resolveKnitErrorMessage(err, messages, { fallback: errors.postDeleteFailed }));
        return false;
      }
    },
    [client, errors, messages, reloadCollections],
  );

  const togglePostStatus = useCallback(
    async (post: KnitActivePost): Promise<KnitActivePost | null> => {
      const nextStatus = post.status === "draft" ? "published" : "draft";
      setError(null);
      try {
        const res = await client.updatePost(post.id, { status: nextStatus });
        listVersionRef.current++;
        setPosts((prev) => prev.map((p) => (p.id === post.id ? res.post : p)));
        void reloadCollections();
        return res.post;
      } catch (err) {
        setError(
          resolveKnitErrorMessage(err, messages, { fallback: errors.postStatusChangeFailed }),
        );
        return null;
      }
    },
    [client, errors, messages, reloadCollections],
  );

  // When approval or deletion changes the reply count, refetch the loaded pages without a loading state
  const refreshLoadedPages = useCallback(async () => {
    const version = ++listVersionRef.current;
    try {
      const items: KnitActivePost[] = [];
      let more = false;
      let cursor: string | null = null;
      // Walk the pages again from the first until the number of posts on screen is covered
      const loadedCount = loadedCountRef.current;
      do {
        const res: KnitPaginatedResponse<KnitActivePost> = await client.listPosts({
          space,
          ...(cursor ? { cursor } : {}),
          pageSize,
          status: isOwner ? "all" : "published",
          ...(fixedCollection
            ? { collection: fixedCollection }
            : selectedCollection
              ? { collection: selectedCollection }
              : normalizedPrefix
                ? { collectionPrefix: normalizedPrefix }
                : {}),
          ...(selectedTag ? { tag: selectedTag } : {}),
        });
        // Discard if another load, add or delete happened meanwhile
        if (version !== listVersionRef.current) return;
        items.push(...res.items);
        more = res.hasMore;
        cursor = res.nextCursor;
      } while (more && cursor && items.length < loadedCount);
      setPosts(items);
      setNextCursor(cursor);
      setHasMore(more);
    } catch {
      // Even if the refetch fails, keep the list on screen
    }
  }, [
    client,
    space,
    pageSize,
    isOwner,
    fixedCollection,
    normalizedPrefix,
    selectedCollection,
    selectedTag,
  ]);

  const { version: moderationVersion } = useKnitModerationSignal();
  const seenModerationRef = useRef(moderationVersion);
  useEffect(() => {
    // While loading (e.g. "load more"), refetch after it finishes
    if (isLoading || seenModerationRef.current === moderationVersion) return;
    seenModerationRef.current = moderationVersion;
    void refreshLoadedPages();
  }, [isLoading, moderationVersion, refreshLoadedPages]);

  const loadMore = useCallback(async () => {
    if (!nextCursor) return;
    await loadPosts(nextCursor, true);
  }, [loadPosts, nextCursor]);

  const reload = useCallback(async () => {
    await loadPosts(null, false);
  }, [loadPosts]);

  return {
    space,
    posts: posts as KnitSpaceRootPost<S>[],
    hasMore,
    isLoading,
    error,
    collections: collectionsData.collections,
    tags: collectionsData.tags,
    fixedCollection,
    normalizedPrefix,
    filterableCollections,
    showFilterBar,
    selectedCollection,
    selectedTag,
    selectCollection,
    selectTag,
    loadMore,
    reload,
    reloadCollections,
    upsertPost,
    deletePost,
    togglePostStatus,
  };
}
