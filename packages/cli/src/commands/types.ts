import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  type KnitPostTypesDefinitionLike,
  declarationsInputFromDefinition,
  generatePostTypeDeclarations,
} from "@webbel/knit-core/post-type-declarations";
import { type CommandSpec, type Context, bool } from "../command";
import { DEFAULT_TYPES_DTS, DEFAULT_TYPES_FILE } from "../config";
import { CliError, EXIT } from "../errors";
import { jsonLines, lineOf } from "../jsonLocate";
import {
  CONFIRM_MIGRATION_FLAG,
  type RevealedValue,
  type SpaceMigration,
  confirmFlagWith,
  confirmationOf,
  needsMigrationConfirmation,
  withConfirmFlag,
  withSummaries,
} from "../migrations";

/** `knit/post-types.json`: the definition and the revision it was pulled at */
interface TypesFile {
  revision: number;
  definition: Record<string, unknown>;
  /** Hash of the definition as pulled (tells local edits from changes on the site) */
  pulledHash?: string;
}

function hashOf(definition: unknown): string {
  return createHash("sha256").update(JSON.stringify(definition)).digest("hex");
}

/** The file body written by pull and push */
function typesFileBody(remote: TypesFile): string {
  const body: TypesFile = {
    revision: remote.revision,
    definition: remote.definition,
    pulledHash: hashOf(remote.definition),
  };
  return `${JSON.stringify(body, null, 2)}\n`;
}

interface ImportChange {
  op: string;
  target: string;
  type?: string;
  field?: string;
  space?: string;
  removal?: true;
}

interface ImportViolation {
  path: string;
  code: string;
  message: string;
  [key: string]: unknown;
}

interface ImportResult {
  revision: number;
  changes: ImportChange[];
  violations: ImportViolation[];
  /** Existing posts that move because a space's root type changes (absent on older APIs) */
  migrations?: SpaceMigration[];
  /** Stored values that added fields would show (absent on older APIs) */
  revealedValues?: RevealedValue[];
  /** What to send back to confirm the change (null: nothing to confirm; absent on older APIs) */
  confirmationToken?: string | null;
}

async function paths(ctx: Context) {
  const project = await ctx.project();
  // The files next to knit.json belong to its site: using them for another site would mix two sites' types
  if (project) {
    const site = await ctx.siteId();
    if (site !== project.config.siteId) {
      throw new CliError(
        "CLI_USAGE",
        `${path.join(project.dir, "knit.json")} is linked to ${project.config.siteId}, but the command is for ${site}.`,
        {
          exitCode: EXIT.usage,
          details: { linkedSiteId: project.config.siteId, siteId: site, dir: project.dir },
          hint: "Run the command in a directory linked to that site (`knit link <siteId>` there), or drop --site / KNIT_SITE_ID.",
        },
      );
    }
  }
  const base = project?.dir ?? ctx.io.cwd;
  const definition = path.resolve(
    base,
    project?.config.postTypes?.definition ?? DEFAULT_TYPES_FILE,
  );
  const declarations = path.resolve(
    base,
    project?.config.postTypes?.declarations ?? DEFAULT_TYPES_DTS,
  );
  return {
    definition,
    declarations,
    relative: path.relative(ctx.io.cwd, definition) || definition,
  };
}

async function readTypesFile(
  ctx: Context,
): Promise<{ file: TypesFile; text: string; name: string }> {
  const { definition, relative } = await paths(ctx);
  let text: string;
  try {
    text = await ctx.readText(definition);
  } catch (error) {
    if (error instanceof CliError && error.code === "CLI_FILE_NOT_FOUND") {
      throw new CliError("CLI_TYPES_FILE_MISSING", `${relative} does not exist.`, {
        exitCode: EXIT.usage,
        details: { file: relative },
      });
    }
    throw error;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new CliError(
      "CLI_INPUT_INVALID",
      `${relative} is not valid JSON: ${(error as Error).message}`,
      {
        exitCode: EXIT.usage,
        details: { file: relative },
      },
    );
  }
  const file = raw as Partial<TypesFile>;
  const violations: { path: string; message: string }[] = [];
  if (typeof file?.revision !== "number") {
    violations.push({
      path: "revision",
      message: "revision must be the number written by `knit types pull`.",
    });
  }
  if (!file?.definition || typeof file.definition !== "object") {
    violations.push({ path: "definition", message: "definition must be an object." });
  } else if (!Array.isArray((file.definition as { types?: unknown }).types)) {
    violations.push({ path: "definition.types", message: "definition.types must be an array." });
  }
  if (violations.length > 0) {
    throw new CliError("CLI_INPUT_INVALID", `${relative} is not a post types file.`, {
      exitCode: EXIT.usage,
      details: { file: relative, violations },
    });
  }
  return { file: file as TypesFile, text, name: relative };
}

