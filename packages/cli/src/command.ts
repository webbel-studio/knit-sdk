import { readFile } from "node:fs/promises";
import path from "node:path";
import type { KnitClient } from "@webbel/knit-core";
import { Api } from "./api";
import { type ProjectConfig, findProject } from "./config";
import { CliError, EXIT } from "./errors";
import type { CliIO } from "./io";

export interface OptionSpec {
  type: "string" | "boolean";
  multiple?: boolean;
  short?: string;
  description: string;
}

export interface CommandResult {
  data: unknown;
  /** What to do next */
  next?: string[];
}

export interface CommandSpec {
  path: string[];
  summary: string;
  usage: string;
  options?: Record<string, OptionSpec>;
  /** Highest number of positional arguments */
  positionals?: number;
  examples?: string[];
  /** Shape of the output (shown in --help) */
  output?: string;
  /** Whether the command changes anything (then it has --dry-run) */
  writes?: boolean;
  /** false: the command does not use a site (no --site in its `next` commands) */
  usesSite?: boolean;
  run(ctx: Context, args: ParsedArgs): Promise<CommandResult>;
}

export interface ParsedArgs {
  positionals: string[];
  values: Record<string, string | boolean | string[] | undefined>;
}

export function str(args: ParsedArgs, name: string): string | undefined {
  const value = args.values[name];
  return typeof value === "string" ? value : undefined;
}

export function bool(args: ParsedArgs, name: string): boolean {
  return args.values[name] === true;
}

export function list(args: ParsedArgs, name: string): string[] {
  const value = args.values[name];
  if (Array.isArray(value)) return value;
  return typeof value === "string" ? [value] : [];
}

export function requireStr(args: ParsedArgs, name: string): string {
  const value = str(args, name);
  if (!value) {
    throw new CliError("CLI_USAGE", `--${name} is required.`, {
      exitCode: EXIT.usage,
      details: { flag: `--${name}` },
    });
  }
  return value;
}

export function positional(args: ParsedArgs, index: number, name: string): string {
  const value = args.positionals[index];
  if (!value) {
    throw new CliError("CLI_USAGE", `<${name}> is required.`, {
      exitCode: EXIT.usage,
      details: { argument: name },
    });
  }
  return value;
}

export function intOption(
  args: ParsedArgs,
  name: string,
  min: number,
  max: number,
): number | undefined {
  const raw = str(args, name);
  if (raw === undefined) return undefined;
  const trimmed = raw.trim();
  const value = /^-?\d+$/.test(trimmed) ? Number(trimmed) : Number.NaN;
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new CliError("CLI_USAGE", `--${name} must be an integer from ${min} to ${max}.`, {
      exitCode: EXIT.usage,
      details: { flag: `--${name}`, value: raw },
    });
  }
  return value;
}

/** A string flag limited to some values (the error lists them) */
export function choice<T extends string>(
  args: ParsedArgs,
  name: string,
  allowed: readonly T[],
): T | undefined {
  const value = str(args, name);
  if (value === undefined) return undefined;
  if (!allowed.includes(value as T)) {
    throw new CliError("CLI_USAGE", `--${name} must be one of: ${allowed.join(", ")}.`, {
      exitCode: EXIT.usage,
      details: { flag: `--${name}`, value, allowed },
    });
  }
  return value as T;
}

/** Quotes an argument for POSIX shells when it contains anything outside safe bare characters */
export function shellQuote(value: string): string {
  return /^[\w.:@/=,+-]+$/.test(value) ? value : `'${value.replace(/'/g, "'\\''")}'`;
}

/**
 * `argv` quoted for a shell. `valueFlag` is dropped with its value (the next token, unless it is
 * another flag: the value may be missing), `switchFlag` (a boolean flag) alone
 */
export function commandLineWithout(
  argv: readonly string[],
  valueFlag?: string,
  switchFlag?: string,
): string {
  const is = (arg: string, flag: string | undefined) =>
    flag !== undefined && (arg === flag || arg.startsWith(`${flag}=`));
  return argv
    .filter(
      (arg, i) =>
        !is(arg, valueFlag) &&
        !is(arg, switchFlag) &&
        !(valueFlag !== undefined && argv[i - 1] === valueFlag && !arg.startsWith("-")),
    )
    .map(shellQuote)
    .join(" ");
}

