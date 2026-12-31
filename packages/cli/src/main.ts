import { parseArgs } from "node:util";
import { type CommandSpec, Context, type OptionSpec, type ParsedArgs, shellQuote } from "./command";
import { audienceCommands } from "./commands/audience";
import { authCommands } from "./commands/auth";
import { guideCommand } from "./commands/guide";
import { moderationCommands } from "./commands/moderation";
import { ngwordsCommands } from "./commands/ngwords";
import { postCommands } from "./commands/posts";
import { siteCommands } from "./commands/sites";
import { spaceCommands } from "./commands/spaces";
import { typeCommands } from "./commands/types";
import { CliError, EXIT } from "./errors";
import type { CliIO } from "./io";
import { CONFIRM_MIGRATION_FLAG, CONFIRM_MIGRATION_HINT, previewNext } from "./migrations";
import { suggest } from "./suggest";

/** Embedded from package.json version at build time by scripts/build.mjs */
declare const __KNIT_CLI_VERSION__: string | undefined;
export const VERSION: string =
  typeof __KNIT_CLI_VERSION__ === "string" ? __KNIT_CLI_VERSION__ : "0.0.0-dev";

export const COMMANDS: CommandSpec[] = [
  ...authCommands,
  ...siteCommands,
  ...spaceCommands,
  ...ngwordsCommands,
  ...typeCommands,
  ...postCommands,
  ...moderationCommands,
  ...audienceCommands,
  guideCommand,
];

const GLOBAL_OPTIONS: Record<string, OptionSpec> = {
  json: { type: "boolean", description: "Print JSON even on a terminal" },
  help: { type: "boolean", short: "h", description: "Show help" },
  site: { type: "string", description: "Site ID (overrides KNIT_SITE_ID and knit.json)" },
};

const DRY_RUN: Record<string, OptionSpec> = {
  "dry-run": { type: "boolean", description: "Show what would be sent and change nothing" },
};

const commandName = (spec: CommandSpec) => spec.path.join(" ");

function optionsOf(spec: CommandSpec): Record<string, OptionSpec> {
  return { ...GLOBAL_OPTIONS, ...(spec.writes ? DRY_RUN : {}), ...(spec.options ?? {}) };
}

function formatOptions(options: Record<string, OptionSpec>): string[] {
  return Object.entries(options).map(([name, option]) => {
    const flag = `${option.short ? `-${option.short}, ` : ""}--${name}${option.type === "string" ? " <value>" : ""}`;
    return `  ${flag.padEnd(32)} ${option.description}`;
  });
}

export function commandHelp(spec: CommandSpec): string {
  const lines = [
    `${spec.summary}`,
    "",
    `Usage: ${spec.usage}`,
    "",
    "Options:",
    ...formatOptions(optionsOf(spec)),
  ];
  if (spec.examples?.length) lines.push("", "Examples:", ...spec.examples.map((e) => `  ${e}`));
  if (spec.output) lines.push("", "Output:", `  ${spec.output}`);
  return `${lines.join("\n")}\n`;
}

function topHelp(
  commands: CommandSpec[] = COMMANDS,
  title = "knit: the Knit command-line tool",
): string {
  const width = Math.max(...commands.map((c) => commandName(c).length)) + 2;
  return `${[
    title,
    "",
    ...commands.map((spec) => `  knit ${commandName(spec).padEnd(width)} ${spec.summary}`),
    "",
    "Global options: --json, --site <id>, --help. Write commands also take --dry-run.",
    "Environment: KNIT_API_URL (API URL), KNIT_TOKEN (token), KNIT_SITE_ID (site).",
    "Run `knit guide` for the workflow and the rules for AI agents.",
  ].join("\n")}\n`;
}

/** Options that take a value in any command (to tell a flag's value from a command word) */
const VALUE_OPTIONS = new Set(
  COMMANDS.flatMap((spec) =>
    Object.entries(optionsOf(spec))
      .filter(([, option]) => option.type === "string")
      .map(([name]) => `--${name}`),
  ),
);

/**
 * Splits the command words from the flags, wherever the flags are
 * (`knit --site s posts list`, `knit posts --site s list` and `knit posts list --site s` are the same)
 */
function splitWords(argv: string[]): { words: string[]; indexes: number[]; flags: Set<string> } {
  const words: string[] = [];
  const indexes: number[] = [];
  // Flags typed as flags (not a value of another option: `--title --help` is a title)
  const flags = new Set<string>();
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i] as string;
    if (token === "--") break;
    if (token.startsWith("-")) {
      flags.add(token.split("=")[0] as string);
      if (!token.includes("=") && VALUE_OPTIONS.has(token)) i++;
      continue;
    }
    words.push(token);
    indexes.push(i);
  }
  return { words, indexes, flags };
}

