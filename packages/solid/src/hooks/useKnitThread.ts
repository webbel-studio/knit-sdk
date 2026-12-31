import {
  type KnitAttachment,
  type KnitPost,
  type KnitSpaceKey,
  buildPostTree,
} from "@webbel/knit-core";
import { resolveKnitErrorMessage } from "@webbel/knit-ui-shared";
import { batch, createEffect, createMemo, createSignal, on, untrack } from "solid-js";
import {
  useKnitClient,
  useKnitMessages,
  useKnitModerationSignal,
  useKnitSession,
  useKnitSite,
  useKnitSpaces,
  useOptionalKnitSubscriptionsCache,
} from "../context/KnitProvider";
import { type MaybeAccessor, resolveAccessor } from "../utils/accessor";
import { isKnitSpacePlanLocked } from "./useKnitPlanFeatures";
import { useOnSessionChange } from "./useOnSessionChange";

export interface KnitThreadPermissions {
  canReply: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canReport: boolean;
  canBlockAuthor: boolean;
}

export interface UseKnitThreadOptions {
  post: Pick<KnitPost, "id" | "replyPolicy" | "replyCount" | "space">;
  /**
   * How many reply levels to show. It cannot exceed the space's `maxReplyDepth`,
   * and only takes effect when smaller than the space value (`min(maxDepth, space value)`). Defaults to the space value
   */
  maxDepth?: number;
  refreshKey?: number;
  onCountChange?: (count: number) => void;
}

/** Replies that readers see as published (not deleted, not pending) */
function countPublishedReplies(items: KnitPost[]): number {
  return items.filter((r) => !r.isDeleted && r.status === "published").length;
}

export interface UseKnitThreadResult {
  items: KnitPost[];
  tree: KnitPost[];
  totalCount: number;
  /** Number of pending replies (returned to site admins only) */
  pendingCount: number;
  /** Depth limit actually used (`min(props, space)`) */
  maxDepth: number;
  /**
   * Whether writes to this thread's space are paused by the plan (a non-public space on a site that moved down
   * to a plan without them). While true, replying is not possible (the API returns 403 `PLAN_LIMIT_SPACES`)
   */
  planLocked: boolean;
  isLoading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  createReply: (
    payload: { body: string; attachments: KnitAttachment[] },
    parentId?: string | null,
  ) => Promise<void>;
  updateReply: (
    replyId: string,
    payload: { body: string; attachments: KnitAttachment[] },
  ) => Promise<void>;
  deleteReply: (replyId: string) => Promise<boolean>;
  blockAuthor: (userId: string) => Promise<boolean>;
  getPermissions: (node: KnitPost, depth: number) => KnitThreadPermissions;
}

/**
 * The reply thread of a post: loading, the reply tree, and reply actions.
 * Returns a getter object: read the fields inside JSX, effects or memos, and do not destructure it.
 * `options` may be an accessor (e.g. `() => ({ post: post() })`).
 */
