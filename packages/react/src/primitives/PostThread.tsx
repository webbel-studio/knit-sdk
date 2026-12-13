"use client";

import type { KnitPost } from "@webbel/knit-core";
import { type ReactNode, createContext, useContext, useState } from "react";
import {
  type KnitThreadPermissions,
  type UseKnitThreadOptions,
  type UseKnitThreadResult,
  useKnitThread,
} from "../hooks/useKnitThread";

export interface PostThreadContextValue extends UseKnitThreadResult {
  post: UseKnitThreadOptions["post"];
  replyingToId: string | null;
  setReplyingToId: (id: string | null) => void;
  toggleReply: (id: string) => void;
  editingId: string | null;
  setEditingId: (id: string | null) => void;
  startEdit: (id: string) => void;
  cancelEdit: () => void;
}

const PostThreadContext = createContext<PostThreadContextValue | null>(null);

export function usePostThreadContext(): PostThreadContextValue {
  const ctx = useContext(PostThreadContext);
  if (!ctx) {
    throw new Error("PostThread.* components must be used within <PostThread.Root>.");
  }
  return ctx;
}

export interface PostThreadRootProps extends UseKnitThreadOptions {
  children: ReactNode;
}

function PostThreadRoot({
  post,
  maxDepth,
  refreshKey = 0,
  onCountChange,
  children,
}: PostThreadRootProps) {
  const thread = useKnitThread({
    post,
    maxDepth,
    refreshKey,
    onCountChange,
  });

  const [replyingToId, setReplyingToId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  const toggleReply = (id: string) => {
    setEditingId(null);
    setReplyingToId((prev) => (prev === id ? null : id));
  };

  const startEdit = (id: string) => {
    setReplyingToId(null);
    setEditingId(id);
  };

  const cancelEdit = () => {
    setEditingId(null);
  };

  return (
    <PostThreadContext.Provider
      value={{
        ...thread,
        post,
        replyingToId,
        setReplyingToId,
        toggleReply,
        editingId,
        setEditingId,
        startEdit,
        cancelEdit,
      }}
    >
      {children}
    </PostThreadContext.Provider>
  );
}

export interface PostThreadNodeContext {
  depth: number;
  maxDepth: number;
  permissions: KnitThreadPermissions;
  isReplying: boolean;
  isEditing: boolean;
  toggleReply: () => void;
  startEdit: () => void;
  cancelEdit: () => void;
  closeReply: () => void;
  renderChildren: () => ReactNode;
}

export interface PostThreadListProps {
  children: (node: KnitPost, ctx: PostThreadNodeContext) => ReactNode;
}

function PostThreadList({ children }: PostThreadListProps) {
  const {
    tree,
    isLoading,
    maxDepth,
    replyingToId,
    setReplyingToId,
    toggleReply,
    editingId,
    startEdit,
    cancelEdit,
    getPermissions,
  } = usePostThreadContext();

  if (isLoading || tree.length === 0) return null;

  const renderNodes = (nodes: KnitPost[], depth: number): ReactNode =>
    nodes.map((node) => {
      const permissions = getPermissions(node, depth);
      const nodeCtx: PostThreadNodeContext = {
        depth,
        maxDepth,
        permissions,
        isReplying: replyingToId === node.id,
        isEditing: editingId === node.id,
        toggleReply: () => toggleReply(node.id),
        startEdit: () => startEdit(node.id),
        cancelEdit,
        closeReply: () => setReplyingToId(null),
        renderChildren: () =>
          node.replies && node.replies.length > 0 ? renderNodes(node.replies, depth + 1) : null,
      };
      return children(node, nodeCtx);
    });

  return <>{renderNodes(tree, 0)}</>;
}

function PostThreadLoading({ children }: { children: ReactNode }) {
  const { isLoading } = usePostThreadContext();
  if (!isLoading) return null;
  return <>{children}</>;
}

function PostThreadEmpty({ children }: { children: ReactNode }) {
  const { isLoading, tree } = usePostThreadContext();
  if (isLoading || tree.length > 0) return null;
  return <>{children}</>;
}

function PostThreadOpen({ children }: { children: ReactNode }) {
  const { post, planLocked } = usePostThreadContext();
  if (post.replyPolicy === "closed" || planLocked) return null;
  return <>{children}</>;
}

/** Renders only while the plan has paused writes to this space (for the upgrade notice) */
function PostThreadPlanLocked({ children }: { children: ReactNode }) {
  const { planLocked } = usePostThreadContext();
  if (!planLocked) return null;
  return <>{children}</>;
}

function PostThreadClosed({ children }: { children: ReactNode }) {
  const { post, planLocked } = usePostThreadContext();
  // While the plan has paused writes, `PostThread.PlanLocked` explains it. Don't show two notices
  if (post.replyPolicy !== "closed" || planLocked) return null;
  return <>{children}</>;
}

/** Shown only when replies need approval (`replyPolicy === "approval"`), for a "shown after approval" notice */
function PostThreadApproval({ children }: { children: ReactNode }) {
  const { post, planLocked } = usePostThreadContext();
  // Nobody can reply while the plan has paused writes, so "shown after approval" would mislead
  if (post.replyPolicy !== "approval" || planLocked) return null;
  return <>{children}</>;
}

function PostThreadError({
  className,
  children,
}: {
  className?: string;
  children?: (error: string) => ReactNode;
}) {
  const { error } = usePostThreadContext();
  if (!error) return null;
  if (children) return <>{children(error)}</>;
  return (
    <p role="alert" className={className}>
      {error}
    </p>
  );
}

export const PostThread = {
  Root: PostThreadRoot,
  List: PostThreadList,
  Loading: PostThreadLoading,
  Empty: PostThreadEmpty,
  Open: PostThreadOpen,
  PlanLocked: PostThreadPlanLocked,
  Closed: PostThreadClosed,
  Approval: PostThreadApproval,
  Error: PostThreadError,
};
