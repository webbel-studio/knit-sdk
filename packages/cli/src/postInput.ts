import { LineCounter, parseDocument } from "yaml";
import { CliError, EXIT } from "./errors";

export interface Violation {
  path: string;
  message: string;
  line?: number;
  file?: string;
}

/** Keys a post file's frontmatter may hold */
export const POST_FILE_KEYS = [
  "space",
  "typeKey",
  "title",
  "slug",
  "excerpt",
  "tags",
  "fields",
  "collection",
];

export interface PostDraft {
  space?: string;
  typeKey?: string;
  title?: string | null;
  slug?: string;
  excerpt?: string | null;
  tags?: string[];
  fields?: Record<string, unknown>;
  collection?: string;
  body?: string;
}

/** Splits `---\nyaml\n---\nbody`. A file without frontmatter is all body */
export function parsePostFile(text: string, fileName: string): PostDraft {
  const normalized = text.replace(/^﻿/, "").replace(/\r\n/g, "\n");
  const match = /^---[ \t]*\n(?:([\s\S]*?)\n)?---[ \t]*(?:\n|$)/.exec(normalized);
  if (!match) return { body: normalized };
  const yamlText = match[1] ?? "";
  const body = normalized.slice(match[0].length);
  const counter = new LineCounter();
  const doc = parseDocument(yamlText, { lineCounter: counter });
  const violations: Violation[] = [];
  for (const error of doc.errors) {
    const pos = counter.linePos(error.pos[0]);
    violations.push({
      path: "frontmatter",
      message: error.message.split("\n")[0] ?? "Invalid YAML",
      line: pos.line + 1,
      file: fileName,
    });
  }
  if (violations.length > 0) throw inputError(fileName, violations);
  const data = doc.toJS() as unknown;
  if (data === null || data === undefined) return { body };
  if (typeof data !== "object" || Array.isArray(data)) {
    throw inputError(fileName, [
      { path: "frontmatter", message: "Frontmatter must be a mapping.", line: 2, file: fileName },
    ]);
  }
  // Line of each top-level key (+1 for the opening ---)
  const keyLine = (key: string): number | undefined => {
    const contents = doc.contents as {
      items?: { key?: { value?: unknown; range?: [number] } }[];
    } | null;
    const item = contents?.items?.find((i) => i.key?.value === key);
    const offset = item?.key?.range?.[0];
    return offset === undefined ? undefined : counter.linePos(offset).line + 1;
  };
  const draft = validateDraft(data as Record<string, unknown>, (key) => ({
    line: keyLine(key),
    file: fileName,
  }));
  return { ...draft, body };
}

/** Checks every key at once and returns the draft (body excluded) */
export function validateDraft(
  data: Record<string, unknown>,
  where: (key: string) => { line?: number; file?: string },
): PostDraft {
  const violations: Violation[] = [];
  const bad = (key: string, message: string) =>
    violations.push({ path: key, message, ...where(key) });
  const draft: PostDraft = {};
  for (const [key, value] of Object.entries(data)) {
    if (!POST_FILE_KEYS.includes(key)) {
      bad(key, `Unknown key "${key}". Allowed: ${POST_FILE_KEYS.join(", ")}.`);
      continue;
    }
    switch (key) {
      case "tags":
        if (!Array.isArray(value) || value.some((tag) => typeof tag !== "string")) {
          bad(key, "tags must be a list of strings.");
        } else draft.tags = value as string[];
        break;
      case "fields":
        if (!value || typeof value !== "object" || Array.isArray(value)) {
          bad(key, "fields must be a mapping of field key to value.");
        } else draft.fields = value as Record<string, unknown>;
        break;
      case "title":
      case "excerpt":
        if (value !== null && typeof value !== "string") bad(key, `${key} must be a string.`);
        else draft[key] = value as string | null;
        break;
      default:
        if (typeof value !== "string" || value.length === 0)
          bad(key, `${key} must be a non-empty string.`);
        else (draft as Record<string, unknown>)[key] = value;
    }
  }
  if (violations.length > 0) throw inputError(where("").file ?? "input", violations);
  return draft;
}

export function inputError(source: string, violations: Violation[]): CliError {
  return new CliError("CLI_INPUT_INVALID", `${source} has ${violations.length} problem(s).`, {
    exitCode: EXIT.usage,
    details: { violations },
  });
}

/**
 * `--field key=value` sends the value as a string. `--field key:=json` parses the value as JSON
 * (numbers, true/false, null, arrays, objects), so "01234" or "true" stay strings unless asked
 */
export function parseFieldFlags(values: string[]): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  const violations: Violation[] = [];
  for (const item of values) {
    const eq = item.indexOf("=");
    const json = eq > 0 && item[eq - 1] === ":";
    const key = item.slice(0, json ? eq - 1 : eq);
    if (eq <= 0 || key.length === 0) {
      violations.push({
        path: "--field",
        message: `Expected key=value or key:=json, got "${item}".`,
      });
      continue;
    }
    const raw = item.slice(eq + 1);
    if (!json) {
      fields[key] = raw;
      continue;
    }
    try {
      fields[key] = JSON.parse(raw) as unknown;
    } catch {
      violations.push({
        path: `--field ${key}`,
        message: `"${raw}" is not valid JSON. Use ${key}=${raw} to send it as a string.`,
      });
    }
  }
  if (violations.length > 0) throw inputError("--field", violations);
  return fields;
}
