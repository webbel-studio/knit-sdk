/**
 * `member` is a signed-in reader, not a site member or admin.
 * `writer`, `editor` and `developer` are site members other than the owner (see `KnitCapability`).
 */
export type KnitRole = "guest" | "member" | "writer" | "editor" | "developer" | "owner";

/**
 * What a site member can do. Roles map to capabilities (`writer` ⊂ `editor` ⊂ `developer` ⊂ `owner`),
 * so check capabilities rather than role names
 */
export type KnitCapability =
  | "content"
  | "content-others"
  | "moderate"
  | "audience"
  | "space-settings"
  | "schema"
  | "site-security";

/**
 * Scopes of a CLI token (`kcli_…`). A person picks them in the browser; the CLI cannot request or widen them.
 * What a token can do is the holder's capabilities limited by these scopes
 */
export const KNIT_CLI_SCOPES = [
  "site:read",
  "schema:write",
  "site:config",
  "content:read",
  "content:write",
  "content:publish",
  "moderation",
  "audience",
] as const;
export type KnitCliScope = (typeof KNIT_CLI_SCOPES)[number];

/** `pending` applies to replies only. Root posts are `draft` or `published` */
export type PostStatus = "draft" | "published" | "pending";

/** Status values accepted when creating or updating a root post */
export type KnitRootPostStatus = "draft" | "published";

/**
 * How a root post accepts replies.
 * - `closed`: no new replies (existing ones stay visible)
 * - `open`: accepted and published immediately
 * - `approval`: accepted as `pending`, published once a site admin approves
 */
export type KnitReplyPolicy = "closed" | "open" | "approval";

export const KNIT_REPLY_POLICIES = ["closed", "open", "approval"] as const;

/** Range of `maxReplyDepth`. 0 is flat, 1 is top level plus one reply level */
export const KNIT_MAX_REPLY_DEPTH_LIMIT = 5;

export type ReportReason = "spam" | "harassment" | "inappropriate" | "other";

export type ReportStatus = "open" | "dismissed" | "resolved";

export type ReportResolutionAction = "dismiss" | "delete_comment" | "block_user" | "suspend_user";

export const KNIT_MEDIA_ALLOWED_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export type KnitAllowedMediaType = (typeof KNIT_MEDIA_ALLOWED_TYPES)[number];
export const KNIT_MEDIA_MAX_SIZE_BYTES = 5 * 1024 * 1024; // 5MB
export const KNIT_MEDIA_MAX_ATTACHMENTS = 4;

export interface KnitAttachment {
  id: string;
  url: string;
  key: string;
  contentType: KnitAllowedMediaType;
  size: number;
  alt?: string;
  width?: number;
  height?: number;
}

export interface KnitUserProfile {
  id: string;
  name: string;
  handle: string | null;
  image: string | null;
  bio: string;
  websiteUrl: string | null;
  isDeleted: boolean;
}

export interface KnitSessionUser extends KnitUserProfile {
  email: string;
  role: KnitRole;
  /**
   * Whether the user can perform admin operations (approval, moderation, settings).
   * True for the owner and, where the plan allows editors, for editors. Varies per user, so keep it out of site-wide responses
   */
  canManageSite: boolean;
  /**
   * Capabilities the user has on this site right now (plan and block already applied). Only the signed-in user's own
   * session carries it; it never appears on other users' profiles. Optional because a server older than roles omits it
   * (then `knitCapabilitiesOf` derives it from `role`)
   */
  capabilities?: KnitCapability[];
  isBlocked: boolean;
  /**
   * Whether the user is a current member (audience) of this site. Decides whether the UI offers "new post" in a space
   * writable by members. Optional because an older server omits it (then the UI treats the user as not a member)
   */
  isAudience?: boolean;
  termsAcceptedAt: string | null;
}

export interface KnitSiteConfig {
  id: string;
  name: string;
  iconUrl: string | null;
  ngWords?: string[]; // Returned to the owner only
  /**
   * Whether the credit (Powered by Knit) is required. The default UI hides it only when `required === false`.
   * If unset (older servers, self-hosted), it is shown
   */
  branding?: { required: boolean };
  /**
   * Notification features available on this site. When `inApp === false`, the in-site notification list (bell) is hidden.
   * If unset, they are treated as available
   */
  notifications?: { inApp: boolean };
  /**
   * Space features available on this site. When `nonPublic === false`, spaces whose readers are not `public`
   * (`members`, `participants`) cannot be created, configured or written to, and members cannot be added
   * (the API returns 403 `PLAN_LIMIT_SPACES`). Clients show a lock and an upgrade notice instead.
   * Treated as available when missing. The plan name and its limits are never returned.
   */
  spaces?: { nonPublic: boolean };
  /**
   * Subscription features and site-level allowances.
   * `enabled === false` when the plan does not include subscriptions.
   */
  subscriptions?: KnitSiteSubscriptionsConfig;
  /**
   * Web Push configuration for this site.
   */
  push?: { enabled: boolean; vapidPublicKey: string | null };
  /**
   * Whether the approval reply policy is available on this site.
   * Treated as available when missing.
   */
  approvalReplyPolicy?: boolean;
  /**
   * URL of this site's plan page in the Console: where "See plans" goes in places a paid feature is locked.
   * The default UI shows it to the owner only. No link is shown when it is missing.
   */
  upgradeUrl?: string;
}

export interface KnitSiteSubscriptionsConfig {
  enabled: boolean;
  allowSite: boolean;
  allowSpace: boolean;
  allowOwnPost: boolean;
  allowOtherPost: boolean;
}

