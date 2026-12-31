"use client";

import {
  type KnitAttachment,
  type KnitPost,
  type KnitSpaceKey,
  buildPostTree,
} from "@webbel/knit-core";
import { resolveKnitErrorMessage } from "@webbel/knit-ui-shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  useKnitClient,
  useKnitMessages,
  useKnitModerationSignal,
  useKnitSession,
  useKnitSite,
  useKnitSpaces,
  useOptionalKnitSubscriptionsCache,
} from "../context/KnitProvider";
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

export function useKnitThread({
  post,
  maxDepth: maxDepthProp,
  refreshKey = 0,
  onCountChange,
}: UseKnitThreadOptions): UseKnitThreadResult {
  const client = useKnitClient();
  const { user, canManageSite } = useKnitSession();
  const site = useKnitSite();
  const { getSpace } = useKnitSpaces();
  const subscriptionsCache = useOptionalKnitSubscriptionsCache();
  const planLocked = isKnitSpacePlanLocked(site, getSpace(post.space));
  // Until the space settings are fetched, use 1 level as before (props is used only as an upper bound, so no reply button appears at a depth the server rejects)
  const spaceMaxDepth = getSpace(post.space)?.maxReplyDepth;
  const maxDepth = Math.max(
    0,
    Math.min(maxDepthProp ?? Number.POSITIVE_INFINITY, spaceMaxDepth ?? 1),
  );
  const messages = useKnitMessages();
  const { errors } = messages;
  const errorsRef = useRef(errors);
  errorsRef.current = errors;
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  const [items, setItems] = useState<KnitPost[]>([]);
  const [totalCount, setTotalCount] = useState<number>(post.replyCount ?? 0);
  const [pendingCount, setPendingCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const onCountChangeRef = useRef(onCountChange);
  onCountChangeRef.current = onCountChange;
  const requestSeqRef = useRef(0);

  const reload = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    setError(null);
    try {
      const res = await client.listReplies(post.id);
      if (seq !== requestSeqRef.current) return;
      setItems(res.items);
      // The list has no count. All replies are loaded, so count the published ones that are not deleted
      // (the same set as `replyCount` of the root post)
      const publishedCount = countPublishedReplies(res.items);
      setTotalCount(publishedCount);
      setPendingCount(res.pendingCount ?? 0);
      onCountChangeRef.current?.(publishedCount);
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      setError(
        resolveKnitErrorMessage(err, messagesRef.current, {
          fallback: errorsRef.current.commentsLoadFailed,
        }),
      );
    } finally {
      if (seq === requestSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, [client, post.id]);

  useEffect(() => {
    void refreshKey;
    setIsLoading(true);
    void reload();
  }, [reload, refreshKey]);

  // On login, logout or user switch, refetch without keeping replies the previous user could see (e.g. their own pending replies)
  useOnSessionChange(() => {
    setItems([]);
    setPendingCount(0);
    setTotalCount(0);
    setIsLoading(true);
    void reload();
  });

  // Reflect approvals and deletions from elsewhere (owner panel, profile) without a loading state
  const { version: moderationVersion, notify: notifyModeration } = useKnitModerationSignal();
  const seenModerationRef = useRef(moderationVersion);
  useEffect(() => {
    if (seenModerationRef.current === moderationVersion) return;
    seenModerationRef.current = moderationVersion;
    void reload();
  }, [moderationVersion, reload]);

  /** Report changes made in this comment section and refetch ourselves (our own notification does not trigger a second refetch) */
  const notifyAndReload = useCallback(async () => {
    seenModerationRef.current = notifyModeration();
    await reload();
  }, [notifyModeration, reload]);

  const tree = useMemo(
    () => buildPostTree(items, { rootId: post.id, maxDepth }),
    [items, maxDepth, post.id],
  );

  const createReply = useCallback(
    async (
      payload: { body: string; attachments: KnitAttachment[] },
      parentId: string | null = null,
    ) => {
      // The thread's space is the value the server returned (may be a key not in the `.d.ts`). The reply type stays the default
      await client.createPost<KnitSpaceKey, string>({
        parentId: parentId ?? post.id,
        space: post.space as KnitSpaceKey,
        body: payload.body,
        attachments: payload.attachments,
      });
      await notifyAndReload();
      void subscriptionsCache?.refreshIfLoaded();
    },
    [client, post.id, post.space, notifyAndReload, subscriptionsCache],
  );

  const updateReply = useCallback(
    async (replyId: string, payload: { body: string; attachments: KnitAttachment[] }) => {
      await client.updatePost(replyId, {
        body: payload.body,
        attachments: payload.attachments,
      });
      await notifyAndReload();
    },
    [client, notifyAndReload],
  );

  const deleteReply = useCallback(
    async (replyId: string): Promise<boolean> => {
      setError(null);
      try {
        await client.deletePost(replyId);
        await notifyAndReload();
        return true;
      } catch (err) {
        setError(resolveKnitErrorMessage(err, messages, { fallback: errors.commentDeleteFailed }));
        return false;
      }
    },
    [client, errors, messages, notifyAndReload],
  );

  const blockAuthor = useCallback(
    async (userId: string): Promise<boolean> => {
      setError(null);
      try {
        await client.blockUser({ userId });
        // Blocking a user deletes their pending replies
        await notifyAndReload();
        return true;
      } catch (err) {
        setError(resolveKnitErrorMessage(err, messages, { fallback: errors.userBlockFailed }));
        return false;
      }
    },
    [client, errors, messages, notifyAndReload],
  );

  const getPermissions = useCallback(
    (node: KnitPost, depth: number): KnitThreadPermissions => ({
      // A pending reply cannot be replied to (the server also rejects it)
      canReply:
        !planLocked &&
        !node.isDeleted &&
        node.status !== "pending" &&
        post.replyPolicy !== "closed" &&
        depth < maxDepth,
      // The API refuses edits in a space the plan has paused writes to (403 PLAN_LIMIT_SPACES). Deleting stays allowed
      canEdit: Boolean(
        !planLocked && user && !node.isDeleted && node.authorId === user.id && !user.isBlocked,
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
    }),
    [canManageSite, maxDepth, planLocked, post.replyPolicy, user],
  );

  return {
    items,
    tree,
    totalCount,
    pendingCount,
    maxDepth,
    planLocked,
    isLoading,
    error,
    reload,
    createReply,
    updateReply,
    deleteReply,
    blockAuthor,
    getPermissions,
  };
}
