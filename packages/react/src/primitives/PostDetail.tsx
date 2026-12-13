"use client";

import { type ReactNode, createContext, useContext } from "react";
import {
  type UseKnitPostDetailOptions,
  type UseKnitPostDetailResult,
  useKnitPostDetail,
} from "../hooks/useKnitPostDetail";

export type PostDetailContextValue = UseKnitPostDetailResult;

const PostDetailContext = createContext<PostDetailContextValue | null>(null);

export function usePostDetailContext(): PostDetailContextValue {
  const ctx = useContext(PostDetailContext);
  if (!ctx) {
    throw new Error("PostDetail.* components must be used within <PostDetail.Root>.");
  }
  return ctx;
}

export interface PostDetailRootProps extends UseKnitPostDetailOptions {
  children: ReactNode;
}

function PostDetailRoot({ initialPost, onSlugChange, onDeleted, children }: PostDetailRootProps) {
  const state = useKnitPostDetail({
    initialPost,
    onSlugChange,
    onDeleted,
  });

  return <PostDetailContext.Provider value={state}>{children}</PostDetailContext.Provider>;
}

function PostDetailError({
  className,
  children,
}: {
  className?: string;
  children?: (error: string) => ReactNode;
}) {
  const { error } = usePostDetailContext();
  if (!error) return null;
  if (children) return <>{children(error)}</>;
  return (
    <p role="alert" className={className}>
      {error}
    </p>
  );
}

export const PostDetail = {
  Root: PostDetailRoot,
  Error: PostDetailError,
};