function declarationsOf(definition: Record<string, unknown>): string {
  return generatePostTypeDeclarations(
    declarationsInputFromDefinition(definition as unknown as KnitPostTypesDefinitionLike),
  );
}

async function writeOut(file: string, body: string) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, body, "utf8");
}

/** Adds the file name and line to each violation (paths in the API are inside `definition`) */
function locate(violations: ImportViolation[], text: string, fileName: string) {
  const lines = jsonLines(text);
  return violations.map((violation) => {
    const filePath = violation.path ? `definition.${violation.path}` : "definition";
    return { ...violation, file: fileName, path: filePath, line: lineOf(lines, filePath) };
  });
}

async function runImport(
  ctx: Context,
  body: {
    baseRevision: number;
    allowRemovals: boolean;
    dryRun: boolean;
    definition: unknown;
    /** Only when --confirm-migration is given: older APIs refuse unknown keys */
    confirmMigration?: string;
  },
): Promise<ImportResult> {
  const api = await ctx.api();
  const siteId = await ctx.siteId();
  return api.manage<ImportResult>(
    "POST",
    `/sites/${encodeURIComponent(siteId)}/post-types/import`,
    body,
  );
}

const typesPull: CommandSpec = {
  path: ["types", "pull"],
  summary:
    "Write knit/post-types.json (definition and revision) and knit/post-types.d.ts from the site",
  usage: "knit types pull [--force]",
  writes: true,
  options: {
    force: { type: "boolean", description: "Overwrite local edits that were not pushed" },
  },
  output: '{ "revision", "files": { "definition", "declarations" } }',
  async run(ctx, args) {
    const api = await ctx.api();
    const siteId = await ctx.siteId();
    const remote = await api.manage<TypesFile>(
      "GET",
      `/sites/${encodeURIComponent(siteId)}/post-types/export`,
    );
    const target = await paths(ctx);
    // Local edits not pushed yet would be lost: stop unless --force. With --force the local file is not read
    // (so a broken file can be replaced). A file that only lags behind the site is overwritten
    const force = bool(args, "force");
    let edited: TypesFile | null = null;
    if (!force) {
      try {
        const local = (await readTypesFile(ctx)).file;
        const unchanged = local.pulledHash
          ? hashOf(local.definition) === local.pulledHash
          : JSON.stringify(local.definition) === JSON.stringify(remote.definition);
        if (!unchanged) edited = local;
      } catch (error) {
        if (!(error instanceof CliError)) throw error;
        if (error.code !== "CLI_TYPES_FILE_MISSING") {
          if (ctx.dryRun) {
            return {
              data: {
                dryRun: true,
                requiresConfirmation: true,
                flag: "--force",
                unreadable: { code: error.code, message: error.message, details: error.details },
              },
            };
          }
          throw new CliError(error.code, error.message, {
            exitCode: error.exitCode,
            details: error.details,
            hint: "The local file cannot be read. Run `knit types pull --force` to replace it with the site's types.",
            next: ["knit types pull --force"],
          });
        }
      }
    }
    if (edited) {
      const details = {
        flag: "--force",
        localRevision: edited.revision,
        remoteRevision: remote.revision,
      };
      if (ctx.dryRun) {
        return { data: { dryRun: true, requiresConfirmation: true, ...details } };
      }
      throw new CliError(
        "CLI_CONFIRM_REQUIRED",
        `${target.relative} has edits that are not pushed. Pulling would discard them.`,
        {
          exitCode: EXIT.confirm,
          details,
          hint: "Push the edits first (`knit types diff`, then `knit types push`). If the push conflicts, save your edits elsewhere, run `knit types pull --force` and reapply them. To discard them, run again with --force.",
          next: ["knit types diff"],
        },
      );
    }
    const json = typesFileBody(remote);
    const dts = declarationsOf(remote.definition);
    if (ctx.dryRun) {
      return {
        data: {
          dryRun: true,
          revision: remote.revision,
          files: { definition: target.definition, declarations: target.declarations },
        },
      };
    }
    await writeOut(target.definition, json);
    await writeOut(target.declarations, dts);
    return {
      data: {
        revision: remote.revision,
        files: { definition: target.definition, declarations: target.declarations },
      },
    };
  },
};

