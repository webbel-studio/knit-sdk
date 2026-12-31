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
import { resolveKnitErrorMessage } from "@webbel/knit-ui-shared";
import { batch, createEffect, createMemo, createSignal, on, onCleanup, untrack } from "solid-js";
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
import { type MaybeAccessor, resolveAccessor } from "../utils/accessor";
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
  /** Absent when the title field is hidden while editing (the current value is kept) or the type does not use a title */
  title?: string | null;
  slug?: string;
  body: string;
  status: KnitRootPostStatus;
  /** Absent when the collection field is hidden while editing without `lockedCollection` (the current value is kept) */
  collection?: string;
  /** Absent when the tags field is hidden while editing (the current value is kept) */
  tags?: string[];
  /** Set only when the user picks one (or `defaultValues.replyPolicy` presets it for a new post). If omitted, a new post uses the space default and an edit keeps the current value */
  replyPolicy?: KnitReplyPolicy;
  attachments: KnitAttachment[];
  /** Excerpt for headline-only posts (set only when a site admin enters one) */
  excerpt?: string | null;
  /** Admin labels (set only when a site admin enters them. Separate from reader-facing tags) */
  adminLabels?: string[];
}

/**
 * Built-in fields whose visibility a composer can control (`visibleFields` / `hiddenFields`).
 * The body is always shown and is not part of this list
 */
export type KnitComposerFieldKey =
  | "title"
  | "slug"
  | "collection"
  | "tags"
  | "replyPolicy"
  | "excerpt"
  | "adminLabels";

/**
 * Which built-in fields a composer shows. Set at most one of the two lists (the type rejects both):
 * `visibleFields` is the allowlist of fields to show (`[]` hides every built-in field; the body and
 * `children` always show), `hiddenFields` is the denylist of fields to hide. With neither set, every
 * field is a candidate. Fields the post type does not use (`builtinFields` is `none`) and fields the
 * signed-in user may not edit stay hidden either way. A hidden field keeps its preset
 * (`defaultValues`) or natural default on a new post, and is left untouched (omitted from the
 * payload) when editing.
 *
 * Wrapper props that carry this selection should intersect this type
 * (`type MyProps = KnitPostEditorProps & { ... }`): `interface MyProps extends ...` cannot extend
 * the union, and `Pick` / `Omit` over the props silently drop the exclusivity
 */
export type KnitComposerFieldVisibilityOptions =
  | {
      /** Built-in fields to show (allowlist). Cannot be combined with `hiddenFields` */
      visibleFields?: readonly KnitComposerFieldKey[];
      hiddenFields?: never;
    }
  | {
      /** Built-in fields to hide (denylist). Cannot be combined with `visibleFields` */
      hiddenFields?: readonly KnitComposerFieldKey[];
      visibleFields?: never;
    };

/**
 * Fold the two lists into the exclusive options shape for forwarding between layers. Typed callers
 * set at most one list; a JavaScript caller that passes both anyway keeps the old behavior (a field
 * in both lists is hidden) by narrowing the allowlist. `null` counts as unset, as it did before
 * the exclusivity constraint
 *
 * @internal
 */
export function normalizeFieldVisibilityOptions(
  visibleFields: readonly KnitComposerFieldKey[] | undefined,
  hiddenFields: readonly KnitComposerFieldKey[] | undefined,
): KnitComposerFieldVisibilityOptions {
  if (visibleFields != null) {
    return {
      visibleFields:
        hiddenFields != null
          ? visibleFields.filter((key) => !hiddenFields.includes(key))
          : visibleFields,
    };
  }
  return hiddenFields != null ? { hiddenFields } : {};
}

/**
 * Preset values for a new post. Ignored when editing, so an existing post is never overwritten by a preset.
 * The collection is preset with `defaultCollection` / `lockedCollection` instead
 */
export interface KnitComposerDefaultValues {
  title?: string;
  slug?: string;
  /** Initial manual tags. When the tags field is hidden, these are the tags the new post gets (auto tags stay off) */
  tags?: string[];
  /** Initial reply policy, sent as the picked value. When omitted, a new post uses the space default */
  replyPolicy?: KnitReplyPolicy;
  excerpt?: string | null;
  adminLabels?: string[];
}

/**
 * Effective visibility of each built-in field: `visibleFields` / `hiddenFields` combined with the post type's
 * `builtinFields` (`none` fields are never visible). Permission gating is not included: who may edit a field
 * still depends on the session, as before
 */
export type KnitComposerFieldVisibility = Record<KnitComposerFieldKey, boolean>;

const COMPOSER_FIELD_KEYS: KnitComposerFieldKey[] = [
  "title",
  "slug",
  "collection",
  "tags",
  "replyPolicy",
  "excerpt",
  "adminLabels",
];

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

interface UseKnitComposerBaseOptions<
  S extends KnitSpaceKey | undefined = KnitSpaceKey | undefined,
  P extends string | null | undefined = string | null | undefined,
  K extends string = KnitComposerDefaultTypeKey<S, P>,
