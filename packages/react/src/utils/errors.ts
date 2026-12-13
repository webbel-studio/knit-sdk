import {
  KNIT_RATE_LIMIT_ERROR_CODE,
  KNIT_TRANSLATED_ERROR_CODES,
  KnitError,
  KnitRequestError,
  type KnitTranslatedErrorCode,
} from "@webbel/knit-core";
import type { KnitMessages } from "../messages";

export interface ResolveKnitErrorOptions {
  /** Generic per-operation text (used for untranslated codes, network errors, etc.) */
  fallback: string;
  /** Text for rate limits. Defaults to errors.rateLimited */
  rateLimited?: (seconds: number | null) => string;
}

function isTranslatedCode(code: string): code is KnitTranslatedErrorCode {
  return (KNIT_TRANSLATED_ERROR_CODES as readonly string[]).includes(code);
}

/**
 * Converts an error into text for the screen.
 * Never uses the API / SDK `message` (developer-facing). Picks the translation from messages by error code.
 * 1. Rate limit (RATE_LIMIT_EXCEEDED): text with seconds
 * 2. A code in messages.errorCodes: its text (the monthly limit codes are also HTTP 429, but have their own text)
 * 3. Any other HTTP 429: text with seconds
 * 4. Anything else: the per-operation fallback
 */
export function resolveKnitErrorMessage(
  err: unknown,
  messages: Pick<KnitMessages, "errors" | "errorCodes">,
  options: ResolveKnitErrorOptions,
): string {
  if (err instanceof KnitError) {
    const isRateLimited =
      err.code === KNIT_RATE_LIMIT_ERROR_CODE ||
      (err instanceof KnitRequestError && err.status === 429 && !isTranslatedCode(err.code));
    if (isRateLimited) {
      const seconds = err instanceof KnitRequestError ? (err.retryAfterSeconds ?? null) : null;
      return (options.rateLimited ?? messages.errors.rateLimited)(seconds);
    }
    if (isTranslatedCode(err.code)) {
      return messages.errorCodes[err.code];
    }
  }
  return options.fallback;
}
