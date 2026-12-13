import { KNIT_DB_BOOKMARK_HEADER, KnitClient, KnitRequestError } from "@webbel/knit-core";
import {
  type StoredApi,
  loadApiState,
  mergeBookmarks,
  resolveApiUrl,
  updateApiState,
} from "./config";
import { CliError, EXIT, exitCodeFor } from "./errors";
import type { CliIO } from "./io";

const CLIENT_NAME = "knit-cli";

/** Turns an API error body into a CliError */
export function apiError(status: number, body: unknown, retryAfterSeconds?: number): CliError {
  const payload = (body && typeof body === "object" ? body : {}) as {
    code?: unknown;
    message?: unknown;
    details?: unknown;
  };
  const code = typeof payload.code === "string" ? payload.code : "REQUEST_FAILED";
  const message =
    typeof payload.message === "string" ? payload.message : `Request failed with status ${status}`;
  const details =
    payload.details && typeof payload.details === "object"
      ? { ...(payload.details as Record<string, unknown>) }
      : undefined;
  return new CliError(code, message, {
    exitCode: exitCodeFor(code, status),
    details,
    retryAfterSeconds,
  });
}

function retryAfterOf(res: Response): number | undefined {
  const raw = res.headers.get("Retry-After");
  const parsed = raw ? Number.parseInt(raw, 10) : Number.NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

/**
 * Connection to one API URL. Holds the token (sent only to this URL) and the DB bookmark,
 * which is saved after the command so the next process reads its own writes
 */
/** One request may take at most this long (a hung connection must not hang an agent) */
const REQUEST_TIMEOUT_MS = 60_000;

export class Api {
  readonly apiUrl: string;
  private token: string | null;
  private bookmark: string | undefined;
  private readonly io: CliIO;
  private readonly clients: KnitClient[] = [];
  /** Where the token came from (for whoami and errors) */
  readonly tokenSource: "env" | "file" | null;

  private constructor(io: CliIO, apiUrl: string, state: StoredApi) {
    this.io = io;
    this.apiUrl = apiUrl;
    const envToken = io.env.KNIT_TOKEN?.trim();
    this.token = envToken || state.login?.token || null;
    this.tokenSource = envToken ? "env" : state.login?.token ? "file" : null;
    this.bookmark = state.dbBookmark;
  }

  static async open(io: CliIO): Promise<Api> {
    const apiUrl = resolveApiUrl(io.env);
    return new Api(io, apiUrl, await loadApiState(io, apiUrl));
  }

  get hasToken(): boolean {
    return this.token !== null;
  }

  setToken(token: string | null): void {
    this.token = token;
  }

  requireToken(): void {
    if (!this.token) {
      throw new CliError("CLI_NOT_LOGGED_IN", `Not logged in to ${this.apiUrl}.`, {
        exitCode: EXIT.auth,
      });
    }
  }

  /** fetch that never follows redirects (a redirect could carry the token elsewhere) */
  private async send(url: string, init: RequestInit): Promise<Response> {
    let res: Response;
    try {
      res = await this.io.fetch(url, {
        ...init,
        redirect: "manual",
        signal: init.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      if ((error as Error)?.name === "TimeoutError") {
        throw new CliError(
          "CLI_NETWORK_ERROR",
          `${this.apiUrl} did not answer within ${REQUEST_TIMEOUT_MS / 1000} seconds.`,
        );
      }
      throw new CliError("CLI_NETWORK_ERROR", `Could not reach ${this.apiUrl}: ${String(error)}`);
    }
    if ((res.status >= 300 && res.status < 400) || res.type === "opaqueredirect") {
      throw new CliError(
        "CLI_REDIRECT_REFUSED",
        `The API answered with a redirect (${res.status}).`,
      );
    }
    return res;
  }

  private rememberBookmark(value: string | null | undefined): void {
    const merged = mergeBookmarks(this.bookmark, value);
    if (merged) this.bookmark = merged;
  }

  /** Call `/manage`. `auth: false` for the login endpoints */
  async manage<T>(
    method: string,
    pathname: string,
    body?: unknown,
    options: { auth?: boolean; query?: Record<string, string | undefined> } = {},
  ): Promise<T> {
    const auth = options.auth !== false;
    if (auth) this.requireToken();
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(options.query ?? {})) {
      if (value !== undefined) search.set(key, value);
    }
    const qs = search.toString();
    const headers = new Headers({ Accept: "application/json" });
    if (body !== undefined) headers.set("Content-Type", "application/json");
    if (auth && this.token) headers.set("Authorization", `Bearer ${this.token}`);
    if (this.bookmark) headers.set(KNIT_DB_BOOKMARK_HEADER, this.bookmark);
    const res = await this.send(`${this.apiUrl}/manage${pathname}${qs ? `?${qs}` : ""}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    this.rememberBookmark(res.headers.get(KNIT_DB_BOOKMARK_HEADER));
    const text = await res.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (!res.ok) throw apiError(res.status, json, retryAfterOf(res));
    return json as T;
  }

  /** `KnitClient` for `/v1` of one site (Direct mode, token in memory only) */
  client(publishableKey: string): KnitClient {
    this.requireToken();
    const client = new KnitClient({
      apiUrl: this.apiUrl,
      publishableKey,
      tokenStorage: null,
      rememberDbBookmark: true,
      initialDbBookmark: this.bookmark ?? null,
      fetchImpl: (input, init) => this.send(String(input), init ?? {}),
    });
    client.setSessionToken(this.token);
    this.clients.push(client);
    return client;
  }

  /** Runs a `/v1` call and turns SDK errors into CliError */
  async v1<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await call();
    } catch (error) {
      if (error instanceof KnitRequestError) {
        throw apiError(
          error.status,
          { code: error.code, message: error.message, details: error.details },
          error.retryAfterSeconds,
        );
      }
      throw error;
    }
  }

  /** Save the bookmark (and anything else) for the next process */
  async persist(): Promise<void> {
    for (const client of this.clients) this.rememberBookmark(client.getDbBookmark());
    const bookmark = this.bookmark;
    if (!bookmark) return;
    await updateApiState(this.io, this.apiUrl, (current) => ({
      ...current,
      dbBookmark: mergeBookmarks(current.dbBookmark, bookmark),
    }));
  }

  static clientName(): string {
    return CLIENT_NAME;
  }
}
