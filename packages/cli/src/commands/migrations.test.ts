import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CliIO } from "../io";
import { run } from "../main";

let home: string;

beforeEach(async () => {
  home = await mkdtemp(path.join(tmpdir(), "knit-cli-migrations-"));
  await mkdir(path.join(home, "knit"), { recursive: true });
  await writeFile(
    path.join(home, "knit", "post-types.json"),
    JSON.stringify({ revision: 1, definition: { types: [], spaces: [] } }),
  );
});

afterEach(async () => {
  await rm(home, { recursive: true, force: true });
});

const migration = (requiresConfirmation: boolean) => ({
  space: "instagram",
  toType: "instagramPost",
  postCount: 5,
  from: [{ type: "post", count: 5 }],
  defaults: [{ field: "postedOn", value: "2026-12-29", count: 5 }],
  hidden: requiresConfirmation ? [{ field: "note", count: 2 }] : [],
  replaced: [],
  revealed: [],
  slugUrlChanges: 0,
  idUrlChanges: 0,
  missingBuiltins: [],
  requiresConfirmation,
});

const TOKEN = "9f2c1a7b04de5510";
const NEW_TOKEN = "0123456789abcdef";

const unconfirmed = () =>
  Response.json(
    {
      code: "POST_TYPE_MIGRATION_UNCONFIRMED",
      message: "confirm",
      details: { migrations: [migration(true)], confirmationToken: NEW_TOKEN, reason: "changed" },
    },
    { status: 409 },
  );

interface Sent {
  method: string;
  body: Record<string, unknown> | undefined;
}

/** Runs the CLI against a fake API; `answer` gets each request with a body (import or space update) */
async function knit(argv: string[], answer: (body: Record<string, unknown>) => Response) {
  const sent: Sent[] = [];
  let stdout = "";
  let stderr = "";
  const fetchImpl: typeof fetch = async (url, init) => {
    const { pathname } = new URL(String(url));
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (body) {
      sent.push({ method, body });
      return answer(body);
    }
    if (pathname.endsWith("/export")) {
      return Response.json({ revision: 2, definition: { types: [], spaces: [] } });
    }
    return Response.json({
      site: { id: "s1", publishableKey: "pk_live_test" },
      spaces: [{ key: "instagram", readableBy: "public", lockedMode: "hidden", postCount: 5 }],
      postTypes: [],
    });
  };
  const io: CliIO = {
    stdout: (text) => {
      stdout += text;
    },
    stderr: (text) => {
      stderr += text;
    },
    env: {
      XDG_CONFIG_HOME: home,
      KNIT_TOKEN: "kcli_test",
      KNIT_API_URL: "https://api.example.com",
      KNIT_SITE_ID: "s1",
    },
    cwd: home,
    stdoutIsTTY: false,
    fetch: fetchImpl,
    readStdin: async () => "",
    sleep: async () => undefined,
    now: () => new Date(),
    homeDir: home,
  };
  const code = await run(argv, io);
  return {
    code,
    out: stdout ? JSON.parse(stdout) : undefined,
    err: stderr ? JSON.parse(stderr) : undefined,
    sent,
  };
}

const imported = (affected: boolean) => () =>
  Response.json({
    revision: 1,
    changes: [{ op: "update", target: "space", space: "instagram" }],
    violations: [],
    migrations: [migration(affected)],
    confirmationToken: affected ? TOKEN : null,
  });

