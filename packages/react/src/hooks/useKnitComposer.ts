"use client";

import {
  DEFAULT_KNIT_COLLECTION,
  type KnitActivePost,
  type KnitAttachment,
  type KnitAutoTagResolver,
  type KnitCollectionSummary,
  type KnitPostFields,
  type KnitPostType,
  type KnitPostTypeKey,
  type KnitReplyPolicy,
  type KnitRootPostStatus,
  type KnitSpaceDefaultReplyTypeKey,
  type KnitSpaceKey,
  type KnitSpaceReplyTypeKey,
  type KnitSpaceRootTypeKey,
  type KnitTagSummary,
  clearReplyDraft,
  extractTagsFromPost,
  loadReplyDraft,
  normalizeCollection,
  normalizeTag,
  normalizeTags,
  saveReplyDraft,
} from "@webbel/knit-core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  useKnitAuth,
  useKnitClient,
  useKnitCustomization,
  useKnitMessages,
  useKnitSession,
  useKnitSite,
  useKnitSpaces,
  useOptionalKnitSubscriptionsCache,
} from "../context/KnitProvider";
import { resolveKnitErrorMessage } from "../utils/errors";
import { useExclusiveRun } from "./useExclusiveRun";
import { useKnitMediaUpload } from "./useKnitMediaUpload";
import { isKnitSpacePlanLocked } from "./useKnitPlanFeatures";

export interface KnitComposerSubmitPayload {
  parentId: string | null;
  /** Key of the space written to (`space` when creating a root post or reply, the post's space when editing. Absent if unknown) */
  space?: KnitSpaceKey;
  /** Key of the post type being written (present only when `typeKey` is given. If omitted, the space's root type or default reply type) */
  typeKey?: string;
  /**
   * User-defined field values. For a new post, the entered values plus the type's defaults. For an edit, only the changed keys
   * (cleared values are `null`). Absent when there are none
   */
  fields?: Record<string, unknown>;
  title: string | null;
  slug?: string;
  body: string;
  status: KnitRootPostStatus;
  collection: string;
  tags: string[];
  /** Set only when the user picks one. If omitted, a new post uses the space default and an edit keeps the current value */
  replyPolicy?: KnitReplyPolicy;
  attachments: KnitAttachment[];
  /** Excerpt for headline-only posts (set only when a site admin enters one) */
  excerpt?: string | null;
  /** Admin labels (set only when a site admin enters them. Separate from reader-facing tags) */
  adminLabels?: string[];
}

/** Drop keys whose value is undefined (cleared). Only entered values stay in the draft */
function definedFields(fields: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));
}

function isEmptyFieldValue(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === "string" && !value.trim());
}

/** Turn the admin label input (comma or 、 separated) into an array */
export function parseAdminLabelsInput(input: string): string[] {
  return input
    .split(/[,、]/)
    .map((label) => label.trim())
    .filter((label) => label.length > 0);
}

/**
 * Default type key written by `useKnitComposer` (when `typeKey` is omitted). Without `space` it is all types,
 * with `parentId` (a string) the space's default reply type, otherwise the space's root type
 */
export type KnitComposerDefaultTypeKey<
  S extends KnitSpaceKey | undefined,
  P extends string | null | undefined,
> = [S] extends [KnitSpaceKey]
  ? [P] extends [string]
    ? KnitSpaceDefaultReplyTypeKey<Exclude<S, undefined>>
    : KnitSpaceRootTypeKey<Exclude<S, undefined>>
  : KnitPostTypeKey;

/** Type keys allowed for `typeKey` of `useKnitComposer` (reply types the space allows for replies, the root type for root posts) */
export type KnitComposerAllowedTypeKey<
  S extends KnitSpaceKey | undefined,
  P extends string | null | undefined,
> = [S] extends [KnitSpaceKey]
  ? [P] extends [string]
    ? KnitSpaceReplyTypeKey<Exclude<S, undefined>>
    : KnitSpaceRootTypeKey<Exclude<S, undefined>>
  : KnitPostTypeKey;

export interface UseKnitComposerOptions<
  S extends KnitSpaceKey | undefined = KnitSpaceKey | undefined,
  P extends string | null | undefined = string | null | undefined,
  K extends string = KnitComposerDefaultTypeKey<S, P>,