/** The command whose path matches the most leading command words; the rest of argv goes to its parser */
function findCommand(argv: string[]): { spec: CommandSpec; rest: string[] } | null {
  const { words, indexes } = splitWords(argv);
  let best: CommandSpec | null = null;
  for (const spec of COMMANDS) {
    if (
      spec.path.every((part, i) => words[i] === part) &&
      (!best || spec.path.length > best.path.length)
    ) {
      best = spec;
    }
  }
  if (!best) return null;
  const drop = new Set(indexes.slice(0, best.path.length));
  return { spec: best, rest: argv.filter((_, i) => !drop.has(i)) };
}

/** Commands under the typed words (`knit sites`, `knit sites origins`) */
function groupOf(words: string[]): CommandSpec[] {
  for (let length = Math.min(words.length, 2); length >= 1; length--) {
    const prefix = words.slice(0, length);
    const group = COMMANDS.filter(
      (spec) => spec.path.length > length && prefix.every((part, i) => spec.path[i] === part),
    );
    if (group.length > 0) return group;
  }
  return [];
}

function unknownCommand(words: string[]): CliError {
  const typed = words.slice(0, 3);
  const group = groupOf(typed);
  const names = COMMANDS.map(commandName);
  const attempt = typed.join(" ");
  const suggestions = group.length > 0 ? group.map(commandName) : suggest(attempt, names, 5);
  const message =
    group.length > 0 && typed.length <= (group[0]?.path.length ?? 0) - 1
      ? `"knit ${attempt}" needs a subcommand.`
      : `Unknown command "knit ${attempt}".`;
  return new CliError("CLI_UNKNOWN_COMMAND", message, {
    exitCode: EXIT.usage,
    details: { suggestions, commands: names },
    next: suggestions.slice(0, 3).map((name) => `knit ${name} --help`),
  });
}

/** The --site value in a command line that could not be parsed */
function siteOf(line: readonly string[]): string | undefined {
  const i = line.findIndex((arg) => arg === "--site" || arg.startsWith("--site="));
  const arg = line[i];
  if (arg === undefined) return undefined;
  const value = arg === "--site" ? line[i + 1] : arg.slice("--site=".length);
  return value && !value.startsWith("-") ? value : undefined;
}

/** `argv` is what follows the command words; `line` is the whole command line */
function parse(spec: CommandSpec, argv: string[], line: readonly string[]): ParsedArgs {
  const options = optionsOf(spec);
  try {
    const { values, positionals } = parseArgs({
      args: argv,
      options: Object.fromEntries(
        Object.entries(options).map(([name, o]) => [
          name,
          {
            type: o.type,
            ...(o.multiple ? { multiple: true } : {}),
            ...(o.short ? { short: o.short } : {}),
          },
        ]),
      ),
      allowPositionals: true,
      strict: true,
    });
    const max = spec.positionals ?? 0;
    if (positionals.length > max && values.help !== true) {
      throw new CliError("CLI_USAGE", `Too many arguments: ${positionals.slice(max).join(" ")}`, {
        exitCode: EXIT.usage,
        details: { usage: spec.usage },
      });
    }
    return { positionals, values: values as ParsedArgs["values"] };
  } catch (error) {
    if (error instanceof CliError) throw error;
    const message = (error as Error).message;
    // Only an unknown flag gets suggestions (not a missing value or a value given to a boolean flag)
    const unknown = /^Unknown option '(--?[^']+)'/.exec(message)?.[1];
    const flags = Object.keys(options).map((name) => `--${name}`);
    if (message.includes("--confirm-migration")) {
      throw new CliError("CLI_USAGE", message, {
        exitCode: EXIT.usage,
        details: { usage: spec.usage, flag: CONFIRM_MIGRATION_FLAG },
        hint: CONFIRM_MIGRATION_HINT,
        next:
          commandName(spec) === "spaces update"
            ? previewNext(line)
            : keepSite(["knit types diff"], siteOf(line)),
      });
    }
    throw new CliError("CLI_USAGE", message, {
      exitCode: EXIT.usage,
      details: {
        usage: spec.usage,
        ...(unknown ? { flag: unknown, suggestions: suggest(unknown, flags), flags } : {}),
      },
      next: [`knit ${commandName(spec)} --help`],
    });
  }
}

