import {
  cloneJson,
  isRecord,
  type JsonValue,
  type ThemeDocument,
} from "./json";

/** Buckets used by existing summary counters. */
export type DiffKind = "added" | "updated" | "removed" | "preserved";
/** Precise diff kinds, including explicit deletions and unsafe array replacement. */
export type ExtendedDiffKind = DiffKind | "explicit_delete" | "array_replaced_unsafe";

export type DiffEntry = {
  /** Summary-compatible bucket; prefer `detail` when present. */
  kind: DiffKind;
  detail?: ExtendedDiffKind;
  explicitDelete?: boolean;
  unsafeArrayReplacement?: boolean;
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

/** An imported item marked for deletion rather than update or preservation. */
function isDeleteMarker(value: JsonValue): boolean {
  return (
    isRecord(value) &&
    (value.__delete === true || value._delete === true || value.deleted === true)
  );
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

function explicitDelete(path: string, before: JsonValue | undefined, after: JsonValue) {
  return {
    kind: "removed" as const,
    detail: "explicit_delete" as const,
    explicitDelete: true,
    path,
    before,
    after,
  };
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
      const pathLabel = childPath.join(".");
      if (Object.hasOwn(incoming, key)) {
        if (isDeleteMarker(incoming[key])) {
          diff.push(
            explicitDelete(
              pathLabel,
              Object.hasOwn(base, key) ? base[key] : undefined,
              incoming[key],
            ),
          );
          continue;
        }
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
          diff.push({ kind: "added", detail: "added", path: pathLabel, after: incoming[key] });
        }
      } else if (keepBaseOnly) {
        result[key] = cloneJson(base[key]);
        diff.push({ kind: "preserved", detail: "preserved", path: pathLabel, before: base[key] });
      } else {
        diff.push({ kind: "removed", detail: "removed", path: pathLabel, before: base[key] });
      }
    }
    return result;
  }

  if (Array.isArray(base) && Array.isArray(incoming)) {
    if (canMergeById(base, incoming)) {
      const incomingById = new Map<string, JsonValue>();
      for (const item of incoming) {
        incomingById.set(stableId(item)!, item);
      }

      // Existing order is authoritative; imported entries are appended.
      const result: JsonValue[] = [];
      const usedIds = new Set<string>();

      for (const item of base) {
        const id = stableId(item)!;
        const next = incomingById.get(id);
        if (!next) {
          if (keepBaseOnly) {
            result.push(cloneJson(item));
            diff.push({ kind: "preserved", detail: "preserved", path: `${label}[${id}]`, before: item });
          } else {
            diff.push({ kind: "removed", detail: "removed", path: `${label}[${id}]`, before: item });
          }
          continue;
        }
        usedIds.add(id);
        if (isDeleteMarker(next)) {
          diff.push(explicitDelete(`${label}[${id}]`, item, next));
          continue;
        }
        if (!equal(item, next)) {
          diff.push({ kind: "updated", detail: "updated", path: `${label}[${id}]`, before: item, after: next });
        }
        result.push(cloneJson(next));
      }

      for (const item of incoming) {
        const id = stableId(item)!;
        if (usedIds.has(id)) continue;
        usedIds.add(id);
        if (isDeleteMarker(item)) {
          diff.push(explicitDelete(`${label}[${id}]`, undefined, item));
          continue;
        }
        diff.push({ kind: "added", detail: "added", path: `${label}[${id}]`, after: item });
        result.push(cloneJson(item));
      }
      return result;
    }

    if (!equal(base, incoming)) {
      // No stable identities: importing cannot safely preserve order, so the
      // whole array is replaced and the diff is flagged as unsafe.
      diff.push({
        kind: "updated",
        detail: "array_replaced_unsafe",
        unsafeArrayReplacement: true,
        path: label,
        before: base,
        after: incoming,
      });
    }
    return cloneJson(incoming);
  }

  if (equal(base, incoming)) return cloneJson(incoming);

  diff.push({ kind: "updated", detail: "updated", path: label, before: base, after: incoming });
  return cloneJson(incoming);
}

/** Imported values win; existing array order is preserved and new entries appended. */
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
