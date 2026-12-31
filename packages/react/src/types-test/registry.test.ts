import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * Verifies how `KnitTypeRegistry` augmentation affects typing by running tsc against the real `@webbel/knit-react` types.
 * Because module augmentation applies to the entire program, this runs in a separate TypeScript program from the package's own typecheck.
 */
const ROOT = path.resolve(__dirname, "..", "..");
// TypeScript はファイル名を / 区切りで扱うので、Windows でも / にそろえる
const toPosix = (p: string) => p.split(path.sep).join("/");
const ENTRY = toPosix(path.join(ROOT, "src", "types-test", "__usage.tsx"));
const AUGMENT = toPosix(path.join(ROOT, "src", "types-test", "__registry.d.ts"));

const REGISTRY = `import "@webbel/knit-core";
declare module "@webbel/knit-core" {
  interface KnitTypeRegistry {
    postTypes: {
      "devlog": { typeKey: "devlog"; kind: "root"; fields: { "version": string; "stage"?: "alpha" | "beta" } };
      "reply": { typeKey: "reply"; kind: "reply"; fields: { [key in never]: never } };
      "answer": { typeKey: "answer"; kind: "reply"; fields: { "accepted": boolean } };
      "note": { typeKey: "note"; kind: "root"; fields: { "pinned"?: boolean } };
    };
    spaces: {
      "dev-log": {
        root: KnitTypeRegistry["postTypes"]["devlog"];
        reply: KnitTypeRegistry["postTypes"]["reply"] | KnitTypeRegistry["postTypes"]["answer"];
        defaultReply: KnitTypeRegistry["postTypes"]["answer"];
      };
      "notes": {
        root: KnitTypeRegistry["postTypes"]["note"];
        reply: KnitTypeRegistry["postTypes"]["reply"];
        defaultReply: KnitTypeRegistry["postTypes"]["reply"];
      };
    };
  }
}
`;

const parsedConfig = (() => {
  const configPath = path.join(ROOT, "tsconfig.json");
  const config = ts.readConfigFile(configPath, ts.sys.readFile);
  return ts.parseJsonConfigFileContent(config.config, ts.sys, ROOT);
})();
const compilerOptions: ts.CompilerOptions = { ...parsedConfig.options, incremental: false };
const baseHost = ts.createCompilerHost(compilerOptions);
const sourceFileCache = new Map<string, ts.SourceFile | undefined>();
let previousProgram: ts.Program | undefined;

function typecheck(usage: string, registry: string | null): string[] {
  const files = new Map<string, string>([[ENTRY, usage]]);
  if (registry) files.set(AUGMENT, registry);
  const host: ts.CompilerHost = {
    ...baseHost,
    fileExists: (name) => files.has(name) || baseHost.fileExists(name),
    readFile: (name) => files.get(name) ?? baseHost.readFile(name),
    getSourceFile: (name, version, ...rest) => {
      const text = files.get(name);
      if (text !== undefined) return ts.createSourceFile(name, text, version);
      if (sourceFileCache.has(name)) return sourceFileCache.get(name);
      const sf = baseHost.getSourceFile(name, version, ...rest);
      sourceFileCache.set(name, sf);
      return sf;
    },
  };
  const program = ts.createProgram([...files.keys()], compilerOptions, host, previousProgram);
  previousProgram = program;
  return ts
    .getPreEmitDiagnostics(program)
    .map(
      (d) =>
        `${d.file ? path.basename(d.file.fileName) : ""}${d.file && d.start !== undefined ? `:${d.file.getLineAndCharacterOfPosition(d.start).line + 1}` : ""}: ${ts.flattenDiagnosticMessageText(d.messageText, "\n")}`,
    );
}

