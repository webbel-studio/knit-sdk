import { hostname } from "node:os";
import path from "node:path";
import { Api } from "../api";
import { type CommandSpec, bool, positional } from "../command";
import { type StoredApi, loadApiState, updateApiState, writeProject } from "../config";
import { CliError, EXIT } from "../errors";

const ENV_TOKEN_WARNING =
  "KNIT_TOKEN is set and is used instead of the saved login. Unset KNIT_TOKEN to use the new token.";
const CLIENT_NAME_MAX_LENGTH = 80;

interface DeviceCodeResponse {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  expiresAt: string;
  interval: number;
}

interface TokenResponse {
  token: string;
  tokenId: string;
  name: string;
  scopes: string[];
  siteId: string | null;
  expiresAt: string | null;
}

type Pending = NonNullable<StoredApi["pendingLogin"]>;

const login: CommandSpec = {
  path: ["login"],
  usesSite: false,
  summary: "Sign in through the browser (device authorization)",
  usage: "knit login [--no-wait | --wait] [--restart]",
  options: {
    "no-wait": {
      type: "boolean",
      description:
        "Do not wait: print the URL and code (or finish a login that was approved meanwhile) and exit at once. The default when stdout is not a terminal",
    },
    wait: {
      type: "boolean",
      description: "Wait up to 10 minutes for the approval even when stdout is not a terminal",
    },
    restart: {
      type: "boolean",
      description: "Discard a pending login and start a new one",
    },
  },
  examples: [
    "knit login             # at a terminal: waits until the browser approves",
    "knit login --no-wait   # agents (the default without a terminal): returns status pending; ask the person to approve, then run it again",
  ],
  output:
    '{ "status": "logged_in", "apiUrl", "tokenName", "scopes": [...], "siteId": null | "...", "expiresAt", "envTokenSet" } or { "status": "pending", "apiUrl", "verificationUri", "userCode", "expiresAt", "retryAfterSeconds", "envTokenSet" }. While waiting in JSON mode, stderr gets one line { "event": "login_pending", "verificationUri", "userCode" }',
  async run(ctx, args) {
    const api = await ctx.api();
    // Without a terminal (agents, scripts) waiting would only block: --no-wait is the default there
    if (bool(args, "no-wait") && bool(args, "wait")) {
      throw new CliError("CLI_USAGE", "Use either --wait or --no-wait, not both.", {
        exitCode: EXIT.usage,
      });
    }
    const noWait = bool(args, "no-wait") || (!ctx.io.stdoutIsTTY && !bool(args, "wait"));
    const state = await loadApiState(ctx.io, api.apiUrl);
    let pending: Pending | undefined = bool(args, "restart") ? undefined : state.pendingLogin;
    if (pending && new Date(pending.expiresAt).getTime() <= ctx.io.now().getTime()) {
      pending = undefined;
    }
    const resumed = pending !== undefined;
    if (!pending) {
      const created = await api.manage<DeviceCodeResponse>(
        "POST",
        "/device/code",
        { clientName: `${Api.clientName()} on ${hostname()}`.slice(0, CLIENT_NAME_MAX_LENGTH) },
        { auth: false },
      );
      pending = {
        deviceCode: created.deviceCode,
        userCode: created.userCode,
        verificationUri: created.verificationUri,
        expiresAt: created.expiresAt,
        interval: created.interval,
      };
      const saved = pending;
      await updateApiState(ctx.io, api.apiUrl, (current) => ({ ...current, pendingLogin: saved }));
    }
    let interval = pending.interval ?? 5;
    const envTokenSet = Boolean(ctx.io.env.KNIT_TOKEN?.trim());
    const pendingResult = (p: Pending) => ({
      data: {
        status: "pending",
        apiUrl: api.apiUrl,
        verificationUri: p.verificationUri,
        userCode: p.userCode,
        expiresAt: p.expiresAt,
        // Wait at least this long before running `knit login --no-wait` again
        retryAfterSeconds: interval,
        envTokenSet,
        ...(envTokenSet ? { warning: ENV_TOKEN_WARNING } : {}),
        message: `Ask a person to open ${p.verificationUri}, enter the code ${p.userCode} and approve. Then run \`knit login --no-wait\` again.`,
      },
      next: ["knit login --no-wait"],
    });
    // A new request cannot be approved yet: return at once without polling
    if (noWait && !resumed) return pendingResult(pending);
    if (!noWait) {
      ctx.progress(
        `Open ${pending.verificationUri} and enter the code ${pending.userCode}.\nApprove it only if you started this login. Choose the operations to allow there.`,
        {
          event: "login_pending",
          verificationUri: pending.verificationUri,
          userCode: pending.userCode,
          expiresAt: pending.expiresAt,
        },
      );
    }

    const finish = async (issued: TokenResponse) => {
      await updateApiState(ctx.io, api.apiUrl, (current) => ({
        ...current,
        pendingLogin: undefined,
        login: {
          token: issued.token,
          tokenId: issued.tokenId,
          scopes: issued.scopes,
          siteId: issued.siteId,
          expiresAt: issued.expiresAt,
        },
      }));
      api.setToken(issued.token);
      return {
        data: {
          status: "logged_in",
          apiUrl: api.apiUrl,
          tokenName: issued.name,
          scopes: issued.scopes,
          siteId: issued.siteId,
          expiresAt: issued.expiresAt,
          envTokenSet,
          ...(envTokenSet ? { warning: ENV_TOKEN_WARNING } : {}),
        },
        next: ["knit whoami", "knit sites list"],
      };
    };
    const clearPending = () =>
      updateApiState(ctx.io, api.apiUrl, (current) => ({ ...current, pendingLogin: undefined }));

    const deadline = new Date(pending.expiresAt).getTime();
    for (let first = true; ; first = false) {
      // Wait one interval before the first poll of a new request (the server refuses faster polling)
      if (!first || !resumed) await ctx.io.sleep(interval * 1000);
      try {
        const issued = await api.manage<TokenResponse>(
          "POST",
          "/device/token",
          { deviceCode: pending.deviceCode },
          { auth: false },
        );
        return await finish(issued);
      } catch (error) {
        if (!(error instanceof CliError)) throw error;
        if (error.code === "CLI_DEVICE_SLOW_DOWN") {
          interval =
            error.retryAfterSeconds !== undefined
              ? Math.max(error.retryAfterSeconds, 1)
              : interval + 5;
          // Keep the server's interval (or backoff) for the next `knit login --no-wait`
          const slower = { ...pending, interval };
          await updateApiState(ctx.io, api.apiUrl, (current) => ({
            ...current,
            pendingLogin: slower,
          }));
        } else if (error.code !== "CLI_DEVICE_AUTHORIZATION_PENDING") {
          if (
            error.code === "CLI_DEVICE_ACCESS_DENIED" ||
            error.code === "CLI_DEVICE_CODE_EXPIRED" ||
            error.code === "CLI_DEVICE_CODE_INVALID"
          ) {
            await clearPending();
          }
          throw error;
        }
      }
      if (noWait) return pendingResult(pending);
      if (ctx.io.now().getTime() + interval * 1000 > deadline) {
        await clearPending();
        throw new CliError("CLI_DEVICE_CODE_EXPIRED", "The login request expired before approval.");
      }
    }
  },
};

