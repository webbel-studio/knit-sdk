import { type JSX, createContext, useContext } from "solid-js";
import {
  type UseKnitPostDetailOptions,
  type UseKnitPostDetailResult,
  useKnitPostDetail,
} from "../hooks/useKnitPostDetail";
import { ErrorPart } from "./internal";

export type PostDetailContextValue = UseKnitPostDetailResult;

const PostDetailContext = createContext<PostDetailContextValue | null>(null);

/** The post detail state. A getter object: do not destructure it. */
export function usePostDetailContext(): PostDetailContextValue {
  const ctx = useContext(PostDetailContext);
  if (!ctx) {
    throw new Error("PostDetail.* components must be used within <PostDetail.Root>.");
  }
  return ctx;
}

export interface PostDetailRootProps extends UseKnitPostDetailOptions {
  children: JSX.Element;
}

function PostDetailRoot(props: PostDetailRootProps) {
  const state = useKnitPostDetail(() => ({
    initialPost: props.initialPost,
    onSlugChange: props.onSlugChange,
    onDeleted: props.onDeleted,
  }));

  return <PostDetailContext.Provider value={state}>{props.children}</PostDetailContext.Provider>;
}

function PostDetailError(props: {
  class?: string;
  className?: string;
  children?: (error: string) => JSX.Element;
}) {
  const ctx = usePostDetailContext();
  return (
    <ErrorPart
      error={ctx.error}
      class={props.class}
      className={props.className}
      render={props.children}
    />
  );
}

export const PostDetail = {
  Root: PostDetailRoot,
  Error: PostDetailError,
};
