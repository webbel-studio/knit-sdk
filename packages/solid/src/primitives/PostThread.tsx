import type { KnitPost } from "@webbel/knit-core";
import { type JSX, Show, createContext, createSignal, mergeProps, useContext } from "solid-js";
import {
  type KnitThreadPermissions,
  type UseKnitThreadOptions,
  type UseKnitThreadResult,
  useKnitThread,
} from "../hooks/useKnitThread";
import { ErrorPart } from "./internal";
import { KeyedById } from "./keyed";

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

/** The thread state. A getter object: do not destructure it. */
export function usePostThreadContext(): PostThreadContextValue {
  const ctx = useContext(PostThreadContext);
  if (!ctx) {
    throw new Error("PostThread.* components must be used within <PostThread.Root>.");
  }
  return ctx;
}

export interface PostThreadRootProps extends UseKnitThreadOptions {
  children: JSX.Element;
}

function PostThreadRoot(props: PostThreadRootProps) {
  const thread = useKnitThread(() => ({
    post: props.post,
    maxDepth: props.maxDepth,
    refreshKey: props.refreshKey ?? 0,
    onCountChange: props.onCountChange,
  }));

  const [replyingToId, setReplyingToId] = createSignal<string | null>(null);
  const [editingId, setEditingId] = createSignal<string | null>(null);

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

  const value = mergeProps(thread, {
    get post() {
      return props.post;
    },
    get replyingToId() {
      return replyingToId();
    },
    setReplyingToId,
    toggleReply,
    get editingId() {
      return editingId();
    },
    setEditingId,
    startEdit,
    cancelEdit,
  }) as PostThreadContextValue;

  return <PostThreadContext.Provider value={value}>{props.children}</PostThreadContext.Provider>;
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
  renderChildren: () => JSX.Element;
}

export interface PostThreadListProps {
  /**
   * Called once per node id; the row keeps its state across reloads.
   * `node` is a reactive proxy and `ctx` a getter object: do not destructure either.
   */
  children: (node: KnitPost, ctx: PostThreadNodeContext) => JSX.Element;
}

function PostThreadList(props: PostThreadListProps) {
  const ctx = usePostThreadContext();

  const renderNodes = (nodes: KnitPost[], depth: number): JSX.Element => (
    <KeyedById each={nodes}>
      {(node) => {
        const nodeCtx: PostThreadNodeContext = {
          depth,
          get maxDepth() {
            return ctx.maxDepth;
          },
          get permissions() {
            return ctx.getPermissions(node, depth);
          },
          get isReplying() {
            return ctx.replyingToId === node.id;
          },
          get isEditing() {
            return ctx.editingId === node.id;
          },
          toggleReply: () => ctx.toggleReply(node.id),
          startEdit: () => ctx.startEdit(node.id),
          cancelEdit: () => ctx.cancelEdit(),
          closeReply: () => ctx.setReplyingToId(null),
          renderChildren: () => (
            <Show when={node.replies && node.replies.length > 0}>
              {renderNodes(node.replies ?? [], depth + 1)}
            </Show>
          ),
        };
        return props.children(node, nodeCtx);
      }}
    </KeyedById>
  );

  return <Show when={!ctx.isLoading && ctx.tree.length > 0}>{renderNodes(ctx.tree, 0)}</Show>;
}

function PostThreadLoading(props: { children: JSX.Element }) {
  const ctx = usePostThreadContext();
  return <Show when={ctx.isLoading}>{props.children}</Show>;
}

function PostThreadEmpty(props: { children: JSX.Element }) {
  const ctx = usePostThreadContext();
  return <Show when={!ctx.isLoading && ctx.tree.length === 0}>{props.children}</Show>;
}

function PostThreadOpen(props: { children: JSX.Element }) {
  const ctx = usePostThreadContext();
  return <Show when={ctx.post.replyPolicy !== "closed" && !ctx.planLocked}>{props.children}</Show>;
}

/** Renders only while the plan has paused writes to this space (for the upgrade notice) */
function PostThreadPlanLocked(props: { children: JSX.Element }) {
  const ctx = usePostThreadContext();
  return <Show when={ctx.planLocked}>{props.children}</Show>;
}

function PostThreadClosed(props: { children: JSX.Element }) {
  const ctx = usePostThreadContext();
  // While the plan has paused writes, `PostThread.PlanLocked` explains it. Don't show two notices
  return <Show when={ctx.post.replyPolicy === "closed" && !ctx.planLocked}>{props.children}</Show>;
}

/** Shown only when replies need approval (`replyPolicy === "approval"`), for a "shown after approval" notice */
function PostThreadApproval(props: { children: JSX.Element }) {
  const ctx = usePostThreadContext();
  // Nobody can reply while the plan has paused writes, so "shown after approval" would mislead
  return (
    <Show when={ctx.post.replyPolicy === "approval" && !ctx.planLocked}>{props.children}</Show>
  );
}

function PostThreadError(props: {
  class?: string;
  className?: string;
  children?: (error: string) => JSX.Element;
}) {
  const ctx = usePostThreadContext();
  return (
    <ErrorPart
      error={ctx.error}
      class={props.class}
      className={props.className}
      render={props.children}
    />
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