> {
  /**
   * Key of the post type to write. For root posts the space's root type if omitted, for replies the space's default reply type.
   * Not used when editing (editing does not change a post's type; a root post's type follows its space's post type). With `KnitTypeRegistry` filled, only the `space`'s types can be written,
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
  /**
   * Existing post being edited (edit mode). Inputs are filled from it on the first render only, so key the component
   * that calls this hook by `post.id` (`Composer.Root` does this itself). Saving is refused if the post's ID
   * changed after mount, or if the post is headline-only (`locked`). If you only have the ID, fetch it with `client.getPost(id, { space })` and render
   * `<PostEditor initialPost={post} onSaved={...} />`
   */
  initialPost?: KnitActivePost | null;
  /** Initial Markdown body for a new post or reply (ignored when `initialPost` is given) */
  initialBody?: string;
  /** Initial attachments for a new post or reply (ignored when `initialPost` is given) */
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
  /** Preset values for a new post (ignored when editing). See `KnitComposerDefaultValues` */
  defaultValues?: KnitComposerDefaultValues;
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

/**
 * Options of `useKnitComposer`. Field visibility is exclusive: set `visibleFields` or
 * `hiddenFields`, not both. See `KnitComposerFieldVisibilityOptions`
 */
export type UseKnitComposerOptions<
  S extends KnitSpaceKey | undefined = KnitSpaceKey | undefined,
  P extends string | null | undefined = string | null | undefined,
  K extends string = KnitComposerDefaultTypeKey<S, P>,
> = UseKnitComposerBaseOptions<S, P, K> & KnitComposerFieldVisibilityOptions;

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
  /** Effective visibility of each built-in field. See `KnitComposerFieldVisibility` */
  fieldVisibility: KnitComposerFieldVisibility;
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
/**
 * State and actions of the post / reply composer (new post, reply or edit), including drafts,
 * tags, user-defined fields, media and the plan lock.
 * Returns a getter object: read the fields inside JSX, effects or memos, and do not destructure it.
 * `options` may be an accessor (e.g. `() => ({ space: space(), parentId: props.parentId })`).
 * `initialPost`, `initialBody` and `initialAttachments` seed the inputs once, when the hook is created.
 */
export function useKnitComposer<
  S extends KnitSpaceKey | undefined = undefined,
  P extends string | null | undefined = undefined,
  K extends string = KnitComposerDefaultTypeKey<S, P>,
>(options: MaybeAccessor<UseKnitComposerOptions<S, P, K>> = {}): UseKnitComposerResult<K> {
  const o = () => resolveAccessor(options);
  const client = useKnitClient();
  const subscriptionsCache = useOptionalKnitSubscriptionsCache();
  const session = useKnitSession();
  const canAuthor = createMemo(() => session.can("content"));
  const { login } = useKnitAuth();
  const customization = useKnitCustomization();
  const effectiveResolveAutoTags = () => o().resolveAutoTags ?? customization.resolveAutoTags;

  const requestedTypeKey = createMemo(() => o().typeKey as string | undefined);
  const initialPost = createMemo(() => o().initialPost ?? null);
  const targetEditId = createMemo(() => initialPost()?.id ?? null);
  const isEditMode = createMemo(() => Boolean(targetEditId()));
  // The inputs are filled on mount only. If the edit target changed since then (it arrived late or was
  // swapped), or the post was headline-only (`locked`), they do not hold the post's values: saving would overwrite them
  const mountedTarget = untrack(() => ({
    id: targetEditId(),
    locked: initialPost()?.locked === true,
  }));
  const unsafeEditTarget = createMemo(
    () =>
      mountedTarget.id !== targetEditId() || mountedTarget.locked || initialPost()?.locked === true,
  );
  const effectiveParentId = createMemo(() => o().parentId ?? initialPost()?.parentId ?? null);
  const isReplyMode = createMemo(() => Boolean(effectiveParentId()));
  // When editing, treat the post's space as returned by the server (may be a key not in the `.d.ts`) as the write target key
  const effectiveSpace = createMemo<KnitSpaceKey | undefined>(
    () =>
      (initialPost()?.space as KnitSpaceKey | undefined) ?? (o().space as KnitSpaceKey | undefined),
  );
  const shouldPersistDraft = createMemo(() => o().persistDraft ?? (isReplyMode() && !isEditMode()));

  const normalizedLockedCollection = createMemo(() => {
    const locked = o().lockedCollection;
    return locked ? normalizeCollection(locked) : null;
  });

  const initialCollection = () => {
    const locked = normalizedLockedCollection();
    if (locked) return locked;
    const opts = o();
    return normalizeCollection(
      initialPost()?.collection ??
        opts.defaultCollection ??
        opts.collectionPrefix ??
        DEFAULT_KNIT_COLLECTION,
    );
  };

  // Field visibility from the allowlist/denylist alone (the post type's `none` fields are folded in
  // once the type is known, below). The type allows only one list; if a JavaScript caller passes
  // both anyway, hidden wins
  const visibleKey = createMemo(() => {
    const v = o().visibleFields;
    return v ? v.join(",") : null;
  });
  const hiddenKey = createMemo(() => (o().hiddenFields ?? []).join(","));
  const configVisible = createMemo<Record<KnitComposerFieldKey, boolean>>(() => {
    const vk = visibleKey();
    const visible = vk === null ? null : new Set(vk.split(",").filter(Boolean));
    const hidden = new Set(hiddenKey().split(",").filter(Boolean));
    return Object.fromEntries(
      COMPOSER_FIELD_KEYS.map((key) => [key, (!visible || visible.has(key)) && !hidden.has(key)]),
    ) as Record<KnitComposerFieldKey, boolean>;
  });
  const isHidden = (key: KnitComposerFieldKey) => !configVisible()[key];

  // The inputs are seeded once from the options (like React's `useState` initializers)
  const seed = untrack(() => {
    const post = initialPost();
    const reply = isReplyMode();
    const edit = isEditMode();
    const presetValues = edit || reply ? undefined : o().defaultValues;
    return {
      initialPost: post,
      initialBody: o().initialBody,
      initialAttachments: o().initialAttachments,
      collection: initialCollection(),
      isReplyMode: reply,
      presetValues,
      missingAtMount: {
        excerpt: post?.excerpt === undefined,
        adminLabels: post?.adminLabels === undefined,
      },
    };
  });
  const [title, setTitle] = createSignal(seed.initialPost?.title ?? seed.presetValues?.title ?? "");
  const [slug, setSlug] = createSignal(seed.initialPost?.slug ?? seed.presetValues?.slug ?? "");
  const [excerpt, setExcerptState] = createSignal(
    seed.initialPost?.excerpt ?? seed.presetValues?.excerpt ?? "",
  );
  const [adminLabels, setAdminLabelsState] = createSignal(
    (seed.initialPost?.adminLabels ?? seed.presetValues?.adminLabels ?? []).join(", "),
  );
  const touched = { excerpt: false, adminLabels: false };
  const arrived = { excerpt: false, adminLabels: false };
  // Emptying an input before its value arrives makes it untouched again: the user has not seen what they would erase
  const setExcerpt = (value: string) => {
    touched.excerpt = arrived.excerpt || value.trim() !== "";
    setExcerptState(() => value);
  };
  const setAdminLabels = (value: string) => {
    touched.adminLabels = arrived.adminLabels || parseAdminLabelsInput(value).length > 0;
    setAdminLabelsState(() => value);
  };
  const lateExcerpt = createMemo(() =>
    seed.missingAtMount.excerpt ? initialPost()?.excerpt : undefined,
  );
  const lateAdminLabels = createMemo(() =>
    seed.missingAtMount.adminLabels ? initialPost()?.adminLabels?.join(", ") : undefined,
  );
  createEffect(
    on([lateExcerpt, lateAdminLabels, unsafeEditTarget], ([nextExcerpt, nextLabels, unsafe]) => {
      if (unsafe) return;
      if (nextExcerpt !== undefined) {
        arrived.excerpt = true;
        if (!touched.excerpt) setExcerptState(() => nextExcerpt ?? "");
      }
      if (nextLabels !== undefined) {
        arrived.adminLabels = true;
        if (!touched.adminLabels) setAdminLabelsState(() => nextLabels);
      }
    }),
  );
  const [body, setBodyState] = createSignal(
    (seed.initialPost ? seed.initialPost.body : seed.initialBody) ?? "",
  );
  // User-defined fields: hold only the values the user changed (undefined means "cleared").
  // For a new post they sit on the type's defaults, for an edit on the post's values (the server's post after saving)
  const [editedFields, setEditedFields] = createSignal<Record<string, unknown>>({});
  const [savedFields, setSavedFields] = createSignal<Record<string, unknown> | null>(null);
  const [collection, setCollection] = createSignal(seed.collection);
  // Value picked by the user (or preset by `defaultValues` for a new post). While nothing is picked it is not sent,
  // so the existing post's value or the server-side space default applies
  const [selectedReplyPolicy, setSelectedReplyPolicy] = createSignal<KnitReplyPolicy | null>(
    seed.presetValues?.replyPolicy ?? null,
  );
  const [restoredNotice, setRestoredNotice] = createSignal(false);
  const [isSubmitting, setIsSubmitting] = createSignal(false);
  const submitGuard = useExclusiveRun();
  const [submitError, setSubmitError] = createSignal<string | null>(null);
  const messages = useKnitMessages();

  const media = useKnitMediaUpload(() => ({
    initialAttachments:
      (seed.initialPost ? seed.initialPost.attachments : seed.initialAttachments) ?? [],
    // Images are uploaded before the post is saved, so the server checks the target as it does when saving
    target: {
      space: effectiveSpace(),
      parentId: effectiveParentId(),
      postId: targetEditId(),
    },
  }));

  // Draft storage key
  const draftPostId = createMemo(() => o().draftScope?.postId ?? effectiveParentId() ?? "__root__");
  const draftParentId = createMemo(() => {
    const scope = o().draftScope;
    return scope ? (scope.parentId ?? null) : null;
  });
  const draftKey = createMemo(() => `${draftPostId()}:${draftParentId() ?? ""}`);
  // Draft fields are those of the given type (do not mix them even if another type's form has the same parent)
  const draftTypeKey = createMemo(() => requestedTypeKey() ?? null);

  const [hydratedDraftKey, setHydratedDraftKey] = createSignal<string | null>(
    untrack(() => (shouldPersistDraft() ? null : draftKey())),
  );
  let prevAuthenticated = untrack(() => session.isAuthenticated);

  // After hydration, restore the unsaved body from sessionStorage
  createEffect(
    on(
      [draftKey, draftParentId, draftPostId, draftTypeKey, isEditMode, shouldPersistDraft],
      ([key, parentId, postId, typeKey, editMode, persist]) => {
        if (!persist || editMode) {
          setHydratedDraftKey(key);
          return;
        }
        const restored = loadReplyDraft(postId, { parentId, typeKey });
        batch(() => {
          if (restored?.fields) setEditedFields(restored.fields);
          if (restored?.body) {
            setBodyState(restored.body);
            setRestoredNotice(Boolean(restored.body.trim()));
          }
          setHydratedDraftKey(key);
        });
      },
    ),
  );

  // Auto-save input to sessionStorage while signed out
  createEffect(() => {
    const persist = shouldPersistDraft();
    const editMode = isEditMode();
    const key = draftKey();
    const authenticated = session.isAuthenticated;
    const currentBody = body();
    const currentFields = editedFields();
    const postId = draftPostId();
    const parentId = draftParentId();
    const typeKey = draftTypeKey();
    if (!persist || editMode || hydratedDraftKey() !== key) return;
    if (!authenticated) {
      saveReplyDraft(postId, {
        body: currentBody,
        parentId,
        fields: definedFields(currentFields),
        typeKey,
      });
    }
  });

  // Restore the unsaved body only on the signed-out to signed-in transition
  createEffect(
    on(
      [
        draftParentId,
        draftPostId,
        draftTypeKey,
        () => session.isAuthenticated,
        isEditMode,
        shouldPersistDraft,
      ],
      ([parentId, postId, typeKey, authenticated, editMode, persist]) => {
        const wasAuthenticated = prevAuthenticated;
        prevAuthenticated = authenticated;
        if (!persist || editMode || wasAuthenticated || !authenticated) return;
        const draft = loadReplyDraft(postId, { parentId, typeKey });
        batch(() => {
          if (draft?.fields) {
            const restoredFields = draft.fields;
            setEditedFields((current) =>
              Object.keys(current).length > 0 ? current : restoredFields,
            );
          }
          if (draft?.body.trim()) {
            setBodyState((current) => (current.trim() ? current : draft.body));
            setRestoredNotice(true);
          }
        });
      },
    ),
  );

  // Fetch collection and tag candidates automatically, in top-level post mode only
  const [fetchedCollections, setFetchedCollections] = createSignal<KnitCollectionSummary[]>([]);
  const [fetchedTags, setFetchedTags] = createSignal<KnitTagSummary[]>([]);

  createEffect(
    on(
      [
        () => o().availableCollections,
        () => o().availableTags,
        isReplyMode,
        effectiveSpace,
        () => isHidden("collection") && isHidden("tags"),
      ],
      ([availableCollections, availableTags, replyMode, space, bothHidden]) => {
        if (replyMode || !space) return;
        if (availableCollections !== undefined && availableTags !== undefined) return;
        if (bothHidden) return;
        let active = true;
        onCleanup(() => {
          active = false;
        });
        void client
          .listCollections({ space, status: "all" })
          .then((res) => {
            if (!active) return;
            batch(() => {
              setFetchedCollections(res.collections);
              setFetchedTags(res.tags);
            });
          })
          .catch(() => {
            // Posting keeps working even if fetching candidates fails
          });
      },
    ),
  );

  // Post shape of the space (whether to show the title and slug inputs)
  // If fetching fails, inputs stay visible and server validation decides
  const { getSpace, reload: reloadSpaces } = useKnitSpaces({ enabled: false });
  // A reply reads the type definition only when `space` is passed (without it, types are not used as before)
  const typeSpace = createMemo<KnitSpaceKey | undefined>(() =>
    isReplyMode() ? (o().space as KnitSpaceKey | undefined) : effectiveSpace(),
  );
  createEffect(
    on(typeSpace, (space) => {
      // Refetch each time the editor opens, to pick up shape and defaults changed in the Console
      if (space) void reloadSpaces();
    }),
  );
  const typeSpaceInfo = createMemo(() => getSpace(typeSpace()));
  const site = useKnitSite();
  const planLocked = createMemo(() => isKnitSpacePlanLocked(site(), typeSpaceInfo()));
  const currentSpace = createMemo(() => (isReplyMode() ? null : typeSpaceInfo()));
  const postType = createMemo<KnitPostType | null>(() => {
    const info = typeSpaceInfo();
    if (!info) return null;
    const candidates = isReplyMode() ? info.replyTypes : [info.rootType];
    // When editing, the post's type (decided at creation). A post whose space type changed later has no type definition, so it is not hidden
    const post = initialPost();
    const key = post
      ? post.typeKey
      : (requestedTypeKey() ?? (isReplyMode() ? info.defaultReplyType.key : info.rootType.key));
    return candidates.find((type) => type.key === key) ?? null;
  });
  const typeKey = createMemo(
    () => initialPost()?.typeKey ?? postType()?.key ?? requestedTypeKey() ?? null,
  );
  // Effective visibility: the allowlist/denylist, with the type's `none` fields folded in.
  // Before the type loads nothing is hidden by the type, as before
  const fieldVisibility = createMemo<KnitComposerFieldVisibility>(() => {
    const cv = configVisible();
    const builtin = postType()?.builtinFields;
    return {
      title: cv.title && builtin?.title !== "none",
      slug: cv.slug && builtin?.slug !== "none",
      collection: cv.collection,
      tags: cv.tags && builtin?.tags !== "none",
      replyPolicy: cv.replyPolicy,
      excerpt: cv.excerpt && builtin?.excerpt !== "none",
      adminLabels: cv.adminLabels,
    };
  });

  // When the type, space or edit target changes, drop the changed values and the post-save baseline (not on first run, to keep draft restore)
  const fieldsResetKey = createMemo(
    () => `${typeSpace() ?? ""}\u0000${requestedTypeKey() ?? ""}\u0000${targetEditId() ?? ""}`,
  );
  // Compare the edit target by id and updatedAt, not by reference (so a new object each time does not clear input)
  const initialPostKey = createMemo(() => {
    const post = initialPost();
    return post ? `${post.id}\u0000${post.updatedAt}` : "";
  });
  createEffect(
    on(
      [fieldsResetKey, initialPostKey],
      () => {
        batch(() => {
          setEditedFields({});
          setSavedFields(null);
        });
      },
      { defer: true },
    ),
  );
  const baseFields = createMemo<Record<string, unknown>>(() => {
    const saved = savedFields();
    if (saved) return { ...saved };
    const post = initialPost();
    if (post) return { ...(post.fields as Record<string, unknown>) };
    const defaults: Record<string, unknown> = {};
    for (const field of postType()?.fields ?? []) {
      if (field.default !== undefined) defaults[field.key] = field.default;
      // A required checkbox is "untouched = off". Without a value it could not be submitted untouched (the required value is missing)
      else if (field.kind === "boolean" && field.required) defaults[field.key] = false;
    }
    return defaults;
  });
  const fields = createMemo(() => {
    const merged: Record<string, unknown> = { ...baseFields() };
    for (const [key, value] of Object.entries(editedFields())) {
      if (value === undefined) delete merged[key];
      else merged[key] = value;
    }
    return merged;
  });
  const setField = (key: string, value: unknown) => {
    setEditedFields((prev) => ({ ...prev, [key]: value }));
  };
  const replyPolicy = createMemo<KnitReplyPolicy>(
    () =>
      selectedReplyPolicy() ??
      initialPost()?.replyPolicy ??
      currentSpace()?.defaultReplyPolicy ??
      "open",
  );

  const effectiveCollections = createMemo(() => o().availableCollections ?? fetchedCollections());
  const effectiveAvailableTags = createMemo(() => o().availableTags ?? fetchedTags());
  const effectiveCollection = createMemo(
    () => normalizedLockedCollection() ?? normalizeCollection(collection()),
  );

  // Tag state seeded once from the edited post
  const initialAutoTagKeys = untrack(() => {
    const post = seed.initialPost;
    if (!post || seed.isReplyMode) return new Set<string>();
    const initialAuto = extractTagsFromPost(
      { title: post.title, body: post.body, collection: post.collection },
      { resolveAutoTags: effectiveResolveAutoTags() },
    );
    return new Set(initialAuto.map((t) => t.toLowerCase()));
  });

  const [dismissedAutoKeys, setDismissedAutoKeys] = createSignal<string[]>(
    (() => {
      const post = seed.initialPost;
      if (!post || seed.isReplyMode) return [];
      const savedKeys = new Set((post.tags ?? []).map((t) => t.toLowerCase()));
      return [...initialAutoTagKeys].filter((k) => !savedKeys.has(k));
    })(),
  );

  const [manualTags, setManualTags] = createSignal<string[]>(
    (() => {
      const post = seed.initialPost;
      if (post && !seed.isReplyMode) {
        return normalizeTags(
          (post.tags ?? []).filter((t) => !initialAutoTagKeys.has(t.toLowerCase())),
        );
      }
      return seed.presetValues?.tags ? normalizeTags(seed.presetValues.tags) : [];
    })(),
  );
  const [tagInput, setTagInput] = createSignal("");

  // Types that do not use tags have no tags at all (no auto-tag extraction, no suggestions, nothing sent).
  // When the tags field is hidden on a new post, auto tags stay off so only `defaultValues.tags` apply
  const usesTags = createMemo(() => postType()?.builtinFields.tags !== "none");
  const autoTags = createMemo(() => {
    if (isReplyMode() || !usesTags() || (!isEditMode() && isHidden("tags"))) return [];
    return extractTagsFromPost(
      {
        title: title().trim() || null,
        body: body(),
        collection: effectiveCollection(),
      },
      { resolveAutoTags: effectiveResolveAutoTags() },
    );
  });

  const dismissedSet = createMemo(() => new Set(dismissedAutoKeys()));
  const activeAutoTags = createMemo(() =>
    autoTags().filter((tag) => !dismissedSet().has(tag.toLowerCase())),
  );
  const dismissedAutoTags = createMemo(() =>
    autoTags().filter((tag) => dismissedSet().has(tag.toLowerCase())),
  );

  const activeAutoKeySet = createMemo(() => new Set(activeAutoTags().map((t) => t.toLowerCase())));
  const visibleManualTags = createMemo(() =>
    usesTags() ? manualTags().filter((t) => !activeAutoKeySet().has(t.toLowerCase())) : [],
  );

  const finalTags = createMemo(() => normalizeTags([...activeAutoTags(), ...visibleManualTags()]));
  const finalTagKeySet = createMemo(() => new Set(finalTags().map((t) => t.toLowerCase())));

  const suggestedTags = createMemo(() =>
    usesTags()
      ? effectiveAvailableTags().filter((item) => !finalTagKeySet().has(item.tag.toLowerCase()))
      : [],
  );

  const setBody = (value: string) => {
    batch(() => {
      setBodyState(value);
      setRestoredNotice(false);
    });
  };

  const dismissRestoredNotice = () => setRestoredNotice(false);

  const addManualTag = (raw: string) => {
    const cleaned = normalizeTag(raw);
    if (!cleaned) return;
    const key = cleaned.toLowerCase();
    if (dismissedSet().has(key)) {
      batch(() => {
        setDismissedAutoKeys((prev) => prev.filter((k) => k !== key));
        setTagInput("");
      });
      return;
    }
    if (activeAutoKeySet().has(key)) {
      setTagInput("");
      return;
    }
    batch(() => {
      setManualTags((prev) => normalizeTags([...prev, cleaned]));
      setTagInput("");
    });
  };

  const removeManualTag = (tag: string) => {
    const key = tag.toLowerCase();
    setManualTags((prev) => prev.filter((t) => t.toLowerCase() !== key));
  };

  const dismissAutoTag = (tag: string) => {
    const key = tag.toLowerCase();
    batch(() => {
      setDismissedAutoKeys((prev) => (prev.includes(key) ? prev : [...prev, key]));
      setManualTags((prev) => prev.filter((t) => t.toLowerCase() !== key));
    });
  };

  const restoreAutoTag = (tag: string) => {
    const key = tag.toLowerCase();
    setDismissedAutoKeys((prev) => prev.filter((k) => k !== key));
  };

  const loginAndKeepDraft = async () => {
    setSubmitError(null);
    const persist = shouldPersistDraft() && !isEditMode();
    if (persist) {
      saveReplyDraft(draftPostId(), {
        body: body(),
        parentId: draftParentId(),
        fields: definedFields(editedFields()),
        typeKey: draftTypeKey(),
      });
    }
    try {
      await login();
      if (persist) {
        const restored = loadReplyDraft(draftPostId(), {
          parentId: draftParentId(),
          typeKey: draftTypeKey(),
        });
        batch(() => {
          if (restored?.fields) setEditedFields(restored.fields);
          if (restored?.body.trim()) {
            setBodyState(restored.body);
            setRestoredNotice(true);
          }
        });
      }
    } catch (err) {
      setSubmitError(
        resolveKnitErrorMessage(err, messages, { fallback: messages.errors.loginFailed }),
      );
    }
  };

  const submit = async (
    status: KnitRootPostStatus = "published",
  ): Promise<KnitActivePost | boolean | null> => {
    const errors = messages.errors;
    const replyMode = isReplyMode();
    const editMode = isEditMode();
    if (isSubmitting() || media.isUploading) return null;
    if (session.user?.isBlocked || planLocked()) return false;

    if (unsafeEditTarget()) {
      console.warn(
        "[knit] Not saved: the inputs do not hold the values of `initialPost`. Pass a post that is not `locked`, " +
          "and key the form by `post.id` so it is remounted when the post arrives or changes.",
      );
      setSubmitError(replyMode ? errors.commentSubmitFailed : errors.postSaveFailed);
      return false;
    }

    if (!session.isAuthenticated) {
      await loginAndKeepDraft();
      return false;
    }

    if (!body().trim()) {
      setSubmitError(replyMode ? errors.commentBodyRequired : errors.postBodyRequired);
      return false;
    }

    const currentPostType = postType();
    const currentFinalTags = finalTags();
    // Check the type's required fields (default and user-defined) before sending.
    // Look only at default fields the user can enter (slug, tags and excerpt are admin-only).
    // A hidden field is checked against its preset on create (hiding cannot bypass a required
    // field), and not checked on edit, where it is omitted and the current value is kept
    if (currentPostType) {
      const builtin = currentPostType.builtinFields;
      const pendingTagForCheck = replyMode || isHidden("tags") ? "" : normalizeTag(tagInput());
      const checked = (key: KnitComposerFieldKey) => !(editMode && isHidden(key));
      const author = canAuthor();
      const missingBuiltin =
        (!replyMode && checked("title") && builtin.title === "required" && !title().trim()) ||
        (!replyMode &&
          checked("slug") &&
          author &&
          builtin.slug === "required" &&
          !slug().trim()) ||
        (!replyMode &&
          checked("tags") &&
          author &&
          builtin.tags === "required" &&
          currentFinalTags.length === 0 &&
          !pendingTagForCheck) ||
        (!replyMode &&
          checked("excerpt") &&
          author &&
          builtin.excerpt === "required" &&
          !excerpt().trim()) ||
        (builtin.attachments === "required" && media.attachments.length === 0);
      const currentFields = fields();
      const missingField = currentPostType.fields.some(
        (field) => field.required && isEmptyFieldValue(currentFields[field.key]),
      );
      if (missingBuiltin || missingField) {
        setSubmitError(errors.postRequiredFieldsMissing);
        return false;
      }
    }

    const pendingTag = replyMode || isHidden("tags") ? "" : normalizeTag(tagInput());
    // Types that do not use tags or the excerpt get neither (auto tags from `#tags` and URLs included):
    // the API rejects them on create and ignores them on edit. A preset for a `none` field is not sent either
    const usesExcerpt = currentPostType?.builtinFields.excerpt !== "none";
    const usesTitle = currentPostType?.builtinFields.title !== "none";
    const usesSlug = currentPostType?.builtinFields.slug !== "none";
    const omittedOnEdit = (key: KnitComposerFieldKey) => editMode && isHidden(key);
    const tagsToSubmit = omittedOnEdit("tags")
      ? undefined
      : replyMode || !usesTags()
        ? []
        : pendingTag
          ? normalizeTags([...currentFinalTags, pendingTag])
          : currentFinalTags;

    // New: send all current values. Edit: send only the changed keys (cleared values are null)
    // Do not send keys not in the type (leftover input or drafts from before the type changed). When the type is unknown, do not narrow
    const knownKeys = currentPostType
      ? new Set(currentPostType.fields.map((field) => field.key))
      : null;
    const pick = (entries: [string, unknown][]) =>
      entries.filter(([key]) => !knownKeys || knownKeys.has(key));
    let fieldsToSubmit: Record<string, unknown> | undefined;
    if (editMode) {
      const changed = pick(Object.entries(editedFields())).map(
        ([key, value]) => [key, value === undefined ? null : value] as const,
      );
      fieldsToSubmit = changed.length > 0 ? Object.fromEntries(changed) : undefined;
    } else {
      const picked = pick(Object.entries(fields()));
      fieldsToSubmit = picked.length > 0 ? Object.fromEntries(picked) : undefined;
    }

    const space = effectiveSpace();
    const parentId = effectiveParentId();
    const requested = requestedTypeKey();
    const post = initialPost();
    const canManage = session.canManageSite;
    const author = canAuthor();
    const payload: KnitComposerSubmitPayload = {
      parentId,
      ...(space ? { space } : {}),
      ...(requested && !editMode ? { typeKey: requested } : {}),
      ...(fieldsToSubmit ? { fields: fieldsToSubmit } : {}),
      title: replyMode
        ? null
        : omittedOnEdit("title") || !usesTitle
          ? undefined
          : title().trim() || null,
      slug:
        replyMode || omittedOnEdit("slug") || !usesSlug ? undefined : slug().trim() || undefined,
      body: replyMode ? body().trim() : body(),
      status,
      collection:
        omittedOnEdit("collection") && !normalizedLockedCollection()
          ? undefined
          : effectiveCollection(),
      tags: tagsToSubmit,
      replyPolicy: omittedOnEdit("replyPolicy") ? undefined : (selectedReplyPolicy() ?? undefined),
      attachments: media.attachments,
      // Excerpt and admin labels are for root posts by site admins only (the API also ignores values from non-admins)
      // When editing and the given post has no such values (fetched via a non-admin path), do not overwrite them with empty ones.
      // A value missing at mount is sent only if the user touched the input, even if a later `initialPost` has it
      ...(author &&
      !replyMode &&
      usesExcerpt &&
      !omittedOnEdit("excerpt") &&
      (!editMode ||
        ((!seed.missingAtMount.excerpt || touched.excerpt) &&
          (post?.excerpt !== undefined || excerpt().trim())))
        ? { excerpt: excerpt().trim() || null }
        : {}),
      ...(canManage &&
      !replyMode &&
      !omittedOnEdit("adminLabels") &&
      (!editMode ||
        ((!seed.missingAtMount.adminLabels || touched.adminLabels) &&
          (post?.adminLabels !== undefined || parseAdminLabelsInput(adminLabels()).length > 0)))
        ? { adminLabels: parseAdminLabelsInput(adminLabels()) }
        : {}),
    };

    if (!submitGuard.enter()) return null;
    setIsSubmitting(true);
    setSubmitError(null);
    media.clearError();
    const editTargetId = targetEditId();
    const { onSubmit, onSaved } = o();
    try {
      let savedPost: KnitActivePost | undefined;
      if (onSubmit) {
        savedPost = await onSubmit(payload);
      } else if (editTargetId) {
        const res = await client.updatePost(
          editTargetId,
          replyMode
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
        if (!space) {
          throw new Error(
            replyMode
              ? "The space prop is required to create a reply."
              : "The space prop is required to create a post.",
          );
        }
        // The type is already checked against the caller's `space` and `typeKey`. Send without narrowing the type here (K = string)
        const res = replyMode
          ? await client.createPost<KnitSpaceKey, string>({
              parentId: payload.parentId ?? "",
              space,
              typeKey: payload.typeKey as KnitSpaceReplyTypeKey<KnitSpaceKey> | undefined,
              fields: payload.fields,
              body: payload.body,
              attachments: payload.attachments,
            })
          : await client.createPost<KnitSpaceKey, string>({
              space,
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
      if (editMode && savedPost) {
        // From here on, use the post the server returned as the baseline (so stale values are not resent and others' changes are not reverted)
        const saved = savedPost;
        batch(() => {
          setSavedFields({ ...(saved.fields as Record<string, unknown>) });
          setEditedFields({});
        });
      }

      if (!editMode) {
        if (shouldPersistDraft()) {
          clearReplyDraft(draftPostId(), { parentId: draftParentId() });
        }
        batch(() => {
          setTitle("");
          setSlug("");
          setEditedFields({});
          setExcerpt("");
          setAdminLabels("");
          setBodyState("");
          setCollection(initialCollection());
          setManualTags([]);
          setDismissedAutoKeys([]);
          setTagInput("");
          media.reset([]);
          setSelectedReplyPolicy(null);
          setRestoredNotice(false);
        });
      }
      return savedPost ?? true;
    } catch (err) {
      setSubmitError(
        resolveKnitErrorMessage(err, messages, {
          fallback: replyMode ? errors.commentSubmitFailed : errors.postSaveFailed,
          rateLimited: errors.commentRateLimited,
        }),
      );
      return false;
    } finally {
      setIsSubmitting(false);
      submitGuard.leave();
    }
  };

  return {
    get postType() {
      return postType();
    },
    get typeKey() {
      return typeKey();
    },
    get fields() {
      return fields() as Partial<KnitPostFields<K>>;
    },
    setField: setField as UseKnitComposerResult<K>["setField"],
    get isEditMode() {
      return isEditMode();
    },
    get isReplyMode() {
      return isReplyMode();
    },
    get fieldVisibility() {
      return fieldVisibility();
    },
    get title() {
      return title();
    },
    setTitle: (value) => setTitle(() => value),
    get canEditAdminFields() {
      return session.canManageSite && !isReplyMode();
    },
    get canEditExcerpt() {
      return canAuthor() && !isReplyMode();
    },
    get excerpt() {
      return excerpt();
    },
    setExcerpt,
    get adminLabels() {
      return adminLabels();
    },
    setAdminLabels,
    get slug() {
      return slug();
    },
    setSlug: (value) => setSlug(() => value),
    get body() {
      return body();
    },
    setBody,
    get collection() {
      return collection();
    },
    setCollection: (value) => setCollection(() => value),
    get effectiveCollection() {
      return effectiveCollection();
    },
    get normalizedLockedCollection() {
      return normalizedLockedCollection();
    },
    get effectiveCollections() {
      return effectiveCollections();
    },
    get replyPolicy() {
      return replyPolicy();
    },
    setReplyPolicy: (value) => setSelectedReplyPolicy(() => value),
    get attachments() {
      return media.attachments;
    },
    get isUploading() {
      return media.isUploading;
    },
    uploadFiles: media.uploadFiles,
    uploadInlineImages: media.uploadInlineImages,
    removeAttachment: media.removeAttachment,
    get tagInput() {
      return tagInput();
    },
    setTagInput: (value) => setTagInput(() => value),
    get autoTags() {
      return autoTags();
    },
    get activeAutoTags() {
      return activeAutoTags();
    },
    get dismissedAutoTags() {
      return dismissedAutoTags();
    },
    get manualTags() {
      return visibleManualTags();
    },
    get finalTags() {
      return finalTags();
    },
    get suggestedTags() {
      return suggestedTags();
    },
    addManualTag,
    removeManualTag,
    dismissAutoTag,
    restoreAutoTag,
    get restoredNotice() {
      return restoredNotice();
    },
    dismissRestoredNotice,
    get isSubmitting() {
      return isSubmitting();
    },
    get isAuthenticated() {
      return session.isAuthenticated;
    },
    get isAuthenticating() {
      return session.isAuthenticating;
    },
    get isBlocked() {
      return Boolean(session.user?.isBlocked);
    },
    get planLocked() {
      return planLocked();
    },
    get error() {
      return submitError() ?? media.error;
    },
    loginAndKeepDraft,
    submit,
  };
}
