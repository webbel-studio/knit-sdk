import { type CommandSpec, type Context, list, str } from "../command";
import { CliError, EXIT } from "../errors";

/** Same limits as the API (`ngWordsSchema`) */
const MAX_WORDS = 500;
const MAX_WORD_LENGTH = 100;

async function siteIdAndPath(ctx: Context): Promise<{ siteId: string; path: string }> {
  const siteId = await ctx.siteId();
  return { siteId, path: `/sites/${encodeURIComponent(siteId)}/ng-words` };
}

async function current(ctx: Context): Promise<string[]> {
  const { path } = await siteIdAndPath(ctx);
  const api = await ctx.api();
  return (await api.manage<{ ngWords: string[] }>("GET", path)).ngWords;
}

function checkWords(words: string[]): string[] {
  const trimmed = words.map((word) => word.trim());
  if (trimmed.some((word) => word === "" || word.length > MAX_WORD_LENGTH)) {
    throw new CliError(
      "CLI_INPUT_INVALID",
      `Each word must be 1-${MAX_WORD_LENGTH} characters long.`,
      { exitCode: EXIT.usage },
    );
  }
  const unique = [...new Set(trimmed)];
  if (unique.length > MAX_WORDS) {
    throw new CliError("CLI_INPUT_INVALID", `At most ${MAX_WORDS} words are allowed.`, {
      exitCode: EXIT.usage,
      details: { count: unique.length },
    });
  }
  return unique;
}

/** Sends the new list (or, with --dry-run, only shows it) */
async function replace(ctx: Context, before: string[], after: string[]) {
  const { path } = await siteIdAndPath(ctx);
  if (ctx.dryRun) {
    return {
      data: {
        dryRun: true,
        request: { method: "PUT", path: `/manage${path}`, body: { ngWords: after } },
        added: after.filter((word) => !before.includes(word)),
        removed: before.filter((word) => !after.includes(word)),
      },
    };
  }
  const api = await ctx.api();
  return { data: await api.manage("PUT", path, { ngWords: after }), next: ["knit ngwords list"] };
}

const ngwordsList: CommandSpec = {
  path: ["ngwords", "list"],
  summary: "List the NG words (posts and replies containing one are rejected). Needs schema:write",
  usage: "knit ngwords list",
  output: '{ "ngWords": ["..."] }',
  async run(ctx) {
    return { data: { ngWords: await current(ctx) } };
  },
};

const ngwordsAdd: CommandSpec = {
  path: ["ngwords", "add"],
  summary: "Add NG words (keeps the existing ones)",
  usage: "knit ngwords add --word <text> [--word <text> ...]",
  writes: true,
  options: { word: { type: "string", multiple: true, description: "A word to add" } },
  examples: ["knit ngwords add --word spam --word casino"],
  output: '{ "ngWords": ["..."] }',
  async run(ctx, args) {
    const words = list(args, "word");
    if (words.length === 0) {
      throw new CliError("CLI_USAGE", "--word is required.", { exitCode: EXIT.usage });
    }
    const before = await current(ctx);
    return replace(ctx, before, checkWords([...before, ...words]));
  },
};

const ngwordsRemove: CommandSpec = {
  path: ["ngwords", "remove"],
  summary: "Remove NG words (words that are not in the list are ignored)",
  usage: "knit ngwords remove --word <text> [--word <text> ...]",
  writes: true,
  options: { word: { type: "string", multiple: true, description: "A word to remove" } },
  output: '{ "ngWords": ["..."] }',
  async run(ctx, args) {
    const words = list(args, "word").map((word) => word.trim());
    if (words.length === 0) {
      throw new CliError("CLI_USAGE", "--word is required.", { exitCode: EXIT.usage });
    }
    const before = await current(ctx);
    return replace(
      ctx,
      before,
      before.filter((word) => !words.includes(word)),
    );
  },
};

const ngwordsSet: CommandSpec = {
  path: ["ngwords", "set"],
  summary: "Replace the whole list with a JSON array of strings (a file, or - for stdin)",
  usage: "knit ngwords set --input <file|->",
  writes: true,
  options: { input: { type: "string", description: 'JSON file: ["word", ...]' } },
  examples: ["echo '[\"spam\"]' | knit ngwords set --input -"],
  output: '{ "ngWords": ["..."] }',
  async run(ctx, args) {
    const file = str(args, "input");
    if (!file) throw new CliError("CLI_USAGE", "--input is required.", { exitCode: EXIT.usage });
    const value = await ctx.readJson(file);
    if (!Array.isArray(value) || value.some((word) => typeof word !== "string")) {
      throw new CliError("CLI_INPUT_INVALID", "The input must be a JSON array of strings.", {
        exitCode: EXIT.usage,
        details: { file },
      });
    }
    const before = await current(ctx);
    return replace(ctx, before, checkWords(value as string[]));
  },
};

export const ngwordsCommands: CommandSpec[] = [ngwordsList, ngwordsAdd, ngwordsRemove, ngwordsSet];
