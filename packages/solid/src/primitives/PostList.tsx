import type { KnitActivePost } from "@webbel/knit-core";
import { type JSX, Show, createContext, splitProps, useContext } from "solid-js";
import {
  type UseKnitPostsOptions,
  type UseKnitPostsResult,
  useKnitPosts,
} from "../hooks/useKnitPosts";
import { ErrorPart, callEventHandler, mergeClass, renderChild } from "./internal";
import { KeyedById } from "./keyed";

export type PostListContextValue = UseKnitPostsResult;

const PostListContext = createContext<PostListContextValue | null>(null);

/** The post list state. A getter object: do not destructure it. */
export function usePostListContext(): PostListContextValue {
  const ctx = useContext(PostListContext);
  if (!ctx) {
    throw new Error("PostList.* components must be used within <PostList.Root>.");
  }
  return ctx;
}

export interface PostListRootProps extends UseKnitPostsOptions {
  children: JSX.Element;
}

function PostListRoot(props: PostListRootProps) {
  const state = useKnitPosts(() => ({
    space: props.space,
    initialPosts: props.initialPosts,
    initialCollections: props.initialCollections,
    collection: props.collection,
    collectionPrefix: props.collectionPrefix,
    tag: props.tag,
    pageSize: props.pageSize,
  }));

  return <PostListContext.Provider value={state}>{props.children}</PostListContext.Provider>;
}

export interface PostListFeedProps {
  /**
   * Called once per post id; the row keeps its state across refetches.
   * `post` is a reactive proxy: read its fields inside JSX, effects or memos.
   * `index` is a plain number (the React-compatible signature): it is the position when the row was
   * first rendered and does NOT update when posts are inserted or reordered. Do not use it for
   * anything that must follow the position (such as "first item" styling or numbering); derive that
   * from `post` or from the list instead.
   */
  children: (post: KnitActivePost, index: number) => JSX.Element;
}

function PostListFeed(props: PostListFeedProps) {
  const ctx = usePostListContext();
  return (
    <Show when={ctx.posts.length > 0}>
      <KeyedById each={ctx.posts}>{(post, index) => props.children(post, index())}</KeyedById>
    </Show>
  );
}

export interface PostListLoadMoreRenderState {
  isLoading: boolean;
  loadedCount: number;
}

export interface PostListLoadMoreProps
  extends Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  class?: string;
  /** Also accepted for copy-paste parity with React; merged into `class` */
  className?: string;
  /** Content, or a function receiving the state (a getter object: do not destructure it) */
  children: JSX.Element | ((state: PostListLoadMoreRenderState) => JSX.Element);
}

function PostListLoadMore(props: PostListLoadMoreProps) {
  const [local, rest] = splitProps(props, [
    "disabled",
    "onClick",
    "children",
    "class",
    "className",
  ]);
  const ctx = usePostListContext();
  const state: PostListLoadMoreRenderState = {
    get isLoading() {
      return ctx.isLoading;
    },
    get loadedCount() {
      return ctx.posts.length;
    },
  };

  return (
    <Show when={ctx.hasMore}>
      <button
        type="button"
        {...rest}
        class={mergeClass(local)}
        disabled={local.disabled ?? ctx.isLoading}
        onClick={(e) => {
          callEventHandler(local.onClick, e);
          if (!e.defaultPrevented) {
            void ctx.loadMore();
          }
        }}
      >
        {renderChild(local.children, state)}
      </button>
    </Show>
  );
}

function PostListLoading(props: { children: JSX.Element }) {
  const ctx = usePostListContext();
  return <Show when={ctx.isLoading && ctx.posts.length === 0}>{props.children}</Show>;
}

function PostListEmpty(props: { children: JSX.Element }) {
  const ctx = usePostListContext();
  return <Show when={!ctx.isLoading && ctx.posts.length === 0}>{props.children}</Show>;
}

function PostListError(props: {
  class?: string;
  className?: string;
  children?: (error: string) => JSX.Element;
}) {
  const ctx = usePostListContext();
  return (
    <ErrorPart
      error={ctx.error}
      class={props.class}
      className={props.className}
      render={props.children}
    />
  );
}

export const PostList = {
  Root: PostListRoot,
  Feed: PostListFeed,
  LoadMore: PostListLoadMore,
  Loading: PostListLoading,
  Empty: PostListEmpty,
  Error: PostListError,
};