export function useKnitThread(options: MaybeAccessor<UseKnitThreadOptions>): UseKnitThreadResult {
  const o = () => resolveAccessor(options);
  const client = useKnitClient();
  const subscriptionsCache = useOptionalKnitSubscriptionsCache();
  const session = useKnitSession();
  const site = useKnitSite();
  const { getSpace } = useKnitSpaces();
  const postId = createMemo(() => o().post.id);
  const planLocked = createMemo(() => isKnitSpacePlanLocked(site(), getSpace(o().post.space)));
  // Until the space settings are fetched, use 1 level as before (props is used only as an upper bound, so no reply button appears at a depth the server rejects)
  const maxDepth = createMemo(() => {
    const spaceMaxDepth = getSpace(o().post.space)?.maxReplyDepth;
    return Math.max(0, Math.min(o().maxDepth ?? Number.POSITIVE_INFINITY, spaceMaxDepth ?? 1));
  });
  const messages = useKnitMessages();

  const [items, setItems] = createSignal<KnitPost[]>([]);
  const [totalCount, setTotalCount] = createSignal<number>(untrack(() => o().post.replyCount ?? 0));
  const [pendingCount, setPendingCount] = createSignal(0);
  const [isLoading, setIsLoading] = createSignal(true);
  const [error, setError] = createSignal<string | null>(null);

  let requestSeq = 0;

  const reload = async () => {
    const seq = ++requestSeq;
    const id = postId();
    setError(null);
    try {
      const res = await client.listReplies(id);
      if (seq !== requestSeq) return;
      // The list has no count. All replies are loaded, so count the published ones that are not deleted
      // (the same set as `replyCount` of the root post)
      const publishedCount = countPublishedReplies(res.items);
      batch(() => {
        setItems(res.items);
        setTotalCount(publishedCount);
        setPendingCount(res.pendingCount ?? 0);
      });
      o().onCountChange?.(publishedCount);
    } catch (err) {
      if (seq !== requestSeq) return;
      setError(
        resolveKnitErrorMessage(err, messages, {
          fallback: messages.errors.commentsLoadFailed,
        }),
      );
    } finally {
      if (seq === requestSeq) {
        setIsLoading(false);
      }
    }
  };

  // Load on setup and whenever the post or `refreshKey` changes
  createEffect(
    on([postId, () => o().refreshKey ?? 0], () => {
      setIsLoading(true);
      void reload();
    }),
  );

  // On login, logout or user switch, refetch without keeping replies the previous user could see (e.g. their own pending replies)
  useOnSessionChange(() => {
    batch(() => {
      setItems([]);
      setPendingCount(0);
      setTotalCount(0);
      setIsLoading(true);
    });
    void reload();
  });

  // Reflect approvals and deletions from elsewhere (owner panel, profile) without a loading state
  const moderation = useKnitModerationSignal();
  let seenModeration = untrack(() => moderation.version);
  createEffect(
    on(
      () => moderation.version,
      (version) => {
        if (seenModeration === version) return;
        seenModeration = version;
        void reload();
      },
      { defer: true },
    ),
  );

  /** Report changes made in this comment section and refetch ourselves (our own notification does not trigger a second refetch) */
  const notifyAndReload = async () => {
    seenModeration = moderation.notify();
    await reload();
  };

  const tree = createMemo(() => buildPostTree(items(), { rootId: postId(), maxDepth: maxDepth() }));

  const createReply = async (
    payload: { body: string; attachments: KnitAttachment[] },
    parentId: string | null = null,
  ) => {
    const { post } = o();
    // The thread's space is the value the server returned (may be a key not in the `.d.ts`). The reply type stays the default
    await client.createPost<KnitSpaceKey, string>({
      parentId: parentId ?? post.id,
      space: post.space as KnitSpaceKey,
      body: payload.body,
      attachments: payload.attachments,
    });
    await notifyAndReload();
    void subscriptionsCache?.refreshIfLoaded();
  };

  const updateReply = async (
    replyId: string,
    payload: { body: string; attachments: KnitAttachment[] },
  ) => {
    await client.updatePost(replyId, {
      body: payload.body,
      attachments: payload.attachments,
    });
    await notifyAndReload();
  };

  const deleteReply = async (replyId: string): Promise<boolean> => {
    setError(null);
    try {
      await client.deletePost(replyId);
      await notifyAndReload();
      return true;
    } catch (err) {
      setError(
        resolveKnitErrorMessage(err, messages, { fallback: messages.errors.commentDeleteFailed }),
      );
      return false;
    }
  };

  const blockAuthor = async (userId: string): Promise<boolean> => {
    setError(null);
    try {
      await client.blockUser({ userId });
      // Blocking a user deletes their pending replies
      await notifyAndReload();
      return true;
    } catch (err) {
      setError(
        resolveKnitErrorMessage(err, messages, { fallback: messages.errors.userBlockFailed }),
      );
      return false;
    }
  };

  const getPermissions = (node: KnitPost, depth: number): KnitThreadPermissions => {
    const user = session.user;
    const canManageSite = session.canManageSite;
    return {
      // A pending reply cannot be replied to (the server also rejects it)
      canReply:
        !planLocked() &&
        !node.isDeleted &&
        node.status !== "pending" &&
        o().post.replyPolicy !== "closed" &&
        depth < maxDepth(),
      // The API refuses edits in a space the plan has paused writes to (403 PLAN_LIMIT_SPACES). Deleting stays allowed
      canEdit: Boolean(
        !planLocked() && user && !node.isDeleted && node.authorId === user.id && !user.isBlocked,
      ),
      canDelete: Boolean(user && !node.isDeleted && (node.authorId === user.id || canManageSite)),
      // A pending reply cannot be reported (only the author and admins can see it)
      canReport: Boolean(
        !node.isDeleted && node.status !== "pending" && (!user || node.authorId !== user.id),
      ),
      canBlockAuthor: Boolean(
        canManageSite &&
          !node.isDeleted &&
          node.authorId &&
          user &&
          node.authorId !== user.id &&
          node.author &&
          !node.author.isDeleted,
      ),
    };
  };

  return {
    get items() {
      return items();
    },
    get tree() {
      return tree();
    },
    get totalCount() {
      return totalCount();
    },
    get pendingCount() {
      return pendingCount();
    },
    get maxDepth() {
      return maxDepth();
    },
    get planLocked() {
      return planLocked();
    },
    get isLoading() {
      return isLoading();
    },
    get error() {
      return error();
    },
    reload,
    createReply,
    updateReply,
    deleteReply,
    blockAuthor,
    getPermissions,
  };
}
