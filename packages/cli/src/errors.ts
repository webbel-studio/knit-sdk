import { hintFor } from "./hints";

/** Exit codes */
export const EXIT = {
  ok: 0,
  failure: 1,
  usage: 2,
  auth: 3,
  confirm: 4,
  limit: 5,
} as const;

export type ExitCode = (typeof EXIT)[keyof typeof EXIT];

/** Codes that need a confirmation flag or a fresh read (exit code 4) */
const CONFIRM_CODES = new Set([
  "CLI_CONFIRM_REQUIRED",
  "REPLY_CHANGED",
  "SPACE_NOT_EMPTY",
  "SPACE_WIDEN_UNCONFIRMED",
  "POST_TYPE_MIGRATION_UNCONFIRMED",
  "POST_TYPE_POSTS_CHANGED",
  "SPACE_SETTINGS_CHANGED",
  "SITE_SETTINGS_CHANGED",
  "POST_TYPE_IMPORT_CONFLICT",
  "POST_TYPE_IN_USE",
]);

const LIMIT_CODES = new Set([
  "RATE_LIMIT_EXCEEDED",
  "SITE_REQUEST_LIMIT_EXCEEDED",
  "SITE_WRITE_LIMIT_EXCEEDED",
  "PLAN_LIMIT_SPACES",
  "PLAN_LIMIT_SITES",
]);

export interface CliErrorShape {
  code: string;
  message: string;
  hint?: string;
  next?: string[];
  details?: Record<string, unknown>;
  retryable?: boolean;
  retryAfterSeconds?: number;
}

export class CliError extends Error {
  readonly code: string;
  readonly exitCode: ExitCode;
  readonly details?: Record<string, unknown>;
  readonly next?: string[];
  readonly hint?: string;
  readonly retryAfterSeconds?: number;

  constructor(
    code: string,
    message: string,
    options: {
      exitCode?: ExitCode;
      details?: Record<string, unknown>;
      next?: string[];
      hint?: string;
      retryAfterSeconds?: number;
    } = {},
  ) {
    super(message);
    this.code = code;
    this.exitCode = options.exitCode ?? exitCodeFor(code, undefined);
    this.details = options.details;
    this.next = options.next;
    this.hint = options.hint;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }

  toJSON(): CliErrorShape {
    const entry = hintFor(this.code);
    const shape: CliErrorShape = { code: this.code, message: this.message };
    const hint = this.hint ?? entry?.hint;
    if (hint) shape.hint = hint;
    const next = this.next ?? entry?.next;
    if (next && next.length > 0) shape.next = next;
    if (this.details && Object.keys(this.details).length > 0) shape.details = this.details;
    // Without an explicit value: rate limits and network errors can be retried (after retryAfterSeconds);
    // usage, permission and confirmation errors cannot; other failures are left unsaid
    const retryable =
      entry?.retryable ??
      (this.exitCode === EXIT.limit || this.code === "CLI_NETWORK_ERROR"
        ? true
        : this.exitCode === EXIT.failure
          ? undefined
          : false);
    if (retryable !== undefined) shape.retryable = retryable;
    if (this.retryAfterSeconds !== undefined) shape.retryAfterSeconds = this.retryAfterSeconds;
    return shape;
  }
}

/** Exit code from an error code and, for API errors, the HTTP status */
export function exitCodeFor(code: string, status: number | undefined): ExitCode {
  if (CONFIRM_CODES.has(code)) return EXIT.confirm;
  if (LIMIT_CODES.has(code)) return EXIT.limit;
  if (
    code.startsWith("CLI_TOKEN") ||
    code.startsWith("CLI_DEVICE_") ||
    code === "CLI_NOT_LOGGED_IN" ||
    code === "UNAUTHORIZED"
  ) {
    return EXIT.auth;
  }
  if (code === "CLI_USAGE" || code === "CLI_UNKNOWN_COMMAND" || code === "CLI_INPUT_INVALID") {
    return EXIT.usage;
  }
  if (status === undefined) return EXIT.failure;
  if (status === 401 || status === 403) return EXIT.auth;
  // Other conflicts (a slug or key in use, already a member) are input problems, not confirmations
  if (status === 409) return EXIT.failure;
  if (status === 429) return EXIT.limit;
  if (status === 400 || status === 413 || status === 422) return EXIT.usage;
  return EXIT.failure;
}

export function usageError(message: string, details?: Record<string, unknown>): CliError {
  return new CliError("CLI_USAGE", message, { exitCode: EXIT.usage, details });
}
