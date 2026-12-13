"use client";

import type { KnitActivePost, KnitAttachment, KnitPost, KnitUserProfile } from "@webbel/knit-core";
import { type ComponentType, type ReactNode, createContext, useContext, useMemo } from "react";
import type { KnitMarkdownComponents } from "./KnitMarkdown";
import type { KnitPostEditorProps } from "./KnitPostEditor";

export interface KnitPostCardProps {
  post: KnitActivePost;
  postHref?: string;
  isOwner: boolean;
  onEdit?: (post: KnitActivePost) => void;
  onDelete?: (post: KnitActivePost) => void;
  onToggleStatus?: (post: KnitActivePost) => void;
  onImageClick?: (attachment: KnitAttachment) => void;
  onTagClick?: (tag: string) => void;
  onCollectionClick?: (collection: string) => void;
  onAuthorClick?: (author: KnitUserProfile) => void;
  markdownComponents?: KnitMarkdownComponents;
  /**
   * Whether to show the post's collection badge. Defaults to `true`.
   * The default UI shows it only where it works as a filter: `KnitPostList` passes `false` when its
   * collection is fixed (every post shares it), and `KnitPostDetail` always passes `false`.
   */
  showCollection?: boolean;
  /** Whether to show the "Read more" link to the post page. Defaults to `true`. The post still opens from its title link. */
  showReadMore?: boolean;
  /** Whether to show the comment count. Defaults to `false`. */
  showCommentCount?: boolean;
  /** Makes the comment count a link to the comments on the post page (`postHref#comments`). Defaults to `false`. Needs `showCommentCount` and `postHref`. */
  linkCommentCount?: boolean;
}

export interface KnitEmptyStateProps {
  isOwner: boolean;
  onCreateClick?: () => void;
}

export interface KnitThreadItemProps {
  post: KnitPost;
  depth: number;
  maxDepth: number;
  canReply: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canReport?: boolean;
  canBlockAuthor?: boolean;
  onReply?: (post: KnitPost) => void;
  onEdit?: (post: KnitPost) => void;
  onDelete?: (post: KnitPost) => void;
  onReport?: (post: KnitPost) => void;
  onBlockAuthor?: (post: KnitPost) => void;
  onAuthorClick?: (author: KnitUserProfile) => void;
  onImageClick?: (attachment: KnitAttachment) => void;
  markdownComponents?: KnitMarkdownComponents;
}

export interface KnitUIComponents {
  PostCard?: ComponentType<KnitPostCardProps>;
  PostEditor?: ComponentType<KnitPostEditorProps>;
  EmptyState?: ComponentType<KnitEmptyStateProps>;
  ThreadItem?: ComponentType<KnitThreadItemProps>;
}

export interface KnitUIProviderProps {
  /** Overrides parts of the default UI (`@webbel/knit-react/ui`) within this subtree. Nested providers merge with parent overrides. */
  components?: KnitUIComponents;
  children: ReactNode;
}

const KnitUIComponentsContext = createContext<KnitUIComponents | undefined>(undefined);

function mergeUIComponents(
  base?: KnitUIComponents,
  overrides?: Partial<KnitUIComponents>,
): KnitUIComponents | undefined {
  if (!base && !overrides) return undefined;
  const result: KnitUIComponents = { ...base };
  if (overrides) {
    if (overrides.PostCard !== undefined) result.PostCard = overrides.PostCard;
    if (overrides.PostEditor !== undefined) result.PostEditor = overrides.PostEditor;
    if (overrides.EmptyState !== undefined) result.EmptyState = overrides.EmptyState;
    if (overrides.ThreadItem !== undefined) result.ThreadItem = overrides.ThreadItem;
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

/**
 * Provides component overrides for the default UI layer (`@webbel/knit-react/ui`).
 * Kept separate from `KnitProvider` so the headless Layer 1 does not depend on Layer 2 UI slots.
 */
export function KnitUIProvider({ components, children }: KnitUIProviderProps) {
  const parent = useContext(KnitUIComponentsContext);
  const merged = useMemo(() => mergeUIComponents(parent, components), [parent, components]);

  return (
    <KnitUIComponentsContext.Provider value={merged}>{children}</KnitUIComponentsContext.Provider>
  );
}

export function useKnitUIComponents(
  overrides?: Partial<KnitUIComponents>,
): KnitUIComponents | undefined {
  const ctx = useContext(KnitUIComponentsContext);
  return useMemo(() => mergeUIComponents(ctx, overrides), [ctx, overrides]);
}
