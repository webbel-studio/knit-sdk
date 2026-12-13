import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mergeBookmarks, resolveApiUrl } from "./config";
import type { CliIO } from "./io";
import { jsonLines, lineOf } from "./jsonLocate";
import { COMMANDS, keepSite, run } from "./main";
import { suggest } from "./suggest";

let home: string;

beforeEach(async () => {
  home = await mkdtemp(path.join(tmpdir(), "knit-cli-unit-"));
});

afterEach(async () => {
  await rm(home, { recursive: true, force: true });
});

function io(fetchImpl: typeof fetch, env: Record<string, string> = {}) {
  const out = { stdout: "", stderr: "" };
  const value: CliIO = {
    stdout: (t) => {
      out.stdout += t;
    },
    stderr: (t) => {
      out.stderr += t;
    },
    env: { XDG_CONFIG_HOME: home, ...env },
    cwd: home,
    stdoutIsTTY: false,
    fetch: fetchImpl,
    readStdin: async () => "",
    sleep: async () => undefined,
    now: () => new Date(),
    homeDir: home,
  };
  return { io: value, out };
}

describe("API URL", () => {
  it("defaults to the Knit API and accepts https or localhost http only", () => {
    expect(resolveApiUrl({})).toBe("https://api.knit.webbel.net");
    expect(resolveApiUrl({ KNIT_API_URL: "http://localhost:8787/" })).toBe("http://localhost:8787");
    expect(() => resolveApiUrl({ KNIT_API_URL: "http://example.com" })).toThrow();
    expect(() => resolveApiUrl({ KNIT_API_URL: "https://u:p@example.com" })).toThrow();
  });

  it("does not follow redirects (the token could go elsewhere)", async () => {
    const seen: RequestInit[] = [];
    const { io: cli, out } = io(
      async (_url, init) => {
        seen.push(init ?? {});
        return new Response(null, { status: 302, headers: { Location: "https://evil.example" } });
      },
      { KNIT_TOKEN: "kcli_test" },
    );
    const code = await run(["whoami"], cli);
    expect(code).toBe(1);
    expect(JSON.parse(out.stderr).code).toBe("CLI_REDIRECT_REFUSED");
    expect(seen[0]?.redirect).toBe("manual");
  });

  it("sends KNIT_TOKEN only as a bearer token to the configured URL", async () => {
    const urls: string[] = [];
    const { io: cli } = io(
      async (url, init) => {
        urls.push(String(url));
        expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer kcli_test");
        return Response.json({ user: { id: "u", name: "n" }, token: {}, sites: [] });
      },
      { KNIT_TOKEN: "kcli_test", KNIT_API_URL: "https://api.example.com" },
    );
    expect(await run(["whoami"], cli)).toBe(0);
    expect(urls).toEqual(["https://api.example.com/manage/me"]);
  });
});

describe("bookmarks", () => {
  it("merges per DB key, newer first", () => {
    expect(mergeBookmarks("c=0001;0=00aa", "0=00bb;1=00cc")).toBe("c=0001;0=00bb;1=00cc");
    expect(mergeBookmarks(undefined, "bad")).toBeUndefined();
  });
});

describe("helpers", () => {
  it("locates JSON paths by line", () => {
    const lines = jsonLines(
      '{\n  "types": [\n    { "key": "a" },\n    {\n      "key": "b"\n    }\n  ]\n}',
    );
    expect(lineOf(lines, "types[1].key")).toBe(5);
    expect(lineOf(lines, "types[1].fields[0]")).toBe(4);
  });

  it("suggests close names", () => {
    expect(suggest("defualt", ["default", "news"])).toEqual(["default"]);
  });
});

describe("commands", () => {
  it("every command has a summary, usage and output shape; writes take --dry-run", async () => {
    for (const spec of COMMANDS) {
      expect(spec.summary, spec.path.join(" ")).toBeTruthy();
      expect(spec.output, spec.path.join(" ")).toBeTruthy();
      const { io: cli, out } = io(async () => new Response(null, { status: 500 }));
      expect(await run([...spec.path, "--help"], cli)).toBe(0);
      expect(out.stdout.includes("--dry-run")).toBe(spec.writes === true);
    }
  });

  it("exits 3 with CLI_NOT_LOGGED_IN and no request when there is no token", async () => {
    let called = false;
    const { io: cli, out } = io(async () => {
      called = true;
      return new Response(null);
    });
    expect(await run(["sites", "list"], cli)).toBe(3);
    expect(JSON.parse(out.stderr)).toMatchObject({
      code: "CLI_NOT_LOGGED_IN",
      next: ["knit login --no-wait"],
    });
    expect(called).toBe(false);
  });
});

describe("flags and values", () => {
  it("`knit guide` stays Markdown when piped, and is JSON only with --json", async () => {
    const piped = io(async () => new Response(null, { status: 500 }));
    expect(await run(["guide"], piped.io)).toBe(0);
    expect(piped.out.stdout.startsWith("# Using the Knit CLI")).toBe(true);
    const json = io(async () => new Response(null, { status: 500 }));
    expect(await run(["guide", "--json"], json.io)).toBe(0);
    expect(JSON.parse(json.out.stdout).guide).toBe(piped.out.stdout);
  });

  it("a flag-like value is not the flag, and `knit help` keeps values named help", async () => {
    const terminal = io(async () => new Response(null, { status: 500 }));
    terminal.io.stdoutIsTTY = true;
    // `--json` here is the value of --site, so the error stays in the terminal format
    expect(await run(["guide", "--site", "--json"], terminal.io)).toBe(2);
    expect(terminal.out.stderr).toContain('\n  "code"');
    const help = io(async () => new Response(null, { status: 500 }));
    expect(await run(["help", "posts", "get"], help.io)).toBe(0);
    expect(help.out.stdout).toContain("knit posts get");
    const ver = io(async () => new Response(null, { status: 500 }));
    expect(await run(["--json", "--version"], ver.io)).toBe(0);
    expect(JSON.parse(ver.out.stdout)).toMatchObject({ version: expect.any(String) });
  });
});

describe("keepSite", () => {
  it("adds --site only to commands that use a site, quoting when needed", () => {
    expect(
      keepSite(
        ["knit types pull", "knit link x", "knit sites list", "knit posts list --site a"],
        "s1",
      ),
    ).toEqual([
      "knit types pull --site s1",
      "knit link x",
      "knit sites list",
      "knit posts list --site a",
    ]);
    expect(keepSite(["knit types pull"], "a b")).toEqual(["knit types pull --site 'a b'"]);
    expect(keepSite(["knit types pull"], undefined)).toEqual(["knit types pull"]);
  });
});
