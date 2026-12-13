import ts from "typescript";
import { describe, expect, it } from "vitest";
import {
  declarationsInputFromDefinition,
  generatePostTypeDeclarations,
} from "./postTypeDeclarations";

/** Type-checks the generated `.d.ts` and consumer code with tsc using a stub declaration for `@webbel/knit-core`. */
function typecheck(declarations: string, usage: string): string[] {
  const files: Record<string, string> = {
    "/node_modules/@webbel/knit-core/index.d.ts": "export interface KnitTypeRegistry {}\n",
    "/knit-post-types.d.ts": declarations,
    "/usage.ts": usage,
  };
  const options: ts.CompilerOptions = {
    strict: true,
    noEmit: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    types: [],
    noLib: true,
  };
  const host = ts.createCompilerHost(options);
  host.fileExists = (name) => name in files;
  host.readFile = (name) => files[name];
  host.getSourceFile = (name, version) =>
    name in files ? ts.createSourceFile(name, files[name] ?? "", version) : undefined;
  host.directoryExists = () => true;
  host.getCurrentDirectory = () => "/";
  const program = ts.createProgram(["/knit-post-types.d.ts", "/usage.ts"], options, host);
  return (
    ts
      .getPreEmitDiagnostics(program)
      // Ignore diagnostics about missing built-in types (e.g. Array) caused by noLib
      .filter((d) => d.code !== 2318)
      .map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"))
  );
}

const input = {
  types: [
    {
      key: "devlog",
      kind: "root" as const,
      fields: [
        { key: "version", label: "Version */ evil\nline", kind: "text" as const, required: true },
        {
          key: "stage",
          label: "Stage",
          kind: "select" as const,
          required: false,
          options: ["alpha", 'be"ta */'],
        },
        { key: "count", label: "Count", kind: "number" as const, required: false },
      ],
    },
    { key: "reply", kind: "reply" as const, fields: [] },
    {
      key: "answer",
      kind: "reply" as const,
      fields: [{ key: "accepted", label: "Accepted", kind: "boolean" as const, required: true }],
    },
  ],
  spaces: [
    {
      key: "dev-log",
      rootType: "devlog",
      replyTypes: ["reply", "answer"],
      defaultReplyType: "reply",
    },
  ],
};

describe("generatePostTypeDeclarations", () => {
  it("writes post types and spaces into KnitTypeRegistry and passes tsc type-checking", () => {
    const out = generatePostTypeDeclarations(input);
    const usage = `import type { KnitTypeRegistry } from "@webbel/knit-core";
type Devlog = KnitTypeRegistry["postTypes"]["devlog"];
const ok: Devlog = { typeKey: "devlog", kind: "root", fields: { version: "1.0", stage: 'be"ta */' } };
type Reply = KnitTypeRegistry["spaces"]["dev-log"]["reply"];
const r: Reply = { typeKey: "answer", kind: "reply", fields: { accepted: true } };
type DefaultReply = KnitTypeRegistry["spaces"]["dev-log"]["defaultReply"];
const d: DefaultReply = { typeKey: "reply", kind: "reply", fields: {} };
// @ts-expect-error default reply type only allows "reply"
const notDefault: DefaultReply = { typeKey: "answer", kind: "reply", fields: { accepted: true } };
// @ts-expect-error missing required field
const missing: Devlog = { typeKey: "devlog", kind: "root", fields: {} };
// @ts-expect-error value not in select options
const wrong: Devlog = { typeKey: "devlog", kind: "root", fields: { version: "1", stage: "gamma" } };
export { ok, r, d, notDefault, missing, wrong };
`;
    expect(typecheck(out, usage)).toEqual([]);
  });

  it("omits labels and keeps values containing `*/` or newlines safely inside string literals", () => {
    const out = generatePostTypeDeclarations(input);
    expect(out).not.toContain("evil");
    expect(out).toContain('"be\\"ta */"');
    expect(typecheck(out, "export {};\n")).toEqual([]);
  });
});

describe("declarationsInputFromDefinition", () => {
  it("turns an exported definition into the generator input", () => {
    const input = declarationsInputFromDefinition({
      types: [
        { key: "article", kind: "root", fields: [{ key: "rating", kind: "number" }] },
        { key: "comment", kind: "reply" },
      ],
      spaces: [
        { key: "blog", rootType: "article", replyTypes: ["comment"], defaultReplyType: "comment" },
      ],
    });
    expect(input.types[0]?.fields).toEqual([
      { key: "rating", label: "rating", kind: "number", required: false },
    ]);
    expect(input.types[1]?.fields).toEqual([]);
    expect(generatePostTypeDeclarations(input)).toContain('"rating"?: number;');
  });
});
