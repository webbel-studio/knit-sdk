import {
  type KnitHandlerConfig as CoreKnitHandlerConfig,
  type KnitServerClientConfig as CoreKnitServerClientConfig,
  createKnitHandler as createCoreKnitHandler,
  createKnitServerClient as createCoreKnitServerClient,
} from "@webbel/knit-core/server";

export { KnitRequestError } from "@webbel/knit-core";
export {
  KNIT_SESSION_COOKIE_NAME,
  knitCacheTags,
  type KnitCacheTagsOptions,
  type KnitRevalidateTag,
  type KnitServerCacheOptions,
  type KnitGetPostServerOptions,
  type KnitListCollectionsServerOptions,
  type KnitListPostsServerOptions,
  type KnitRouteContext,
  type KnitServerRequestOptions,
} from "@webbel/knit-core/server";
export { extractMarkdownExcerpt, generateKnitPostMetadata } from "@webbel/knit-ui-shared";

/** Next.js exposes browser-visible env vars with this prefix, so we accept them as fallbacks. */
const NEXT_ENV_FALLBACKS = {
  apiUrl: ["NEXT_PUBLIC_KNIT_API_URL"],
  publishableKey: ["NEXT_PUBLIC_KNIT_PUBLISHABLE_KEY"],
} as const;

export type KnitHandlerConfig = Omit<CoreKnitHandlerConfig, "envFallbacks">;
export type KnitServerClientConfig = Omit<CoreKnitServerClientConfig, "envFallbacks">;

/**
 * BFF proxy for a Next.js App Router Route Handler. Reads KNIT_* env vars, then
 * NEXT_PUBLIC_KNIT_API_URL / NEXT_PUBLIC_KNIT_PUBLISHABLE_KEY.
 */
export function createKnitHandler(config: KnitHandlerConfig = {}) {
  return createCoreKnitHandler({ ...config, envFallbacks: NEXT_ENV_FALLBACKS });
}

/**
 * Client for Next.js Server Components (SSR). Reads KNIT_* env vars, then
 * NEXT_PUBLIC_KNIT_API_URL / NEXT_PUBLIC_KNIT_PUBLISHABLE_KEY.
 */
export function createKnitServerClient(config: KnitServerClientConfig = {}) {
  return createCoreKnitServerClient({ ...config, envFallbacks: NEXT_ENV_FALLBACKS });
}
