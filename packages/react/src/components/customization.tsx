"use client";

import type { KnitActivePost, KnitAttachment, KnitPost, KnitUserProfile } from "@webbel/knit-core";
import { type ComponentType, type ReactNode, createContext, useContext, useMemo } from "react";
import type {
  KnitComposerDefaultValues,
  KnitComposerFieldVisibilityOptions,
} from "../hooks/useKnitComposer";
import type { KnitMarkdownComponents } from "./KnitMarkdown";
import type { KnitPostEditorProps } from "./KnitPostEditor";

/** How a post card shows the body: the whole body, or a short excerpt */
export type KnitPostBodyDisplay = "full" | "excerpt";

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
  /**
   * Whether to show the "Read more" link to the post page. Defaults to `true`. The post still opens from its title link.
   * Exception: with `bodyDisplay="excerpt"`, a post without a title shows the link even when this is `false`,
   * since there is no other way to the full text.
   */
  showReadMore?: boolean;
  /**
   * `"full"` (default) renders the whole body. `"excerpt"` renders a short plain-text excerpt:
   * the one an admin wrote, or one built from the body. A custom card should treat `undefined` as `"full"`.
   */
  bodyDisplay?: KnitPostBodyDisplay;
  /**
   * Longest excerpt shown with `bodyDisplay="excerpt"`, in code points, ellipsis included. Defaults to `160`.
   * Applies to admin-written and body-built excerpts. Ignored in `"full"` mode. A value that is not a finite
   * number of 1 or more falls back to 160; fractions are floored. Locked posts are unaffected: they show the
   * admin excerpt as written. `KnitPostList` passes a custom card the value after this fallback and flooring.
   */
  excerptLength?: number;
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

/**
 * Field-visibility props a list/detail view forwards to the editor it opens
 * (`PostList` / `PostDetail` `postEditorProps`). A custom `PostEditor` receives them too.
 * `visibleFields` and `hiddenFields` are exclusive here as well (not a `Pick` of
 * `KnitPostEditorProps`, which would drop the exclusivity)
 */
export type KnitPostEditorFieldProps = KnitComposerFieldVisibilityOptions & {
  /** Preset values for a new post (ignored when editing). See `KnitComposerDefaultValues` */
  defaultValues?: KnitComposerDefaultValues;
  /** Whether to show the save-as-draft button (default: true). Site admins only, as before */
  showDraftButton?: boolean;
};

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
