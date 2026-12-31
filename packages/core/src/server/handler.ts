import { type KnitEnvFallbacks, readEnvChain } from "./env";
import { type KnitRevalidateTag, handleRevalidateRequest, purgeChangedSpaces } from "./revalidate";

export const KNIT_SESSION_COOKIE_NAME = "knit_session";
/** Read-consistency bookmark header (same as KNIT_DB_BOOKMARK_HEADER in @webbel/knit-core). The BFF relays it both ways */
const KNIT_DB_BOOKMARK_HEADER = "X-Knit-Db-Bookmark";

export interface KnitHandlerConfig {
  /** Knit API URL (falls back to the KNIT_API_URL env var) */
  apiUrl?: string;
  /** Knit Publishable Key (falls back to the KNIT_PUBLISHABLE_KEY env var) */
  publishableKey?: string;
  /** Knit Secret Key (optional, only for strict-mode sites. Falls back to KNIT_SECRET_KEY) */
  secretKey?: string;
  /** Production site origin (falls back to KNIT_SITE_ORIGIN, then the request URL's origin. Recommended in production behind a reverse proxy) */
  siteOrigin?: string;
  cookieName?: string;
  /**
   * Next.js only: pass `revalidateTag` from `next/cache`. Enables POST <bff>/revalidate (signed
   * notifications from Knit; needs the Secret Key) and purges the cache after writes made through
   * this handler.
   */
  revalidateTag?: KnitRevalidateTag;
  fetchImpl?: typeof fetch;
  /** Additional env var names to check after KNIT_*. Meant for framework wrappers. */
  envFallbacks?: KnitEnvFallbacks;
}

export interface KnitRouteContext {
  params: Promise<{ knit?: string[] }>;
}

interface ResolvedHandlerConfig {
  apiBaseUrl: URL;
  apiUrl: string;
  apiBasePath: string;
  publishableKey: string;
  secretKey?: string;
  configuredSiteOrigin?: string;
}

function normalizeOrigin(raw: string): string | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function parseCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const eqIndex = part.indexOf("=");
    if (eqIndex === -1) continue;
    const key = part.slice(0, eqIndex).trim();
    if (key === name) {
      const rawValue = part.slice(eqIndex + 1).trim();
      try {
        return decodeURIComponent(rawValue);
      } catch {
        return null;
      }
    }
  }
  return null;
}

function buildSessionCookie(params: {
  name: string;
  value: string;
  maxAge: number;
  secure: boolean;
}): string {
  const directives = [
    `${params.name}=${encodeURIComponent(params.value)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${Math.max(0, Math.floor(params.maxAge))}`,
  ];
  if (params.secure) {
    directives.push("Secure");
  }
  return directives.join("; ");
}

function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e");
}

