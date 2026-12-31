import {
  KNIT_REPLY_POLICIES,
  KNIT_SPACE_LOCKED_MODES,
  KNIT_SPACE_READABLE_BY,
  KNIT_SPACE_WRITABLE_BY,
} from "@webbel/knit-core";
import {
  type CommandSpec,
  type Context,
  type OptionSpec,
  type ParsedArgs,
  bool,
  choice,
  intOption,
  list,
  positional,
  str,
} from "../command";
import { CliError, EXIT } from "../errors";
import {
  CONFIRM_MIGRATION_FLAG,
  type SpaceMigration,
  confirmFlagWith,
  confirmationOf,
  needsMigrationConfirmation,
  previewNext,
  withConfirmFlag,
  withSummaries,
} from "../migrations";
import { suggest } from "../suggest";

interface ConsoleSpace {
  key: string;
  name: string;
  readableBy: string;
  lockedMode: string;
  postCount: number;
  /** Root posts whose type differs from the space's (absent on older APIs) */
  mismatchedPostCount?: number;
}

const SETTINGS_OPTIONS: Record<string, OptionSpec> = {
  name: { type: "string", description: "Display name" },
  "root-type": { type: "string", description: "Post type key of root posts" },
  "reply-type": { type: "string", multiple: true, description: "Reply type key (repeatable)" },
  "default-reply-type": { type: "string", description: "Reply type used when none is given" },
  "readable-by": { type: "string", description: KNIT_SPACE_READABLE_BY.join(" | ") },
  "writable-by": {
    type: "string",
    description: `Who can write root posts: ${KNIT_SPACE_WRITABLE_BY.join(" | ")}`,
  },
  "locked-mode": {
    type: "string",
    description: `${KNIT_SPACE_LOCKED_MODES.join(" | ")} (members spaces)`,
  },
  "reply-policy": {
    type: "string",
    description: `Default reply policy: ${KNIT_REPLY_POLICIES.join(" | ")}`,
  },
  "max-reply-depth": { type: "string", description: "Reply depth (integer)" },
  input: {
    type: "string",
    description: "JSON file (or - for stdin) with the same fields as the API body",
  },
};

async function settingsBody(ctx: Context, args: ParsedArgs): Promise<Record<string, unknown>> {
  const file = str(args, "input");
  const base = file ? await ctx.readJson(file) : {};
  if (!base || typeof base !== "object" || Array.isArray(base)) {
    throw new CliError("CLI_INPUT_INVALID", "--input must hold a JSON object.", {
      exitCode: EXIT.usage,
    });
  }
  const body: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  const set = (key: string, value: unknown) => {
    if (value !== undefined) body[key] = value;
  };
  set("name", str(args, "name"));
  set("rootType", str(args, "root-type"));
  const replies = list(args, "reply-type");
  if (replies.length > 0) body.replyTypes = replies;
  set("defaultReplyType", str(args, "default-reply-type"));
  set("readableBy", choice(args, "readable-by", KNIT_SPACE_READABLE_BY));
  set("writableBy", choice(args, "writable-by", KNIT_SPACE_WRITABLE_BY));
  set("lockedMode", choice(args, "locked-mode", KNIT_SPACE_LOCKED_MODES));
  set("defaultReplyPolicy", choice(args, "reply-policy", KNIT_REPLY_POLICIES));
  set("maxReplyDepth", intOption(args, "max-reply-depth", 0, 100));
  return body;
}

async function listSpaces(ctx: Context): Promise<{ spaces: ConsoleSpace[]; postTypes: unknown[] }> {
  const api = await ctx.api();
  const siteId = await ctx.siteId();
  return api.manage("GET", `/sites/${encodeURIComponent(siteId)}/spaces`);
}

/** Throws CLI_SPACE_UNKNOWN with close names when the key does not exist */
export function unknownSpace(key: string, keys: string[]): CliError {
  return new CliError("CLI_SPACE_UNKNOWN", `No space "${key}".`, {
    exitCode: EXIT.usage,
    details: { space: key, suggestions: suggest(key, keys), spaces: keys },
  });
}

const spacesList: CommandSpec = {
  path: ["spaces", "list"],
  summary: "List spaces with their post types and settings",
  usage: "knit spaces list",
  output:
    '{ "spaces": [{ "key", "name", "rootType", "replyTypes", "defaultReplyType", "readableBy", "writableBy", "lockedMode", "postCount", "mismatchedPostCount", ... }], "postTypes": [...] }. mismatchedPostCount: posts still of another type; `spaces update <key> --root-type <rootType>` moves them',
  async run(ctx) {
    return { data: await listSpaces(ctx) };
  },
};