> {
  /**
   * Key of the post type to write. For root posts the space's root type if omitted, for replies the space's default reply type.
   * Not used when editing (a post's type cannot change). With `KnitTypeRegistry` filled, only the `space`'s types can be written,
   * and omitting it still lets `space` determine the types of `fields` and `setField`
   */
  typeKey?: K & KnitComposerAllowedTypeKey<S, P>;
  /**
   * Key of the space written to. Required when creating a root post or reply (a reply uses the thread's space).
   * Not needed when editing, since the existing post's space is used
   */
  space?: S;
  /** Parent post ID when creating a reply or comment (top-level post if omitted) */
  parentId?: P;
  /** Existing post being edited */
  initialPost?: KnitActivePost | null;
  /** Target ID for edit mode without passing initialPost */
  editTargetId?: string | null;
  initialBody?: string;
  initialAttachments?: KnitAttachment[];
  /** Initial collection for a new post */
  defaultCollection?: string;
  /** Locks the collection when set */
  lockedCollection?: string;
  /** Locks the parent hierarchy when set */
  collectionPrefix?: string;
  /** Existing collection candidates (fetched automatically for top-level posts if omitted) */
  availableCollections?: KnitCollectionSummary[];
  /** Existing tag candidates (fetched automatically for top-level posts if omitted) */
  availableTags?: KnitTagSummary[];
  /** Custom auto-tag function */
  resolveAutoTags?: KnitAutoTagResolver;
  /**
   * Whether to auto-save input to sessionStorage while signed out and restore it after sign-in.
   * Default: true when parentId is set (and not editing), false otherwise.
   */
  persistDraft?: boolean;
  /** Overrides the sessionStorage key for the draft */
  draftScope?: { postId: string; parentId?: string | null };
  /**
   * Custom submit handler. If omitted, KnitClient.createPost / updatePost runs automatically.
   */
  onSubmit?: (payload: KnitComposerSubmitPayload) => Promise<KnitActivePost | undefined>;
  /** Called when saving completes */
  onSaved?: (post: KnitActivePost) => void;
}

export interface UseKnitComposerResult<K extends string = KnitPostTypeKey> {
  /**
   * Post type being written (the space's root type, the `typeKey` type, or the post's own type when editing). Its default fields (`builtinFields`)
   * decide whether to show title and slug inputs, and `fields` builds the user-defined field inputs.
   * null before fetching, for replies without `space`, and for edits with unknown type (inputs are not hidden)
   */
  postType: KnitPostType | null;
  /** Key of the post type being written (when `typeKey` is given, or the post's own type when editing. null if unknown) */
  typeKey: string | null;
  /**
   * Current values of the user-defined fields (include type defaults for a new post. For an edit they start from the post's values).
   * With `KnitTypeRegistry` filled, they are typed by the fields of the type determined by `space` (and `typeKey`)
   */
  fields: Partial<KnitPostFields<K>>;
  /** Set one user-defined field. `undefined` clears the value */
  setField: <F extends Extract<keyof KnitPostFields<K>, string>>(
    key: F,
    value: KnitPostFields<K>[F] | undefined,
  ) => void;
  isEditMode: boolean;
  isReplyMode: boolean;
  title: string;
  setTitle: (value: string) => void;
  /** Whether excerpt and admin labels can be entered (root posts by site admins only) */
  canEditAdminFields: boolean;
  /** Whether the excerpt can be entered (root posts by anyone who can write) */
  canEditExcerpt: boolean;
  excerpt: string;
  setExcerpt: (value: string) => void;
  /** Admin label input (comma separated) */
  adminLabels: string;
  setAdminLabels: (value: string) => void;
  slug: string;
  setSlug: (value: string) => void;
  body: string;
  setBody: (value: string) => void;
  collection: string;
  setCollection: (value: string) => void;
  effectiveCollection: string;
  normalizedLockedCollection: string | null;
  effectiveCollections: KnitCollectionSummary[];
  /** How the root post accepts replies. The initial value for a new post is the space default */
  replyPolicy: KnitReplyPolicy;
  setReplyPolicy: (value: KnitReplyPolicy) => void;
  attachments: KnitAttachment[];
  isUploading: boolean;
  uploadFiles: (files: FileList | File[] | null) => Promise<KnitAttachment[]>;
  uploadInlineImages: (files: FileList | File[] | null) => Promise<KnitAttachment[]>;
  removeAttachment: (id: string) => void;
  tagInput: string;
  setTagInput: (value: string) => void;
  autoTags: string[];
  activeAutoTags: string[];
  dismissedAutoTags: string[];
  manualTags: string[];
  finalTags: string[];
  suggestedTags: KnitTagSummary[];
  addManualTag: (raw: string) => void;
  removeManualTag: (tag: string) => void;
  dismissAutoTag: (tag: string) => void;
  restoreAutoTag: (tag: string) => void;
  restoredNotice: boolean;
  dismissRestoredNotice: () => void;
  isSubmitting: boolean;
  isAuthenticated: boolean;
  isAuthenticating: boolean;
  isBlocked: boolean;
  /** Whether the plan has paused writes to this space (a non-public space on a site that moved down to Free) */
  planLocked: boolean;
  error: string | null;
  loginAndKeepDraft: () => Promise<void>;
  submit: (status?: KnitRootPostStatus) => Promise<KnitActivePost | boolean | null>;
}

