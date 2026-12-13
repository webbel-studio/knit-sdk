import {
  type KnitActivePost,
  type KnitApiError,
  type KnitCollectionsResponse,
  type KnitPaginatedResponse,
  KnitRequestError,
  type KnitSiteBootstrapResponse,
  type KnitSpaceKey,
  type KnitSpaceRootPost,
} from "@webbel/knit-core";
import { KNIT_SESSION_COOKIE_NAME } from "./handler";

const DEFAULT_SSR_TIMEOUT_MS = 5000;

export interface KnitServerClientConfig {
  /** Knit API URL (falls back to the KNIT_API_URL / NEXT_PUBLIC_KNIT_API_URL env vars) */
  apiUrl?: string;
  /** Knit Publishable Key (falls back to KNIT_PUBLISHABLE_KEY / NEXT_PUBLIC_KNIT_PUBLISHABLE_KEY) */
  publishableKey?: string;
  /** Knit Secret Key (optional, only for strict-mode sites. Falls back to KNIT_SECRET_KEY) */
  secretKey?: string;
  /** Origin of the host site (falls back to KNIT_SITE_ORIGIN, then http://localhost:3000) */
  siteOrigin?: string;
  cookieName?: string;
  /** SSR request timeout in ms (default: 5000. 0 or less disables it) */
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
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
 * Builds a plain-text excerpt for the OGP description from Markdown text
 */
export function extractMarkdownExcerpt(markdown: string, maxLength = 140): string {
  const plain = markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[*_~>-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (plain.length <= maxLength) return plain;
  return `${plain.slice(0, maxLength - 1)}…`;
}

/**
 * SEO / OGP metadata helper for Next.js generateMetadata()
 */
export function generateKnitPostMetadata(
  post: KnitActivePost | null,
  options?: { siteName?: string; fallbackTitle?: string },
) {
  if (!post) {
    return {
      title: options?.fallbackTitle ?? "Post not found",
    };
  }

  // Headline-only (locked) posts and posts in non-public spaces get no description, title or image from the body
  // (so members/participants body text is not left in HTML, OGP or caches).
  // Only the admin-written excerpt is used, and the post is kept out of search engines
  const restricted = post.locked === true || (post.readableBy ?? "public") !== "public";
  // A title can be used only for public posts and headline-only (locked) posts, whose title may be shown.
  // Posts in non-public spaces whose body was readable (including subjects of `participants` spaces) do not use the title either
  const title =
    post.locked === true
      ? post.title?.trim() || options?.fallbackTitle || "Members only"
      : restricted
        ? options?.fallbackTitle ||
          (post.readableBy === "members" ? "Members only" : "Private post")
        : post.title?.trim() || extractMarkdownExcerpt(post.body, 48) || post.slug || post.id;
  const fullTitle = options?.siteName ? `${title} | ${options.siteName}` : title;
  const description = restricted
    ? post.locked === true && post.excerpt
      ? extractMarkdownExcerpt(post.excerpt, 150)
      : undefined
    : extractMarkdownExcerpt(post.body, 150);
  const firstImage = restricted ? undefined : post.attachments[0]?.url;

  return {
    title: fullTitle,
    robots: restricted ? { index: false, follow: false } : undefined,
    description,
    openGraph: {
      title: fullTitle,
      description,
      type: "article" as const,
      // Headline-only (locked) posts may show the date, but the time of unreadable private posts (e.g. `participants` spaces) is not shown
      ...(restricted && post.locked !== true
        ? {}
        : { publishedTime: post.publishedAt ?? post.createdAt, modifiedTime: post.updatedAt }),
      ...(firstImage ? { images: [{ url: firstImage }] } : {}),
    },
    twitter: {
      card: firstImage ? ("summary_large_image" as const) : ("summary" as const),
      title: fullTitle,
      description,
      ...(firstImage ? { images: [firstImage] } : {}),
    },
  };
}

function readServerEnv(name: string): string | undefined {
  if (typeof process === "undefined" || !process.env) return undefined;
  const value = process.env[name];
  return value && value.length > 0 ? value : undefined;
}

/**
 * Client for Next.js Server Components (SSR)
 * Uses dynamic SSR (cache: "no-store") to fetch public posts, owner drafts and session state immediately
 */
export function createKnitServerClient(config: KnitServerClientConfig = {}) {
  const rawApiUrl =
    config.apiUrl ?? readServerEnv("KNIT_API_URL") ?? readServerEnv("NEXT_PUBLIC_KNIT_API_URL");
  if (!rawApiUrl) {
    throw new Error(
      'Knit server client requires "apiUrl" (or KNIT_API_URL / NEXT_PUBLIC_KNIT_API_URL env var).',
    );
  }

  const rawPublishableKey =
    config.publishableKey ??
    readServerEnv("KNIT_PUBLISHABLE_KEY") ??
    readServerEnv("NEXT_PUBLIC_KNIT_PUBLISHABLE_KEY");
  if (!rawPublishableKey) {
    throw new Error(
      'Knit server client requires "publishableKey" (or KNIT_PUBLISHABLE_KEY / NEXT_PUBLIC_KNIT_PUBLISHABLE_KEY env var).',
    );
  }
  const publishableKey: string = rawPublishableKey;

  const secretKey = config.secretKey ?? readServerEnv("KNIT_SECRET_KEY");
  const siteOrigin =
    config.siteOrigin ?? readServerEnv("KNIT_SITE_ORIGIN") ?? "http://localhost:3000";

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
        cache: "no-store",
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

  async function request<T>(path: string, options: KnitServerRequestOptions = {}): Promise<T> {
    const res = await requestRaw(path, options);
    if (!res.ok) {
      throw await toRequestError(res);
    }
    return (await res.json()) as T;
  }

  return {
    cookieName: config.cookieName ?? KNIT_SESSION_COOKIE_NAME,
    getBootstrap(options?: KnitServerRequestOptions): Promise<KnitSiteBootstrapResponse> {
      return request<KnitSiteBootstrapResponse>("/v1/site", options);
    },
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
      );
    },
    listCollections(options: KnitListCollectionsServerOptions): Promise<KnitCollectionsResponse> {
      const search = new URLSearchParams({ space: options.space });
      if (options.status) search.set("status", options.status);
      return request<KnitCollectionsResponse>(`/v1/collections?${search.toString()}`, options);
    },
    async getPostBySlug<S extends KnitSpaceKey>(
      slug: string,
      options: KnitGetPostServerOptions<S>,
    ): Promise<KnitSpaceRootPost<S> | null> {
      const search = new URLSearchParams({ space: options.space });
      const res = await requestRaw(
        `/v1/posts/${encodeURIComponent(slug)}?${search.toString()}`,
        options,
      );
      if (res.status === 404) return null;
      if (!res.ok) {
        throw await toRequestError(res);
      }
      const data = (await res.json()) as { post: KnitSpaceRootPost<S> };
      return data.post;
    },
  };
}