const USAGE_LOOSE = `import { KnitClient } from "@webbel/knit-core";
import { isKnitPostOfType, type KnitPost, useKnitComposer } from "@webbel/knit-react";
import { Composer } from "@webbel/knit-react/primitives";
export async function loose(client: KnitClient) {
  await client.createPost({ space: "anything", typeKey: "x", fields: { a: 1 }, body: "b" });
  await client.createPost({ parentId: "p", space: "anything", typeKey: "y", fields: { b: "c" }, body: "b" });
  await client.updatePost("p", { fields: { anything: 1, other: null } });
  const replies = await client.listPosts({ rootId: "r", typeKey: "whatever" });
  const f: Record<string, unknown> = replies.items[0]!.fields;
  const field = <Composer.Field name="anything" />;
  // With an empty registry, space does not narrow the type and fields is Record<string, unknown>
  const roots = await client.listPosts({ space: "anything" });
  const rf: Record<string, unknown> = roots.items[0]!.fields;
  const { post: detail } = await client.getPostBySlug("slug", { space: "anything" });
  const df: unknown = detail.fields.whatever;
  return [f, field, rf, df];
}
export function useLoose(post: KnitPost) {
  const c = useKnitComposer({ space: "anything", typeKey: "whatever" });
  const r = useKnitComposer({ space: "anything", parentId: "p" });
  r.setField("anyKey", 1);
  c.setField("anyKey", 123);
  const v: unknown = c.fields.anyKey;
  const f: Record<string, unknown> = post.fields;
  if (isKnitPostOfType(post, "devlog")) {
    const x: unknown = post.fields.version;
    return [v, f, x];
  }
  return [v, f];
}
`;

const USAGE_STRICT = `import { KnitClient, type KnitSpaceKey } from "@webbel/knit-core";
import { isKnitPostOfType, type KnitPost, useKnitComposer } from "@webbel/knit-react";
import { Composer } from "@webbel/knit-react/primitives";
export async function strictClient(client: KnitClient, post: KnitPost) {
  // Root: omitting typeKey infers fields from the space's root type
  await client.createPost({ space: "dev-log", fields: { version: "1.0", stage: "alpha" }, body: "b" });
  await client.createPost({ space: "dev-log", typeKey: "devlog", fields: { version: "1.0" }, body: "b" });
  await client.createPost({ space: "notes", fields: { pinned: true }, body: "b" });
  // @ts-expect-error field not on root type (notes root is note)
  await client.createPost({ space: "notes", fields: { version: "1.0" }, body: "b" });
  // @ts-expect-error type is not the space's root type
  await client.createPost({ space: "dev-log", typeKey: "note", body: "b" });
  // @ts-expect-error value not in select options
  await client.createPost({ space: "dev-log", fields: { stage: "gamma" }, body: "b" });
  // @ts-expect-error unregistered space
  await client.createPost({ space: "nope", body: "b" });
  // Reply: omitting typeKey uses the space's default reply type (dev-log defaults to answer)
  await client.createPost({ parentId: "p", space: "dev-log", fields: { accepted: true }, body: "b" });
  // Override with another reply type allowed in the space
  await client.createPost({ parentId: "p", space: "dev-log", typeKey: "reply", body: "b" });
  // @ts-expect-error field not on the overridden type (reply)
  await client.createPost({ parentId: "p", space: "dev-log", typeKey: "reply", fields: { accepted: true }, body: "b" });
  // @ts-expect-error field not on the default reply type (notes defaults to reply)
  await client.createPost({ parentId: "p", space: "notes", fields: { accepted: true }, body: "b" });
  // @ts-expect-error reply type not allowed in notes
  await client.createPost({ parentId: "p", space: "notes", typeKey: "answer", body: "b" });
  // @ts-expect-error space is required for replies too
  await client.createPost({ parentId: "p", body: "b" });
  // Update: passing a type checks fields against that type (null clears a value)
  await client.updatePost<"devlog">("p", { fields: { version: "2", stage: null } });
  // @ts-expect-error field not on the type
  await client.updatePost<"devlog">("p", { fields: { accepted: true } });
  // Without a type parameter, accepts fields from any registered type
  await client.updatePost("p", { fields: { accepted: false } });
  // List: replies filtered by typeKey have fields typed for that type
  const answers = await client.listPosts({ rootId: "r", typeKey: "answer" });
  const first = answers.items[0];
  if (first && !first.isDeleted) {
    const accepted: boolean = first.fields.accepted;
    void accepted;
  }
  // @ts-expect-error cannot filter by an unregistered type
  await client.listPosts({ rootId: "r", typeKey: "nope" });
  // @ts-expect-error cannot list an unregistered space
  await client.listPosts({ space: "nope" });
  const key: string = post.typeKey;
  const space: KnitSpaceKey = "dev-log";
  // Composer.Field: passing a type key validates name
  const ok = <Composer.Field<"devlog"> name="version" />;
  // @ts-expect-error field not on devlog
  const ng = <Composer.Field<"devlog"> name="accepted" />;
  const plain = <Composer.Field name="anything" />;
  return [key, space, ok, ng, plain];
}
export function useStrictReply() {
  // Reply composer infers the space's default reply type even when typeKey is omitted
  const r = useKnitComposer({ space: "dev-log", parentId: "p" });
  r.setField("accepted", true);
  // @ts-expect-error field not on the default reply type (answer)
  r.setField("version", "1");
  const o = useKnitComposer({ space: "dev-log", parentId: "p", typeKey: "reply" });
  // @ts-expect-error overridden type (reply) has no fields
  o.setField("accepted", true);
  // @ts-expect-error root type cannot be used for a reply
  useKnitComposer({ space: "dev-log", parentId: "p", typeKey: "devlog" });
  // Root composer infers the space's root type even when typeKey is omitted
  const n = useKnitComposer({ space: "notes" });
  n.setField("pinned", true);
  // @ts-expect-error field not on notes's root type
  n.setField("version", "1");
  return [r, o, n];
}
// Read values (space and typeKey returned by the API) may include keys added in Console after generating .d.ts
export function readValues(post: KnitPost, s: string) {
  // Comparing against strings not in the union does not trigger TS2367
  const legacy = post.typeKey === "legacy-type" || post.space === "added-later";
  // Custom fixtures can pass plain strings
  const fixture: Pick<KnitPost, "space" | "typeKey"> = { space: s, typeKey: s };
  const space: Pick<import("@webbel/knit-core").KnitSpace, "key"> = { key: s };
  // Input side stays strict: a read space must be narrowed to a .d.ts key before passing to createPost
  const strictSpace: KnitSpaceKey = "dev-log";
  // @ts-expect-error read value (arbitrary string) cannot be passed directly as an input space
  const notStrict: KnitSpaceKey = post.space;
  if (isKnitPostOfType(post, "devlog")) {
    // Type narrowing still works
    const v: string = post.fields.version;
    const k: "devlog" = post.typeKey;
    return [legacy, fixture, space, strictSpace, notStrict, v, k];
  }
  return [legacy, fixture, space, strictSpace, notStrict];
}
export function useStrict(post: KnitPost) {
  const c = useKnitComposer({ space: "dev-log", typeKey: "devlog" });
  c.setField("version", "1.0");
  c.setField("stage", "beta");
  const version: string | undefined = c.fields.version;
  // @ts-expect-error value not in select options
  c.setField("stage", "gamma");
  // @ts-expect-error field not on the type
  c.setField("unknown", 1);
  // @ts-expect-error unregistered type key
  useKnitComposer({ space: "dev-log", typeKey: "nope" });
  // @ts-expect-error type-specific fields cannot be read without narrowing
  post.fields.version;
  if (isKnitPostOfType(post, "devlog")) {
    const v: string = post.fields.version;
    // Narrowed post is readable (not a deleted node)
    const body: string = post.body;
    return [version, v, body];
  }
  // @ts-expect-error cannot narrow with an unregistered type key
  isKnitPostOfType(post, "nope");
  return [version];
}
`;