export interface KnitPostBase {
  id: string;
  siteId: string;
  parentId: string | null;
  rootId: string | null;
  /**
   * Key of the space it belongs to (replies share the root post's). Spaces added in the Console after the `.d.ts` was built can be returned too,
   * so completion comes from the `.d.ts` keys while other strings are accepted
   */
  space: KnitReadSpaceKey;
  collection: string;
  tags: string[];
  status: PostStatus;
  /** How the root post accepts replies. Replies themselves use `closed` (unused) */
  replyPolicy: KnitReplyPolicy;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  replyCount?: number;
  replies?: KnitPost[];
}

/**
 * What every active (not deleted) post has, whatever its type. `typeKey` and `fields` are not here:
 * they come per type from `KnitActivePost` (a discriminated union once `KnitTypeRegistry` is filled)
 */
export interface KnitActivePostBase extends KnitPostBase {
  isDeleted: false;
  deletedBy: null;
  authorId: string;
  author: KnitUserProfile;
  title: string | null;
  slug: string | null;
  body: string;
  /** Excerpt written by an admin (root posts only, never derived from the body). Shown with the title for `locked` posts */
  excerpt?: string | null;
  /** Admin label (root posts only, returned to site admins only). Separate from the reader-facing `tags` */
  adminLabels?: string[];
  /**
   * How the post was created: `"cli"` when made with a Knit CLI token, `null` otherwise.
   * Set by the server. Returned only to viewers who can write on the site (the `content` capability)
   */
  createdVia?: "cli" | null;
  attachments: KnitAttachment[];
  /**
   * Headline only: the viewer cannot read this post, so `body` and `attachments` are empty, `replyCount` is 0,
   * and only title, excerpt and date are set (a non-member viewing a members-only space)
   */
  locked?: boolean;
  /** Audience of the space this post belongs to. Posts other than `public` are excluded from SSR, OGP and sitemaps */
  readableBy?: KnitSpaceReadableBy;
}

/**
 * A post with no content. Besides deleted posts kept because they have children, this includes `status: "pending"` posts:
 * another user's pending reply whose content is hidden to keep context for its children (not deleted, `deletedBy` is null)
 */
export interface KnitDeletedPost extends KnitPostBase {
  /** Key of the post type */
  typeKey: KnitReadPostTypeKey;
  /** Always {} for deleted nodes. With `KnitTypeRegistry` filled it is typed as the union of all types' fields */
  fields: KnitPostFields;
  isDeleted: true;
  deletedBy: "author" | "owner" | null;
  authorId: null;
  author: null;
  title: null;
  slug: null;
  body: null;
  attachments: [];
}

/**
 * An active post. With `KnitTypeRegistry` empty it is one shape (`fields` is `Record<string, unknown>`).
 * Once filled it is a union discriminated by `typeKey` (and `locked`), so plain narrowing reads `fields` with types:
 *
 *     if (!post.isDeleted && !post.locked && post.typeKey === "bugReport") post.fields.severity
 *
 * `isKnitPostOfType(post, "bugReport")` is the one-line form of that condition.
 * The union is one readable member per registered type plus one `locked` member (headline only, `fields` is {}).
 * There is deliberately no "unknown type" member: a member whose `typeKey` is `string` stays comparable with every literal,
 * so it would stop `post.typeKey === "bugReport"` from narrowing. A type added in the Console after the `.d.ts` was built
 * is typed as unknown until the `.d.ts` is downloaded again (the `locked` member keeps `typeKey` open to any string,
 * so comparing with such a key still compiles)
 */
export type KnitActivePost = [KnitRegisteredPostTypes] extends [never]
  ? KnitLooseActivePost
  : KnitReadablePost<KnitRegisteredPostTypes[keyof KnitRegisteredPostTypes]> | KnitLockedPost;

export type KnitPost = KnitActivePost | KnitDeletedPost;

export interface KnitReport {
  id: string;
  siteId: string;
  commentId: string | null;
  commentBody: string | null;
  commentDeleted: boolean;
  commentAuthor: KnitUserProfile | null;
  isAuthorBlocked: boolean;
  postId: string | null;
  postSlug: string | null;
  postTitle: string | null;
  reporter: KnitUserProfile | null;
  reason: ReportReason;
  detail: string | null;
  status: ReportStatus;
  resolutionAction: ReportResolutionAction | null;
  resolvedAt: string | null;
  createdAt: string;
}

export interface KnitCreateReportInput {
  reason: ReportReason;
  detail?: string | null;
  /**
   * URL of the page the report was sent from, used as the link in notification emails. Defaults to the current page in browsers
   * (query and fragment are not sent). The server drops URLs outside the site's allowed origins
   */
  pageUrl?: string;
}

export interface KnitCreateReportResponse {
  report: {
    id: string;
    status: ReportStatus;
    createdAt: string;
  };
}

export interface KnitListReportsParams {
  status?: "open" | "dismissed" | "resolved" | "all";
  page?: number;
  pageSize?: number;
}

export interface KnitListReportsResponse extends KnitOffsetPageResponse<KnitReport> {
  openCount: number;
}

export interface KnitResolveReportInput {
  action: "dismiss" | "delete_comment" | "block_user";
  reason?: string | null;
}

export interface KnitResolveReportResponse {
  ok: boolean;
  id: string;
  status: ReportStatus;
  resolutionAction: ReportResolutionAction;
}

export interface KnitBlockedUser {
  id: string;
  siteId: string;
  userId: string;
  user: KnitUserProfile;
  reason: string | null;
  createdAt: string;
}

export interface KnitCreateBlockInput {
  userId: string;
  reason?: string | null;
}