describe("knit types diff / push with migrations", () => {
  it("diff shows the migrations and suggests the flag only when posts look different", async () => {
    const harmless = await knit(["types", "diff"], imported(false));
    expect(harmless.out.migrations[0].summary).toBe(
      'instagram: 5 post(s) post -> instagramPost; postedOn shows the default "2026-12-29" (5)',
    );
    expect(harmless.out.next).toEqual(["knit types push"]);
    const affected = await knit(["types", "diff"], imported(true));
    expect(affected.out.next).toEqual([`knit types push --confirm-migration ${TOKEN}`]);
  });

  it("push applies a harmless migration without sending confirmMigration", async () => {
    const result = await knit(["types", "push"], imported(false));
    expect(result.code).toBe(0);
    expect(result.out.migrations).toHaveLength(1);
    expect(result.sent).toHaveLength(2);
    expect(result.sent.every((s) => !("confirmMigration" in (s.body ?? {})))).toBe(true);
  });

  it("push exits 4 without the flag and writes nothing", async () => {
    const result = await knit(["types", "push"], imported(true));
    expect(result.code).toBe(4);
    expect(result.err).toMatchObject({
      code: "POST_TYPE_MIGRATION_UNCONFIRMED",
      details: { flag: "--confirm-migration", reason: "missing", confirmationToken: TOKEN },
      next: [`knit types push --confirm-migration ${TOKEN}`],
    });
    expect(result.sent.map((s) => s.body?.dryRun)).toEqual([true]);
  });

  it("push --confirm-migration sends the token with the apply only", async () => {
    const result = await knit(["types", "push", "--confirm-migration", TOKEN], imported(true));
    expect(result.code).toBe(0);
    expect(result.sent.map((s) => s.body?.confirmMigration)).toEqual([undefined, TOKEN]);
  });

  it("push with the token of other content asks again and writes nothing", async () => {
    const result = await knit(["types", "push", "--confirm-migration", "stale"], imported(true));
    expect(result.code).toBe(4);
    expect(result.err.details.reason).toBe("changed");
    expect(result.err.next).toEqual([`knit types push --confirm-migration ${TOKEN}`]);
    expect(result.sent.map((s) => s.body?.dryRun)).toEqual([true]);
  });

  it("keeps --site in the command for a missing token", async () => {
    const result = await knit(
      ["types", "push", "--site", "site_2", "--confirm-migration"],
      imported(true),
    );
    expect(result.err.next).toEqual(["knit types diff --site site_2"]);
  });

  it("--confirm-migration without a token is a usage error that points to types diff", async () => {
    for (const argv of [["--confirm-migration"], ["--confirm-migration="]]) {
      const result = await knit(["types", "push", ...argv], imported(true));
      expect(result.code).toBe(2);
      expect(result.err).toMatchObject({ code: "CLI_USAGE", next: ["knit types diff"] });
      expect(result.sent).toHaveLength(0);
    }
  });

  it("push reports a confirmation the API asks for between the check and the apply", async () => {
    const result = await knit(["types", "push"], (body) =>
      body.dryRun ? imported(false)() : unconfirmed(),
    );
    expect(result.code).toBe(4);
    expect(result.err.next).toEqual([`knit types push --confirm-migration ${NEW_TOKEN}`]);
    expect(result.err.details.migrations[0].summary).toContain("instagram: 5 post(s)");
  });
});

describe("knit types with removals", () => {
  const removing = (affected: boolean) => () =>
    Response.json({
      revision: 1,
      changes: [{ op: "remove", target: "type", type: "memo", removal: true }],
      violations: [],
      migrations: [migration(affected)],
      confirmationToken: affected ? TOKEN : null,
    });

  it("diff suggests --allow-removals when only removals need a flag", async () => {
    const diff = await knit(["types", "diff"], removing(false));
    expect(diff.out.next).toEqual(["knit types push --allow-removals"]);
  });

  it("push without either flag names both and the command to run, and writes nothing", async () => {
    const result = await knit(["types", "push"], removing(true));
    expect(result.code).toBe(4);
    expect(result.err).toMatchObject({
      code: "CLI_CONFIRM_REQUIRED",
      details: {
        flag: "--allow-removals",
        flags: ["--allow-removals", "--confirm-migration"],
        removals: [{ type: "memo", removal: true }],
      },
      next: [`knit types push --allow-removals --confirm-migration ${TOKEN}`],
    });
    expect(result.err.details.migrations[0].summary).toContain("note (2)");
    expect(result.err.hint).toContain("--confirm-migration");
    expect(result.sent.map((s) => s.body?.dryRun)).toEqual([true]);
  });
});

