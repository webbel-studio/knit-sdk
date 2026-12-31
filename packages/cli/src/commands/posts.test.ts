import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CliIO } from "../io";
import { run } from "../main";

let home: string;

beforeEach(async () => {
  home = await mkdtemp(path.join(tmpdir(), "knit-cli-posts-"));
});

afterEach(async () => {
  await rm(home, { recursive: true, force: true });
});

/** Runs `knit posts get` and returns the URL it read the post from */
async function postUrlOf(argv: string[]) {
  const urls: URL[] = [];
  const fetchImpl: typeof fetch = async (url) => {
    urls.push(new URL(String(url)));
    return Response.json({
      site: { id: "s1", publishableKey: "pk_live_test" },
      post: { id: "pst_1" },
      spaces: [{ key: "blog", name: "Blog" }],
    });
  };
  const io: CliIO = {
    stdout: () => {},
    stderr: () => {},
    env: {
      XDG_CONFIG_HOME: home,
      KNIT_TOKEN: "kcli_test",
      KNIT_API_URL: "https://api.example.com",
    },
    cwd: home,
    stdoutIsTTY: false,
    fetch: fetchImpl,
    readStdin: async () => "",
    sleep: async () => undefined,
    now: () => new Date(),
    homeDir: home,
  };
  expect(await run(["posts", "get", ...argv, "--space", "blog", "--site", "s1"], io)).toBe(0);
  const url = urls.find((u) => u.pathname.includes("/posts/"));
  return `${url?.pathname.split("/posts/")[1]}${url?.search}`;
}

describe("knit posts get", () => {
  it("looks the post up by slug, or by ID with --id", async () => {
    expect(await postUrlOf(["hello"])).toBe("hello?space=blog");
    expect(await postUrlOf(["pst_1", "--id"])).toBe("pst_1?space=blog&by=id");
  });
});
