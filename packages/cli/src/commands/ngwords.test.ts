import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CliIO } from "../io";
import { run } from "../main";

let home: string;

beforeEach(async () => {
  home = await mkdtemp(path.join(tmpdir(), "knit-cli-ngwords-"));
});

afterEach(async () => {
  await rm(home, { recursive: true, force: true });
});

interface Sent {
  method: string;
  url: string;
  body: unknown;
}

/** Runs a command against a fake API that holds the NG word list of one site */
async function cli(
  argv: string[],
  { words = [], stdin = "", site = "s1" }: { words?: string[]; stdin?: string; site?: string } = {},
) {
  let stored = words;
  const sent: Sent[] = [];
  const out = { stdout: "", stderr: "" };
  const fetchImpl: typeof fetch = async (url, init) => {
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    sent.push({ method, url: String(url), body });
    if (method === "PUT") stored = (body as { ngWords: string[] }).ngWords;
    return Response.json({ ngWords: stored });
  };
  const io: CliIO = {
    stdout: (t) => {
      out.stdout += t;
    },
    stderr: (t) => {
      out.stderr += t;
    },
    env: {
      XDG_CONFIG_HOME: home,
      KNIT_TOKEN: "kcli_test",
      KNIT_API_URL: "https://api.example.com",
    },
    cwd: home,
    stdoutIsTTY: false,
    fetch: fetchImpl,
    readStdin: async () => stdin,
    sleep: async () => undefined,
    now: () => new Date(),
    homeDir: home,
  };
  const code = await run([...argv, "--site", site], io);
  return {
    code,
    sent,
    puts: sent.filter((request) => request.method === "PUT"),
    data: out.stdout ? JSON.parse(out.stdout) : undefined,
    error: code === 0 ? undefined : JSON.parse(out.stderr),
  };
}

const URL_S1 = "https://api.example.com/manage/sites/s1/ng-words";

const set = (input: unknown, words: string[] = ["old"]) =>
  cli(["ngwords", "set", "--input", "-"], { words, stdin: JSON.stringify(input) });

describe("knit ngwords list", () => {
  it("gets the list", async () => {
    const res = await cli(["ngwords", "list"], { words: ["spam", "casino"] });
    expect(res.code).toBe(0);
    expect(res.sent).toEqual([{ method: "GET", url: URL_S1, body: undefined }]);
    expect(res.data).toMatchObject({ ngWords: ["spam", "casino"] });
  });

  it("URL-encodes the site id", async () => {
    const res = await cli(["ngwords", "list"], { site: "a/b ?c" });
    expect(res.sent[0]?.url).toBe("https://api.example.com/manage/sites/a%2Fb%20%3Fc/ng-words");
  });
});

describe("knit ngwords add", () => {
  it("keeps the existing words and drops duplicates", async () => {
    const res = await cli(
      ["ngwords", "add", "--word", "casino", "--word", " spam ", "--word", "casino"],
      { words: ["spam"] },
    );
    expect(res.code).toBe(0);
    expect(res.puts).toEqual([
      { method: "PUT", url: URL_S1, body: { ngWords: ["spam", "casino"] } },
    ]);
    expect(res.data).toMatchObject({ ngWords: ["spam", "casino"] });
  });

  it("needs --word", async () => {
    const res = await cli(["ngwords", "add"]);
    expect(res.code).toBe(2);
    expect(res.error.code).toBe("CLI_USAGE");
    expect(res.sent).toEqual([]);
  });
});

describe("knit ngwords remove", () => {
  it("removes only the given words and ignores ones that are not listed", async () => {
    const res = await cli(["ngwords", "remove", "--word", " casino ", "--word", "missing"], {
      words: ["spam", "casino", "loan"],
    });
    expect(res.code).toBe(0);
    expect(res.puts.map((request) => request.body)).toEqual([{ ngWords: ["spam", "loan"] }]);
  });

  it("needs --word", async () => {
    const res = await cli(["ngwords", "remove"]);
    expect(res.code).toBe(2);
    expect(res.error.code).toBe("CLI_USAGE");
    expect(res.sent).toEqual([]);
  });
});

describe("knit ngwords set", () => {
  it("replaces the whole list, so the existing words are gone", async () => {
    const res = await set(["new"], ["old", "older"]);
    expect(res.code).toBe(0);
    expect(res.puts.map((request) => request.body)).toEqual([{ ngWords: ["new"] }]);
    expect(res.data.ngWords).toEqual(["new"]);
  });

  it("trims words and drops duplicates", async () => {
    const res = await set(["  spam ", "spam", "casino\n"]);
    expect(res.puts[0]?.body).toEqual({ ngWords: ["spam", "casino"] });
  });

  it.each([
    ["an object", { ngWords: ["spam"] }],
    ["a string", "spam"],
    ["an array with a non-string", ["spam", 1]],
    ["an empty word", [""]],
    ["a blank word", ["   "]],
    ["a word of 101 characters", ["a".repeat(101)]],
    ["501 words", Array.from({ length: 501 }, (_, i) => `w${i}`)],
  ])("refuses %s without sending it", async (_name, input) => {
    const res = await set(input);
    expect(res.code).toBe(2);
    expect(res.error.code).toBe("CLI_INPUT_INVALID");
    expect(res.puts).toEqual([]);
  });

  it("accepts the limits: 500 words, and 100 characters after trimming", async () => {
    const many = Array.from({ length: 500 }, (_, i) => `w${i}`);
    expect((await set(many)).code).toBe(0);
    const long = await set([` ${"a".repeat(100)} `]);
    expect(long.puts[0]?.body).toEqual({ ngWords: ["a".repeat(100)] });
  });

  it("needs --input", async () => {
    const res = await cli(["ngwords", "set"]);
    expect(res.code).toBe(2);
    expect(res.error.code).toBe("CLI_USAGE");
    expect(res.sent).toEqual([]);
  });
});

describe("--dry-run", () => {
  it.each([
    [["add", "--word", "new"], ["a", "b", "new"], ["new"], []],
    [["remove", "--word", "a"], ["b"], [], ["a"]],
    [["set", "--input", "-"], ["b", "c"], ["c"], ["a"]],
  ])("%j sends no PUT and returns the difference", async (args, after, added, removed) => {
    const res = await cli(["ngwords", ...args, "--dry-run"], {
      words: ["a", "b"],
      stdin: '["b", "c"]',
    });
    expect(res.code).toBe(0);
    expect(res.sent.map((request) => request.method)).toEqual(["GET"]);
    expect(res.data).toMatchObject({
      dryRun: true,
      request: { method: "PUT", path: "/manage/sites/s1/ng-words", body: { ngWords: after } },
      added,
      removed,
    });
  });
});