describe("knit spaces update with migrations", () => {
  const update = ["spaces", "update", "instagram", "--root-type", "instagramPost"];

  it("--dry-run only previews and names the flag", async () => {
    const result = await knit([...update, "--dry-run"], () =>
      Response.json({
        dryRun: true,
        widens: false,
        requiresConfirmation: false,
        migrations: [migration(true)],
        violations: [],
        confirmationToken: TOKEN,
      }),
    );
    expect(result.code).toBe(0);
    expect(result.out.next).toEqual([
      `knit spaces update instagram --root-type instagramPost --confirm-migration ${TOKEN}`,
    ]);
    expect(result.out).toMatchObject({
      requiresConfirmation: true,
      flag: "--confirm-migration",
    });
    expect(result.sent).toHaveLength(1);
    expect(result.sent[0]?.body).toEqual({ rootType: "instagramPost", dryRun: true });
  });

  it("drops --dry-run from the command to run, wherever and however it was given", async () => {
    for (const argv of [
      ["--dry-run", ...update],
      [...update, "--confirm-migration", "stale", "--dry-run"],
    ]) {
      const result = await knit(argv, () =>
        Response.json({
          dryRun: true,
          widens: false,
          requiresConfirmation: false,
          migrations: [migration(true)],
          violations: [],
          confirmationToken: TOKEN,
        }),
      );
      expect(result.out.next).toEqual([
        `knit spaces update instagram --root-type instagramPost --confirm-migration ${TOKEN}`,
      ]);
    }
  });

  it("--confirm-migration without a token points to the preview of the same update", async () => {
    for (const argv of [
      [...update, "--confirm-migration"],
      [...update, "--confirm-migration="],
      [...update, "--confirm-migration", ""],
      ["spaces", "update", "instagram", "--confirm-migration", "--root-type", "instagramPost"],
      ["--dry-run", ...update, "--confirm-migration"],
    ]) {
      const result = await knit(argv, unconfirmed);
      expect(result.err).toMatchObject({
        code: "CLI_USAGE",
        next: ["knit spaces update instagram --root-type instagramPost --dry-run"],
      });
      expect(result.sent).toEqual([]);
    }
  });

  it("exits 4 with the command to run when the API asks for the confirmation", async () => {
    const result = await knit(update, unconfirmed);
    expect(result.code).toBe(4);
    expect(result.sent[0]?.body).toEqual({ rootType: "instagramPost" });
    expect(result.err.details.flag).toBe("--confirm-migration");
    expect(result.err.next).toEqual([
      `knit spaces update instagram --root-type instagramPost --confirm-migration ${NEW_TOKEN}`,
    ]);
  });

  it("replaces a stale token in the command to run again", async () => {
    const result = await knit([...update, "--confirm-migration", "stale"], unconfirmed);
    expect(result.err.next).toEqual([
      `knit spaces update instagram --root-type instagramPost --confirm-migration ${NEW_TOKEN}`,
    ]);
  });

  it("warns when an older API answers without migrations", async () => {
    const result = await knit(update, () => Response.json({ space: {} }));
    expect(result.code).toBe(0);
    expect(result.out.warnings[0]).toContain("were not moved");
  });

  it("--confirm-migration sends the token", async () => {
    const result = await knit([...update, "--confirm-migration", TOKEN], () =>
      Response.json({ space: {}, migrations: [migration(true)] }),
    );
    expect(result.code).toBe(0);
    expect(result.sent[0]?.body).toEqual({ rootType: "instagramPost", confirmMigration: TOKEN });
    expect(result.out.migrations[0].summary).toContain("note (2)");
  });
});

describe("knit posts update on a post with an older type", () => {
  it("says how to move the posts to the space's type", async () => {
    await writeFile(path.join(home, "patch.json"), JSON.stringify({ typeKey: "instagramPost" }));
    const result = await knit(["posts", "update", "pst_1", "--input", "patch.json"], () =>
      Response.json({}),
    );
    expect(result.code).toBe(2);
    expect(result.err.hint).toContain("knit spaces update <space> --root-type");
  });

  it("adds the same hint when the API says the type has no such field", async () => {
    await writeFile(
      path.join(home, "patch.json"),
      JSON.stringify({ fields: { postedOn: "2026-12-29" } }),
    );
    const result = await knit(["posts", "update", "pst_1", "--input", "patch.json"], () =>
      Response.json(
        { code: "VALIDATION_ERROR", message: 'Post type "post" has no field "postedOn".' },
        { status: 400 },
      ),
    );
    expect(result.sent.map((s) => s.method)).toEqual(["PATCH"]);
    expect(result.err).toMatchObject({ code: "VALIDATION_ERROR", next: ["knit spaces list"] });
    expect(result.err.hint).toContain("knit spaces update <space> --root-type");
  });
});

describe("knit types with values that an added field would show", () => {
  const revealed = () =>
    Response.json({
      revision: 1,
      changes: [{ op: "add", target: "field", type: "bare", field: "note" }],
      violations: [],
      migrations: [],
      revealedValues: [{ type: "bare", field: "note", count: 1 }],
      confirmationToken: TOKEN,
    });

  it("diff suggests the flag and push exits 4 without it", async () => {
    const diff = await knit(["types", "diff"], revealed);
    expect(diff.out.next).toEqual([`knit types push --confirm-migration ${TOKEN}`]);
    const push = await knit(["types", "push"], revealed);
    expect(push.code).toBe(4);
    expect(push.err.details.revealedValues).toEqual([{ type: "bare", field: "note", count: 1 }]);
    expect(push.sent.map((s) => s.body?.dryRun)).toEqual([true]);
  });
});