const typesDiff: CommandSpec = {
  path: ["types", "diff"],
  summary: "Show what `knit types push` would change, and every violation. Changes nothing",
  usage: "knit types diff",
  output:
    '{ "revision", "changes": [{ "op", "target", "type"?, "field"?, "space"?, "removal"? }], "violations": [{ "path", "line", "file", "code", "message", "allowed"? }], "migrations": [{ "space", "toType", "postCount", "defaults", "hidden", "replaced", "revealed", "slugUrlChanges", "idUrlChanges", "missingBuiltins", "requiresConfirmation", "summary", ... }], "revealedValues": [{ "type", "field", "count" }], "confirmationToken" }. migrations: existing posts that move to a new root type. revealedValues: stored values that fields added to a type would show',
  async run(ctx) {
    const { file, text, name } = await readTypesFile(ctx);
    const result = await runImport(ctx, {
      baseRevision: file.revision,
      allowRemovals: true,
      dryRun: true,
      definition: file.definition,
    });
    const removals = result.changes.filter((change) => change.removal);
    const migrations = withSummaries(result.migrations ?? []);
    const flags = [
      ...(removals.length > 0 ? ["--allow-removals"] : []),
      ...(needsMigrationConfirmation(migrations) || (result.revealedValues?.length ?? 0) > 0
        ? [confirmFlagWith(result.confirmationToken)].filter((flag) => flag !== null)
        : []),
    ];
    const next =
      result.violations.length > 0 || result.changes.length === 0
        ? []
        : [["knit types push", ...flags].join(" ")];
    return {
      data: {
        ...result,
        migrations,
        violations: locate(result.violations, text, name),
        removals: removals.length,
      },
      next,
    };
  },
};