export interface KnitListBlocksResponse {
  items: KnitBlockedUser[];
  total: number;
}

/**
 * Cursor-paginated list (root posts, `GET /v1/posts?space=`). The server does not count matching rows:
 * it reads one extra row to decide `hasMore`. Pass `nextCursor` as `cursor` to get the next page.
 */
export interface KnitPaginatedResponse<T> {
  items: T[];
  /** Opaque cursor for the next page. `null` when `hasMore` is `false` */
  nextCursor: string | null;
  hasMore: boolean;
}

/**
 * Offset-paginated list with a total count. Used only by the lists that site admins see
 * (reports, pending replies), whose size is bounded by the moderation queue
 */
export interface KnitOffsetPageResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

/**
 * Reply list (`GET /v1/posts?rootId=`). All replies of the thread are returned at once, without a count.
 * Use `replyCount` of the root post for the number of published replies
 */
export interface KnitListRepliesResponse<P extends KnitPostBase = KnitPost> {
  items: P[];
  /** Number of pending replies. Returned to site admins only */
  pendingCount?: number;
}

/** Pending reply (in the admin approval queue) */
export interface KnitPendingReply {
  id: string;
  /** ID, slug, title and space key of the root post it belongs to */
  postId: string;
  postSlug: string | null;
  postTitle: string | null;
  space: string;
  parentId: string | null;
  body: string;
  attachments: KnitAttachment[];
  author: KnitUserProfile;
  isAuthorBlocked: boolean;
  /**
   * State of the parent reply. A direct reply to the root post is `published`.
   * `pending` means the parent must be approved first, `deleted` cannot be approved (reject instead)
   */
  parentState: "published" | "pending" | "deleted";
  createdAt: string;
  /** Used to confirm the reply was not edited just before approval. Pass it to the approve API as is */
  updatedAt: string;
}

export interface KnitListPendingParams {
  page?: number;
  pageSize?: number;
}

export interface KnitListPendingResponse extends KnitOffsetPageResponse<KnitPendingReply> {
  /** Total pending count (same as `total`, returned next to the report `openCount` to decide the ⚙ dot) */
  pendingCount: number;
}

export interface KnitApproveReplyInput {
  expectedUpdatedAt: string;
}

export type KnitRejectReplyInput = KnitApproveReplyInput;

export interface KnitApproveReplyResponse {
  ok: boolean;
  id: string;
  status: "published";
}

export interface KnitRejectReplyResponse {
  ok: boolean;
  id: string;
  status: "rejected";
}