export interface SiteSummary {
  id: string;
  name: string;
  publishableKey: string;
  status: string;
  role: string;
  capabilities: string[];
}

/** What a command can use: the IO, the API connection, the project and the selected site */
export class Context {
  readonly io: CliIO;
  readonly args: ParsedArgs;
  private apiPromise: Promise<Api> | null = null;
  private projectPromise: Promise<{ dir: string; config: ProjectConfig } | null> | null = null;
  private site: SiteSummary | null = null;
  private stdinUsed = false;

  /** JSON mode (stdout is not a terminal, or --json) */
  readonly json: boolean;

  /** The arguments as typed (after `knit`), to build `next` commands that repeat this one */
  readonly argv: readonly string[];

  constructor(io: CliIO, args: ParsedArgs, json = false, argv: readonly string[] = []) {
    this.io = io;
    this.args = args;
    this.json = json;
    this.argv = argv;
  }

  /** The command line as typed, quoted for a shell, for `next` commands (see `commandLineWithout`) */
  argvForNext(without?: string, withoutSwitch?: string): string {
    return commandLineWithout(this.argv, without, withoutSwitch);
  }

  api(): Promise<Api> {
    this.apiPromise ??= Api.open(this.io);
    return this.apiPromise;
  }

  project(): Promise<{ dir: string; config: ProjectConfig } | null> {
    this.projectPromise ??= findProject(this.io.cwd);
    return this.projectPromise;
  }

  /** The --site flag as given (for `next` commands that must keep it) */
  get siteFlag(): string | undefined {
    return str(this.args, "site");
  }

  get dryRun(): boolean {
    return this.args.values["dry-run"] === true;
  }

  /** --site, then KNIT_SITE_ID, then knit.json */
  async siteId(): Promise<string> {
    const flag = str(this.args, "site");
    if (flag) return flag;
    const env = this.io.env.KNIT_SITE_ID?.trim();
    if (env) return env;
    const project = await this.project();
    if (project) return project.config.siteId;
    throw new CliError("CLI_NO_SITE", "No site selected.", { exitCode: EXIT.usage });
  }

  /** The selected site as the token sees it (publishable key, role, capabilities) */
  async siteSummary(): Promise<SiteSummary> {
    if (this.site) return this.site;
    const api = await this.api();
    const id = await this.siteId();
    const { site } = await api.manage<{ site: SiteSummary }>(
      "GET",
      `/sites/${encodeURIComponent(id)}`,
    );
    this.site = site;
    return site;
  }

  async client(): Promise<KnitClient> {
    const site = await this.siteSummary();
    return (await this.api()).client(site.publishableKey);
  }

  /** Reads a file argument relative to the working directory (`-` is stdin) */
  async readText(file: string): Promise<string> {
    if (file === "-") {
      // stdin can be read only once: a second `-` would wait forever
      if (this.stdinUsed) {
        throw new CliError("CLI_USAGE", "Only one option can read stdin (-).", {
          exitCode: EXIT.usage,
        });
      }
      this.stdinUsed = true;
      return this.io.readStdin();
    }
    const full = path.resolve(this.io.cwd, file);
    try {
      return await readFile(full, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        throw new CliError("CLI_FILE_NOT_FOUND", `File not found: ${file}`, {
          exitCode: EXIT.usage,
          details: { file },
        });
      }
      throw error;
    }
  }

  async readJson(file: string): Promise<unknown> {
    const text = await this.readText(file);
    try {
      return JSON.parse(text);
    } catch (error) {
      throw new CliError(
        "CLI_INPUT_INVALID",
        `${file} is not valid JSON: ${(error as Error).message}`,
        {
          exitCode: EXIT.usage,
          details: { file },
        },
      );
    }
  }

  /** Saves the DB bookmark for the next process, when the API was used */
  async persist(): Promise<void> {
    if (!this.apiPromise) return;
    const api = await this.apiPromise.catch(() => null);
    await api?.persist();
  }

  /**
   * Something a person or agent has to see while the command runs (stderr).
   * In JSON mode it is one line of JSON (`{ "event", ... }`), so stderr stays one JSON value per line
   */
  progress(text: string, event?: Record<string, unknown> & { event: string }): void {
    if (this.json) {
      if (event) this.io.stderr(`${JSON.stringify({ ...event, message: text })}\n`);
      return;
    }
    this.io.stderr(`${text}\n`);
  }
}