// Mixed-type scenario (replies) and root type inference from space. bugReport is a reply type.
const REGISTRY_MIXED = REGISTRY.replace(
  `      "note":`,
  `      "bugReport": { typeKey: "bugReport"; kind: "reply"; fields: { "severity": "minor" | "major" } };
      "note":`,
).replace(
  `reply: KnitTypeRegistry["postTypes"]["reply"] | KnitTypeRegistry["postTypes"]["answer"];
        defaultReply: KnitTypeRegistry["postTypes"]["answer"];`,
  `reply: KnitTypeRegistry["postTypes"]["reply"] | KnitTypeRegistry["postTypes"]["answer"] | KnitTypeRegistry["postTypes"]["bugReport"];
        defaultReply: KnitTypeRegistry["postTypes"]["answer"];`,
);

const USAGE_INFER = `import { KnitClient } from "@webbel/knit-core";
import { isKnitPostOfType, type KnitPost, useKnitPostDetail, useKnitPosts } from "@webbel/knit-react";
import { createKnitServerClient } from "@webbel/knit-react/next";
export async function inferRoot(client: KnitClient) {
  // listPosts({ space }) infers the post from the space's root type
  const list = await client.listPosts({ space: "dev-log" });
  const first = list.items[0]!;
  // Members-only headline (locked) vs full body (!locked) can be discriminated
  if (!first.locked) {
    const v: string = first.fields.version;
    const stage: "alpha" | "beta" | undefined = first.fields.stage;
    const t: "devlog" = first.typeKey;
    const body: string = first.body;
    void [v, stage, t, body];
  } else {
    const t: "devlog" = first.typeKey;
    // @ts-expect-error headline-only post has fields: {}
    first.fields.version;
    void t;
  }
  // @ts-expect-error cannot read fields without checking locked
  first.fields.version;
  // Same for getPostBySlug({ space })
  const { post } = await client.getPostBySlug("slug", { space: "notes" });
  if (!post.locked) {
    const pinned: boolean | undefined = post.fields.pinned;
    // @ts-expect-error field not on notes's root type (note)
    post.fields.version;
    void pinned;
  }
  // Same for getPost(id, { space })
  const { post: byId } = await client.getPost("pst_1", { space: "notes" });
  if (!byId.locked) {
    const pinned: boolean | undefined = byId.fields.pinned;
    // @ts-expect-error field not on notes's root type (note)
    byId.fields.version;
    void pinned;
  }
  // @ts-expect-error space is required
  await client.getPost("pst_1", {});
  // @ts-expect-error by was removed: use getPost
  await client.getPostBySlug("pst_1", { space: "notes", by: "id" });
  // Readable directly without isKnitPostOfType
  const [a] = (await client.listPosts({ space: "dev-log" })).items;
  const version = a && !a.locked ? a.fields.version : null;
  // Does not break when space is an unnarrowed string
  const wide: string = "dev-log";
  void wide;
  return [version];
}
export async function inferServer() {
  const server = createKnitServerClient({ apiUrl: "http://x", publishableKey: "pk" });
  const res = await server.listPosts({ space: "dev-log" });
  const p = res.items[0]!;
  if (!p.locked) {
    const v: string = p.fields.version;
    void v;
  }
  const byId = await server.getPost("pst_1", { space: "notes" });
  if (byId && !byId.locked) {
    const pinned: boolean | undefined = byId.fields.pinned;
    // @ts-expect-error field not on notes's root type (note)
    byId.fields.version;
    void pinned;
  }
  // @ts-expect-error space is required
  await server.getPost("pst_1", {});
  const one = await server.getPostBySlug("s", { space: "notes" });
  if (one && !one.locked) {
    const pinned: boolean | undefined = one.fields.pinned;
    void pinned;
  }
}
export function useInfer() {
  const { posts } = useKnitPosts({ space: "dev-log" });
  const p = posts[0]!;
  if (!p.locked) {
    const v: string = p.fields.version;
    void v;
  }
  const { post } = useKnitPostDetail({ initialPost: posts[0]! });
  if (!post.locked) {
    const v: string = post.fields.version;
    void v;
  }
}
export async function inferEdge(client: KnitClient, key: "dev-log" | "notes") {
  // Passing a union of spaces produces a union of each space's root type
  const { items } = await client.listPosts({ space: key });
  const p = items[0]!;
  if (!p.locked && p.typeKey === "note") {
    const pinned: boolean | undefined = p.fields.pinned;
    void pinned;
  }
  if (!p.locked && p.typeKey === "devlog") {
    const v: string = p.fields.version;
    void v;
  }
}
export function detailNarrowed(post: KnitPost) {
  // Passing a narrowed post preserves its type in the result
  if (!post.isDeleted && !post.locked && post.typeKey === "devlog") {
    const { post: shown } = useKnitPostDetail({ initialPost: post });
    const v: string = shown.fields.version;
    void v;
  }
}
export function mixed(post: KnitPost) {
  // In mixed-type contexts, narrow via the typeKey discriminated union
  if (!post.isDeleted && !post.locked && post.typeKey === "bugReport") {
    const s: "minor" | "major" = post.fields.severity;
    void s;
  }
  if (!post.isDeleted && !post.locked && post.typeKey === "answer") {
    const accepted: boolean = post.fields.accepted;
    void accepted;
  }
  if (!post.isDeleted && !post.locked && post.typeKey === "devlog") {
    // @ts-expect-error devlog fields does not have severity
    post.fields.severity;
  }
  // @ts-expect-error type-specific fields cannot be read without narrowing
  post.fields.severity;
  // Cannot narrow without checking isDeleted and locked
  if (post.typeKey === "bugReport") {
    // @ts-expect-error might be a deleted node or locked
    post.fields.severity;
  }
  // isKnitPostOfType is a one-line helper for the same check
  if (isKnitPostOfType(post, "bugReport")) {
    const s: "minor" | "major" = post.fields.severity;
    void s;
  }
}
`;

