export type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | { [key: string]: JsonValue };

export type ThemeDocument = { [key: string]: JsonValue };

export type ParseError = {
  message: string;
  line: number;
  column: number;
  position: number;
};

export type ParseResult =
  | { ok: true; document: ThemeDocument }
  | { ok: false; error: ParseError };

export function isRecord(value: unknown): value is Record<string, JsonValue> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function positionToLineColumn(input: string, position: number) {
  const before = input.slice(0, Math.max(0, position));
  const lines = before.split("\n");
  return {
    line: lines.length,
    column: (lines.at(-1)?.length ?? 0) + 1,
  };
}

export function parseThemeJson(input: string): ParseResult {
  try {
    const parsed: unknown = JSON.parse(input);
    if (!isRecord(parsed)) {
      return {
        ok: false,
        error: {
          message: "theme.json must be a JSON object",
          line: 1,
          column: 1,
          position: 0,
        },
      };
    }
    return { ok: true, document: parsed as ThemeDocument };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid JSON";
    const match = /position (\d+)/.exec(message);
    const position = match ? Number(match[1]) : 0;
    const { line, column } = positionToLineColumn(input, position);
    return { ok: false, error: { message, line, column, position } };
  }
}

export function getPath(
  document: ThemeDocument,
  path: readonly string[],
): JsonValue | undefined {
  let current: JsonValue | undefined = document;
  for (const key of path) {
    if (!isRecord(current)) return undefined;
    current = current[key];
  }
  return current;
}

/** Returns a deep clone with `value` written at `path`; missing objects are created. */
export function setPath(
  document: ThemeDocument,
  path: readonly string[],
  value: JsonValue,
): ThemeDocument {
  const next = cloneJson(document) as Record<string, JsonValue>;
  if (path.length === 0) return next;

  let cursor = next;
  for (let index = 0; index < path.length - 1; index += 1) {
    const key = path[index];
    const existing = cursor[key];
    if (!isRecord(existing)) cursor[key] = {};
    cursor = cursor[key] as Record<string, JsonValue>;
  }
  cursor[path[path.length - 1]] = value;
  return next;
}
