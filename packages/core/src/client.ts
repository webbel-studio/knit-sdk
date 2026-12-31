import {
  KNIT_MEDIA_ALLOWED_TYPES,
  KNIT_MEDIA_MAX_SIZE_BYTES,
  type KnitActivePost,
  type KnitAddAudienceInput,
  type KnitAllowedMediaType,
  type KnitApiError,
  type KnitApproveReplyInput,
  type KnitApproveReplyResponse,
  type KnitAttachment,
  type KnitAudienceCandidatesResponse,
  type KnitAudienceMember,
  type KnitAudienceResponse,
  type KnitAuthExchangeResponse,
  type KnitBlockedUser,
  type KnitCollectionsResponse,
  type KnitCreateBlockInput,
  type KnitCreatePostInput,
  type KnitCreateReplyInput,
  type KnitCreateReportInput,
  type KnitCreateReportResponse,
  type KnitCreateRootPostInput,
  type KnitDeletePostResponse,
  type KnitExportPayload,
  type KnitGetPostParams,
  type KnitListBlocksResponse,
  type KnitListCollectionsParams,
  type KnitListNotificationsParams,
  type KnitListNotificationsResponse,
  type KnitListPendingParams,
  type KnitListPendingResponse,
  type KnitListPostsParams,
  type KnitListRepliesResponse,
  type KnitListReportsParams,
  type KnitListReportsResponse,
  type KnitNotificationPreferencesResponse,
  type KnitPaginatedResponse,
  type KnitPostImageTarget,
  type KnitPostOfTypeKey,
  type KnitPostTypeKey,
  type KnitPresignMediaInput,
  type KnitPresignMediaResponse,
  type KnitPutSubscriptionInput,
  type KnitRegisterPushSubscriptionInput,
  type KnitRejectReplyInput,
  type KnitRejectReplyResponse,
  type KnitResolveReportInput,
  type KnitResolveReportResponse,
  type KnitSiteBootstrapResponse,
  type KnitSiteConfig,
  type KnitSpaceDefaultReplyTypeKey,
  type KnitSpaceKey,
  type KnitSpaceRootPost,
  type KnitSpaceRootTypeKey,
  type KnitSpacesResponse,
  type KnitSubscribersResponse,
  type KnitSubscription,
  type KnitSubscriptionTargetType,
  type KnitUpdateNotificationPreferenceInput,
  type KnitUpdatePostInput,
  type KnitUpdateProfileInput,
  type KnitUpdateProfileResponse,
  type KnitUpdateSiteSettingsInput,
  type KnitUpdateSpaceSettingsInput,
  type KnitUpdateSpaceSettingsResponse,
  type KnitUserProfileResponse,
} from "./types";

/**
 * Base class for errors thrown by the Knit SDK.
 * `message` is developer-facing English. Choose display text from `code` (@webbel/knit-react uses messages.errorCodes)
 */
export class KnitError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "KnitError";
    this.code = code;
  }
}

/** API request failure (carries the HTTP status and the server's error code) */
export class KnitRequestError extends KnitError {
  readonly status: number;
  readonly details?: Record<string, unknown>;
  readonly retryAfterSeconds?: number;

