/**
 * Line numbers of every value in a JSON text, by path (`types[2].fields[0].key`).
 * Used to point at violations inside a file. Returns an empty map for invalid JSON
 */
export function jsonLines(text: string): Map<string, number> {
  const lines = new Map<string, number>();
  let pos = 0;
  let line = 1;

  const skip = () => {
    while (pos < text.length) {
      const ch = text[pos];
      if (ch === "\n") line++;
      else if (ch !== " " && ch !== "\t" && ch !== "\r") return;
      pos++;
    }
  };
  const readString = (): string => {
    const start = pos;
    pos++;
    while (pos < text.length && text[pos] !== '"') {
      if (text[pos] === "\\") pos++;
      pos++;
    }
    pos++;
    return JSON.parse(text.slice(start, pos)) as string;
  };
  const join = (base: string, key: string) => (base ? `${base}.${key}` : key);

  const value = (path: string): void => {
    skip();
    lines.set(path, line);
    const ch = text[pos];
    if (ch === "{") {
      pos++;
      skip();
      if (text[pos] === "}") {
        pos++;
        return;
      }
      for (;;) {
        skip();
        const key = readString();
        skip();
        pos++; // :
        value(join(path, key));
        skip();
        if (text[pos] === ",") {
          pos++;
          continue;
        }
        pos++; // }
        return;
      }
    }
    if (ch === "[") {
      pos++;
      skip();
      if (text[pos] === "]") {
        pos++;
        return;
      }
      for (let index = 0; ; index++) {
        value(`${path}[${index}]`);
        skip();
        if (text[pos] === ",") {
          pos++;
          continue;
        }
        pos++; // ]
        return;
      }
    }
    if (ch === '"') {
      readString();
      return;
    }
    while (pos < text.length && !/[\s,\]}]/.test(text[pos] ?? "")) pos++;
  };

  try {
    JSON.parse(text);
    value("");
  } catch {
    return new Map();
  }
  return lines;
}

/** Closest known line for a path (falls back to its parents) */
export function lineOf(lines: Map<string, number>, path: string): number | undefined {
  let current = path;
  for (;;) {
    const found = lines.get(current);
    if (found !== undefined) return found;
    const cut = Math.max(current.lastIndexOf("."), current.lastIndexOf("["));
    if (cut <= 0) return lines.get("");
    current = current.slice(0, cut);
  }
}