const typesPush: CommandSpec = {
  path: ["types", "push"],
  summary: "Apply knit/post-types.json to the site, then update the revision and the .d.ts",
  usage: "knit types push [--allow-removals] [--confirm-migration <token>]",
  writes: true,
  options: {
    "allow-removals": {
      type: "boolean",
      description: "Allow deleting types and retiring fields that are not in the file",
    },
    "confirm-migration": {
      type: "string",
      description:
        "The confirmationToken from `types diff`: confirms that existing posts will be shown differently (they move to a new root type, or an added field shows stored values)",
    },
  },
  output:
    '{ "revision", "changes": [...], "migrations": [...] }. Without --allow-removals removals exit 4 with details.removals; without --confirm-migration posts that would look different exit 4 with details.migrations and details.revealedValues',
  async run(ctx, args) {
    const { file, text, name } = await readTypesFile(ctx);
    const allowRemovals = bool(args, "allow-removals");
    const confirmMigration = confirmationOf(args);
    // Check first, so removals and violations are reported together with file locations
    const check = await runImport(ctx, {
      baseRevision: file.revision,
      allowRemovals: true,
      dryRun: true,
      definition: file.definition,
    });
    if (check.violations.length > 0) {
      throw new CliError(
        "POST_TYPE_IMPORT_INVALID",
        `${name} has ${check.violations.length} violation(s).`,
        {
          exitCode: EXIT.usage,
          details: { revision: check.revision, violations: locate(check.violations, text, name) },
        },
      );
    }
    const removals = check.changes.filter((change) => change.removal);
    const needsFlag = removals.length > 0 && !allowRemovals;
    const migrations = withSummaries(check.migrations ?? []);
    const revealedValues = check.revealedValues ?? [];
    const affected = needsMigrationConfirmation(migrations) || revealedValues.length > 0;
    // A token for other content than what would happen now does not confirm it
    const needsConfirm =
      affected &&
      (confirmMigration === undefined ||
        (typeof check.confirmationToken === "string" &&
          confirmMigration !== check.confirmationToken));
    const confirmFlag = confirmFlagWith(check.confirmationToken);
    const flags = [
      ...(needsFlag ? ["--allow-removals"] : []),
      ...(needsConfirm ? [CONFIRM_MIGRATION_FLAG] : []),
    ];
    // --dry-run never fails for a missing confirmation flag: it reports what the flag would allow
    if (ctx.dryRun) {
      return {
        data: {
          dryRun: true,
          ...check,
          migrations,
          ...(flags.length > 0 ? { requiresConfirmation: true, flag: flags[0], flags } : {}),
          ...(needsFlag ? { removals } : {}),
        },
      };
    }
    /** The command to run again, confirming `token` (or keeping the one given) */
    const retryWith = (token: string | null) =>
      [
        "knit types push",
        ...(allowRemovals || needsFlag ? ["--allow-removals"] : []),
        ...(token ? [token] : []),
      ].join(" ");
    const retry = retryWith(
      needsConfirm
        ? confirmFlag
        : confirmMigration
          ? `${CONFIRM_MIGRATION_FLAG} ${confirmMigration}`
          : null,
    );
    if (needsFlag) {
      throw new CliError(
        "CLI_CONFIRM_REQUIRED",
        `The push deletes ${removals.length} type(s) or field(s) that are not in ${name}.`,
        {
          exitCode: EXIT.confirm,
          details: {
            flag: "--allow-removals",
            removals,
            ...(needsConfirm ? { flags, migrations, revealedValues } : {}),
          },
          hint: `Types missing from the file are deleted and fields are retired (their key cannot be reused). If that is intended, run again with --allow-removals.${needsConfirm ? " Existing posts will also be shown differently (details.migrations, details.revealedValues): that needs --confirm-migration." : ""}`,
          next: [retry],
        },
      );
    }
    if (needsConfirm) {
      throw new CliError(
        "POST_TYPE_MIGRATION_UNCONFIRMED",
        "Existing posts will be shown differently.",
        {
          details: {
            flag: CONFIRM_MIGRATION_FLAG,
            reason: confirmMigration === undefined ? "missing" : "changed",
            migrations,
            revealedValues,
            confirmationToken: check.confirmationToken ?? null,
          },
          next: confirmFlag ? [retry] : ["knit types diff"],
        },
      );
    }
    if (check.changes.length === 0) {
      return {
        data: { revision: check.revision, changes: [], migrations: [], revealedValues: [] },
      };
    }
    // The posts can change between the check and the apply: the API then asks for the confirmation itself
    const applied = await withConfirmFlag(
      "POST_TYPE_MIGRATION_UNCONFIRMED",
      CONFIRM_MIGRATION_FLAG,
      (details) => retryWith(confirmFlagWith(details.confirmationToken)),
      () =>
        runImport(ctx, {
          baseRevision: file.revision,
          allowRemovals,
          dryRun: false,
          definition: file.definition,
          ...(confirmMigration ? { confirmMigration } : {}),
        }),
    );
    const target = await paths(ctx);
    // Read back what the site now holds, so the file is canonical and carries the new revision
    const api = await ctx.api();
    const siteId = await ctx.siteId();
    const remote = await api.manage<TypesFile>(
      "GET",
      `/sites/${encodeURIComponent(siteId)}/post-types/export`,
    );
    await writeOut(target.definition, typesFileBody(remote));
    await writeOut(target.declarations, declarationsOf(remote.definition));
    return {
      data: {
        revision: applied.revision,
        changes: applied.changes,
        migrations: withSummaries(applied.migrations ?? []),
        revealedValues: applied.revealedValues ?? [],
        declarationsUpdated: target.declarations,
      },
    };
  },
};

const typesGen: CommandSpec = {
  path: ["types", "gen"],
  summary: "Regenerate knit/post-types.d.ts from the local JSON (no network)",
  usage: "knit types gen",
  writes: true,
  output: '{ "file": "/path/knit/post-types.d.ts" }',
  async run(ctx) {
    const { file } = await readTypesFile(ctx);
    const target = await paths(ctx);
    const body = declarationsOf(file.definition);
    if (ctx.dryRun) return { data: { dryRun: true, file: target.declarations } };
    await writeOut(target.declarations, body);
    return { data: { file: target.declarations } };
  },
};

export const typeCommands = [typesPull, typesDiff, typesPush, typesGen];