const spacesCreate: CommandSpec = {
  path: ["spaces", "create"],
  summary: "Create a space (schema:write)",
  usage:
    "knit spaces create <key> --name <name> [--root-type <type>] [--reply-type <type>]... [...]",
  positionals: 1,
  writes: true,
  options: SETTINGS_OPTIONS,
  examples: ["knit spaces create blog --name Blog --root-type article --reply-type comment"],
  output: '{ "space": { "key", "name", ... } }',
  async run(ctx, args) {
    const key = positional(args, 0, "key");
    const body = { key, ...(await settingsBody(ctx, args)) };
    const siteId = (await ctx.siteSummary()).id;
    if (ctx.dryRun) {
      return {
        data: {
          dryRun: true,
          request: { method: "POST", path: `/manage/sites/${siteId}/spaces`, body },
        },
      };
    }
    const api = await ctx.api();
    const data = await api.manage("POST", `/sites/${encodeURIComponent(siteId)}/spaces`, body);
    return { data, next: ["knit types pull"] };
  },
};

const spacesUpdate: CommandSpec = {
  path: ["spaces", "update"],
  summary:
    "Change a space. --root-type also moves existing posts to that type (even the current one). --confirm-widen and --confirm-migration confirm changes that affect existing posts",
  usage:
    "knit spaces update <key> [--name ...] [--root-type ...] [--readable-by ...] [--confirm-widen] [--confirm-migration <token>] [...]",
  positionals: 1,
  writes: true,
  options: {
    ...SETTINGS_OPTIONS,
    "confirm-widen": {
      type: "boolean",
      description: "Confirm that existing posts become readable by more people",
    },
    "confirm-migration": {
      type: "string",
      description:
        "The confirmationToken from --dry-run: confirms that existing posts moving to the --root-type will be shown differently",
    },
    "confirmed-from-readable-by": {
      type: "string",
      description:
        "With --confirm-widen: readableBy when you checked (from the exit-4 error). The update stops if it changed since",
    },
    "confirmed-from-locked-mode": {
      type: "string",
      description: "With --confirm-widen: lockedMode when you checked (from the exit-4 error)",
    },
  },
  examples: [
    "knit spaces update blog --name Articles",
    "knit spaces update members --readable-by public --confirm-widen",
    "knit spaces update instagram --root-type instagramPost --dry-run",
  ],
  output:
    '{ "space": { ... }, "migrations"? }. Without --confirm-widen a widening change exits 4 with the affected counts; without --confirm-migration posts that would look different exit 4 with details.migrations',
  async run(ctx, args) {
    const key = positional(args, 0, "key");
    const body = await settingsBody(ctx, args);
    const siteId = await ctx.siteId();
    const current = await listSpaces(ctx);
    const space = current.spaces.find((s) => s.key === key);
    if (!space)
      throw unknownSpace(
        key,
        current.spaces.map((s) => s.key),
      );
    const fromReadable = choice(args, "confirmed-from-readable-by", KNIT_SPACE_READABLE_BY);
    const fromLocked = choice(args, "confirmed-from-locked-mode", KNIT_SPACE_LOCKED_MODES);
    if (bool(args, "confirm-widen")) {
      body.confirmWiden = true;
      // Stop if someone changed the settings after the person checked them: the values from the exit-4 error
      // when given, otherwise the ones read just now
      body.confirmedFrom = {
        readableBy: fromReadable ?? space.readableBy,
        lockedMode: fromLocked ?? space.lockedMode,
      };
    }
    const confirmMigration = confirmationOf(args, previewNext(ctx.argv));
    if (confirmMigration) body.confirmMigration = confirmMigration;
    const api = await ctx.api();
    const readsStdin = str(args, "input") === "-";
    if (ctx.dryRun) {
      // The server checks everything (plan, consistency, widening with the affected counts) and writes nothing
      const preview = await api.manage<{
        widens: boolean;
        requiresConfirmation: boolean;
        postCount?: number;
        replyCount?: number;
        migrations?: SpaceMigration[];
        violations?: unknown[];
        confirmationToken?: string | null;
      }>("PATCH", `/sites/${encodeURIComponent(siteId)}/spaces/${encodeURIComponent(key)}`, {
        ...body,
        dryRun: true,
      });
      const flags = [
        ...(preview.requiresConfirmation ? ["--confirm-widen"] : []),
        ...(needsMigrationConfirmation(preview.migrations) &&
        (confirmMigration === undefined ||
          (typeof preview.confirmationToken === "string" &&
            confirmMigration !== preview.confirmationToken))
          ? [CONFIRM_MIGRATION_FLAG]
          : []),
      ];
      const next =
        flags.includes(CONFIRM_MIGRATION_FLAG) && !readsStdin
          ? confirmFlagWith(preview.confirmationToken)
          : null;
      return {
        ...(next
          ? {
              next: [`knit ${ctx.argvForNext(CONFIRM_MIGRATION_FLAG, "--dry-run")} ${next}`],
            }
          : {}),
        data: {
          ...preview,
          ...(preview.migrations ? { migrations: withSummaries(preview.migrations) } : {}),
          current: space,
          ...(flags.length > 0 ? { requiresConfirmation: true, flag: flags[0], flags } : {}),
          request: { method: "PATCH", path: `/manage/sites/${siteId}/spaces/${key}`, body },
        },
      };
    }
    // The retry keeps the settings the person saw, so a change made meanwhile stops it (SPACE_SETTINGS_CHANGED)
    const retry = readsStdin
      ? undefined
      : `knit ${ctx.argvForNext()} --confirm-widen --confirmed-from-readable-by ${space.readableBy} --confirmed-from-locked-mode ${space.lockedMode}`;
    // The API asks for one confirmation at a time: the second retry keeps the flags already given
    const retryMigration = (details: Record<string, unknown>) => {
      const flag = confirmFlagWith(details.confirmationToken);
      return readsStdin || !flag
        ? undefined
        : `knit ${ctx.argvForNext(CONFIRM_MIGRATION_FLAG)} ${flag}`;
    };
    const data = await withConfirmFlag(
      "POST_TYPE_MIGRATION_UNCONFIRMED",
      CONFIRM_MIGRATION_FLAG,
      retryMigration,
      () =>
        withConfirmFlag("SPACE_WIDEN_UNCONFIRMED", "--confirm-widen", retry, () =>
          api.manage<{ space: unknown; migrations?: SpaceMigration[] }>(
            "PATCH",
            `/sites/${encodeURIComponent(siteId)}/spaces/${encodeURIComponent(key)}`,
            body,
          ),
        ),
    );
    if (data.migrations) return { data: { ...data, migrations: withSummaries(data.migrations) } };
    // An API without migrations ignores what it does not know and changes only the type
    if (body.rootType !== undefined) {
      return {
        data: {
          ...data,
          warnings: [
            "The API did not report migrations: it may be older than this CLI, and existing posts were not moved to the new type. Update the API and run the command again.",
          ],
        },
      };
    }
    return { data };
  },
};

