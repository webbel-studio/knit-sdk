import { KnitRequestError } from "../client";
import type {
  KnitApiError,
  KnitCollectionsResponse,
  KnitPaginatedResponse,
  KnitSiteBootstrapResponse,
  KnitSpaceKey,
  KnitSpaceRootPost,
} from "../types";
import { type KnitEnvFallbacks, readEnvChain } from "./env";
import { KNIT_SESSION_COOKIE_NAME } from "./handler";
import { knitCacheTags } from "./revalidate";

const DEFAULT_SSR_TIMEOUT_MS = 5000;

export interface KnitServerClientConfig {
  /** Knit API URL (falls back to the KNIT_API_URL env var) */
  apiUrl?: string;
  /** Knit Publishable Key (falls back to the KNIT_PUBLISHABLE_KEY env var) */
  publishableKey?: string;
  /** Knit Secret Key (optional, only for strict-mode sites. Falls back to KNIT_SECRET_KEY) */
  secretKey?: string;
  /** Origin of the host site (falls back to KNIT_SITE_ORIGIN, then http://localhost:3000) */
  siteOrigin?: string;
  cookieName?: string;
  /** SSR request timeout in ms (default: 5000. 0 or less disables it) */
  timeoutMs?: number;
  /**
   * Next.js only: keep reads made without a `sessionToken` in the Next.js data cache, tagged for
   * revalidation (see `knitCacheTags`). Omit to read fresh data every time (`cache: "no-store"`).
   * Reads with a `sessionToken` are never cached.
   */
  cache?: KnitServerCacheOptions;
  fetchImpl?: typeof fetch;
  /** Additional env var names to check after KNIT_*. Meant for framework wrappers. */
  envFallbacks?: KnitEnvFallbacks;
}

export interface KnitServerCacheOptions {
  /** Seconds until cached data is fetched again even without a revalidation notice */
  revalidate: number;
}

export interface KnitGetPostServerOptions<S extends KnitSpaceKey = KnitSpaceKey>
  extends KnitServerRequestOptions {
  /** Key of the space the post belongs to (required) */
  space: S;
}

export interface KnitServerRequestOptions {
  /** Session token obtained via Next.js cookies().get("knit_session")?.value */
  sessionToken?: string | null;
}

export interface KnitListPostsServerOptions<S extends KnitSpaceKey = KnitSpaceKey>
  extends KnitServerRequestOptions {
  /** Key of the space to read (required, no default) */
  space: S;
  /** `nextCursor` of the previous page */
  cursor?: string;
  pageSize?: number;
  status?: "all" | "published" | "draft";
  collection?: string;
  collectionPrefix?: string;
  tag?: string;
}

export interface KnitListCollectionsServerOptions extends KnitServerRequestOptions {
  space: KnitSpaceKey;
  status?: "all" | "published" | "draft";
}

/**
 * Client for Next.js Server Components (SSR)
 * Reads are not cached (cache: "no-store") unless `cache` is set, and never with a `sessionToken`
 */
