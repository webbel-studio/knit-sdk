/**
 * Existing root posts moving to a space's new post type (`migrations` in the answers of
 * `types/import` and of the space update; docs/post-types-design.md §4)
 */

import { type ParsedArgs, commandLineWithout, str } from "./command";
import { CliError, EXIT } from "./errors";

interface FieldCount {
  field: string;
  count: number;
  /** A built-in field (title, tags, ...), as opposed to a user field with the same name */
  builtin?: true;
}

/** Values already stored that a field added to an existing type would show (`revealedValues`) */
export interface RevealedValue {
  type: string;
  field: string;
  count: number;
}

export interface SpaceMigration {
  space: string;
  toType: string;
  postCount: number;
  from: { type: string; count: number }[];
  defaults: (FieldCount & { value: unknown })[];
  hidden: FieldCount[];
  replaced: FieldCount[];
  revealed: FieldCount[];
  slugUrlChanges: number;
  /** Absent on older APIs */
  idUrlChanges?: number;
  missingBuiltins: FieldCount[];
  requiresConfirmation: boolean;
}

export const CONFIRM_MIGRATION_FLAG = "--confirm-migration";

export const CONFIRM_MIGRATION_HINT =
  "--confirm-migration takes the confirmationToken of what you checked. Run `knit types diff` (or `knit spaces update ... --dry-run`) and use the command in its output.";

/**
 * For `knit spaces update` without a usable token: the same command as a preview, which answers with
 * the token. With `--input -` the command cannot be repeated as is, so only its help is named
 */
export function previewNext(argv: readonly string[]): string[] {
  const stdin = argv.some(
    (arg, i) => arg === "--input=-" || (arg === "-" && argv[i - 1] === "--input"),
  );
  return stdin
    ? ["knit spaces update --help"]
    : [`knit ${commandLineWithout(argv, CONFIRM_MIGRATION_FLAG, "--dry-run")} --dry-run`];
}

/** The token given to --confirm-migration; a blank value is a usage error */
export function confirmationOf(
  args: ParsedArgs,
  next: string[] = ["knit types diff"],
): string | undefined {
  const value = str(args, "confirm-migration");
  if (value !== undefined && !value.trim()) {
    throw new CliError("CLI_USAGE", "--confirm-migration needs a token.", {
      exitCode: EXIT.usage,
      details: { flag: CONFIRM_MIGRATION_FLAG },
      hint: CONFIRM_MIGRATION_HINT,
      next,
    });
  }
  return value;
}

/** `--confirm-migration <token>`; null when the API sent no token (an older API) */
export function confirmFlagWith(token: unknown): string | null {
  return typeof token === "string" ? `${CONFIRM_MIGRATION_FLAG} ${token}` : null;
}

/** One line for a person, e.g. `instagram: 5 post(s) post -> instagramPost; postedOn shows the default` */
function summaryOf(migration: SpaceMigration): string {
  const name = (f: FieldCount) => (f.builtin ? `built-in ${f.field}` : f.field);
  const counts = (label: string, list: FieldCount[]) =>
    list.length > 0 ? [`${label}: ${list.map((f) => `${name(f)} (${f.count})`).join(", ")}`] : [];
  const from = migration.from.map((f) => f.type).join(", ");
  return [
    `${migration.space}: ${migration.postCount} post(s) ${from} -> ${migration.toType}`,
    ...migration.defaults.map(
      (d) => `${d.field} shows the default ${JSON.stringify(d.value)} (${d.count})`,
    ),
    ...counts("no longer shown (stored values are kept)", migration.hidden),
    ...counts("shown differently (stored values are kept)", migration.replaced),
    ...counts("becomes visible", migration.revealed),
    ...(migration.slugUrlChanges > 0
      ? [`${migration.slugUrlChanges} slug URL(s) stop working`]
      : []),
    ...((migration.idUrlChanges ?? 0) > 0
      ? [`${migration.idUrlChanges} ID URL(s) stop working (the slug is used again)`]
      : []),
    ...counts("required but empty", migration.missingBuiltins),
  ].join("; ");
}

export function withSummaries(migrations: SpaceMigration[]) {
  return migrations.map((migration) => ({ ...migration, summary: summaryOf(migration) }));
}

export function needsMigrationConfirmation(migrations: SpaceMigration[] | undefined): boolean {
  return (migrations ?? []).some((migration) => migration.requiresConfirmation);
}

/** Adds the flag that confirms the change, and the command to run with it, to a 409 from the API */
export async function withConfirmFlag<T>(
  code: string,
  flagName: string,
  command: string | undefined | ((details: Record<string, unknown>) => string | undefined),
  call: () => Promise<T>,
): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (error instanceof CliError && error.code === code) {
      const next = typeof command === "function" ? command(error.details ?? {}) : command;
      throw new CliError(error.code, error.message, {
        exitCode: error.exitCode,
        details: {
          ...error.details,
          flag: flagName,
          ...(error.details?.migrations
            ? { migrations: withSummaries(error.details.migrations as SpaceMigration[]) }
            : {}),
        },
        next: next ? [next] : [],
        hint: error.hint,
      });
    }
    throw error;
  }
}
