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
import { batch, createEffect, createMemo, createSignal, on, untrack } from "solid-js";
import {
  useKnitClient,
  useKnitMessages,
  useKnitModerationSignal,
  useKnitSession,
} from "../context/KnitProvider";
import { type MaybeAccessor, resolveAccessor } from "../utils/accessor";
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

/**
 * The root post list of a space, with paging, filters and optimistic updates.
 * Returns a getter object: read the fields inside JSX, effects or memos, and do not destructure it.
 * `options` may be an accessor (e.g. `() => ({ space: space() })`).
 */
export function useKnitPosts<S extends KnitSpaceKey>(
  options: MaybeAccessor<UseKnitPostsOptions<S>>,
): UseKnitPostsResult<S> {
  const o = () => resolveAccessor(options);
  const client = useKnitClient();
  const session = useKnitSession();
  // Members who can write posts see their drafts too (owner, developer, editor, writer)
  const isOwner = createMemo(() => session.can("content"));
  // What is readable changes with membership or participation. Refetch on login, logout and user switch
  const sessionUserId = createMemo(() => session.user?.id ?? null);
  const canManageSite = createMemo(() => session.canManageSite);
  const sessionKey = useSessionKey();
  const messages = useKnitMessages();

  const space = () => o().space;
  const pageSize = () => o().pageSize ?? 10;
  const fixedCollection = createMemo(() => {
    const collection = o().collection;
    return collection ? normalizeCollection(collection) : null;
  });
  const normalizedPrefix = createMemo(() => {
    const collectionPrefix = o().collectionPrefix;
    return !fixedCollection() && collectionPrefix
      ? normalizeCollectionPrefix(collectionPrefix)
      : null;
  });
  const normalizedPropTag = createMemo(() => {
    const tag = o().tag;
    return tag ? normalizeTag(tag) || null : null;
  });

  const initial = untrack(() => o());
  const [posts, setPosts] = createSignal<KnitActivePost[]>(
    // The state holds the broad type; the result is narrowed to the space's root type on return
    initial.initialPosts?.items ?? [],
  );
  // Cursor of the next page (the server does not count the posts)
  const [nextCursor, setNextCursor] = createSignal<string | null>(
    initial.initialPosts?.nextCursor ?? null,
  );
  const [hasMore, setHasMore] = createSignal(initial.initialPosts?.hasMore ?? false);
  const [isLoading, setIsLoading] = createSignal(!initial.initialPosts);
  const [error, setError] = createSignal<string | null>(null);
  const [collectionsData, setCollectionsData] = createSignal<KnitCollectionsResponse>(
    initial.initialCollections ?? { collections: [], tags: [] },
  );
  const [selectedCollection, setSelectedCollection] = createSignal<string | null>(null);
  const [selectedTag, setSelectedTag] = createSignal<string | null>(
    initial.tag ? normalizeTag(initial.tag) || null : null,
  );

  let requestSeq = 0;
  // Advanced on every operation that rewrites the list. Keeps a stale silent refetch from overwriting a later result
  let listVersion = 0;
  let collectionsSeq = 0;

  const statusFilter = () => (isOwner() ? "all" : "published");

  const reloadCollections = async () => {
    // Do not let a stale response (e.g. a fetch made while signed in arriving after logout) overwrite a newer result
    const seq = ++collectionsSeq;
    try {
      const res = await client.listCollections({ space: space(), status: statusFilter() });
      if (seq !== collectionsSeq) return;
      setCollectionsData(res);
    } catch {
      if (seq !== collectionsSeq) return;
      // A collection count fetch failure is not fatal. But do not keep classifications the previous user could read
      // (e.g. someone without access reopens a members-only space)
      setCollectionsData({ collections: [], tags: [] });
    }
  };

  /** The collection filter sent to the API for the given selection */
  const collectionQuery = (activeCollection: string | null) => {
    const fixed = fixedCollection();
    const prefix = normalizedPrefix();
    return fixed
      ? { collection: fixed }
      : activeCollection
        ? { collection: activeCollection }
        : prefix
          ? { collectionPrefix: prefix }
          : {};
  };

  const loadPosts = async (
    cursor: string | null,
    append = false,
    overrides?: { selectedCollection?: string | null; selectedTag?: string | null },
  ) => {
    const seq = ++requestSeq;
    listVersion++;
    const activeCollection =
      overrides && "selectedCollection" in overrides
        ? (overrides.selectedCollection ?? null)
        : selectedCollection();
    const activeTag =
      overrides && "selectedTag" in overrides ? (overrides.selectedTag ?? null) : selectedTag();

    batch(() => {
      setIsLoading(true);
      setError(null);
    });
    try {
      const res = await client.listPosts({
        space: space(),
        ...(cursor ? { cursor } : {}),
        pageSize: pageSize(),
        status: statusFilter(),
        ...collectionQuery(activeCollection),
        ...(activeTag ? { tag: activeTag } : {}),
      });
      if (seq !== requestSeq) return;
      batch(() => {
        // Posts added or moved while paging can show up again in a later page: keep the one already on screen
        setPosts((prev) => {
          if (!append) return res.items;
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...res.items.filter((p) => !seen.has(p.id))];
        });
        setNextCursor(res.nextCursor);
        setHasMore(res.hasMore);
      });
    } catch (err) {
      if (seq !== requestSeq) return;
      batch(() => {
        // If refetching fails (e.g. 404 after logout), do not keep the list the previous user could read
        if (!append) {
          setPosts([]);
          setNextCursor(null);
          setHasMore(false);
        }
        setError(
          resolveKnitErrorMessage(err, messages, {
            fallback: messages.errors.postsLoadFailed,
          }),
        );
      });
    } finally {
      if (seq === requestSeq) {
        setIsLoading(false);
      }
    }
  };

  const filterPropsKey = createMemo(
    () =>
      `${space()}|${fixedCollection() ?? ""}|${normalizedPrefix() ?? ""}|${normalizedPropTag() ?? ""}|${pageSize()}`,
  );

  let prevIsOwner = untrack(isOwner);
  let prevCanManage = untrack(canManageSite);
  let isFirstRun = true;
  let prevSessionKey = untrack(sessionKey);
  let prevSessionUserId = untrack(sessionUserId);
  let prevFilterPropsKey = untrack(filterPropsKey);
  // SSR fetches while signed out, so when a headline-only (locked) list is received while signed in, refetch the body first
  // Same for classifications and tags (do not leave members with no filter bar from an empty list fetched for non-members)
  const needsLockedRefetch =
    untrack(sessionUserId) !== null &&
    Boolean(initial.initialPosts?.items.some((p) => p.locked === true));
  let hasHydratedInitial = Boolean(initial.initialPosts) && !needsLockedRefetch;
  let hasLoadedCollections = Boolean(initial.initialCollections) && !needsLockedRefetch;

  createEffect(
    on(
      [filterPropsKey, isOwner, sessionKey, sessionUserId, canManageSite],
      ([filterKey, owner, key, userId, canManage]) => {
        // Refetch when the session changes (login, logout, user switch, block).
        // Hide the list, classifications and filters the previous user could read without waiting for the network (keep the current display when a guest logs in)
        const sessionChanged = prevSessionKey !== key;
        const userChangedFlag = prevSessionUserId !== userId;
        const hadIdentity = prevSessionUserId !== null;
        // Also refetch when admin status changes (including when site permissions are confirmed later)
        const adminChanged = prevCanManage !== canManage;
        const ownerChanged = prevIsOwner !== owner || sessionChanged || adminChanged;
        // If someone already signed in as an admin opens a list fetched while signed out (e.g. SSR initialPosts),
        // refetch it with admin labels included (so editing from the list does not overwrite existing labels that were not visible).
        // The refetch is issued once from this single place like the others (so a duplicate does not overwrite with a stale filter)
        const adminFieldsMissing =
          isFirstRun &&
          canManage &&
          userId !== null &&
          posts().some((p) => p.adminLabels === undefined && p.locked !== true);
        isFirstRun = false;
        prevCanManage = canManage;
        const filterPropsChanged = sessionChanged || prevFilterPropsKey !== filterKey;
        prevIsOwner = owner;
        prevSessionKey = key;
        prevSessionUserId = userId;
        prevFilterPropsKey = filterKey;

        // If the same user was only promoted to admin, the current list just gains more readable items, so keep it and refetch
        const onlyPromoted = adminChanged && canManage && !userChangedFlag;
        if (sessionChanged && hadIdentity && !onlyPromoted) {
          batch(() => {
            setPosts([]);
            setNextCursor(null);
            setHasMore(false);
            setCollectionsData({ collections: [], tags: [] });
          });
        }

        if (filterPropsChanged) {
          const propTag = normalizedPropTag();
          batch(() => {
            setSelectedCollection(null);
            setSelectedTag(propTag);
          });
          hasHydratedInitial = true;
          void loadPosts(null, false, { selectedCollection: null, selectedTag: propTag });
        } else if (ownerChanged || adminFieldsMissing || !hasHydratedInitial) {
          hasHydratedInitial = true;
          void loadPosts(null, false);
        }
        if (ownerChanged || !hasLoadedCollections) {
          hasLoadedCollections = true;
          void reloadCollections();
        }
      },
    ),
  );

  const filterableCollections = createMemo(() => {
    if (fixedCollection()) return [];
    const prefix = normalizedPrefix();
    const { collections } = collectionsData();
    if (prefix) {
      return collections.filter((item) =>
        matchesCollectionPrefix(normalizeCollection(item.collection), prefix),
      );
    }
    return collections;
  });

  const showFilterBar = createMemo(() => {
    if (selectedTag()) return true;
    if (fixedCollection()) return false;
    const filterable = filterableCollections();
    if (normalizedPrefix()) return filterable.length > 0;
    return (
      filterable.length > 1 ||
      filterable.some((c) => normalizeCollection(c.collection) !== DEFAULT_KNIT_COLLECTION)
    );
  });

  const selectCollection = (nextCollection: string | null) => {
    setSelectedCollection(nextCollection);
    void loadPosts(null, false, { selectedCollection: nextCollection });
  };

  const selectTag = (nextTag: string | null) => {
    const normalized = nextTag ? normalizeTag(nextTag) || null : null;
    setSelectedTag(normalized);
    void loadPosts(null, false, { selectedTag: normalized });
  };

  const postMatchesActiveFilters = (post: KnitActivePost): boolean => {
    const fixed = fixedCollection();
    const selected = selectedCollection();
    const prefix = normalizedPrefix();
    const tag = selectedTag();
    const col = normalizeCollection(post.collection);
    if (fixed && col !== fixed) return false;
    if (!fixed && selected && col !== selected) return false;
    if (!fixed && !selected && prefix && !matchesCollectionPrefix(col, prefix)) {
      return false;
    }
    if (tag) {
      const target = tag.toLowerCase();
      if (!(post.tags ?? []).some((t) => t.toLowerCase() === target)) return false;
    }
    return true;
  };

  const upsertPost = (saved: KnitActivePost, _isEdit: boolean) => {
    listVersion++;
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
  };

  const deletePost = async (postId: string): Promise<boolean> => {
    setError(null);
    try {
      await client.deletePost(postId);
      listVersion++;
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      void reloadCollections();
      return true;
    } catch (err) {
      setError(
        resolveKnitErrorMessage(err, messages, { fallback: messages.errors.postDeleteFailed }),
      );
      return false;
    }
  };

  const togglePostStatus = async (post: KnitActivePost): Promise<KnitActivePost | null> => {
    const nextStatus = post.status === "draft" ? "published" : "draft";
    setError(null);
    try {
      const res = await client.updatePost(post.id, { status: nextStatus });
      listVersion++;
      setPosts((prev) => prev.map((p) => (p.id === post.id ? res.post : p)));
      void reloadCollections();
      return res.post;
    } catch (err) {
      setError(
        resolveKnitErrorMessage(err, messages, {
          fallback: messages.errors.postStatusChangeFailed,
        }),
      );
      return null;
    }
  };

  // When approval or deletion changes the reply count, refetch the loaded pages without a loading state
  const refreshLoadedPages = async () => {
    const version = ++listVersion;
    try {
      const items: KnitActivePost[] = [];
      let more = false;
      let cursor: string | null = null;
      // Walk the pages again from the first until the number of posts on screen is covered
      const loadedCount = posts().length;
      do {
        const res: KnitPaginatedResponse<KnitActivePost> = await client.listPosts({
          space: space(),
          ...(cursor ? { cursor } : {}),
          pageSize: pageSize(),
          status: statusFilter(),
          ...collectionQuery(selectedCollection()),
          ...(selectedTag() ? { tag: selectedTag() as string } : {}),
        });
        // Discard if another load, add or delete happened meanwhile
        if (version !== listVersion) return;
        items.push(...res.items);
        more = res.hasMore;
        cursor = res.nextCursor;
      } while (more && cursor && items.length < loadedCount);
      batch(() => {
        setPosts(items);
        setNextCursor(cursor);
        setHasMore(more);
      });
    } catch {
      // Even if the refetch fails, keep the list on screen
    }
  };

  const moderation = useKnitModerationSignal();
  let seenModeration = untrack(() => moderation.version);
  createEffect(
    on([isLoading, () => moderation.version], ([loading, version]) => {
      // While loading (e.g. "load more"), refetch after it finishes
      if (loading || seenModeration === version) return;
      seenModeration = version;
      void refreshLoadedPages();
    }),
  );

  const loadMore = async () => {
    const cursor = nextCursor();
    if (!cursor) return;
    await loadPosts(cursor, true);
  };

  const reload = async () => {
    await loadPosts(null, false);
  };

  return {
    get space() {
      return space();
    },
    get posts() {
      return posts() as KnitSpaceRootPost<S>[];
    },
    get hasMore() {
      return hasMore();
    },
    get isLoading() {
      return isLoading();
    },
    get error() {
      return error();
    },
    get collections() {
      return collectionsData().collections;
    },
    get tags() {
      return collectionsData().tags;
    },
    get fixedCollection() {
      return fixedCollection();
    },
    get normalizedPrefix() {
      return normalizedPrefix();
    },
    get filterableCollections() {
      return filterableCollections();
    },
    get showFilterBar() {
      return showFilterBar();
    },
    get selectedCollection() {
      return selectedCollection();
    },
    get selectedTag() {
      return selectedTag();
    },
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