const spacesDelete: CommandSpec = {
  path: ["spaces", "delete"],
  summary: "Delete a space. A space with posts needs --confirm (its posts are deleted too)",
  usage: "knit spaces delete <key> [--confirm]",
  positionals: 1,
  writes: true,
  options: {
    confirm: { type: "boolean", description: "Also delete the space's posts" },
  },
  output: '{ "ok": true }. Without --confirm a space with posts exits 4 with details.postCount',
  async run(ctx, args) {
    const key = positional(args, 0, "key");
    const siteId = await ctx.siteId();
    const current = await listSpaces(ctx);
    const space = current.spaces.find((s) => s.key === key);
    if (!space)
      throw unknownSpace(
        key,
        current.spaces.map((s) => s.key),
      );
    if (ctx.dryRun) {
      const needsConfirm = space.postCount > 0 && !bool(args, "confirm");
      return {
        data: {
          dryRun: true,
          space: key,
          postsDeleted: space.postCount,
          ...(needsConfirm ? { requiresConfirmation: true, flag: "--confirm" } : {}),
        },
      };
    }
    const api = await ctx.api();
    const retry = `knit spaces delete ${key} --confirm`;
    const data = await withConfirmFlag("SPACE_NOT_EMPTY", "--confirm", retry, () =>
      api.manage(
        "DELETE",
        `/sites/${encodeURIComponent(siteId)}/spaces/${encodeURIComponent(key)}`,
        undefined,
        { query: { confirm: bool(args, "confirm") ? "true" : undefined } },
      ),
    );
    return { data };
  },
};

export const spaceCommands = [spacesList, spacesCreate, spacesUpdate, spacesDelete];
