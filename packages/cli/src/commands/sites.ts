import { type CommandSpec, bool, list, requireStr, str } from "../command";
import { CliError, EXIT } from "../errors";

const sitesList: CommandSpec = {
  path: ["sites", "list"],
  usesSite: false,
  summary: "List the sites this token can use",
  usage: "knit sites list",
  output: '{ "sites": [{ "id", "name", "publishableKey", "status", "role", "capabilities" }] }',
  async run(ctx) {
    const api = await ctx.api();
    const data = await api.manage<{ sites: unknown[] }>("GET", "/sites");
    return {
      data,
      // Runnable commands only: one `knit link` per site (first 10)
      next: (data.sites as { id: string }[]).slice(0, 10).map((site) => `knit link ${site.id}`),
    };
  },
};

const sitesGet: CommandSpec = {
  path: ["sites", "get"],
  summary: "Show a site (allowed origins and redirect URIs need the site:read scope)",
  usage: "knit sites get [siteId]",
  positionals: 1,
  output:
    '{ "site": { "id", "name", "publishableKey", "status", "role", "capabilities", "allowedOrigins"?, "allowedRedirectUris"? } }',
  async run(ctx, args) {
    const api = await ctx.api();
    const id = args.positionals[0] ?? (await ctx.siteId());
    return { data: await api.manage("GET", `/sites/${encodeURIComponent(id)}`) };
  },
};

const sitesCreate: CommandSpec = {
  path: ["sites", "create"],
  usesSite: false,
  summary: "Create a site (needs site:config on an all-sites token). No secret key is issued",
  usage: "knit sites create --name <name> [--origin <url>] [--redirect-uri <url>]",
  writes: true,
  options: {
    name: { type: "string", description: "Site name" },
    origin: {
      type: "string",
      description: "Allowed origin of the host site (https://example.com)",
    },
    "redirect-uri": { type: "string", description: "Allowed redirect URI for sign-in" },
  },
  examples: ['knit sites create --name "My blog" --origin https://blog.example.com'],
  output: '{ "site": { "id", "name", "publishableKey", ... } }',
  async run(ctx, args) {
    const body = {
      name: requireStr(args, "name"),
      ...(str(args, "origin") ? { origin: str(args, "origin") } : {}),
      ...(str(args, "redirect-uri") ? { redirectUri: str(args, "redirect-uri") } : {}),
    };
    const api = await ctx.api();
    if (ctx.dryRun) {
      // Check that the token works (the same check every other dry run gets from reading the site)
      await api.manage("GET", "/me");
      return { data: { dryRun: true, request: { method: "POST", path: "/manage/sites", body } } };
    }
    const data = await api.manage<{ site: { id: string } }>("POST", "/sites", body);
    return { data, next: [`knit link ${data.site.id}`] };
  },
};

function originsCommand(action: "add" | "remove"): CommandSpec {
  return {
    path: ["sites", "origins", action],
    summary: `${action === "add" ? "Add" : "Remove"} allowed origins or redirect URIs (site:config)`,
    usage: `knit sites origins ${action} [--origin <url>]... [--redirect-uri <url>]...`,
    writes: true,
    options: {
      origin: { type: "string", multiple: true, description: "Origin (repeatable)" },
      "redirect-uri": { type: "string", multiple: true, description: "Redirect URI (repeatable)" },
    },
    examples: [`knit sites origins ${action} --origin https://blog.example.com`],
    output: '{ "site": { "allowedOrigins": [...], "allowedRedirectUris": [...] } }',
    async run(ctx, args) {
      const origins = list(args, "origin");
      const redirects = list(args, "redirect-uri");
      if (origins.length === 0 && redirects.length === 0) {
        throw new CliError("CLI_USAGE", "Give at least one --origin or --redirect-uri.", {
          exitCode: EXIT.usage,
        });
      }
      const body =
        action === "add"
          ? { addOrigins: origins, addRedirectUris: redirects }
          : { removeOrigins: origins, removeRedirectUris: redirects };
      const id = (await ctx.siteSummary()).id;
      if (ctx.dryRun) {
        return {
          data: { dryRun: true, request: { method: "PATCH", path: `/manage/sites/${id}`, body } },
        };
      }
      const api = await ctx.api();
      return { data: await api.manage("PATCH", `/sites/${encodeURIComponent(id)}`, body) };
    },
  };
}

const sitesRevalidate: CommandSpec = {
  path: ["sites", "revalidate"],
  summary: "Purge the site's cache, or send a test notification with --test (site:config, owner)",
  usage: "knit sites revalidate [siteId] [--test]",
  positionals: 1,
  writes: true,
  options: {
    test: { type: "boolean", description: "Send a test notification only (purges nothing)" },
  },
  examples: ["knit sites revalidate site_123", "knit sites revalidate site_123 --test"],
  output: '{ "ok": true } (without --test, the purge is queued and sent in about a minute)',
  async run(ctx, args) {
    const api = await ctx.api();
    const id = args.positionals[0] ?? (await ctx.siteId());
    const site = `/sites/${encodeURIComponent(id)}`;
    const path = `${site}/revalidation/${bool(args, "test") ? "test" : "purge-all"}`;
    if (ctx.dryRun) {
      await api.manage("GET", site);
      return { data: { dryRun: true, request: { method: "POST", path: `/manage${path}` } } };
    }
    return { data: await api.manage("POST", path) };
  },
};

export const siteCommands = [
  sitesList,
  sitesGet,
  sitesCreate,
  originsCommand("add"),
  originsCommand("remove"),
  sitesRevalidate,
];
