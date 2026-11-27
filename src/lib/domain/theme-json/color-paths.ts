import { isRecognizedCssColor } from "../color/normalize";
import { getPath, isRecord, type JsonValue, type ThemeDocument } from "./json";

export type ColorPath = {
  path: string[];
  label: string;
  value: string;
};

const PRESET_REF = /^var:preset\|color\|[^|]+$/i;

function walk(value: JsonValue, path: string[], results: ColorPath[]) {
  if (typeof value === "string") {
    if (isRecognizedCssColor(value) || PRESET_REF.test(value.trim())) {
      results.push({ path, label: path.join("."), value });
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => walk(item, [...path, String(index)], results));
    return;
  }
  if (isRecord(value)) {
    for (const [key, child] of Object.entries(value)) walk(child, [...path, key], results);
  }
}

/** Lists color-bearing strings under styles.blocks for targeted editing. */
export function listBlockColorPaths(document: ThemeDocument): ColorPath[] {
  const blocks = getPath(document, ["styles", "blocks"]);
  if (!blocks) return [];
  const results: ColorPath[] = [];
  walk(blocks, ["styles", "blocks"], results);
  return results;
}