// A space with no root type (root: never in .d.ts) also types its root post as never
const NEVER_ROOT_REGISTRY = `import "@webbel/knit-core";
declare module "@webbel/knit-core" {
  interface KnitTypeRegistry {
    postTypes: {
      "reply": { typeKey: "reply"; kind: "reply"; fields: { [key in never]: never } };
    };
    spaces: {
      "inbox": { root: never; reply: KnitTypeRegistry["postTypes"]["reply"]; defaultReply: KnitTypeRegistry["postTypes"]["reply"] };
    };
  }
}
`;

const USAGE_NEVER_ROOT = `import type { KnitClient, KnitSpaceRootPost } from "@webbel/knit-core";
export async function neverRoot(client: KnitClient) {
  const none: never = null as unknown as KnitSpaceRootPost<"inbox">;
  const { items } = await client.listPosts({ space: "inbox" });
  const item: never = items[0]!;
  return [none, item];
}
`;

const EMPTY_REGISTRY = `import "@webbel/knit-core";
declare module "@webbel/knit-core" {
  interface KnitTypeRegistry {
    postTypes: {};
    spaces: {};
  }
}
`;

// Older .d.ts generated before defaultReply existed; falls back to any reply type of the space
const OLD_REGISTRY = `import "@webbel/knit-core";
declare module "@webbel/knit-core" {
  interface KnitTypeRegistry {
    postTypes: {
      "reply": { typeKey: "reply"; kind: "reply"; fields: { [key in never]: never } };
      "answer": { typeKey: "answer"; kind: "reply"; fields: { "accepted": boolean } };
      "note": { typeKey: "note"; kind: "root"; fields: {} };
    };
    spaces: {
      "qa": {
        root: KnitTypeRegistry["postTypes"]["note"];
        reply: KnitTypeRegistry["postTypes"]["reply"] | KnitTypeRegistry["postTypes"]["answer"];
      };
    };
  }
}
`;