function isUnsafePathSegment(segment: string): boolean {
  if (!segment || segment === "." || segment === "..") return true;
  // Reject segments containing encoded slashes or URL control characters
  return /[/\\?#%]/.test(segment);
}

function isMutatingMethod(method: string): boolean {
  const upper = method.toUpperCase();
  return upper !== "GET" && upper !== "HEAD" && upper !== "OPTIONS";
}

function isJsonContentType(contentType: string | null): boolean {
  if (!contentType) return false;
  const mime = contentType.split(";")[0]?.trim().toLowerCase();
  return mime === "application/json";
}

function validateSameOriginCsrf(request: Request, expectedOrigin: string): Response | null {
  const secFetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (secFetchSite === "cross-site") {
    return Response.json(
      { code: "ORIGIN_NOT_ALLOWED", message: "Cross-site requests are not allowed." },
      { status: 403 },
    );
  }

  const rawOrigin = request.headers.get("origin");
  if (rawOrigin !== null) {
    const normalizedIncoming = normalizeOrigin(rawOrigin);
    const normalizedExpected = normalizeOrigin(expectedOrigin);
    if (!normalizedIncoming || !normalizedExpected || normalizedIncoming !== normalizedExpected) {
      return Response.json(
        { code: "ORIGIN_NOT_ALLOWED", message: "Origin header does not match this site." },
        { status: 403 },
      );
    }
    return null;
  }

  // If the Origin header is missing, reject unless Sec-Fetch-Site is same-origin
  if (secFetchSite !== "same-origin") {
    return Response.json(
      { code: "ORIGIN_NOT_ALLOWED", message: "Origin header is required for mutating requests." },
      { status: 403 },
    );
  }

  return null;
}

function renderPopupCallbackHtml(payload: {
  code: string | null;
  state: string | null;
  error: string | null;
}): string {
  const serialized = safeJsonForScript({
    type: "knit:auth:callback",
    code: payload.code,
    state: payload.state,
    error: payload.error,
  });

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Sign-in complete | Knit</title>
</head>
<body style="font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:16px;color:#374151;text-align:center;">
  <p id="knit-auth-status">Completing sign-in…</p>
  <script>
    (function () {
      var payload = ${serialized};
      var statusEl = document.getElementById("knit-auth-status");
      if (window.opener && !window.opener.closed) {
        window.opener.postMessage(payload, window.location.origin);
        window.close();
      } else if (statusEl) {
        statusEl.textContent = "Connection to the original window was lost. Please close this window and try again.";
      }
    })();
  </script>
</body>
</html>`;
}

/**
 * BFF proxy for a Next.js App Router Route Handler (app/api/knit/[...knit]/route.ts)
 * - Adds X-Knit-Publishable-Key / X-Knit-Origin (and optionally X-Knit-Secret-Key) on the server
 * - Validates Origin / Sec-Fetch-Site / Content-Type on state-changing requests to prevent CSRF / Login CSRF
 * - Issues, validates and clears the first-party HttpOnly cookie (knit_session)
 * - Resolves env vars lazily on the first request, so it also works in `next build` without runtime env vars
 */
export function createKnitHandler(config: KnitHandlerConfig = {}) {
  const cookieName = config.cookieName ?? KNIT_SESSION_COOKIE_NAME;
  const fetchImpl = config.fetchImpl ?? ((...args) => fetch(...args));

  let cachedConfig: ResolvedHandlerConfig | null = null;

  function resolveConfig(): ResolvedHandlerConfig {
    if (cachedConfig) return cachedConfig;

    const apiUrlEnvNames = ["KNIT_API_URL", ...(config.envFallbacks?.apiUrl ?? [])];
    const publishableKeyEnvNames = [
      "KNIT_PUBLISHABLE_KEY",
      ...(config.envFallbacks?.publishableKey ?? []),
    ];
    const rawApiUrl = config.apiUrl ?? readEnvChain(apiUrlEnvNames);
    if (!rawApiUrl) {
      throw new Error(`Knit handler requires "apiUrl" (or ${apiUrlEnvNames.join(" / ")} env var).`);
    }

    const rawPublishableKey = config.publishableKey ?? readEnvChain(publishableKeyEnvNames);
    if (!rawPublishableKey) {
      throw new Error(
        `Knit handler requires "publishableKey" (or ${publishableKeyEnvNames.join(" / ")} env var).`,
      );
    }

    const secretKey = config.secretKey ?? readEnvChain(["KNIT_SECRET_KEY"]);
    const configuredSiteOrigin = config.siteOrigin ?? readEnvChain(["KNIT_SITE_ORIGIN"]);
    const apiBaseUrl = new URL(rawApiUrl);
    const apiUrl = rawApiUrl.replace(/\/+$/, "");
    const apiBasePath = apiBaseUrl.pathname.replace(/\/+$/, "");

    cachedConfig = {
      apiBaseUrl,
      apiUrl,
      apiBasePath,
      publishableKey: rawPublishableKey,
      secretKey,
      configuredSiteOrigin,
    };
    return cachedConfig;
  }

  function extractForwardClientIp(request: Request): string | null {
    const cfIp = request.headers.get("cf-connecting-ip")?.trim();
    if (cfIp) return cfIp;
    const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
    if (forwarded) return forwarded;
    const realIp = request.headers.get("x-real-ip")?.trim();
    if (realIp) return realIp;
    return null;
  }

  function buildSiteHeaders(
    resolved: ResolvedHandlerConfig,
    origin: string,
    extra?: Record<string, string>,
    clientIp?: string | null,
  ): Headers {
    const headers = new Headers({
      "X-Knit-Publishable-Key": resolved.publishableKey,
      "X-Knit-Origin": origin,
      ...extra,
    });
    if (resolved.secretKey) {
      headers.set("X-Knit-Secret-Key", resolved.secretKey);
      if (clientIp) {
        headers.set("X-Knit-Client-Ip", clientIp);
      }
    }
    return headers;
  }

  async function handle(request: Request, context: KnitRouteContext): Promise<Response> {
    const resolvedParams = await Promise.resolve(context.params);
    const segments = resolvedParams.knit ?? [];

    if (segments.length === 0 || segments.some(isUnsafePathSegment)) {
      return Response.json(
        { code: "INVALID_PATH", message: "Invalid Knit proxy path." },
        { status: 400 },
      );
    }

    const joinedPath = segments.join("/");
    const reqUrl = new URL(request.url);

    // 1. Popup auth callback (GET /api/knit/auth/callback)
    if (joinedPath === "auth/callback" && request.method === "GET") {
      const html = renderPopupCallbackHtml({
        code: reqUrl.searchParams.get("code"),
        state: reqUrl.searchParams.get("state"),
        error: reqUrl.searchParams.get("error"),
      });
      return new Response(html, {
        status: 200,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          "Referrer-Policy": "no-referrer",
          "X-Frame-Options": "DENY",
          "Content-Security-Policy": "frame-ancestors 'none'",
        },
      });
    }

    // 2. Revalidation notice from Knit (POST /api/knit/revalidate). Handled before the CSRF check:
    //    it is a server-to-server request without an Origin, authenticated by its signature
    if (joinedPath === "revalidate" && request.method === "POST") {
      return handleRevalidateRequest(request, {
        revalidateTag: config.revalidateTag,
        secretKey: config.secretKey ?? readEnvChain(["KNIT_SECRET_KEY"]),
      });
    }

    let resolved: ResolvedHandlerConfig;
    try {
      resolved = resolveConfig();
    } catch (err) {
      return Response.json(
        {
          code: "MISCONFIGURED_HANDLER",
          message: err instanceof Error ? err.message : "Knit handler is not configured.",
        },
        { status: 500 },
      );
    }

    const requestOrigin = resolved.configuredSiteOrigin ?? reqUrl.origin;
    const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
    const isSecure =
      reqUrl.protocol === "https:" ||
      requestOrigin.startsWith("https://") ||
      forwardedProto === "https";

    // State-changing requests get strict Origin / Sec-Fetch-Site validation on the BFF (prevents CSRF / Login CSRF)
    if (isMutatingMethod(request.method)) {
      const csrfError = validateSameOriginCsrf(request, requestOrigin);
      if (csrfError) {
        return csrfError;
      }
    }

    // 3. PKCE code exchange, then issue the HttpOnly cookie (POST /api/knit/auth/exchange)
    if (joinedPath === "auth/exchange" && request.method === "POST") {
      if (!isJsonContentType(request.headers.get("Content-Type"))) {
        return Response.json(
          {
            code: "UNSUPPORTED_MEDIA_TYPE",
            message: "Content-Type must be application/json.",
          },
          { status: 415 },
        );
      }

      const bodyText = await request.text();
      let upstreamRes: Response;
      try {
        upstreamRes = await fetchImpl(`${resolved.apiUrl}/v1/auth/exchange`, {
          method: "POST",
          headers: buildSiteHeaders(
            resolved,
            requestOrigin,
            {
              "Content-Type": "application/json",
              "User-Agent": request.headers.get("User-Agent") ?? "knit-bff",
            },
            extractForwardClientIp(request),
          ),
          body: bodyText,
        });
      } catch {
        return Response.json(
          { code: "UPSTREAM_UNAVAILABLE", message: "Failed to reach Knit API." },
          { status: 502 },
        );
      }

      const upstreamJson = (await upstreamRes.json().catch(() => null)) as {
        token?: string;
        expiresAt?: string;
        user?: unknown;
        role?: string;
        code?: string;
        message?: string;
      } | null;

      if (!upstreamRes.ok || !upstreamJson?.token) {
        const errorHeaders = new Headers({ "Cache-Control": "no-store" });
        const retryAfter = upstreamRes.headers.get("Retry-After");
        if (retryAfter) {
          errorHeaders.set("Retry-After", retryAfter);
        }
        return Response.json(
          upstreamJson ?? { code: "EXCHANGE_FAILED", message: "Token exchange failed." },
          { status: upstreamRes.status || 400, headers: errorHeaders },
        );
      }

      const expiresMs = upstreamJson.expiresAt
        ? new Date(upstreamJson.expiresAt).getTime() - Date.now()
        : 30 * 24 * 60 * 60 * 1000;
      const maxAge = Math.max(60, Math.floor(expiresMs / 1000));

      const headers = new Headers({
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      headers.append(
        "Set-Cookie",
        buildSessionCookie({
          name: cookieName,
          value: upstreamJson.token,
          maxAge,
          secure: isSecure,
        }),
      );

      // Return the bookmark so the next request reads the session that was just created
      const exchangeBookmark = upstreamRes.headers.get(KNIT_DB_BOOKMARK_HEADER);
      if (exchangeBookmark) {
        headers.set(KNIT_DB_BOOKMARK_HEADER, exchangeBookmark);
      }

      // The session token itself is never exposed to client JS, only user & role are returned
      return new Response(
        JSON.stringify({
          user: upstreamJson.user,
          role: upstreamJson.role,
        }),
        { status: 200, headers },
      );
    }

    // 4. Logout: delete the Knit API session and clear the cookie (POST /api/knit/auth/logout)
    if (joinedPath === "auth/logout" && request.method === "POST") {
      const sessionToken = parseCookieValue(request.headers.get("cookie"), cookieName);

      if (sessionToken) {
        await fetchImpl(`${resolved.apiUrl}/v1/auth/logout`, {
          method: "POST",
          headers: buildSiteHeaders(resolved, requestOrigin, {
            Authorization: `Bearer ${sessionToken}`,
          }),
        }).catch(() => {
          // Always clear the local cookie, even on network failure
        });
      }

      const headers = new Headers({
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      headers.append(
        "Set-Cookie",
        buildSessionCookie({
          name: cookieName,
          value: "",
          maxAge: 0,
          secure: isSecure,
        }),
      );

      return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
    }

    // 5. Transparent proxy for other /v1/* routes
    //    - only v1 is allowed
    //    - v1/auth/* must go through the BFF-only routes so raw session tokens are not exposed, so it is rejected here
    if (segments[0] !== "v1" || segments[1] === "auth") {
      return Response.json({ code: "NOT_FOUND", message: "Endpoint not found." }, { status: 404 });
    }

    const encodedPath = segments.map(encodeURIComponent).join("/");
    const upstreamUrl = new URL(`${resolved.apiUrl}/${encodedPath}${reqUrl.search}`);
    const requiredPrefix = `${resolved.apiBasePath}/v1/`;
    if (
      upstreamUrl.origin !== resolved.apiBaseUrl.origin ||
      !upstreamUrl.pathname.startsWith(requiredPrefix)
    ) {
      return Response.json(
        { code: "INVALID_PATH", message: "Invalid Knit proxy path." },
        { status: 400 },
      );
    }

    const upstreamHeaders = buildSiteHeaders(
      resolved,
      requestOrigin,
      undefined,
      extractForwardClientIp(request),
    );

    const contentType = request.headers.get("Content-Type");
    if (contentType) {
      upstreamHeaders.set("Content-Type", contentType);
    }

    // Relay the bookmark the browser received from an earlier response
    const bookmark = request.headers.get(KNIT_DB_BOOKMARK_HEADER);
    if (bookmark && bookmark.length <= 1024) {
      upstreamHeaders.set(KNIT_DB_BOOKMARK_HEADER, bookmark);
    }
    const sessionToken = parseCookieValue(request.headers.get("cookie"), cookieName);
    if (sessionToken) {
      upstreamHeaders.set("Authorization", `Bearer ${sessionToken}`);
    }

    const hasBody = !["GET", "HEAD"].includes(request.method.toUpperCase());
    let upstreamRes: Response;
    try {
      upstreamRes = await fetchImpl(upstreamUrl.toString(), {
        method: request.method,
        headers: upstreamHeaders,
        body: hasBody ? await request.arrayBuffer() : undefined,
      });
    } catch {
      return Response.json(
        { code: "UPSTREAM_UNAVAILABLE", message: "Failed to reach Knit API." },
        { status: 502 },
      );
    }

    const responseHeaders = new Headers();
    const resContentType = upstreamRes.headers.get("Content-Type");
    if (resContentType) {
      responseHeaders.set("Content-Type", resContentType);
    }
    const retryAfter = upstreamRes.headers.get("Retry-After");
    if (retryAfter) {
      responseHeaders.set("Retry-After", retryAfter);
    }
    responseHeaders.set("Cache-Control", "no-store");
    const upstreamBookmark = upstreamRes.headers.get(KNIT_DB_BOOKMARK_HEADER);
    if (upstreamBookmark) {
      responseHeaders.set(KNIT_DB_BOOKMARK_HEADER, upstreamBookmark);
    }

    // On an expired-session notice, clear the first-party cookie automatically and notify the client too
    if (upstreamRes.headers.get("X-Knit-Session-Expired") === "1") {
      responseHeaders.set("X-Knit-Session-Expired", "1");
      responseHeaders.append(
        "Set-Cookie",
        buildSessionCookie({
          name: cookieName,
          value: "",
          maxAge: 0,
          secure: isSecure,
        }),
      );
    }

    // Purge what this write changed. The header stays on the server (only listed headers are relayed)
    const changedSpaces = upstreamRes.headers.get("X-Knit-Changed-Spaces");
    if (config.revalidateTag && upstreamRes.ok && changedSpaces !== null) {
      await purgeChangedSpaces(config.revalidateTag, changedSpaces);
    }

    return new Response(upstreamRes.body, {
      status: upstreamRes.status,
      headers: responseHeaders,
    });
  }

  return {
    GET: handle,
    POST: handle,
    PUT: handle,
    PATCH: handle,
    DELETE: handle,
  };
}