export function createKnitServerClient(config: KnitServerClientConfig = {}) {
  const apiUrlEnvNames = ["KNIT_API_URL", ...(config.envFallbacks?.apiUrl ?? [])];
  const publishableKeyEnvNames = [
    "KNIT_PUBLISHABLE_KEY",
    ...(config.envFallbacks?.publishableKey ?? []),
  ];
  const rawApiUrl = config.apiUrl ?? readEnvChain(apiUrlEnvNames);
  if (!rawApiUrl) {
    throw new Error(
      `Knit server client requires "apiUrl" (or ${apiUrlEnvNames.join(" / ")} env var).`,
    );
  }

  const rawPublishableKey = config.publishableKey ?? readEnvChain(publishableKeyEnvNames);
  if (!rawPublishableKey) {
    throw new Error(
      `Knit server client requires "publishableKey" (or ${publishableKeyEnvNames.join(" / ")} env var).`,
    );
  }
  const publishableKey: string = rawPublishableKey;

  const secretKey = config.secretKey ?? readEnvChain(["KNIT_SECRET_KEY"]);
  const siteOrigin =
    config.siteOrigin ?? readEnvChain(["KNIT_SITE_ORIGIN"]) ?? "http://localhost:3000";

  const apiUrl = rawApiUrl.replace(/\/+$/, "");
  const timeoutMs = config.timeoutMs ?? DEFAULT_SSR_TIMEOUT_MS;
  const fetchImpl = config.fetchImpl ?? ((...args) => fetch(...args));

  async function toRequestError(res: Response): Promise<KnitRequestError> {
    let errorPayload: KnitApiError = {
      code: "REQUEST_FAILED",
      message: `Knit SSR request failed with status ${res.status}`,
    };

    const text = await res.text().catch(() => "");
    if (text) {
      try {
        const body = JSON.parse(text) as Partial<KnitApiError>;
        if (typeof body.code === "string" && typeof body.message === "string") {
          errorPayload = {
            code: body.code,
            message: body.message,
            details: body.details,
          };
        } else {
          errorPayload = {
            code: "REQUEST_FAILED",
            message: `Knit SSR request failed (${res.status}): ${text}`,
          };
        }
      } catch {
        errorPayload = {
          code: "REQUEST_FAILED",
          message: `Knit SSR request failed (${res.status}): ${text}`,
        };
      }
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

    return new KnitRequestError(res.status, errorPayload, retryAfterSeconds);
  }

  async function requestRaw(
    path: string,
    options: KnitServerRequestOptions = {},
    space?: KnitSpaceKey,
  ): Promise<Response> {
    const normalizedPath = path.startsWith("/") ? path : `/${path}`;
    const headers = new Headers({
      "X-Knit-Publishable-Key": publishableKey,
      "X-Knit-Origin": siteOrigin,
    });

    if (secretKey) {
      headers.set("X-Knit-Secret-Key", secretKey);
    }

    if (options.sessionToken) {
      headers.set("Authorization", `Bearer ${options.sessionToken}`);
    }

    // Tags are set on the request, so a 404 is tagged too and a later publish can purge it
    const caching: RequestInit & { next?: { revalidate: number; tags: string[] } } =
      config.cache && !options.sessionToken
        ? { next: { revalidate: config.cache.revalidate, tags: knitCacheTags({ space }) } }
        : { cache: "no-store" };

    const controller = timeoutMs > 0 ? new AbortController() : null;
    let timedOut = false;
    const timer =
      controller !== null
        ? setTimeout(() => {
            timedOut = true;
            controller.abort();
          }, timeoutMs)
        : null;

    try {
      return await fetchImpl(`${apiUrl}${normalizedPath}`, {
        method: "GET",
        headers,
        ...caching,
        ...(controller ? { signal: controller.signal } : {}),
      });
    } catch (err) {
      if (timedOut) {
        throw new KnitRequestError(504, {
          code: "REQUEST_TIMEOUT",
          message: `Knit SSR request timed out after ${timeoutMs}ms.`,
        });
      }
      throw new KnitRequestError(0, {
        code: "NETWORK_ERROR",
        message: err instanceof Error ? err.message : "Knit SSR network request failed.",
      });
    } finally {
      if (timer !== null) {
        clearTimeout(timer);
      }
    }
  }

  async function request<T>(
    path: string,
    options: KnitServerRequestOptions = {},
    space?: KnitSpaceKey,
  ): Promise<T> {
    const res = await requestRaw(path, options, space);
    if (!res.ok) {
      throw await toRequestError(res);
    }
    return (await res.json()) as T;
  }

  /** Single post. A 404 (missing, or not readable by this reader) gives `null` */
  async function requestPost<S extends KnitSpaceKey>(
    path: string,
    options: KnitServerRequestOptions,
    space: S,
  ): Promise<KnitSpaceRootPost<S> | null> {
    const res = await requestRaw(path, options, space);
    if (res.status === 404) return null;
    if (!res.ok) {
      throw await toRequestError(res);
    }
    const data = (await res.json()) as { post: KnitSpaceRootPost<S> };
    return data.post;
  }

  return {
    cookieName: config.cookieName ?? KNIT_SESSION_COOKIE_NAME,
    getBootstrap(options?: KnitServerRequestOptions): Promise<KnitSiteBootstrapResponse> {
      return request<KnitSiteBootstrapResponse>("/v1/site", options);
    },
    /** Root posts of a space. To get one post whose ID you hold, use `getPost` */
    listPosts<S extends KnitSpaceKey>(
      options: KnitListPostsServerOptions<S>,
    ): Promise<KnitPaginatedResponse<KnitSpaceRootPost<S>>> {
      const search = new URLSearchParams({ space: options.space });
      if (options.cursor) search.set("cursor", options.cursor);
      if (options.pageSize) search.set("pageSize", String(options.pageSize));
      if (options.status) search.set("status", options.status);
      if (options.collection) search.set("collection", options.collection);
      if (options.collectionPrefix) search.set("collectionPrefix", options.collectionPrefix);
      if (options.tag) search.set("tag", options.tag);
      return request<KnitPaginatedResponse<KnitSpaceRootPost<S>>>(
        `/v1/posts?${search.toString()}`,
        options,
        options.space,
      );
    },
    listCollections(options: KnitListCollectionsServerOptions): Promise<KnitCollectionsResponse> {
      const search = new URLSearchParams({ space: options.space });
      if (options.status) search.set("status", options.status);
      return request<KnitCollectionsResponse>(
        `/v1/collections?${search.toString()}`,
        options,
        options.space,
      );
    },
    /**
     * Get a root post by its post ID. If you only have a URL slug, use `getPostBySlug`.
     * Replies are not returned. Drafts are returned only to their author, and a reader who cannot
     * read the body may get the headline only (`locked`)
     */
    getPost<S extends KnitSpaceKey>(
      postId: string,
      options: KnitGetPostServerOptions<S>,
    ): Promise<KnitSpaceRootPost<S> | null> {
      const search = new URLSearchParams({ space: options.space, by: "id" });
      return requestPost<S>(
        `/v1/posts/${encodeURIComponent(postId)}?${search.toString()}`,
        options,
        options.space,
      );
    },
    /** Get a root post by slug (by post ID for spaces without slugs). If you hold the ID, use `getPost` */
    getPostBySlug<S extends KnitSpaceKey>(
      slug: string,
      options: KnitGetPostServerOptions<S>,
    ): Promise<KnitSpaceRootPost<S> | null> {
      const search = new URLSearchParams({ space: options.space });
      return requestPost<S>(
        `/v1/posts/${encodeURIComponent(slug)}?${search.toString()}`,
        options,
        options.space,
      );
    },
  };
}
