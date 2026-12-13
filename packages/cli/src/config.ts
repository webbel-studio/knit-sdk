import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { CliError, EXIT } from "./errors";
import type { CliIO } from "./io";

/** Default API URL. Others come only from the KNIT_API_URL environment variable */
export const DEFAULT_API_URL = "https://api.knit.webbel.net";

/** Saved login for one API URL. The token is only ever sent to that URL */
export interface StoredLogin {
  token: string;
  tokenId: string;
  scopes: string[];
  siteId: string | null;
  expiresAt: string | null;
}

export interface StoredApi {
  login?: StoredLogin;
  /** `knit login --no-wait` in progress */
  pendingLogin?: {
    deviceCode: string;
    userCode: string;
    verificationUri: string;
    expiresAt: string;
    /** Seconds to wait between polls (from /device/code) */
    interval?: number;
  };
  /** Read-consistency bookmark (`X-Knit-Db-Bookmark`), merged per DB key */
  dbBookmark?: string;
}

interface CredentialsFile {
  version: 1;
  apis: Record<string, StoredApi>;
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/**
 * The API URL to use: KNIT_API_URL from the environment, or the default.
 * https is required except for localhost. Never read from project files
 */
export function resolveApiUrl(env: CliIO["env"]): string {
  const raw = env.KNIT_API_URL?.trim() || DEFAULT_API_URL;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new CliError("CLI_API_URL_INVALID", `KNIT_API_URL is not a URL: ${raw}`, {
      exitCode: EXIT.usage,
    });
  }
  const local = LOCAL_HOSTS.has(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) {
    throw new CliError(
      "CLI_API_URL_INVALID",
      "KNIT_API_URL must use https (http is allowed only for localhost).",
      { exitCode: EXIT.usage },
    );
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new CliError(
      "CLI_API_URL_INVALID",
      "KNIT_API_URL must not contain credentials, a query or a fragment.",
      { exitCode: EXIT.usage },
    );
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
}

export function configDir(io: Pick<CliIO, "env" | "homeDir">): string {
  const xdg = io.env.XDG_CONFIG_HOME?.trim();
  return xdg ? path.join(xdg, "knit") : path.join(io.homeDir, ".config", "knit");
}

function credentialsPath(io: Pick<CliIO, "env" | "homeDir">): string {
  return path.join(configDir(io), "credentials.json");
}

async function readCredentials(io: Pick<CliIO, "env" | "homeDir">): Promise<CredentialsFile> {
  try {
    const raw = JSON.parse(await readFile(credentialsPath(io), "utf8")) as Partial<CredentialsFile>;
    if (raw && raw.version === 1 && raw.apis && typeof raw.apis === "object") {
      return { version: 1, apis: raw.apis };
    }
  } catch {
    // Missing or broken file: start empty
  }
  return { version: 1, apis: {} };
}

async function writeCredentials(
  io: Pick<CliIO, "env" | "homeDir">,
  data: CredentialsFile,
): Promise<void> {
  const dir = configDir(io);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await chmod(dir, 0o700);
  const file = credentialsPath(io);
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 });
  await chmod(tmp, 0o600);
  await rename(tmp, file);
}

export async function loadApiState(
  io: Pick<CliIO, "env" | "homeDir">,
  apiUrl: string,
): Promise<StoredApi> {
  const data = await readCredentials(io);
  return data.apis[apiUrl] ?? {};
}

/** Change the saved state of one API URL (re-reads the file so other URLs are kept) */
export async function updateApiState(
  io: Pick<CliIO, "env" | "homeDir">,
  apiUrl: string,
  update: (current: StoredApi) => StoredApi | null,
): Promise<void> {
  const data = await readCredentials(io);
  const next = update(data.apis[apiUrl] ?? {});
  if (next === null || Object.keys(next).length === 0) {
    delete data.apis[apiUrl];
  } else {
    data.apis[apiUrl] = next;
  }
  await writeCredentials(io, data);
}

const BOOKMARK_KEY = /^(c|[0-9]{1,3})$/;
const BOOKMARK_VALUE = /^[0-9a-fA-F-]{1,128}$/;

function parseBookmark(raw: string | null | undefined): Map<string, string> {
  const out = new Map<string, string>();
  if (!raw) return out;
  for (const part of raw.split(";")) {
    const item = part.trim();
    const eq = item.indexOf("=");
    if (eq <= 0) continue;
    const key = item.slice(0, eq).trim();
    const value = item.slice(eq + 1).trim();
    if (BOOKMARK_KEY.test(key) && BOOKMARK_VALUE.test(value)) out.set(key, value);
  }
  return out;
}

/**
 * Merge bookmarks per DB key; the newer value wins for the same key
 * (bookmarks of one database are ordered, and the newer one is the one just received)
 */
export function mergeBookmarks(
  older: string | null | undefined,
  newer: string | null | undefined,
): string | undefined {
  const merged = parseBookmark(older);
  for (const [key, value] of parseBookmark(newer)) merged.set(key, value);
  if (merged.size === 0) return undefined;
  const keys = [...merged.keys()].sort((a, b) => {
    if (a === "c") return -1;
    if (b === "c") return 1;
    return Number(a) - Number(b);
  });
  const value = keys.map((key) => `${key}=${merged.get(key)}`).join(";");
  return value.length <= 1024 ? value : undefined;
}

// Project file (knit.json). Holds no secrets and no API URL

export const PROJECT_FILE = "knit.json";
export const DEFAULT_TYPES_FILE = "knit/post-types.json";
export const DEFAULT_TYPES_DTS = "knit/post-types.d.ts";

export interface ProjectConfig {
  siteId: string;
  postTypes?: { definition?: string; declarations?: string };
}

/** Finds knit.json in the working directory or its parents */
export async function findProject(
  cwd: string,
): Promise<{ dir: string; config: ProjectConfig } | null> {
  let dir = path.resolve(cwd);
  for (;;) {
    try {
      const raw = JSON.parse(await readFile(path.join(dir, PROJECT_FILE), "utf8")) as unknown;
      if (
        raw &&
        typeof raw === "object" &&
        typeof (raw as { siteId?: unknown }).siteId === "string" &&
        (raw as { siteId: string }).siteId.trim() !== ""
      ) {
        return { dir, config: raw as ProjectConfig };
      }
      throw new CliError("CLI_INPUT_INVALID", `${path.join(dir, PROJECT_FILE)} has no siteId.`, {
        exitCode: EXIT.usage,
      });
    } catch (error) {
      if (error instanceof CliError) throw error;
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== "ENOENT") {
        throw new CliError(
          "CLI_INPUT_INVALID",
          `Could not read ${path.join(dir, PROJECT_FILE)}: ${(error as Error).message}`,
          { exitCode: EXIT.usage },
        );
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

export async function writeProject(dir: string, config: ProjectConfig): Promise<string> {
  const file = path.join(dir, PROJECT_FILE);
  await writeFile(file, `${JSON.stringify(config, null, 2)}\n`, "utf8");
  return file;
}
