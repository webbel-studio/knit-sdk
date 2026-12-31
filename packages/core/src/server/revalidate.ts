/**
 * Cache revalidation for Next.js sites: the cache tags, and the receiver of Knit's signed
 * notification (POST <bff>/revalidate). Nothing here imports Next.js.
 *
 * Wire format of the notification:
 * - X-Knit-Revalidate-Timestamp: Unix time in seconds (accepted within 5 minutes)
 * - X-Knit-Revalidate-Signature: "v1=" + lowercase hex HMAC-SHA256 of
 *   "knit-revalidate.v1.<timestamp>.<raw body>", keyed with the hex string of SHA-256(Secret Key)
 * - body: {"spaces":["blog"]}; ["*"] is the whole site and [] is a test that purges nothing
 * - success: 2xx with the X-Knit-Revalidate: 1 response header
 */
import type { KnitSpaceKey } from "../types";

/** `revalidateTag` from `next/cache` (Next.js 15 and 16 both fit this shape) */
export type KnitRevalidateTag = (tag: string, profile: { expire: number }) => unknown;

export interface KnitCacheTagsOptions {
  /** Key of the space the data belongs to. Omit for site-wide data */
  space?: KnitSpaceKey;
}

const SITE_TAG = "knit";
const ALL_SPACES = "*";
const SPACE_KEY_PATTERN = /^[a-z0-9][a-z0-9_-]{0,31}$/;
const MAX_BODY_BYTES = 8 * 1024;
const TIMESTAMP_TOLERANCE_SECONDS = 5 * 60;

function spaceTag(space: string): string {
  return `${SITE_TAG}:space:${space}`;
}

/**
 * Cache tags for data read from Knit, for sites that call the API with their own `fetch` or cache.
 * `createKnitServerClient({ cache })` sets them for you.
 */
export function knitCacheTags(options: KnitCacheTagsOptions = {}): string[] {
  return options.space ? [SITE_TAG, spaceTag(options.space)] : [SITE_TAG];
}

/**
 * Tags to purge for a list of changed spaces (`["*"]` is the whole site, `[]` is nothing).
 * Returns null if the list is malformed, so that no part of it is acted on.
 */
function tagsToPurge(spaces: unknown): string[] | null {
  if (!Array.isArray(spaces)) return null;
  const unique = [...new Set<unknown>(spaces)];
  if (unique.length === 1 && unique[0] === ALL_SPACES) return [SITE_TAG];
  const tags: string[] = [];
  for (const space of unique) {
    if (typeof space !== "string" || !SPACE_KEY_PATTERN.test(space)) return null;
    tags.push(spaceTag(space));
  }
  return tags;
}

async function purge(revalidateTag: KnitRevalidateTag, tags: string[]): Promise<void> {
  for (const tag of tags) {
    // `expire: 0` so that content that is no longer public is never served again as stale
    await revalidateTag(tag, { expire: 0 });
  }
}

/**
 * Purges the spaces named in the `X-Knit-Changed-Spaces` header of a write made through the BFF.
 * Never throws: the write has already succeeded.
 */
export async function purgeChangedSpaces(
  revalidateTag: KnitRevalidateTag,
  header: string,
): Promise<void> {
  const tags = tagsToPurge(header.split(",").map((key) => key.trim()));
  if (!tags) return;
  try {
    await purge(revalidateTag, tags);
  } catch (err) {
    console.error("[knit] revalidateTag failed after a write", err);
  }
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** The signing key Knit holds: the hex string of SHA-256(secretKey) */
export async function hashKnitSecretKey(secretKey: string): Promise<string> {
  return toHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secretKey)));
}

/** The signature Knit sends. The HMAC key is the hex string itself, not the decoded bytes */
export async function signKnitRevalidation(
  secretKeyHash: string,
  timestamp: string,
  body: Uint8Array,
): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secretKeyHash),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const prefix = encoder.encode(`knit-revalidate.v1.${timestamp}.`);
  const payload = new Uint8Array(prefix.length + body.length);
  payload.set(prefix);
  payload.set(body, prefix.length);
  return `v1=${toHex(await crypto.subtle.sign("HMAC", key, payload))}`;
}

/** Compares in time that depends only on the length of `expected` (which is not secret) */
function constantTimeEqual(expected: string, actual: string): boolean {
  let diff = expected.length ^ actual.length;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ actual.charCodeAt(i);
  }
  return diff === 0;
}

/** Reads the body without buffering more than the limit. Returns null if it is larger */
async function readLimitedBody(request: Request): Promise<Uint8Array | null> {
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > MAX_BODY_BYTES) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const body = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.length;
  }
  return body;
}

function errorResponse(status: number, code: string, message: string): Response {
  return Response.json({ code, message }, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * Receiver of the signed notification. It is called by Knit's server, not by a browser, so the
 * signature replaces the same-origin (CSRF) check.
 */
export async function handleRevalidateRequest(
  request: Request,
  options: { revalidateTag?: KnitRevalidateTag; secretKey?: string },
): Promise<Response> {
  const { revalidateTag, secretKey } = options;
  if (!revalidateTag) {
    return errorResponse(
      404,
      "NOT_FOUND",
      "Endpoint not found. Pass revalidateTag to enable it (Next.js only).",
    );
  }
  if (!secretKey) {
    return errorResponse(
      500,
      "MISCONFIGURED_HANDLER",
      'Revalidation requires "secretKey" (or KNIT_SECRET_KEY env var).',
    );
  }

  const body = await readLimitedBody(request);
  if (!body) {
    return errorResponse(413, "PAYLOAD_TOO_LARGE", "The request body is too large.");
  }

  const timestamp = request.headers.get("X-Knit-Revalidate-Timestamp") ?? "";
  const signature = request.headers.get("X-Knit-Revalidate-Signature") ?? "";
  const age = Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp));
  if (
    !/^\d{1,12}$/.test(timestamp) ||
    age > TIMESTAMP_TOLERANCE_SECONDS ||
    !constantTimeEqual(
      await signKnitRevalidation(await hashKnitSecretKey(secretKey), timestamp, body),
      signature,
    )
  ) {
    return errorResponse(401, "INVALID_SIGNATURE", "Missing, expired or invalid signature.");
  }

  let tags: string[] | null = null;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(body)) as { spaces?: unknown } | null;
    tags = tagsToPurge(parsed?.spaces);
  } catch {
    tags = null;
  }
  if (!tags) {
    return errorResponse(400, "VALIDATION_ERROR", 'Expected a body like {"spaces":["blog"]}.');
  }

  try {
    await purge(revalidateTag, tags);
  } catch (err) {
    console.error("[knit] revalidateTag failed", err);
    return errorResponse(500, "REVALIDATE_FAILED", "revalidateTag threw an error.");
  }
  return new Response(null, {
    status: 204,
    headers: { "Cache-Control": "no-store", "X-Knit-Revalidate": "1" },
  });
}
