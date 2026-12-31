import {
  type KnitHandlerConfig as CoreKnitHandlerConfig,
  type KnitServerClientConfig as CoreKnitServerClientConfig,
  createKnitHandler as createCoreKnitHandler,
  createKnitServerClient as createCoreKnitServerClient,
} from "@webbel/knit-core/server";

export { KnitRequestError } from "@webbel/knit-core";
export {
  KNIT_SESSION_COOKIE_NAME,
  type KnitGetPostServerOptions,
  type KnitListCollectionsServerOptions,
  type KnitListPostsServerOptions,
  type KnitRouteContext,
  type KnitServerRequestOptions,
} from "@webbel/knit-core/server";
export { extractMarkdownExcerpt, generateKnitPostMetadata } from "@webbel/knit-ui-shared";

/**
 * Vite exposes `VITE_*` variables to client code, so these names are only a convenience for the
 * public values (API URL and publishable key). The secret key is never read from a `VITE_` name.
 */
const SOLID_ENV_FALLBACKS = {
  apiUrl: ["VITE_KNIT_API_URL"],
  publishableKey: ["VITE_KNIT_PUBLISHABLE_KEY"],
} as const;

/** `revalidateTag` and `cache` rely on the Next.js cache, so they are not offered here */
export type KnitHandlerConfig = Omit<CoreKnitHandlerConfig, "envFallbacks" | "revalidateTag">;
export type KnitServerClientConfig = Omit<CoreKnitServerClientConfig, "envFallbacks" | "cache">;

/** The part of a SolidStart `APIEvent` that `handle` reads (any object of this shape works) */
export interface KnitSolidRouteEvent {
  request: Request;
  /** `event.params` of a catch-all route such as `[...knit]` (a `/`-joined string, or segments) */
  params: Record<string, string | string[] | undefined>;
}

export type KnitSolidHandler = ReturnType<typeof createCoreKnitHandler> & {
  /**
   * One entry for every HTTP method of a SolidStart catch-all API route:
   * `export const GET = handler.handle; export const POST = handler.handle;` ...
   * It dispatches on `event.request.method`, reads the path from `event.params.knit`, and does not
   * use `this`, so it can be exported unbound.
   */
  handle: (event: KnitSolidRouteEvent) => Promise<Response>;
};

function toSegments(value: string | string[] | undefined): string[] {
  const parts = Array.isArray(value) ? value : (value ?? "").split("/");
  return parts.filter((part) => part !== "");
}

/**
 * BFF proxy for a SolidStart API route (or any runtime that uses fetch `Request`/`Response`).
 * Reads KNIT_* env vars, then VITE_KNIT_API_URL / VITE_KNIT_PUBLISHABLE_KEY.
 * The secret key is read from `KNIT_SECRET_KEY` only, never from a `VITE_` name.
 */
export function createKnitHandler(config: KnitHandlerConfig = {}): KnitSolidHandler {
  const core = createCoreKnitHandler({ ...config, envFallbacks: SOLID_ENV_FALLBACKS });
  const handle = (event: KnitSolidRouteEvent) =>
    core.GET(event.request, { params: Promise.resolve({ knit: toSegments(event.params.knit) }) });
  return { ...core, handle };
}

/**
 * Server-side client for SSR (route data loaders, `query`/`createAsync` on the server).
 * Reads KNIT_* env vars, then VITE_KNIT_API_URL / VITE_KNIT_PUBLISHABLE_KEY.
 */
export function createKnitServerClient(config: KnitServerClientConfig = {}) {
  return createCoreKnitServerClient({ ...config, envFallbacks: SOLID_ENV_FALLBACKS });
}