const logout: CommandSpec = {
  path: ["logout"],
  usesSite: false,
  summary: "Revoke the saved token and forget it",
  usage: "knit logout",
  output: '{ "apiUrl", "revoked": true | false, "envTokenSet" }. Also forgets a pending login',
  writes: true,
  async run(ctx) {
    const api = await ctx.api();
    const state = await loadApiState(ctx.io, api.apiUrl);
    if (ctx.dryRun) {
      return {
        data: {
          dryRun: true,
          apiUrl: api.apiUrl,
          wouldRevoke: Boolean(state.login),
          wouldForgetPendingLogin: Boolean(state.pendingLogin),
        },
      };
    }
    let revoked = false;
    if (state.login) {
      api.setToken(state.login.token);
      try {
        await api.manage("DELETE", "/me/token");
        revoked = true;
      } catch (error) {
        // An already revoked or expired token: forget it all the same
        if (!(error instanceof CliError) || error.exitCode !== EXIT.auth) throw error;
      }
    }
    await updateApiState(ctx.io, api.apiUrl, (current) => ({
      ...current,
      login: undefined,
      pendingLogin: undefined,
    }));
    const envTokenSet = Boolean(ctx.io.env.KNIT_TOKEN?.trim());
    return {
      data: {
        apiUrl: api.apiUrl,
        revoked,
        envTokenSet,
        ...(envTokenSet
          ? {
              warning:
                "KNIT_TOKEN is still set in the environment and still works. Unset it as well.",
            }
          : {}),
      },
    };
  },
};

interface MeResponse {
  user: { id: string; name: string };
  token: {
    id: string;
    name: string;
    scopes: string[];
    siteId: string | null;
    expiresAt: string | null;
    createdAt: string;
  };
  sites: { id: string; name: string; role: string; capabilities: string[] }[];
}

const whoami: CommandSpec = {
  path: ["whoami"],
  usesSite: false,
  summary: "Show the account, the token's scopes and target site, and what it can do per site",
  usage: "knit whoami",
  output:
    '{ "apiUrl", "tokenSource": "env" | "file", "user": { "id", "name" }, "token": { "scopes", "siteId", "expiresAt" }, "sites": [{ "id", "name", "role", "capabilities" }] }',
  async run(ctx) {
    const api = await ctx.api();
    const me = await api.manage<MeResponse>("GET", "/me");
    return { data: { apiUrl: api.apiUrl, tokenSource: api.tokenSource, ...me } };
  },
};

const link: CommandSpec = {
  path: ["link"],
  usesSite: false,
  summary: "Connect the working directory to a site (writes knit.json in it, never in a parent)",
  usage: "knit link <siteId>",
  positionals: 1,
  writes: true,
  examples: ["knit sites list", "knit link site_123"],
  output: '{ "file": "/path/knit.json", "siteId", "siteName" }',
  async run(ctx, args) {
    const siteId = positional(args, 0, "siteId");
    const api = await ctx.api();
    const { site } = await api.manage<{ site: { id: string; name: string } }>(
      "GET",
      `/sites/${encodeURIComponent(siteId)}`,
    );
    // Always the working directory: a knit.json in a parent (another project of a monorepo) is not changed
    const dir = ctx.io.cwd;
    const existing = await ctx.project();
    const sameDir = existing?.dir === dir;
    const config = { ...(sameDir ? existing.config : {}), siteId: site.id };
    const file = path.join(dir, "knit.json");
    const shadows = existing && !sameDir ? path.join(existing.dir, "knit.json") : undefined;
    if (ctx.dryRun) {
      return { data: { dryRun: true, file, config, ...(shadows ? { shadows } : {}) } };
    }
    await writeProject(dir, config);
    return {
      data: { file, siteId: site.id, siteName: site.name, ...(shadows ? { shadows } : {}) },
      next: ["knit types pull", "knit spaces list"],
    };
  },
};

export const authCommands = [login, logout, whoami, link];