  constructor(status: number, payload: KnitApiError, retryAfterSeconds?: number) {
    super(payload.code, payload.message);
    this.name = "KnitRequestError";
    this.status = status;
    this.details = payload.details;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export type KnitTransportMode = "bff" | "direct";

export interface KnitTokenStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface KnitClientConfig {
  /** Publishable site key (required in Direct mode, optional in BFF mode) */
  publishableKey?: string;
  /** Knit API URL (used in Direct mode; set it when bffBasePath is not) */
  apiUrl?: string;
  /** BFF endpoint prefix on the host site (e.g. "/api/knit"). Runs in BFF + HttpOnly cookie mode when set */
  bffBasePath?: string;
  /** Where to store the session token in Direct mode (default: localStorage, null keeps it in memory only) */
  tokenStorage?: KnitTokenStorage | null;
  /** Called when a session expiry (X-Knit-Session-Expired: 1) is detected */
  onSessionExpired?: () => void;
  /** Custom fetch (for tests or SSR) */
  fetchImpl?: typeof fetch;
  /**
   * Remember the read-consistency bookmark (`X-Knit-Db-Bookmark`) from responses and send it with the
   * next request, so reads right after a write see that write. Defaults to true in browsers and false
   * on servers, where one client may be shared by many users
   */
  rememberDbBookmark?: boolean;
  /**
   * Bookmark to send with the first request (for example one saved by a previous process of a CLI).
   * Only used when `rememberDbBookmark` is on
   */
  initialDbBookmark?: string | null;
}

/** Header that carries the read-consistency bookmark between the API and its clients */
export const KNIT_DB_BOOKMARK_HEADER = "X-Knit-Db-Bookmark";
/** Longest bookmark header value the API accepts */
const KNIT_DB_BOOKMARK_MAX_LENGTH = 1024;

/**
 * URL of the current page in browsers (origin + path only. Query and fragment can carry tokens, so they are not sent).
 * undefined outside browsers
 */
function currentPageUrl(): string | undefined {
  if (typeof window === "undefined" || !window.location) return undefined;
  const { origin, pathname } = window.location;
  // Not sent for non-http(s) origins such as file: or extension pages (the server would drop it anyway)
  if (typeof origin !== "string" || !/^https?:\/\//.test(origin)) return undefined;
  return `${origin}${typeof pathname === "string" ? pathname : ""}`;
}

function getDefaultBrowserStorage(): KnitTokenStorage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export class KnitClient {
  readonly mode: KnitTransportMode;
  readonly publishableKey: string | null;
  readonly apiUrl: string | null;
  readonly bffBasePath: string | null;

  private readonly fetchImpl: typeof fetch;
  private readonly tokenStorage: KnitTokenStorage | null;
  private readonly storageKey: string | null;
  private readonly onSessionExpired?: () => void;
  private memoryToken: string | null = null;
  private readonly rememberDbBookmark: boolean;
  private dbBookmark: string | null = null;

  constructor(config: KnitClientConfig = {}) {
    this.fetchImpl = config.fetchImpl ?? ((...args) => fetch(...args));
    this.onSessionExpired = config.onSessionExpired;
    this.rememberDbBookmark = config.rememberDbBookmark ?? typeof window !== "undefined";
    const initialBookmark = config.initialDbBookmark?.trim();
    if (initialBookmark && initialBookmark.length <= KNIT_DB_BOOKMARK_MAX_LENGTH) {
      this.dbBookmark = initialBookmark;
    }

    const trimmedBff = config.bffBasePath?.trim();
    const trimmedApiUrl = config.apiUrl?.trim();
    const trimmedKey = config.publishableKey?.trim() || null;

    if (trimmedBff) {
      this.mode = "bff";
      this.bffBasePath = trimmedBff.replace(/\/+$/, "");
      this.apiUrl = trimmedApiUrl ? trimmedApiUrl.replace(/\/+$/, "") : null;
      this.publishableKey = trimmedKey;
    } else if (trimmedApiUrl) {
      if (!trimmedKey) {
        throw new Error('KnitClient requires "publishableKey" when using Direct mode (apiUrl).');
      }
      this.mode = "direct";
      this.bffBasePath = null;
      this.apiUrl = trimmedApiUrl.replace(/\/+$/, "");
      this.publishableKey = trimmedKey;
    } else {
      // Backward compatible: use the default BFF path when the argument is omitted
      this.mode = "bff";
      this.bffBasePath = "/api/knit";
      this.apiUrl = null;
      this.publishableKey = trimmedKey;
    }

    this.tokenStorage =
      config.tokenStorage === undefined ? getDefaultBrowserStorage() : config.tokenStorage;
    this.storageKey = this.publishableKey ? `knit_session:${this.publishableKey}` : null;
  }

  /** The latest read-consistency bookmark this client holds (null when none, or when `rememberDbBookmark` is off) */
  getDbBookmark(): string | null {
    return this.rememberDbBookmark ? this.dbBookmark : null;
  }

  getSessionToken(): string | null {
    if (this.mode !== "direct") return null;
    if (this.tokenStorage && this.storageKey) {
      try {
        const stored = this.tokenStorage.getItem(this.storageKey);
        this.memoryToken = stored;
        return stored;
      } catch {
        // Fall back to the in-memory cache only when reading storage fails
        return this.memoryToken;
      }
    }
    return this.memoryToken;
  }

  setSessionToken(token: string | null): void {
    if (this.mode !== "direct") return;
    this.memoryToken = token;
    if (!this.tokenStorage || !this.storageKey) return;
    try {
      if (token) {
        this.tokenStorage.setItem(this.storageKey, token);
      } else {
        this.tokenStorage.removeItem(this.storageKey);
      }
    } catch {
      // If storage writes are refused (e.g. Private browsing), keep the token in memory only
    }
  }

  async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const normalizedPath = path.startsWith("/") ? path : `/${path}`;
    const baseUrl = this.mode === "bff" ? (this.bffBasePath ?? "/api/knit") : (this.apiUrl ?? "");
    const url = `${baseUrl}${normalizedPath}`;
    const headers = new Headers(init.headers);

    if (init.body && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    if (this.mode === "direct") {
      if (this.publishableKey) {
        headers.set("X-Knit-Publishable-Key", this.publishableKey);
      }
      const token = this.getSessionToken();
      if (token && !headers.has("Authorization")) {
        headers.set("Authorization", `Bearer ${token}`);
      }
    }

    if (this.rememberDbBookmark && this.dbBookmark && !headers.has(KNIT_DB_BOOKMARK_HEADER)) {
      headers.set(KNIT_DB_BOOKMARK_HEADER, this.dbBookmark);
    }

    const res = await this.fetchImpl(url, {
      ...init,
      headers,
      ...(this.mode === "bff" ? { credentials: "same-origin" as const } : {}),
    });

    if (this.rememberDbBookmark) {
      const bookmark = res.headers.get(KNIT_DB_BOOKMARK_HEADER);
      if (bookmark && bookmark.length <= KNIT_DB_BOOKMARK_MAX_LENGTH) {
        this.dbBookmark = bookmark;
      }
    }

    if (res.headers.get("X-Knit-Session-Expired") === "1") {
      if (this.mode === "direct") {
        this.setSessionToken(null);
      }
      this.onSessionExpired?.();
    }

    if (!res.ok) {
      let errorPayload: KnitApiError = {
        code: "REQUEST_FAILED",
        message: `Request failed with status ${res.status}`,
      };
      try {
        const body = (await res.json()) as Partial<KnitApiError>;
        if (typeof body.code === "string" && typeof body.message === "string") {
          errorPayload = {
            code: body.code,
            message: body.message,
            details: body.details,
          };
        }
      } catch {
        // Keep the default message for non-JSON errors
      }
      const rawRetryAfter = res.headers.get("Retry-After");
      let retryAfterSeconds: number | undefined;
      if (rawRetryAfter) {
        const parsed = Number.parseInt(rawRetryAfter, 10);
        if (Number.isFinite(parsed) && parsed > 0) {
          retryAfterSeconds = parsed;
        }
      }
      if (
        retryAfterSeconds === undefined &&
        typeof errorPayload.details?.retryAfterSeconds === "number" &&
        Number.isFinite(errorPayload.details.retryAfterSeconds) &&
        errorPayload.details.retryAfterSeconds > 0
      ) {
        retryAfterSeconds = Math.ceil(errorPayload.details.retryAfterSeconds);
      }
      throw new KnitRequestError(res.status, errorPayload, retryAfterSeconds);
    }

    return (await res.json()) as T;
  }

  getSite(): Promise<KnitSiteBootstrapResponse> {
    return this.request<KnitSiteBootstrapResponse>("/v1/site", { method: "GET" });
  }

  async exchangeAuthCode(params: {
    code: string;
    codeVerifier: string;
    redirectUri: string;
  }): Promise<KnitAuthExchangeResponse> {
    const endpoint = this.mode === "bff" ? "/auth/exchange" : "/v1/auth/exchange";
    const result = await this.request<
      KnitAuthExchangeResponse & { token?: string; expiresAt?: string }
    >(endpoint, {
      method: "POST",
      body: JSON.stringify(params),
    });

    if (this.mode === "direct") {
      if (!result.token) {
        throw new KnitRequestError(502, {
          code: "MISSING_SESSION_TOKEN",
          message: "Session token was not returned from Knit API.",
        });
      }
      this.setSessionToken(result.token);
    }

    return {
      user: result.user,
      role: result.role,
    };
  }

  async logout(): Promise<{ ok: boolean }> {
    const endpoint = this.mode === "bff" ? "/auth/logout" : "/v1/auth/logout";
    try {
      return await this.request<{ ok: boolean }>(endpoint, {
        method: "POST",
      });
    } finally {
      if (this.mode === "direct") {
        this.setSessionToken(null);
      }
    }
  }

  // --- Unified Posts (CMS & Social Replies) ---

  /** Filter the thread's replies by type `typeKey`. `fields` of the returned posts have that type */
  listPosts<K extends KnitPostTypeKey>(
    params: KnitListPostsParams & { rootId: string; typeKey: K },
  ): Promise<KnitListRepliesResponse<KnitPostOfTypeKey<K>>>;
  listPosts(params: KnitListPostsParams & { rootId: string }): Promise<KnitListRepliesResponse>;
  /**
   * Root posts of a space. The post type follows the space's root type in the `.d.ts`.
   * To get one post whose ID you hold, use `getPost`
   */
  listPosts<S extends KnitSpaceKey>(
    params: Omit<KnitListPostsParams, "rootId" | "space"> & { space: S },
  ): Promise<KnitPaginatedResponse<KnitSpaceRootPost<S>>>;
  listPosts(params?: KnitListPostsParams): Promise<KnitListRepliesResponse> {
    const search = new URLSearchParams();
    if (params?.rootId) search.set("rootId", params.rootId);
    if (params?.space) search.set("space", params.space);
    if (params?.cursor) search.set("cursor", params.cursor);
    if (params?.pageSize) search.set("pageSize", String(params.pageSize));
    if (params?.status) search.set("status", params.status);
    if (params?.collection) search.set("collection", params.collection);
    if (params?.collectionPrefix) search.set("collectionPrefix", params.collectionPrefix);
    if (params?.tag) search.set("tag", params.tag);
    if (params?.adminLabel) search.set("adminLabel", params.adminLabel);
    if (params?.createdVia) search.set("createdVia", params.createdVia);
    if (params?.rootId && params.typeKey) search.set("typeKey", params.typeKey);
    const qs = search.toString();
    return this.request<KnitListRepliesResponse>(`/v1/posts${qs ? `?${qs}` : ""}`, {
      method: "GET",
    });
  }

  /** Spaces the viewer can read (key, name, post type, reply settings) */
  listSpaces(): Promise<KnitSpacesResponse> {
    return this.request<KnitSpacesResponse>("/v1/spaces", { method: "GET" });
  }

  /** Change space settings (default reply policy, reply depth). Site admins only */
  updateSpaceSettings(
    spaceKey: KnitSpaceKey,
    input: KnitUpdateSpaceSettingsInput,
  ): Promise<KnitUpdateSpaceSettingsResponse> {
    return this.request<KnitUpdateSpaceSettingsResponse>(
      `/v1/spaces/${encodeURIComponent(spaceKey)}/settings`,
      { method: "PATCH", body: JSON.stringify(input) },
    );
  }

  /** List members, expired ones included (site admins only) */
  listAudience(): Promise<KnitAudienceResponse> {
    return this.request<KnitAudienceResponse>("/v1/audience", { method: "GET" });
  }

  /** Readers who can be added as members: they have signed in to this site and are not members yet. Site admins only */
  listAudienceCandidates(query = ""): Promise<KnitAudienceCandidatesResponse> {
    const qs = query.trim() ? `?q=${encodeURIComponent(query.trim())}` : "";
    return this.request<KnitAudienceCandidatesResponse>(`/v1/audience/candidates${qs}`, {
      method: "GET",
    });
  }

  /** Add a member (site admins only, paid plans) */
  addAudienceMember(input: KnitAddAudienceInput): Promise<{ member: KnitAudienceMember }> {
    return this.request<{ member: KnitAudienceMember }>("/v1/audience", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  /** Change a member's expiry (`null` for none) */
  updateAudienceExpiry(
    userId: string,
    expiresAt: string | null,
  ): Promise<{ member: KnitAudienceMember }> {
    return this.request<{ member: KnitAudienceMember }>(
      `/v1/audience/${encodeURIComponent(userId)}`,
      { method: "PATCH", body: JSON.stringify({ expiresAt }) },
    );
  }

  /** Remove a member (their posts and replies remain) */
  removeAudienceMember(userId: string): Promise<{ ok: true }> {
    return this.request<{ ok: true }>(`/v1/audience/${encodeURIComponent(userId)}`, {
      method: "DELETE",
    });
  }

  listReplies(rootId: string): Promise<KnitListRepliesResponse> {
    return this.listPosts({ rootId });
  }

  listCollections(params: KnitListCollectionsParams): Promise<KnitCollectionsResponse> {
    const search = new URLSearchParams();
    search.set("space", params.space);
    if (params.status) search.set("status", params.status);
    const qs = search.toString();
    return this.request<KnitCollectionsResponse>(`/v1/collections${qs ? `?${qs}` : ""}`, {
      method: "GET",
    });
  }

  /**
   * Get a root post by its post ID within a space, whether or not its type uses slugs.
   * Replies are not returned. Drafts are returned only to their author, and a reader who cannot
   * read the body may get the headline only (`locked`)
   */
  getPost<S extends KnitSpaceKey>(
    postId: string,
    params: KnitGetPostParams<S>,
  ): Promise<{ post: KnitSpaceRootPost<S> }> {
    const search = new URLSearchParams({ space: params.space, by: "id" });
    return this.request<{ post: KnitSpaceRootPost<S> }>(
      `/v1/posts/${encodeURIComponent(postId)}?${search.toString()}`,
      { method: "GET" },
    );
  }

  /**
   * Get a root post by slug within a space (by post ID for spaces without slugs), for looking it up from a URL.
   * If you hold the post ID, use `getPost`
   */
  getPostBySlug<S extends KnitSpaceKey>(
    slug: string,
    params: KnitGetPostParams<S>,
  ): Promise<{ post: KnitSpaceRootPost<S> }> {
    const search = new URLSearchParams({ space: params.space });
    return this.request<{ post: KnitSpaceRootPost<S> }>(
      `/v1/posts/${encodeURIComponent(slug)}?${search.toString()}`,
      { method: "GET" },
    );
  }

  /**
   * Create a reply (`parentId` and the thread's `space` are required). With `KnitTypeRegistry` filled,
   * the space's default reply type applies when `typeKey` is omitted, and a given type decides the type of `fields`
   */
  createPost<S extends KnitSpaceKey, K extends string = KnitSpaceDefaultReplyTypeKey<S>>(
    input: KnitCreateReplyInput<S, K>,
  ): Promise<{ post: KnitActivePost }>;
  /**
   * Create a root post (`space` is required). With `KnitTypeRegistry` filled, the space's root type decides the type of `fields`
   */
  createPost<S extends KnitSpaceKey, K extends string = KnitSpaceRootTypeKey<S>>(
    input: KnitCreateRootPostInput<S, K>,
  ): Promise<{ post: KnitActivePost }>;
  createPost(input: KnitCreatePostInput): Promise<{ post: KnitActivePost }> {
    // Attach the URL of the page it was sent from (link target in notification emails). Applies to replies and root posts in `participants` spaces
    const body = { ...input, pageUrl: input.pageUrl ?? currentPageUrl() };
    return this.request<{ post: KnitActivePost }>("/v1/posts", {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  /**
   * Update a post. Passing a type, as in `updatePost<"typeKey">(id, input)`, checks `fields` against that type's fields
   * (any type if omitted. `Record<string, unknown>` if `KnitTypeRegistry` is empty)
   */
  updatePost<K extends KnitPostTypeKey = KnitPostTypeKey>(
    postId: string,
    input: KnitUpdatePostInput<K>,
  ): Promise<{ post: KnitActivePost }> {
    const body =
      input.status === "published" && input.pageUrl === undefined
        ? { ...input, pageUrl: currentPageUrl() }
        : input;
    return this.request<{ post: KnitActivePost }>(`/v1/posts/${encodeURIComponent(postId)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
  }

  deletePost(postId: string): Promise<KnitDeletePostResponse> {
    return this.request<KnitDeletePostResponse>(`/v1/posts/${encodeURIComponent(postId)}`, {
      method: "DELETE",
    });
  }

  presignMedia(input: KnitPresignMediaInput): Promise<KnitPresignMediaResponse> {
    return this.request<KnitPresignMediaResponse>("/v1/media/presign", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  /**
   * Upload an image from the browser straight to R2 via a signed URL and return a KnitAttachment.
   * A post image needs `target` (where the post is written; the server checks the same permissions as for saving
   * the post). Images that no post uses are deleted by the server after about 24 hours.
   */
  uploadImage(file: File, purpose: "avatar"): Promise<KnitAttachment>;
  uploadImage(file: File, purpose: "post", target: KnitPostImageTarget): Promise<KnitAttachment>;
  async uploadImage(
    file: File,
    purpose: "post" | "avatar",
    target?: KnitPostImageTarget,
  ): Promise<KnitAttachment> {
    if (!KNIT_MEDIA_ALLOWED_TYPES.includes(file.type as KnitAllowedMediaType)) {
      throw new KnitRequestError(400, {
        code: "UNSUPPORTED_FILE_TYPE",
        message: "Only PNG, JPEG, and WebP images can be uploaded.",
      });
    }
    if (file.size <= 0 || file.size > KNIT_MEDIA_MAX_SIZE_BYTES) {
      throw new KnitRequestError(400, {
        code: "FILE_TOO_LARGE",
        message: "Image size must be 5MB or smaller.",
      });
    }

    const presigned = await this.presignMedia({
      contentType: file.type as KnitAllowedMediaType,
      size: file.size,
      purpose,
      filename: file.name,
      ...(purpose === "post" && target
        ? {
            space: target.space,
            ...(target.parentId ? { parentId: target.parentId } : {}),
            ...(target.postId ? { postId: target.postId } : {}),
          }
        : {}),
    });

    const uploadRes = await this.fetchImpl(presigned.uploadUrl, {
      method: "PUT",
      headers: presigned.headers,
      body: file,
    });

    if (!uploadRes.ok) {
      throw new KnitRequestError(uploadRes.status, {
        code: "UPLOAD_FAILED",
        message: "Failed to upload the image.",
      });
    }

    return {
      id: presigned.assetId,
      key: presigned.key,
      url: presigned.publicUrl,
      contentType: file.type as KnitAllowedMediaType,
      size: file.size,
      alt: file.name,
    };
  }

  updateSiteSettings(input: KnitUpdateSiteSettingsInput): Promise<{ site: KnitSiteConfig }> {
    return this.request<{ site: KnitSiteConfig }>("/v1/site/settings", {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  }

  exportSiteData(): Promise<KnitExportPayload> {
    return this.request<KnitExportPayload>("/v1/export", {
      method: "GET",
    });
  }

  // --- Users & Profile ---

  getUserProfile(userId: string): Promise<KnitUserProfileResponse> {
    return this.request<KnitUserProfileResponse>(`/v1/users/${encodeURIComponent(userId)}`, {
      method: "GET",
    });
  }

  updateMyProfile(input: KnitUpdateProfileInput): Promise<KnitUpdateProfileResponse> {
    return this.request<KnitUpdateProfileResponse>("/v1/me/profile", {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  }

  async deleteMyAccount(): Promise<{ ok: boolean }> {
    const res = await this.request<{ ok: boolean }>("/v1/me", {
      method: "DELETE",
    });
    if (this.mode === "direct") {
      this.setSessionToken(null);
    }
    return res;
  }

  // --- Moderation & Safety ---

  createReport(postId: string, input: KnitCreateReportInput): Promise<KnitCreateReportResponse> {
    return this.request<KnitCreateReportResponse>(
      `/v1/posts/${encodeURIComponent(postId)}/reports`,
      {
        method: "POST",
        body: JSON.stringify({ ...input, pageUrl: input.pageUrl ?? currentPageUrl() }),
      },
    );
  }

  listReports(params?: KnitListReportsParams): Promise<KnitListReportsResponse> {
    const search = new URLSearchParams();
    if (params?.status) search.set("status", params.status);
    if (params?.page) search.set("page", String(params.page));
    if (params?.pageSize) search.set("pageSize", String(params.pageSize));
    const qs = search.toString();
    return this.request<KnitListReportsResponse>(`/v1/moderation/reports${qs ? `?${qs}` : ""}`, {
      method: "GET",
    });
  }

  resolveReport(
    reportId: string,
    input: KnitResolveReportInput,
  ): Promise<KnitResolveReportResponse> {
    return this.request<KnitResolveReportResponse>(
      `/v1/moderation/reports/${encodeURIComponent(reportId)}/resolve`,
      {
        method: "POST",
        body: JSON.stringify(input),
      },
    );
  }

  /** List pending replies (site admins only) */
  listPendingReplies(params?: KnitListPendingParams): Promise<KnitListPendingResponse> {
    const search = new URLSearchParams();
    if (params?.page) search.set("page", String(params.page));
    if (params?.pageSize) search.set("pageSize", String(params.pageSize));
    const qs = search.toString();
    return this.request<KnitListPendingResponse>(`/v1/moderation/pending${qs ? `?${qs}` : ""}`, {
      method: "GET",
    });
  }

  /** Publish a pending reply (site admins only) */
  approveReply(replyId: string, input: KnitApproveReplyInput): Promise<KnitApproveReplyResponse> {
    return this.request<KnitApproveReplyResponse>(
      `/v1/moderation/replies/${encodeURIComponent(replyId)}/approve`,
      { method: "POST", body: JSON.stringify(input) },
    );
  }

  /**
   * Reject (delete) a pending reply (site admins only). Only a reply that is still pending and unchanged
   * since `expectedUpdatedAt` is deleted; otherwise 409 REPLY_CHANGED or 404
   */
  rejectReply(replyId: string, input: KnitRejectReplyInput): Promise<KnitRejectReplyResponse> {
    return this.request<KnitRejectReplyResponse>(
      `/v1/moderation/replies/${encodeURIComponent(replyId)}/reject`,
      { method: "POST", body: JSON.stringify(input) },
    );
  }

  listBlockedUsers(): Promise<KnitListBlocksResponse> {
    return this.request<KnitListBlocksResponse>("/v1/moderation/blocks", {
      method: "GET",
    });
  }

  blockUser(input: KnitCreateBlockInput): Promise<{ block: KnitBlockedUser }> {
    return this.request<{ block: KnitBlockedUser }>("/v1/moderation/blocks", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  unblockUser(userId: string): Promise<{ ok: boolean; userId: string }> {
    return this.request<{ ok: boolean; userId: string }>(
      `/v1/moderation/blocks/${encodeURIComponent(userId)}`,
      { method: "DELETE" },
    );
  }
  // --- Notifications ---

  listNotifications(params?: KnitListNotificationsParams): Promise<KnitListNotificationsResponse> {
    const search = new URLSearchParams();
    if (params?.limit) search.set("limit", String(params.limit));
    if (params?.cursor) search.set("cursor", params.cursor);
    if (params?.unreadOnly) search.set("unreadOnly", "true");
    const qs = search.toString();
    return this.request<KnitListNotificationsResponse>(`/v1/notifications${qs ? `?${qs}` : ""}`, {
      method: "GET",
    });
  }

  getNotificationUnreadCount(): Promise<{ unreadCount: number }> {
    return this.request<{ unreadCount: number }>("/v1/notifications/unread-count", {
      method: "GET",
    });
  }

  markNotificationRead(notificationId: string): Promise<{ ok: boolean }> {
    return this.request<{ ok: boolean }>(
      `/v1/notifications/${encodeURIComponent(notificationId)}/read`,
      { method: "POST" },
    );
  }

  markAllNotificationsRead(): Promise<{ ok: boolean }> {
    return this.request<{ ok: boolean }>("/v1/notifications/read-all", { method: "POST" });
  }

  getNotificationPreferences(): Promise<KnitNotificationPreferencesResponse> {
    return this.request<KnitNotificationPreferencesResponse>("/v1/notifications/preferences", {
      method: "GET",
    });
  }

  updateNotificationPreference(
    input: KnitUpdateNotificationPreferenceInput,
  ): Promise<KnitNotificationPreferencesResponse> {
    return this.request<KnitNotificationPreferencesResponse>("/v1/notifications/preferences", {
      method: "PUT",
      body: JSON.stringify(input),
    });
  }

  // --- Subscriptions & Web Push ---

  listSubscriptions(): Promise<{
    items: KnitSubscription[];
    defaults?: { emailEnabled: boolean; pushEnabled: boolean };
  }> {
    return this.request<{
      items: KnitSubscription[];
      defaults?: { emailEnabled: boolean; pushEnabled: boolean };
    }>("/v1/subscriptions", {
      method: "GET",
    });
  }

  putSubscription(input: KnitPutSubscriptionInput): Promise<{ subscription: KnitSubscription }> {
    return this.request<{ subscription: KnitSubscription }>("/v1/subscriptions", {
      method: "PUT",
      body: JSON.stringify(input),
    });
  }

  deleteSubscription(id: string): Promise<{ ok: boolean; id: string }> {
    return this.request<{ ok: boolean; id: string }>(
      `/v1/subscriptions/${encodeURIComponent(id)}`,
      { method: "DELETE" },
    );
  }

  listAdminSubscribers(
    targetType: KnitSubscriptionTargetType,
    targetId?: string,
  ): Promise<KnitSubscribersResponse> {
    const search = new URLSearchParams({ targetType });
    if (targetId) search.set("targetId", targetId);
    return this.request<KnitSubscribersResponse>(`/v1/admin/subscribers?${search.toString()}`, {
      method: "GET",
    });
  }

  registerPushSubscription(input: KnitRegisterPushSubscriptionInput): Promise<{ ok: boolean }> {
    return this.request<{ ok: boolean }>("/v1/push-subscriptions", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  deletePushSubscription(endpoint: string): Promise<{ ok: boolean }> {
    return this.request<{ ok: boolean }>("/v1/push-subscriptions", {
      method: "DELETE",
      body: JSON.stringify({ endpoint }),
    });
  }
}