export function useKnitComposer<
  S extends KnitSpaceKey | undefined = undefined,
  P extends string | null | undefined = undefined,
  K extends string = KnitComposerDefaultTypeKey<S, P>,
>({
  typeKey: requestedTypeKey,
  space,
  parentId = null,
  initialPost = null,
  editTargetId = null,
  initialBody,
  initialAttachments,
  defaultCollection,
  lockedCollection,
  collectionPrefix,
  availableCollections,
  availableTags,
  resolveAutoTags,
  persistDraft,
  draftScope,
  onSubmit,
  onSaved,
}: UseKnitComposerOptions<S, P, K> = {}): UseKnitComposerResult<K> {
  const client = useKnitClient();
  const subscriptionsCache = useOptionalKnitSubscriptionsCache();
  const { isAuthenticated, isAuthenticating, user, canManageSite, can } = useKnitSession();
  const canAuthor = can("content");
  const { login } = useKnitAuth();
  const { resolveAutoTags: providerResolveAutoTags } = useKnitCustomization();
  const effectiveResolveAutoTags = resolveAutoTags ?? providerResolveAutoTags;

  const targetEditId = initialPost?.id ?? editTargetId ?? null;
  const isEditMode = Boolean(targetEditId);
  const effectiveParentId = parentId ?? initialPost?.parentId ?? null;
  const isReplyMode = Boolean(effectiveParentId);
  // When editing, treat the post's space as returned by the server (may be a key not in the `.d.ts`) as the write target key
  const effectiveSpace: KnitSpaceKey | undefined =
    (initialPost?.space as KnitSpaceKey | undefined) ?? space;
  const shouldPersistDraft = persistDraft ?? (isReplyMode && !isEditMode);

  const normalizedLockedCollection = lockedCollection
    ? normalizeCollection(lockedCollection)
    : null;

  const initialCollection = normalizedLockedCollection
    ? normalizedLockedCollection
    : normalizeCollection(
        initialPost?.collection ?? defaultCollection ?? collectionPrefix ?? DEFAULT_KNIT_COLLECTION,
      );

  const [title, setTitle] = useState(initialPost?.title ?? "");
  const [slug, setSlug] = useState(initialPost?.slug ?? "");
  const [excerpt, setExcerpt] = useState(initialPost?.excerpt ?? "");
  const [adminLabels, setAdminLabels] = useState((initialPost?.adminLabels ?? []).join(", "));
  const [body, setBodyState] = useState(initialBody ?? initialPost?.body ?? "");
  // User-defined fields: hold only the values the user changed (undefined means "cleared").
  // For a new post they sit on the type's defaults, for an edit on the post's values (the server's post after saving)
  const [editedFields, setEditedFields] = useState<Record<string, unknown>>({});
  const [savedFields, setSavedFields] = useState<Record<string, unknown> | null>(null);
  const [collection, setCollection] = useState(initialCollection);
  // Value picked by the user. While nothing is picked it is not sent, so the existing post's value or the server-side space default applies
  const [selectedReplyPolicy, setSelectedReplyPolicy] = useState<KnitReplyPolicy | null>(null);
  const [restoredNotice, setRestoredNotice] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitGuard = useExclusiveRun();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const messages = useKnitMessages();
  const { errors } = messages;

  const media = useKnitMediaUpload({
    initialAttachments: initialAttachments ?? initialPost?.attachments ?? [],
    // Images are uploaded before the post is saved, so the server checks the target as it does when saving
    target: { space: effectiveSpace, parentId: effectiveParentId, postId: targetEditId },
  });

  // Draft storage key
  const draftPostId = draftScope?.postId ?? effectiveParentId ?? "__root__";
  const draftParentId = draftScope ? (draftScope.parentId ?? null) : null;
  const draftKey = `${draftPostId}:${draftParentId ?? ""}`;
  // Draft fields are those of the given type (do not mix them even if another type's form has the same parent)
  const draftTypeKey = requestedTypeKey ?? null;

  const [hydratedDraftKey, setHydratedDraftKey] = useState<string | null>(
    shouldPersistDraft ? null : draftKey,
  );
  const prevAuthRef = useRef(isAuthenticated);

  // After hydration, restore the unsaved body from sessionStorage
  useEffect(() => {
    if (!shouldPersistDraft || isEditMode) {
      setHydratedDraftKey(draftKey);
      return;
    }
    const restored = loadReplyDraft(draftPostId, {
      parentId: draftParentId,
      typeKey: draftTypeKey,
    });
    if (restored?.fields) setEditedFields(restored.fields);
    if (restored?.body) {
      setBodyState(restored.body);
      setRestoredNotice(Boolean(restored.body.trim()));
    }
    setHydratedDraftKey(draftKey);
  }, [draftKey, draftParentId, draftPostId, draftTypeKey, isEditMode, shouldPersistDraft]);

  // Auto-save input to sessionStorage while signed out
  useEffect(() => {
    if (!shouldPersistDraft || isEditMode || hydratedDraftKey !== draftKey) return;
    if (!isAuthenticated) {
      saveReplyDraft(draftPostId, {
        body,
        parentId: draftParentId,
        fields: definedFields(editedFields),
        typeKey: draftTypeKey,
      });
    }
  }, [
    editedFields,
    body,
    draftKey,
    draftParentId,
    draftPostId,
    draftTypeKey,
    hydratedDraftKey,
    isAuthenticated,
    isEditMode,
    shouldPersistDraft,
  ]);

  // Restore the unsaved body only on the signed-out to signed-in transition
  useEffect(() => {
    const wasAuthenticated = prevAuthRef.current;
    prevAuthRef.current = isAuthenticated;
    if (!shouldPersistDraft || isEditMode || wasAuthenticated || !isAuthenticated) return;
    const draft = loadReplyDraft(draftPostId, { parentId: draftParentId, typeKey: draftTypeKey });
    if (draft?.fields) {
      const restoredFields = draft.fields;
      setEditedFields((current) => (Object.keys(current).length > 0 ? current : restoredFields));
    }
    if (draft?.body.trim()) {
      setBodyState((current) => (current.trim() ? current : draft.body));
      setRestoredNotice(true);
    }
  }, [draftParentId, draftPostId, draftTypeKey, isAuthenticated, isEditMode, shouldPersistDraft]);

  // Fetch collection and tag candidates automatically, in top-level post mode only
  const [fetchedCollections, setFetchedCollections] = useState<KnitCollectionSummary[]>([]);
  const [fetchedTags, setFetchedTags] = useState<KnitTagSummary[]>([]);

  useEffect(() => {
    if (isReplyMode || !effectiveSpace) return;
    if (availableCollections !== undefined && availableTags !== undefined) return;
    let active = true;
    void client
      .listCollections({ space: effectiveSpace, status: "all" })
      .then((res) => {
        if (!active) return;
        setFetchedCollections(res.collections);
        setFetchedTags(res.tags);
      })
      .catch(() => {
        // Posting keeps working even if fetching candidates fails
      });
    return () => {
      active = false;
    };
  }, [client, availableCollections, availableTags, isReplyMode, effectiveSpace]);

  // Post shape of the space (whether to show the title and slug inputs)
  // If fetching fails, inputs stay visible and server validation decides
  const { getSpace, reload: reloadSpaces } = useKnitSpaces({ enabled: false });
  // A reply reads the type definition only when `space` is passed (without it, types are not used as before)
  const typeSpace: KnitSpaceKey | undefined = isReplyMode ? space : effectiveSpace;
  useEffect(() => {
    // Refetch each time the editor opens, to pick up shape and defaults changed in the Console
    if (typeSpace) void reloadSpaces();
  }, [reloadSpaces, typeSpace]);
  const typeSpaceInfo = getSpace(typeSpace);
  const site = useKnitSite();
  const planLocked = isKnitSpacePlanLocked(site, typeSpaceInfo);
  const currentSpace = isReplyMode ? null : typeSpaceInfo;
  const postType: UseKnitComposerResult["postType"] = useMemo(() => {
    if (!typeSpaceInfo) return null;
    const candidates = isReplyMode ? typeSpaceInfo.replyTypes : [typeSpaceInfo.rootType];
    // When editing, the post's type (decided at creation). A post whose space type changed later has no type definition, so it is not hidden
    const key = initialPost
      ? initialPost.typeKey
      : (requestedTypeKey ??
        (isReplyMode ? typeSpaceInfo.defaultReplyType.key : typeSpaceInfo.rootType.key));
    return candidates.find((type) => type.key === key) ?? null;
  }, [typeSpaceInfo, initialPost, isReplyMode, requestedTypeKey]);
  const typeKey = initialPost?.typeKey ?? postType?.key ?? requestedTypeKey ?? null;

  // When the type, space or edit target changes, drop the changed values and the post-save baseline (not on first render, to keep draft restore)
  const fieldsResetKey = `${typeSpace ?? ""}\u0000${requestedTypeKey ?? ""}\u0000${targetEditId ?? ""}`;
  // Compare the edit target by id and updatedAt, not by reference (so a new object each render does not clear input)
  const initialPostKey = initialPost ? `${initialPost.id}\u0000${initialPost.updatedAt}` : "";
  const fieldsResetKeyRef = useRef(fieldsResetKey);
  const initialPostKeyRef = useRef(initialPostKey);
  useEffect(() => {
    if (
      fieldsResetKeyRef.current === fieldsResetKey &&
      initialPostKeyRef.current === initialPostKey
    ) {
      return;
    }
    fieldsResetKeyRef.current = fieldsResetKey;
    initialPostKeyRef.current = initialPostKey;
    setEditedFields({});
    setSavedFields(null);
  }, [fieldsResetKey, initialPostKey]);
  const baseFields = useMemo<Record<string, unknown>>(() => {
    if (savedFields) return { ...savedFields };
    if (initialPost) return { ...(initialPost.fields as Record<string, unknown>) };
    const defaults: Record<string, unknown> = {};
    for (const field of postType?.fields ?? []) {
      if (field.default !== undefined) defaults[field.key] = field.default;
      // A required checkbox is "untouched = off". Without a value it could not be submitted untouched (the required value is missing)
      else if (field.kind === "boolean" && field.required) defaults[field.key] = false;
    }
    return defaults;
  }, [initialPost, postType, savedFields]);
  const fields = useMemo(() => {
    const merged: Record<string, unknown> = { ...baseFields };
    for (const [key, value] of Object.entries(editedFields)) {
      if (value === undefined) delete merged[key];
      else merged[key] = value;
    }
    return merged;
  }, [baseFields, editedFields]);
  const setField = useCallback((key: string, value: unknown) => {
    setEditedFields((prev) => ({ ...prev, [key]: value }));
  }, []);
  const replyPolicy: KnitReplyPolicy =
    selectedReplyPolicy ?? initialPost?.replyPolicy ?? currentSpace?.defaultReplyPolicy ?? "open";

  const effectiveCollections = availableCollections ?? fetchedCollections;
  const effectiveAvailableTags = availableTags ?? fetchedTags;
  const effectiveCollection = normalizedLockedCollection ?? normalizeCollection(collection);

  const initialAutoTagKeys = useMemo(() => {
    if (!initialPost || isReplyMode) return new Set<string>();
    const initialAuto = extractTagsFromPost(
      {
        title: initialPost.title,
        body: initialPost.body,
        collection: initialPost.collection,
      },
      { resolveAutoTags: effectiveResolveAutoTags },
    );
    return new Set(initialAuto.map((t) => t.toLowerCase()));
  }, [initialPost, effectiveResolveAutoTags, isReplyMode]);

  const [dismissedAutoKeys, setDismissedAutoKeys] = useState<string[]>(() => {
    if (!initialPost || isReplyMode) return [];
    const savedKeys = new Set((initialPost.tags ?? []).map((t) => t.toLowerCase()));
    return [...initialAutoTagKeys].filter((k) => !savedKeys.has(k));
  });

  const [manualTags, setManualTags] = useState<string[]>(() => {
    if (!initialPost || isReplyMode) return [];
    return normalizeTags(
      (initialPost.tags ?? []).filter((t) => !initialAutoTagKeys.has(t.toLowerCase())),
    );
  });
  const [tagInput, setTagInput] = useState("");

  // Types that do not use tags have no tags at all (no auto-tag extraction, no suggestions, nothing sent)
  const usesTags = postType?.builtinFields.tags !== "none";
  const autoTags = useMemo(() => {
    if (isReplyMode || !usesTags) return [];
    return extractTagsFromPost(
      {
        title: title.trim() || null,
        body,
        collection: effectiveCollection,
      },
      { resolveAutoTags: effectiveResolveAutoTags },
    );
  }, [title, body, effectiveCollection, effectiveResolveAutoTags, isReplyMode, usesTags]);

  const dismissedSet = useMemo(() => new Set(dismissedAutoKeys), [dismissedAutoKeys]);
  const activeAutoTags = useMemo(
    () => autoTags.filter((tag) => !dismissedSet.has(tag.toLowerCase())),
    [autoTags, dismissedSet],
  );
  const dismissedAutoTags = useMemo(
    () => autoTags.filter((tag) => dismissedSet.has(tag.toLowerCase())),
    [autoTags, dismissedSet],
  );

  const activeAutoKeySet = useMemo(
    () => new Set(activeAutoTags.map((t) => t.toLowerCase())),
    [activeAutoTags],
  );
  const visibleManualTags = useMemo(
    () => (usesTags ? manualTags.filter((t) => !activeAutoKeySet.has(t.toLowerCase())) : []),
    [manualTags, activeAutoKeySet, usesTags],
  );

  const finalTags = useMemo(
    () => normalizeTags([...activeAutoTags, ...visibleManualTags]),
    [activeAutoTags, visibleManualTags],
  );
  const finalTagKeySet = useMemo(() => new Set(finalTags.map((t) => t.toLowerCase())), [finalTags]);

  const suggestedTags = useMemo(
    () =>
      usesTags
        ? effectiveAvailableTags.filter((item) => !finalTagKeySet.has(item.tag.toLowerCase()))
        : [],
    [effectiveAvailableTags, finalTagKeySet, usesTags],
  );

  const setBody = useCallback((value: string) => {
    setBodyState(value);
    setRestoredNotice(false);
  }, []);

  const dismissRestoredNotice = useCallback(() => setRestoredNotice(false), []);

  const addManualTag = useCallback(
    (raw: string) => {
      const cleaned = normalizeTag(raw);
      if (!cleaned) return;
      const key = cleaned.toLowerCase();
      if (dismissedSet.has(key)) {
        setDismissedAutoKeys((prev) => prev.filter((k) => k !== key));
        setTagInput("");
        return;
      }
      if (activeAutoKeySet.has(key)) {
        setTagInput("");
        return;
      }
      setManualTags((prev) => normalizeTags([...prev, cleaned]));
      setTagInput("");
    },
    [activeAutoKeySet, dismissedSet],
  );

  const removeManualTag = useCallback((tag: string) => {
    const key = tag.toLowerCase();
    setManualTags((prev) => prev.filter((t) => t.toLowerCase() !== key));
  }, []);

  const dismissAutoTag = useCallback((tag: string) => {
    const key = tag.toLowerCase();
    setDismissedAutoKeys((prev) => (prev.includes(key) ? prev : [...prev, key]));
    setManualTags((prev) => prev.filter((t) => t.toLowerCase() !== key));
  }, []);

  const restoreAutoTag = useCallback((tag: string) => {
    const key = tag.toLowerCase();
    setDismissedAutoKeys((prev) => prev.filter((k) => k !== key));
  }, []);

  const loginAndKeepDraft = useCallback(async () => {
    setSubmitError(null);
    if (shouldPersistDraft && !isEditMode) {
      saveReplyDraft(draftPostId, {
        body,
        parentId: draftParentId,
        fields: definedFields(editedFields),
        typeKey: draftTypeKey,
      });
    }
    try {
      await login();
      if (shouldPersistDraft && !isEditMode) {
        const restored = loadReplyDraft(draftPostId, {
          parentId: draftParentId,
          typeKey: draftTypeKey,
        });
        if (restored?.fields) setEditedFields(restored.fields);
        if (restored?.body.trim()) {
          setBodyState(restored.body);
          setRestoredNotice(true);
        }
      }
    } catch (err) {
      setSubmitError(resolveKnitErrorMessage(err, messages, { fallback: errors.loginFailed }));
    }
  }, [
    body,
    editedFields,
    draftParentId,
    draftPostId,
    draftTypeKey,
    errors,
    messages,
    isEditMode,
    login,
    shouldPersistDraft,
  ]);

  const submit = useCallback(
    async (status: KnitRootPostStatus = "published"): Promise<KnitActivePost | boolean | null> => {
      if (isSubmitting || media.isUploading) return null;
      if (user?.isBlocked || planLocked) return false;

      if (!isAuthenticated) {
        await loginAndKeepDraft();
        return false;
      }

      if (!body.trim()) {
        setSubmitError(isReplyMode ? errors.commentBodyRequired : errors.postBodyRequired);
        return false;
      }

      // Check the type's required fields (default and user-defined) before sending.
      // Look only at default fields the user can enter (slug, tags and excerpt are admin-only)
      if (postType) {
        const builtin = postType.builtinFields;
        const pendingTagForCheck = isReplyMode ? "" : normalizeTag(tagInput);
        const missingBuiltin =
          (!isReplyMode && builtin.title === "required" && !title.trim()) ||
          (!isReplyMode && canAuthor && builtin.slug === "required" && !slug.trim()) ||
          (!isReplyMode &&
            canAuthor &&
            builtin.tags === "required" &&
            finalTags.length === 0 &&
            !pendingTagForCheck) ||
          (!isReplyMode && canAuthor && builtin.excerpt === "required" && !excerpt.trim()) ||
          (builtin.attachments === "required" && media.attachments.length === 0);
        const missingField = postType.fields.some(
          (field) => field.required && isEmptyFieldValue(fields[field.key]),
        );
        if (missingBuiltin || missingField) {
          setSubmitError(errors.postRequiredFieldsMissing);
          return false;
        }
      }

      const pendingTag = isReplyMode ? "" : normalizeTag(tagInput);
      // Types that do not use tags or the excerpt get neither (auto tags from `#tags` and URLs included):
      // the API rejects them on create and ignores them on edit
      const usesExcerpt = postType?.builtinFields.excerpt !== "none";
      const tagsToSubmit =
        isReplyMode || !usesTags
          ? []
          : pendingTag
            ? normalizeTags([...finalTags, pendingTag])
            : finalTags;

      // New: send all current values. Edit: send only the changed keys (cleared values are null)
      // Do not send keys not in the type (leftover input or drafts from before the type changed). When the type is unknown, do not narrow
      const knownKeys = postType ? new Set(postType.fields.map((field) => field.key)) : null;
      const pick = (entries: [string, unknown][]) =>
        entries.filter(([key]) => !knownKeys || knownKeys.has(key));
      let fieldsToSubmit: Record<string, unknown> | undefined;
      if (isEditMode) {
        const changed = pick(Object.entries(editedFields)).map(
          ([key, value]) => [key, value === undefined ? null : value] as const,
        );
        fieldsToSubmit = changed.length > 0 ? Object.fromEntries(changed) : undefined;
      } else {
        const picked = pick(Object.entries(fields));
        fieldsToSubmit = picked.length > 0 ? Object.fromEntries(picked) : undefined;
      }

      const payload: KnitComposerSubmitPayload = {
        parentId: effectiveParentId,
        ...(effectiveSpace ? { space: effectiveSpace } : {}),
        ...(requestedTypeKey && !isEditMode ? { typeKey: requestedTypeKey } : {}),
        ...(fieldsToSubmit ? { fields: fieldsToSubmit } : {}),
        title: isReplyMode ? null : title.trim() || null,
        slug: isReplyMode ? undefined : slug.trim() || undefined,
        body: isReplyMode ? body.trim() : body,
        status,
        collection: effectiveCollection,
        tags: tagsToSubmit,
        replyPolicy: selectedReplyPolicy ?? undefined,
        attachments: media.attachments,
        // Excerpt and admin labels are for root posts by site admins only (the API also ignores values from non-admins)
        // When editing and the given post has no such values (fetched via a non-admin path), do not overwrite them with empty ones
        ...(canAuthor &&
        !isReplyMode &&
        usesExcerpt &&
        (initialPost?.excerpt !== undefined || !isEditMode || excerpt.trim())
          ? { excerpt: excerpt.trim() || null }
          : {}),
        ...(canManageSite &&
        !isReplyMode &&
        (initialPost?.adminLabels !== undefined ||
          !isEditMode ||
          parseAdminLabelsInput(adminLabels).length > 0)
          ? { adminLabels: parseAdminLabelsInput(adminLabels) }
          : {}),
      };

      if (!submitGuard.enter()) return null;
      setIsSubmitting(true);
      setSubmitError(null);
      media.clearError();
      try {
        let savedPost: KnitActivePost | undefined;
        if (onSubmit) {
          savedPost = await onSubmit(payload);
        } else if (targetEditId) {
          const res = await client.updatePost(
            targetEditId,
            isReplyMode
              ? { body: payload.body, attachments: payload.attachments, fields: payload.fields }
              : {
                  fields: payload.fields,
                  title: payload.title,
                  slug: payload.slug,
                  body: payload.body,
                  status: payload.status,
                  collection: payload.collection,
                  tags: payload.tags,
                  replyPolicy: payload.replyPolicy,
                  attachments: payload.attachments,
                  excerpt: payload.excerpt,
                  adminLabels: payload.adminLabels,
                },
          );
          savedPost = res.post;
        } else {
          if (!effectiveSpace) {
            throw new Error(
              isReplyMode
                ? "The space prop is required to create a reply."
                : "The space prop is required to create a post.",
            );
          }
          // The type is already checked against the caller's `space` and `typeKey`. Send without narrowing the type here (K = string)
          const res = isReplyMode
            ? await client.createPost<KnitSpaceKey, string>({
                parentId: payload.parentId ?? "",
                space: effectiveSpace,
                typeKey: payload.typeKey as KnitSpaceReplyTypeKey<KnitSpaceKey> | undefined,
                fields: payload.fields,
                body: payload.body,
                attachments: payload.attachments,
              })
            : await client.createPost<KnitSpaceKey, string>({
                space: effectiveSpace,
                typeKey: payload.typeKey as KnitSpaceRootTypeKey<KnitSpaceKey> | undefined,
                fields: payload.fields,
                title: payload.title,
                slug: payload.slug,
                body: payload.body,
                status: payload.status,
                collection: payload.collection,
                tags: payload.tags,
                replyPolicy: payload.replyPolicy,
                attachments: payload.attachments,
                excerpt: payload.excerpt,
                adminLabels: payload.adminLabels,
              });
          savedPost = res.post;
        }

        if (savedPost) {
          onSaved?.(savedPost);
          if (savedPost.status === "published") {
            void subscriptionsCache?.refreshIfLoaded();
          }
        }
        if (isEditMode && savedPost) {
          // From here on, use the post the server returned as the baseline (so stale values are not resent and others' changes are not reverted)
          setSavedFields({ ...(savedPost.fields as Record<string, unknown>) });
          setEditedFields({});
        }

        if (!isEditMode) {
          if (shouldPersistDraft) {
            clearReplyDraft(draftPostId, { parentId: draftParentId });
          }
          setTitle("");
          setSlug("");
          setEditedFields({});
          setExcerpt("");
          setAdminLabels("");
          setBodyState("");
          setCollection(initialCollection);
          setManualTags([]);
          setDismissedAutoKeys([]);
          setTagInput("");
          media.reset([]);
          setSelectedReplyPolicy(null);
          setRestoredNotice(false);
        }
        return savedPost ?? true;
      } catch (err) {
        setSubmitError(
          resolveKnitErrorMessage(err, messages, {
            fallback: isReplyMode ? errors.commentSubmitFailed : errors.postSaveFailed,
            rateLimited: errors.commentRateLimited,
          }),
        );
        return false;
      } finally {
        setIsSubmitting(false);
        submitGuard.leave();
      }
    },
    [
      adminLabels,
      submitGuard,
      body,
      canManageSite,
      canAuthor,
      initialPost?.adminLabels,
      initialPost?.excerpt,
      client,
      excerpt,
      postType,
      editedFields,
      fields,
      requestedTypeKey,
      selectedReplyPolicy,
      draftParentId,
      draftPostId,
      effectiveCollection,
      errors,
      messages,
      finalTags,
      initialCollection,
      isAuthenticated,
      isEditMode,
      isReplyMode,
      isSubmitting,
      loginAndKeepDraft,
      media,
      onSaved,
      onSubmit,
      effectiveParentId,
      effectiveSpace,
      shouldPersistDraft,
      slug,
      tagInput,
      targetEditId,
      title,
      user?.isBlocked,
      planLocked,
      subscriptionsCache,
      usesTags,
    ],
  );

  return {
    postType,
    typeKey,
    fields: fields as Partial<KnitPostFields<K>>,
    setField: setField as UseKnitComposerResult<K>["setField"],
    isEditMode,
    isReplyMode,
    title,
    setTitle,
    canEditAdminFields: canManageSite && !isReplyMode,
    canEditExcerpt: canAuthor && !isReplyMode,
    excerpt,
    setExcerpt,
    adminLabels,
    setAdminLabels,
    slug,
    setSlug,
    body,
    setBody,
    collection,
    setCollection,
    effectiveCollection,
    normalizedLockedCollection,
    effectiveCollections,
    replyPolicy,
    setReplyPolicy: setSelectedReplyPolicy,
    attachments: media.attachments,
    isUploading: media.isUploading,
    uploadFiles: media.uploadFiles,
    uploadInlineImages: media.uploadInlineImages,
    removeAttachment: media.removeAttachment,
    tagInput,
    setTagInput,
    autoTags,
    activeAutoTags,
    dismissedAutoTags,
    manualTags: visibleManualTags,
    finalTags,
    suggestedTags,
    addManualTag,
    removeManualTag,
    dismissAutoTag,
    restoreAutoTag,
    restoredNotice,
    dismissRestoredNotice,
    isSubmitting,
    isAuthenticated,
    isAuthenticating,
    isBlocked: Boolean(user?.isBlocked),
    planLocked,
    error: submitError ?? media.error,
    loginAndKeepDraft,
    submit,
  };
}