const USAGE_OLD = `import { KnitClient } from "@webbel/knit-core";
export async function old(client: KnitClient) {
  await client.createPost({ parentId: "p", space: "qa", fields: { accepted: true }, body: "b" });
  // @ts-expect-error field not on any reply type
  await client.createPost({ parentId: "p", space: "qa", fields: { nope: 1 }, body: "b" });
}
`;

describe("KnitTypeRegistry typing", () => {
  it("falls back to any reply type of the space when the .d.ts has no defaultReply", () => {
    expect(typecheck(USAGE_OLD, OLD_REGISTRY)).toEqual([]);
  }, 60_000);

  it("infers root post types from the space and narrows plain typeKey checks", () => {
    expect(typecheck(USAGE_INFER, REGISTRY_MIXED)).toEqual([]);
  }, 60_000);

  it("rejects the inference usage's misuse even without @ts-expect-error (sanity)", () => {
    const errors = typecheck(USAGE_INFER.replaceAll("// @ts-expect-error", "//"), REGISTRY_MIXED);
    const expected = USAGE_INFER.match(/@ts-expect-error/g)?.length ?? 0;
    expect(expected).toBeGreaterThanOrEqual(6);
    expect(errors.length).toBeGreaterThanOrEqual(expected);
  }, 60_000);

  it("types the root post of a space with no root type as never", () => {
    expect(typecheck(USAGE_NEVER_ROOT, NEVER_ROOT_REGISTRY)).toEqual([]);
  }, 60_000);

  it("treats a registry without any types or spaces as empty (keys do not collapse to never)", () => {
    expect(typecheck(USAGE_LOOSE, EMPTY_REGISTRY)).toEqual([]);
  }, 60_000);

  it("is loose (Record<string, unknown>) when the registry is empty", () => {
    expect(typecheck(USAGE_LOOSE, null)).toEqual([]);
  }, 60_000);

  it("is strict when the registry is filled by the generated .d.ts", () => {
    expect(typecheck(USAGE_STRICT, REGISTRY)).toEqual([]);
  }, 60_000);

  it("rejects the strict usage's misuse even without @ts-expect-error (sanity)", () => {
    const errors = typecheck(USAGE_STRICT.replaceAll("// @ts-expect-error", "//"), REGISTRY);
    const expected = USAGE_STRICT.match(/@ts-expect-error/g)?.length ?? 0;
    expect(expected).toBeGreaterThanOrEqual(20);
    expect(errors.length).toBeGreaterThanOrEqual(expected);
  }, 60_000);
});
