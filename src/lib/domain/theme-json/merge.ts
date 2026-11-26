import {
  cloneJson,
  isRecord,
  type JsonValue,
  type ThemeDocument,
} from "./json";

export type DiffKind = "added" | "updated" | "removed" | "preserved";

export type DiffEntry = {
  kind: DiffKind;
  path: string;
  before?: JsonValue;
  after?: JsonValue;
};

export type MergeResult = {
  document: ThemeDocument;
  diff: DiffEntry[];
};

const ID_KEYS = ["slug", "name", "id", "uid"] as const;

function stableId(value: JsonValue): string | undefined {
  if (!isRecord(value)) return undefined;
  for (const key of ID_KEYS) {
    const candidate = value[key];
    if (typeof candidate === "string" && candidate.length > 0) {
      return `${key}:${candidate}`;
    }
  }
  return undefined;
}

function canMergeById(base: JsonValue[], incoming: JsonValue[]) {
  if (incoming.length === 0) return false;
  const incomingIds = incoming.map(stableId);
  if (incomingIds.some((id) => id === undefined)) return false;
  const baseIds = base.map(stableId);
  if (baseIds.some((id) => id === undefined)) return false;
  return new Set(incomingIds).size === incomingIds.length;
}

function equal(a: JsonValue, b: JsonValue) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function mergeValue(
  base: JsonValue,
  incoming: JsonValue,
  path: readonly string[],
  diff: DiffEntry[],
  keepBaseOnly: boolean,
): JsonValue {
  const label = path.join(".") || "(root)";

  if (isRecord(base) && isRecord(incoming)) {
    const result: Record<string, JsonValue> = {};
    const keys = Array.from(new Set([...Object.keys(base), ...Object.keys(incoming)]));

    for (const key of keys) {
      const childPath = [...path, key];
      if (Object.hasOwn(incoming, key)) {
        if (Object.hasOwn(base, key)) {
          result[key] = mergeValue(
            base[key],
            incoming[key],
            childPath,
            diff,
            keepBaseOnly,
          );
        } else {
          result[key] = cloneJson(incoming[key]);
          diff.push({ kind: "added", path: childPath.join("."), after: incoming[key] });
        }
      } else if (keepBaseOnly) {
        result[key] = cloneJson(base[key]);
        diff.push({ kind: "preserved", path: childPath.join("."), before: base[key] });
      } else {
        diff.push({ kind: "removed", path: childPath.join("."), before: base[key] });
      }
    }
    return result;
  }

  if (Array.isArray(base) && Array.isArray(incoming)) {
    if (canMergeById(base, incoming)) {
      const baseById = new Map<string, JsonValue>();
      for (const item of base) {
        const id = stableId(item);
        if (id) baseById.set(id, item);
      }

      const result: JsonValue[] = [];
      const usedIds = new Set<string>();

      for (const item of incoming) {
        const id = stableId(item)!;
        usedIds.add(id);
        const existing = baseById.get(id);
        if (existing) {
          if (!equal(existing, item)) {
            diff.push({
              kind: "updated",
              path: `${label}[${id}]`,
              before: existing,
              after: item,
            });
          }
        } else {
          diff.push({
            kind: "added",
            path: `${label}[${id}]`,
            after: item,
          });
        }
        result.push(cloneJson(item));
      }

      if (keepBaseOnly) {
        for (const item of base) {
          const id = stableId(item)!;
          if (!usedIds.has(id)) {
            result.push(cloneJson(item));
            diff.push({
              kind: "preserved",
              path: `${label}[${id}]`,
              before: item,
            });
          }
        }
      } else {
        for (const item of base) {
          const id = stableId(item)!;
          if (!usedIds.has(id)) {
            diff.push({ kind: "removed", path: `${label}[${id}]`, before: item });
          }
        }
      }
      return result;
    }

    if (!equal(base, incoming)) {
      diff.push({ kind: "updated", path: label, before: base, after: incoming });
    }
    return cloneJson(incoming);
  }

  if (equal(base, incoming)) return cloneJson(incoming);

  diff.push({ kind: "updated", path: label, before: base, after: incoming });
  return cloneJson(incoming);
}

/** Imported values win; existing properties absent from the import are preserved. */
export function mergeThemeJson(
  base: ThemeDocument,
  incoming: ThemeDocument,
): MergeResult {
  const diff: DiffEntry[] = [];
  const document = mergeValue(base, incoming, [], diff, true) as ThemeDocument;
  return { document, diff };
}

/** Imported document replaces the base; removals are reported in the diff. */
export function replaceThemeJson(
  base: ThemeDocument,
  incoming: ThemeDocument,
): MergeResult {
  const diff: DiffEntry[] = [];
  const document = mergeValue(base, incoming, [], diff, false) as ThemeDocument;
  return { document, diff };
}