export interface KnitApiError {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

/**
 * Error codes the default client UI has translations for.
 * API and SDK error messages are developer-facing English. Clients pick display text from this code.
 * Other codes (validation errors, setup mistakes) are shown with a generic per-operation message.
 */
export const KNIT_TRANSLATED_ERROR_CODES = [
  // Permissions and state
  "UNAUTHORIZED",
  "FORBIDDEN",
  "USER_BLOCKED",
  "REPLIES_CLOSED",
  "REPLY_CHANGED",
  "PARENT_REPLY_PENDING",
  "REPLY_NOT_APPROVABLE",
  "SITE_SUSPENDED",
  "SITE_PAUSED",
  "SITE_WRITE_LIMIT_EXCEEDED",
  "SITE_REQUEST_LIMIT_EXCEEDED",
  "PLAN_MEMBER_DISABLED",
  "PLAN_LIMIT_STORAGE",
  "PLAN_LIMIT_SPACES",
  "PLAN_LIMIT_APPROVAL",
  "PLAN_LIMIT_SUBSCRIPTIONS",
  "SUBSCRIPTION_CHANNEL_REQUIRED",
  "SUBSCRIPTION_LIMIT_REACHED",
  "SUBSCRIPTION_DISABLED",
  // Members (owner panel)
  "AUDIENCE_ALREADY_MEMBER",
  "AUDIENCE_NOT_FOUND",
  "AUDIENCE_USER_NOT_FOUND",
  "SPACE_WIDEN_UNCONFIRMED",
  "SPACE_SETTINGS_CHANGED",
  "INVALID_SPACE_ACCESS",
  "AUDIENCE_LIMIT_REACHED",
  // Posts and comments
  "NG_WORD_DETECTED",
  "MAX_REPLY_DEPTH_EXCEEDED",
  "SLUG_CONFLICT",
  "POST_NOT_FOUND",
  "SPACE_NOT_FOUND",
  "COMMENT_NOT_FOUND",
  "INVALID_ATTACHMENT",
  "POST_TYPE_NOT_ALLOWED",
  // Profile
  "HANDLE_CONFLICT",
  "RESERVED_HANDLE",
  "INVALID_HANDLE",
  "INVALID_AVATAR",
  "SOLE_OWNER_CANNOT_DELETE",
  // Reports and moderation
  "ALREADY_REPORTED",
  "CANNOT_REPORT_OWN_COMMENT",
  "REPORT_NOT_FOUND",
  "REPORT_ALREADY_PROCESSED",
  "CANNOT_BLOCK_OWNER",
  "CANNOT_BLOCK_SELF",
  "CANNOT_BLOCK_DELETED_USER",
  "USER_ALREADY_SUSPENDED",
  "TARGET_COMMENT_MISSING",
  // Images
  "UNSUPPORTED_FILE_TYPE",
  "FILE_TOO_LARGE",
  "PAYLOAD_TOO_LARGE",
  "INVALID_IMAGE_CONTENT",
  "UPLOAD_URL_EXPIRED",
  "UPLOAD_FAILED",
  // Sign-in (popup auth in @webbel/knit-core)
  "AUTH_IN_PROGRESS",
  "POPUP_BLOCKED",
  "LOGIN_CANCELLED",
  "LOGIN_TIMEOUT",
  "AUTH_STATE_MISMATCH",
  "AUTH_POPUP_ERROR",
] as const;

export type KnitTranslatedErrorCode = (typeof KNIT_TRANSLATED_ERROR_CODES)[number];

/** Rate-limit error code (shown with a seconds value, so handled apart from the translated codes) */
export const KNIT_RATE_LIMIT_ERROR_CODE = "RATE_LIMIT_EXCEEDED";

export interface KnitSessionState {
  user: KnitSessionUser | null;
  role: KnitRole;
}

export interface KnitSiteBootstrapResponse {
  site: KnitSiteConfig;
  session: KnitSessionState;
}

export interface KnitAuthExchangeResponse {
  user: KnitSessionUser;
  role: KnitRole;
}

/**
 * User-defined field values sent on create (fields of type `K`. Fields with defaults are filled by the server, so all can be omitted).
 * `Record<string, unknown>` if `KnitTypeRegistry` is empty
 */
export type KnitCreatePostFields<K extends string = KnitPostTypeKey> = K extends unknown
  ? [keyof KnitPostFields<K>] extends [never]
    ? // A type with no fields (`{}` accepts anything, so make it a shape that cannot hold keys)
      Record<string, never>
    : Partial<KnitPostFields<K>>
  : never;

/**
 * Create a root post. The space is required (no default).
 * With `KnitTypeRegistry` filled, `space` (and `typeKey`) decide the type of `fields`
 */
export interface KnitCreateRootPostInput<
  S extends KnitSpaceKey = KnitSpaceKey,
  K extends string = KnitSpaceRootTypeKey<S>,
> {
  parentId?: null;
  /** Key of the space to post to. Only spaces created in the Console can be used */
  space: S;
  /**
   * Key of the post type. If omitted, the space's root type. Other types get 400 `POST_TYPE_NOT_ALLOWED`
   * (with `KnitTypeRegistry` filled, only the space's root type can be written)
   */
  typeKey?: K & KnitSpaceRootTypeKey<S>;
  /**
   * User-defined field values (keys come from the type's `fields`). Keys not in the type, values of the wrong kind and missing required ones give
   * 400 `VALIDATION_ERROR` (the offending keys are in `details.keys`)
   */
  fields?: KnitCreatePostFields<K>;
  title?: string | null;
  slug?: string;
  body: string;
  collection?: string;
  tags?: string[];
  attachments?: KnitAttachment[];
  status?: KnitRootPostStatus;
  /** Defaults to the space's `defaultReplyPolicy` */
  replyPolicy?: KnitReplyPolicy;
  /** Excerpt shown for headline-only posts (admin only, ignored otherwise) */
  excerpt?: string | null;
  /** Admin label (admin only, ignored otherwise) */
  adminLabels?: string[];
  /**
   * URL of the page the post was sent from, used as the link in notification emails for `participants` spaces.
   * Defaults to the current page in browsers (query and fragment are not sent). The server drops URLs outside the site's allowed origins
   */
  pageUrl?: string;
}

/**
 * Create a reply. `space` is required, and one that differs from the parent root post's space gives 400 `SPACE_MISMATCH`.
 * With `KnitTypeRegistry` filled, `space` (and `typeKey`) decide the type of `fields`
 */
export interface KnitCreateReplyInput<
  S extends KnitSpaceKey = KnitSpaceKey,
  K extends string = KnitSpaceDefaultReplyTypeKey<S>,
> {
  parentId: string;
  /** Key of the thread's space (the parent root post's space) */
  space: S;
  /**
   * Key of the reply type. If omitted, the space's default reply type. A type the space does not allow gives 400 `POST_TYPE_NOT_ALLOWED`
   * (with `KnitTypeRegistry` filled, only reply types the space allows can be written)
   */
  typeKey?: K & KnitSpaceReplyTypeKey<S>;
  /** User-defined field values (of the reply type's `fields`). Validated the same as for root posts */
  fields?: KnitCreatePostFields<K>;
  body: string;
  attachments?: KnitAttachment[];
  /**
   * URL of the page the reply was sent from, used as the link in notification emails. Defaults to the current page in browsers
   * (query and fragment are not sent). The server drops URLs outside the site's allowed origins
   */
  pageUrl?: string;
}

export type KnitCreatePostInput = KnitCreateRootPostInput | KnitCreateReplyInput;

/**
 * User-defined field values sent on update (fields of type `K`. Only sent keys are overwritten, `null` clears a value).
 * Any type if `K` is omitted. `Record<string, unknown>` if `KnitTypeRegistry` is empty
 */
export type KnitUpdatePostFields<K extends string = KnitPostTypeKey> = K extends unknown
  ? [keyof KnitPostFields<K>] extends [never]
    ? Record<string, never>
    : { [F in keyof KnitPostFields<K>]?: KnitPostFields<K>[F] | null }
  : never;

export interface KnitUpdatePostInput<K extends string = KnitPostTypeKey> {
  /**
   * User-defined field values. Only sent keys are overwritten, unsent keys keep their current values.
   * `null` clears a value (required fields cannot be cleared). The post type cannot change.
   * Passing a type, as in `updatePost<"typeKey">(...)`, types it by that type's fields
   */
  fields?: KnitUpdatePostFields<K>;
  title?: string | null;
  slug?: string;
  body?: string;
  collection?: string;
  tags?: string[];
  attachments?: KnitAttachment[];
  status?: KnitRootPostStatus;
  replyPolicy?: KnitReplyPolicy;
  /** Excerpt shown for headline-only posts (admin only, ignored otherwise) */
  excerpt?: string | null;
  /** Admin labels (admin only, ignored otherwise; up to 10, 32 characters each) */
  adminLabels?: string[];
  /**
   * URL of the page the post was published from, used as the link in subscription emails/push.
   * Defaults to the current page in browsers when publishing.
   */
  pageUrl?: string;
}

export interface KnitDeletePostResponse {
  ok: boolean;
  id: string;
  mode: "hard" | "soft";
}

export interface KnitUpdateProfileInput {
  name?: string;
  handle?: string | null;
  avatarKey?: string | null;
  bio?: string;
  websiteUrl?: string | null;
}

export interface KnitUserProfileResponse {
  user: KnitUserProfile;
}

export interface KnitUpdateProfileResponse {
  user: KnitSessionUser;
}

export interface KnitListPostsParams {
  /** When set, returns the replies of that root post (the space comes from the root post). Otherwise `space` is required */
  rootId?: string;
  /** Key of the space whose root posts are listed */
  space?: KnitSpaceKey;
  /** `nextCursor` of the previous page (root post lists only) */
  cursor?: string;
  pageSize?: number;
  status?: "all" | "published" | "draft";
  collection?: string;
  collectionPrefix?: string;
  tag?: string;
  /** Filter by admin label (admin only) */
  adminLabel?: string;
  /** Only posts created with the Knit CLI (has no effect for viewers without the `content` capability) */
  createdVia?: "cli";
  /**
   * Filter a thread's replies (when `rootId` is given) by type. A type not in the space gives empty. Has no effect on root lists.
   * When given, `fields` of the returned posts have that type
   */
  typeKey?: KnitPostTypeKey;
}

export interface KnitListCollectionsParams {
  space: KnitSpaceKey;
  status?: "all" | "published" | "draft";
}

export interface KnitGetPostParams<S extends KnitSpaceKey = KnitSpaceKey> {
  space: S;
  /**
   * `"id"`: look the post up by its ID even when its type uses slugs (for tools that hold IDs).
   * Omitted: by slug, or by ID for types without slugs (the post's canonical reference)
   */
  by?: "id";
}

/** How a default field is handled: required, optional or unused */
export type KnitBuiltinFieldMode = "required" | "optional" | "none";

/** Default fields of a type. title, slug, excerpt and tags of a reply type are always `none` */
export interface KnitPostTypeBuiltinFields {
  title: KnitBuiltinFieldMode;
  slug: KnitBuiltinFieldMode;
  excerpt: KnitBuiltinFieldMode;
  tags: KnitBuiltinFieldMode;
  attachments: KnitBuiltinFieldMode;
}

export type KnitPostTypeFieldKind = "text" | "longText" | "number" | "boolean" | "select" | "date";

/**
 * User-defined field. The value shape depends on the kind: `text` (one-line string), `longText` (string), `number` (finite number),
 * `boolean`, `select` (one of `options`), `date` (`YYYY-MM-DD`)
 */
export interface KnitPostTypeField {
  key: string;
  label: string;
  kind: KnitPostTypeFieldKind;
  required: boolean;
  default?: unknown;
  options?: string[];
}

export type KnitPostTypeKind = "root" | "reply";

/**
 * Post type. Decides what shape of post it is.
 * Labels and options are visible to anyone through `GET /v1/spaces`
 */
export interface KnitPostType {
  key: string;
  name: string;
  kind: KnitPostTypeKind;
  builtinFields: KnitPostTypeBuiltinFields;
  fields: KnitPostTypeField[];
}

/**
 * Registry for type completion on the host site. The `.d.ts` downloaded from the console
 * fills this interface via `declare module "@webbel/knit-core"`. If left empty, `fields` is `Record<string, unknown>`
 */
// biome-ignore lint/suspicious/noEmptyInterface: filled by module augmentation
export interface KnitTypeRegistry {}

/**
 * `postTypes` of `KnitTypeRegistry` (never if unfilled or a `.d.ts` with no types).
 * Using an empty object as is would collapse type keys to never and nothing could be written, so empty counts as unregistered
 */
type KnitRegisteredPostTypes = KnitTypeRegistry extends {
  postTypes: infer P extends Record<string, { fields: object }>;
}
  ? [keyof P] extends [never]
    ? never
    : P
  : never;

/** `spaces` of `KnitTypeRegistry` (never if unfilled or a `.d.ts` with no spaces) */
type KnitRegisteredSpaces = KnitTypeRegistry extends {
  spaces: infer S extends Record<string, { root: unknown; reply: unknown; defaultReply?: unknown }>;
}
  ? [keyof S] extends [never]
    ? never
    : S
  : never;

/** A type entry of the `.d.ts` (`KnitTypeRegistry["postTypes"][K]`) */
type KnitPostTypeEntry = { typeKey: string; fields: object };

/** `fields` of a post that cannot be read (`locked`) */
type KnitNoFields = { [key in never]: never };

/** Active post whose `fields` is not tied to a type (`KnitTypeRegistry` empty, or a space the `.d.ts` does not know) */
export type KnitLooseActivePost = KnitActivePostBase & {
  typeKey: KnitReadPostTypeKey;
  fields: Record<string, unknown>;
};

/** Readable (`locked` is not true) post of the registered type `T`. Distributes over a union of entries */
export type KnitReadablePost<T extends KnitPostTypeEntry> = T extends unknown
  ? KnitActivePostBase & { locked?: false; typeKey: T["typeKey"]; fields: T["fields"] }
  : never;

/** Headline-only post (`locked: true`): `typeKey` is kept, `fields` is {} */
export type KnitLockedPost<K extends string = KnitReadPostTypeKey> = KnitActivePostBase & {
  locked: true;
  typeKey: K;
  fields: KnitNoFields;
};

/** Post type key. `string` if `KnitTypeRegistry` is empty, the union of type keys if filled */
export type KnitPostTypeKey = [KnitRegisteredPostTypes] extends [never]
  ? string
  : Extract<keyof KnitRegisteredPostTypes, string>;

/**
 * Post type key read from the API. Types added in the Console after the `.d.ts` was built can be returned too,
 * so completion comes from the `.d.ts` keys while other strings are accepted (`string` if `KnitTypeRegistry` is empty)
 */
export type KnitReadPostTypeKey = KnitPostTypeKey | (string & {});

/** Space key read from the API (spaces not in the `.d.ts` are included. Same idea as `KnitReadPostTypeKey`) */
export type KnitReadSpaceKey = KnitSpaceKey | (string & {});

/** Space key. `string` if `KnitTypeRegistry` is empty, the union of space keys if filled */
export type KnitSpaceKey = [KnitRegisteredSpaces] extends [never]
  ? string
  : Extract<keyof KnitRegisteredSpaces, string>;

/**
 * User-defined field values of type `K`. `Record<string, unknown>` if `KnitTypeRegistry` is empty.
 * If filled, as in the `.d.ts` (the union of all types if `K` is omitted)
 */
export type KnitPostFields<K extends string = KnitPostTypeKey> = [KnitRegisteredPostTypes] extends [
  never,
]
  ? Record<string, unknown>
  : K extends keyof KnitRegisteredPostTypes
    ? KnitRegisteredPostTypes[K]["fields"]
    : Record<string, unknown>;

/**
 * Root type key of space `S` (`string` if `KnitTypeRegistry` is empty).
 * A space not in the registry may just have an old `.d.ts`, so loosen to `string`.
 * If it is in the registry but has no type (`never` in the `.d.ts`), no type can be written, so `never`
 */
export type KnitSpaceRootTypeKey<S extends string> = [KnitRegisteredSpaces] extends [never]
  ? string
  : S extends keyof KnitRegisteredSpaces
    ? KnitRegisteredSpaces[S]["root"] extends { typeKey: infer T extends string }
      ? T
      : never
    : string;

/** Reply type key of space `S` (`string` if `KnitTypeRegistry` is empty. Unknown spaces and `never` are handled as for the root) */
export type KnitSpaceReplyTypeKey<S extends string> = [KnitRegisteredSpaces] extends [never]
  ? string
  : S extends keyof KnitRegisteredSpaces
    ? KnitRegisteredSpaces[S]["reply"] extends { typeKey: infer T extends string }
      ? T
      : never
    : string;

/**
 * Default reply type key of space `S` (the reply type when `typeKey` is omitted. `string` if `KnitTypeRegistry` is empty).
 * For an old `.d.ts` without `defaultReply`, any reply type (`KnitSpaceReplyTypeKey<S>`)
 */
export type KnitSpaceDefaultReplyTypeKey<S extends string> = [KnitRegisteredSpaces] extends [never]
  ? string
  : S extends keyof KnitRegisteredSpaces
    ? KnitRegisteredSpaces[S] extends { defaultReply: infer D }
      ? D extends { typeKey: infer T extends string }
        ? T
        : never
      : KnitSpaceReplyTypeKey<S>
    : string;

/**
 * Root post returned for space `S`: `typeKey` and `fields` follow the space's root type in the `.d.ts`.
 * A space with a `members` audience can return the headline only, so it is a union of readable (`locked` not true,
 * typed `fields`) and `locked: true` (`fields` is {}); `if (!post.locked)` is enough to read `fields`.
 * `KnitActivePost` if `KnitTypeRegistry` is empty or does not know `S`; `never` if the space has no root type
 */
export type KnitSpaceRootPost<S extends string> = [KnitRegisteredSpaces] extends [never]
  ? KnitActivePost
  : S extends keyof KnitRegisteredSpaces
    ? KnitRegisteredSpaces[S]["root"] extends infer R extends KnitPostTypeEntry
      ? [R] extends [never]
        ? never
        : KnitReadablePost<R> | KnitLockedPost<R["typeKey"]>
      : never
    : KnitActivePost;

/**
 * Post narrowed by type `K` (a thread list with `typeKey`). Readable posts have `fields` of that type.
 * `fields` of deleted or hidden nodes is always {}
 */
export type KnitPostOfTypeKey<K extends string> =
  | (KnitActivePostBase & { locked?: false; typeKey: K; fields: KnitPostFields<K> })
  | (KnitDeletedPost & { typeKey: K; fields: Partial<KnitPostFields<K>> });

/** Who can read the space. `participants` means only the root post's author and site admins */
export const KNIT_SPACE_READABLE_BY = ["public", "members", "participants"] as const;
export type KnitSpaceReadableBy = (typeof KNIT_SPACE_READABLE_BY)[number];

/** Who can write root posts. `signedIn` is every signed-in reader */
export const KNIT_SPACE_WRITABLE_BY = ["admins", "members", "signedIn"] as const;
export type KnitSpaceWritableBy = (typeof KNIT_SPACE_WRITABLE_BY)[number];

export const KNIT_SPACE_LOCKED_MODES = ["hide", "headline"] as const;
export type KnitSpaceLockedMode = (typeof KNIT_SPACE_LOCKED_MODES)[number];

/** A space the viewer can read, returned by `GET /v1/spaces` */
export interface KnitSpace {
  id?: string;
  /** Identifier chosen by the developer in the Console (the value passed to `<PostList space="..." />`) */
  key: KnitReadSpaceKey;
  name: string;
  /** Root type. Also decides whether the editor shows the title and slug inputs */
  rootType: KnitPostType;
  /** Types usable for replies */
  replyTypes: KnitPostType[];
  /** Reply type used when none is given (one of `replyTypes`) */
  defaultReplyType: KnitPostType;
  /** Who can read */
  readableBy: KnitSpaceReadableBy;
  /** Who can write root posts (non-admins cannot, even with `admins`) */
  writableBy: KnitSpaceWritableBy;
  /**
   * Treatment of viewers without access (only for `members` spaces). `hide`: do not reveal the space exists.
   * `headline`: return only title, excerpt and date, with an empty body and `locked: true`
   */
  lockedMode: KnitSpaceLockedMode;
  /** Default reply policy for root posts in this space */
  defaultReplyPolicy: KnitReplyPolicy;
  /** Maximum reply depth (0 is flat, 1 is top level plus one reply level). `maxDepth` cannot exceed this */
  maxReplyDepth: number;
  /** Whether readers can subscribe to this space (effective only when the site allows space subscriptions) */
  allowSubscription?: boolean;
}

export interface KnitSpacesResponse {
  spaces: KnitSpace[];
}

/** Update space settings (site admins. Creating and deleting spaces and the post shape are Console only) */
export interface KnitUpdateSpaceSettingsInput {
  defaultReplyPolicy?: KnitReplyPolicy;
  maxReplyDepth?: number;
  readableBy?: KnitSpaceReadableBy;
  writableBy?: KnitSpaceWritableBy;
  lockedMode?: KnitSpaceLockedMode;
  allowSubscription?: boolean;
  /**
   * Marks that a change widening who can read was confirmed. Without it the API returns 409 `SPACE_WIDEN_UNCONFIRMED`
   * with the affected counts (`details.postCount`, `details.replyCount`). Confirm, then resend with this set
   */
  confirmWiden?: boolean;
  /** State when the confirmation was shown (`details.from`, `details.fromLockedMode` of the 409). If it changed, the API returns 409 `SPACE_SETTINGS_CHANGED` */
  confirmedFrom?: { readableBy: KnitSpaceReadableBy; lockedMode: KnitSpaceLockedMode };
}

export interface KnitUpdateSpaceSettingsResponse {
  space: KnitSpace;
}

/** A member (managed by site admins) */
export interface KnitAudienceMember {
  userId: string;
  name: string;
  handle: string | null;
  image: string | null;
  isDeleted: boolean;
  /** How the member was added. Only `manual` for now */
  source: "manual" | "invite" | "payment";
  /** Expiry (ISO 8601). null means no expiry. Expired members are not treated as members */
  expiresAt: string | null;
  /** Expired */
  expired: boolean;
  createdAt: string;
}

export interface KnitAudienceResponse {
  members: KnitAudienceMember[];
}

/** A reader who can be added as a member (has signed in to this site and is not a member yet) */
export interface KnitAudienceCandidate {
  userId: string;
  name: string;
  handle: string | null;
  image: string | null;
}

export interface KnitAudienceCandidatesResponse {
  candidates: KnitAudienceCandidate[];
}

export interface KnitAddAudienceInput {
  userId: string;
  /** ISO 8601. Omitted or null means no expiry */
  expiresAt?: string | null;
}

export interface KnitCollectionSummary {
  collection: string;
  count: number;
}

export interface KnitTagSummary {
  tag: string;
  count: number;
}

export interface KnitCollectionsResponse {
  collections: KnitCollectionSummary[];
  tags: KnitTagSummary[];
}

export interface KnitAutoTagInput {
  title?: string | null;
  body: string;
  collection?: string;
}

export type KnitAutoTagResolver = (input: KnitAutoTagInput) => string[];

/**
 * Where a post image will be used. The server applies the same checks as for saving the post itself
 * (who may write, the reply policy, blocks, the plan and who may read the space), so an image cannot be uploaded
 * to a place where the user could not post.
 */
export interface KnitPostImageTarget {
  /** Key of the space the post is written to (for a reply: the space of the thread; when editing: the post's space) */
  space: string;
  /** Replying: the id of the post being replied to */
  parentId?: string | null;
  /** Editing an existing post: its id (takes precedence over `parentId`) */
  postId?: string | null;
}

export interface KnitPresignMediaInput extends Partial<KnitPostImageTarget> {
  contentType: KnitAllowedMediaType;
  size: number;
  purpose: "post" | "avatar";
  filename?: string;
}

export interface KnitPresignMediaResponse {
  assetId: string;
  key: string;
  uploadUrl: string;
  publicUrl: string;
  headers: Record<string, string>;
}

export interface KnitUpdateSiteSettingsInput {
  ngWords?: string[];
  allowSiteSubscription?: boolean;
  allowSpaceSubscription?: boolean;
  allowOwnPostSubscription?: boolean;
  allowOtherPostSubscription?: boolean;
}

export interface KnitExportPostItem {
  /** Key of the space it belongs to */
  space: string;
  id: string;
  /** Post type key */
  typeKey: string;
  /**
   * Stored user-defined field values (raw), including values of fields removed from the type.
   * The export emits stored values as is (including default fields that are `none` in the type, such as title and slug)
   */
  fields: Record<string, unknown>;
  slug: string;
  title: string | null;
  /** Admin-written excerpt (used for headline-only posts). null if none */
  excerpt: string | null;
  collection: string;
  tags: string[];
  status: PostStatus;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Admin labels (included because only the owner can export) */
  adminLabels?: string[];
  markdownWithFrontmatter: string;
  attachments: KnitAttachment[];
}

export interface KnitExportPayload {
  exportedAt: string;
  site: {
    id: string;
    name: string;
  };
  /**
   * Audience per space. `containsPersonalData` marks spaces where who can read or write is restricted
   * (not `public`, or writable by non-admins). They contain readers' personal data, so handle with care
   */
  spaces: Array<{
    key: string;
    readableBy: KnitSpaceReadableBy;
    writableBy: KnitSpaceWritableBy;
    /** What non-members see (only for `members` spaces) */
    lockedMode: KnitSpaceLockedMode;
    containsPersonalData: boolean;
  }>;
  posts: KnitExportPostItem[];
  comments: Array<{
    id: string;
    postId: string;
    /** Follows the Unified Post Model: a direct reply has parentId === postId, a second-level reply uses the parent reply ID */
    parentId: string | null;
    authorId: string | null;
    body: string | null;
    /** Includes `pending` replies */
    status: PostStatus;
    /** Reply type key */
    typeKey: string;
    /** Stored user-defined field values (raw). {} for deleted replies */
    fields: Record<string, unknown>;
    isDeleted: boolean;
    createdAt: string;
    updatedAt: string;
  }>;
  mediaUrls: string[];
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

/** Kinds of events to notify about. When adding one, also add it to `messages.notifications.kinds` in @webbel/knit-react */
export const KNIT_NOTIFICATION_KINDS = [
  "reply_to_post",
  "reply_to_reply",
  "report_received",
  "reply_pending",
  "reply_approved",
  "participant_post",
] as const;
export type KnitNotificationKind = (typeof KNIT_NOTIFICATION_KINDS)[number];

/** Notification channels. Browser notifications (Web Push) are not supported yet */
export const KNIT_NOTIFICATION_CHANNELS = ["inApp", "email"] as const;
export type KnitNotificationChannel = (typeof KNIT_NOTIFICATION_CHANNELS)[number];

/** The target post of a notification. `target` is null when the recipient can no longer read the post (deleted or out of range) */
export interface KnitNotificationTarget {
  postId: string;
  rootId: string;
  /** Space key */
  space: string;
  rootSlug: string | null;
  rootTitle: string | null;
  /** Beginning of the target post's body (plain text) */
  excerpt: string;
}

export interface KnitNotification {
  id: string;
  kind: KnitNotificationKind;
  createdAt: string;
  readAt: string | null;
  /** The user who acted. null when the target post is unreadable. A deleted account has `isDeleted` (the client supplies the name) */
  actor: {
    id: string;
    name: string;
    handle: string | null;
    image: string | null;
    isDeleted: boolean;
  } | null;
  target: KnitNotificationTarget | null;
}

export interface KnitListNotificationsParams {
  limit?: number;
  /** `nextCursor` of the previous page */
  cursor?: string;
  unreadOnly?: boolean;
}

export interface KnitListNotificationsResponse {
  items: KnitNotification[];
  nextCursor: string | null;
  unreadCount: number;
}

/** Settings per event kind and channel. `global` applies to all sites, `site` overrides it for this site only (null if unset) */
export interface KnitNotificationPreference {
  kind: KnitNotificationKind;
  channel: KnitNotificationChannel;
  /** Value when nothing is set */
  default: boolean;
  /** Effective value (site override, then global, then default) */
  effective: boolean;
  global: boolean | null;
  site: boolean | null;
}

export interface KnitScopedBooleanPreference {
  /** Value when nothing is set */
  default: boolean;
  /** Effective value (site override, then global, then default) */
  effective: boolean;
  global: boolean | null;
  site: boolean | null;
}

export interface KnitNotificationPreferencesResponse {
  /**
   * Only kinds and channels that involve the recipient and are delivered on this site (admin-only kinds go to this site's admins only).
   * Combinations with no row are not shown in settings
   */
  items: KnitNotificationPreference[];
  /** Subscription default preferences for this user on this site */
  subscriptions?: {
    autoSubscribeOwnPost: KnitScopedBooleanPreference;
    emailEnabled: KnitScopedBooleanPreference;
    pushEnabled: KnitScopedBooleanPreference;
  };
}

export interface KnitUpdateNotificationPreferenceInput {
  kind: KnitNotificationKind | "auto_subscribe_own_post" | "subscription";
  channel: KnitNotificationChannel | "push";
  /** null removes the override */
  enabled: boolean | null;
  scope: "site" | "global";
}

export interface KnitRegisterPushSubscriptionInput {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  origin?: string;
}

export const KNIT_SUBSCRIPTION_TARGET_TYPES = ["site", "space", "post"] as const;
export type KnitSubscriptionTargetType = (typeof KNIT_SUBSCRIPTION_TARGET_TYPES)[number];

export interface KnitSubscription {
  id: string;
  siteId: string;
  targetType: KnitSubscriptionTargetType;
  targetId: string;
  emailEnabled: boolean;
  pushEnabled: boolean;
  createdAt: string;
  updatedAt: string;
  /** Optional target summary for display in subscription lists */
  targetTitle?: string | null;
  targetSpaceKey?: string | null;
}

export interface KnitPutSubscriptionInput {
  targetType: KnitSubscriptionTargetType;
  targetId: string;
  emailEnabled: boolean;
  pushEnabled: boolean;
}

export interface KnitSubscriber {
  userId: string;
  name: string;
  handle: string | null;
  image: string | null;
  createdAt: string;
}

export interface KnitSubscribersResponse {
  count: number;
  subscribers: KnitSubscriber[];
}
