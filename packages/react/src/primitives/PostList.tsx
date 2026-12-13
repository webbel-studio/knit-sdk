"use client";

import type { KnitActivePost } from "@webbel/knit-core";
import { type ButtonHTMLAttributes, type ReactNode, createContext, useContext } from "react";
import {
  type UseKnitPostsOptions,
  type UseKnitPostsResult,
  useKnitPosts,
} from "../hooks/useKnitPosts";

export type PostListContextValue = UseKnitPostsResult;

const PostListContext = createContext<PostListContextValue | null>(null);

export function usePostListContext(): PostListContextValue {
  const ctx = useContext(PostListContext);
  if (!ctx) {
    throw new Error("PostList.* components must be used within <PostList.Root>.");
  }
  return ctx;
}

export interface PostListRootProps extends UseKnitPostsOptions {
  children: ReactNode;
}

function PostListRoot({
  space,
  initialPosts,
  initialCollections,
  collection,
  collectionPrefix,
  tag,
  pageSize,
  children,
}: PostListRootProps) {
  const state = useKnitPosts({
    space,
    initialPosts,
    initialCollections,
    collection,
    collectionPrefix,
    tag,
    pageSize,
  });

  return <PostListContext.Provider value={state}>{children}</PostListContext.Provider>;
}

export interface PostListFeedProps {
  children: (post: KnitActivePost, index: number) => ReactNode;
}

function PostListFeed({ children }: PostListFeedProps) {
  const { posts } = usePostListContext();
  if (posts.length === 0) return null;
  return <>{posts.map((post, index) => children(post, index))}</>;
}

export interface PostListLoadMoreRenderState {
  isLoading: boolean;
  loadedCount: number;
}

export interface PostListLoadMoreProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  children: ReactNode | ((state: PostListLoadMoreRenderState) => ReactNode);
}

function PostListLoadMore({ disabled, onClick, children, ...rest }: PostListLoadMoreProps) {
  const { hasMore, isLoading, posts, loadMore } = usePostListContext();
  if (!hasMore) return null;

  const content =
    typeof children === "function" ? children({ isLoading, loadedCount: posts.length }) : children;

  return (
    <button
      type="button"
      {...rest}
      disabled={disabled ?? isLoading}
      onClick={(e) => {
        onClick?.(e);
        if (!e.defaultPrevented) {
          void loadMore();
        }
      }}
    >
      {content}
    </button>
  );
}

function PostListLoading({ children }: { children: ReactNode }) {
  const { isLoading, posts } = usePostListContext();
  if (!isLoading || posts.length > 0) return null;
  return <>{children}</>;
}

function PostListEmpty({ children }: { children: ReactNode }) {
  const { isLoading, posts } = usePostListContext();
  if (isLoading || posts.length > 0) return null;
  return <>{children}</>;
}

function PostListError({
  className,
  children,
}: {
  className?: string;
  children?: (error: string) => ReactNode;
}) {
  const { error } = usePostListContext();
  if (!error) return null;
  if (children) return <>{children(error)}</>;
  return (
    <p role="alert" className={className}>
      {error}
    </p>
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