function print(
  io: CliIO,
  json: boolean,
  jsonFlag: boolean,
  data: unknown,
  next: string[] | undefined,
) {
  // Text (the guide) stays text when piped or redirected, so `knit guide >> AGENTS.md` appends
  // Markdown. It is wrapped in JSON only when --json is given
  if (typeof data === "string") {
    io.stdout(jsonFlag ? `${JSON.stringify({ guide: data }, null, 2)}\n` : data);
    return;
  }
  const withNext =
    next && next.length > 0 && data && typeof data === "object" && !Array.isArray(data)
      ? { ...(data as Record<string, unknown>), next }
      : data;
  io.stdout(`${JSON.stringify(json ? withNext : data, null, 2)}\n`);
  if (!json && next && next.length > 0) io.stderr(`Next: ${next.join("  |  ")}\n`);
}

/** Whether a `next` command line uses a site (by its command's `usesSite`) */
function usesSite(command: string): boolean {
  const argv = command.split(/\s+/).slice(1);
  if (argv[0] === "help") return false;
  return findCommand(argv)?.spec.usesSite !== false;
}

/**
 * Adds the --site given to this command to the `next` commands that need a site,
 * so they can be run as they are without knit.json
 */
export function keepSite(
  next: string[] | undefined,
  site: string | undefined,
): string[] | undefined {
  if (!next || !site) return next;
  const quoted = shellQuote(site);
  return next.map((command) =>
    !command.startsWith("knit ") || /\s--site(\s|=)/.test(command) || !usesSite(command)
      ? command
      : `${command} --site ${quoted}`,
  );
}

/** Runs one command line and returns the exit code */
export async function run(argv: string[], io: CliIO): Promise<number> {
  // JSON mode: stdout is not a terminal, or --json anywhere. Errors are then one line of JSON on stderr
  const { words, indexes, flags } = splitWords(argv);
  const json = !io.stdoutIsTTY || flags.has("--json");
  const wantsHelp = flags.has("--help") || flags.has("-h");
  if (words.length === 0 && (argv.length === 0 || wantsHelp)) {
    io.stdout(topHelp());
    return EXIT.ok;
  }
  if (words.length === 0 && (flags.has("--version") || flags.has("-v"))) {
    io.stdout(json ? `${JSON.stringify({ version: VERSION }, null, 2)}\n` : `${VERSION}\n`);
    return EXIT.ok;
  }
  // `knit help posts create` is `knit posts create --help`
  // (only the command word is dropped, not a value that happens to be "help")
  const line = words[0] === "help" ? [...argv.filter((_, i) => i !== indexes[0]), "--help"] : argv;
  let ctx: Context | null = null;
  try {
    const found = findCommand(line);
    if (!found) {
      const { words: lineWords, flags: lineFlags } = splitWords(line);
      const group = groupOf(lineWords);
      const helpFlag = lineFlags.has("--help") || lineFlags.has("-h");
      if (group.length > 0 && helpFlag) {
        io.stdout(topHelp(group, `knit ${lineWords.join(" ")}`));
        return EXIT.ok;
      }
      if (lineWords.length === 0 && helpFlag) {
        io.stdout(topHelp());
        return EXIT.ok;
      }
      throw unknownCommand(lineWords);
    }
    const args = parse(found.spec, found.rest, line);
    if (args.values.help === true) {
      io.stdout(commandHelp(found.spec));
      return EXIT.ok;
    }
    ctx = new Context(io, args, json, argv);
    const result = await found.spec.run(ctx, args);
    // The command succeeded: failing to save the bookmark (a read-only home, for example) must not turn it into an error.
    // It is only reported: the next command may then not see this write for a moment
    await ctx.persist().catch((error: unknown) => {
      const reason = error instanceof Error ? error.message : String(error);
      ctx?.progress(`Warning: could not save the read-after-write bookmark (${reason}).`, {
        event: "bookmark_not_saved",
        reason,
      });
    });
    // `knit link <a> --site <b>` links <a>: its next commands use knit.json, not --site
    const site = found.spec.path[0] === "link" ? undefined : ctx.siteFlag;
    print(io, json, flags.has("--json"), result.data, keepSite(result.next, site));
    return EXIT.ok;
  } catch (error) {
    await ctx?.persist().catch(() => undefined);
    const cliError =
      error instanceof CliError
        ? error
        : new CliError(
            "CLI_INTERNAL_ERROR",
            error instanceof Error ? error.message : String(error),
          );
    const shape = cliError.toJSON();
    const next = keepSite(shape.next, ctx?.siteFlag);
    if (next) shape.next = next;
    io.stderr(`${JSON.stringify(shape, null, json ? undefined : 2)}\n`);
    return cliError.exitCode;
  }
}
