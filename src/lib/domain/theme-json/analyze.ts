import { normalizeHex } from "../color/normalize";
import { getPath, isRecord, type JsonValue, type ThemeDocument } from "./json";

export type ThemeAnalysis = {
  valid: true;
  schemaVersion: string | null;
  layout: {
    contentSize: string | null;
    wideSize: string | null;
    widthDifferencePx: number | null;
  };
  colors: {
    solidCount: number;
    gradientCount: number;
    duotoneCount: number;
    blockStyleColorOccurrences: number;
  };
  typography: {
    fontFamilies: number;
    fontSizes: number;
    fontWeights: number;
  };
  spacing: {
    presetCount: number;
  };
  warnings: string[];
};

const KNOWN_TOP_LEVEL = new Set([
  "$schema",
  "version",
  "settings",
  "styles",
  "templateParts",
  "patterns",
  "customTemplates",
  "title",
  "description",
]);

function stringAt(document: ThemeDocument, path: string[]): string | null {
  const value = getPath(document, path);
  return typeof value === "string" ? value : null;
}

/** theme.json uses a numeric `version`; report it instead of dropping it. */
function versionAt(document: ThemeDocument): string | null {
  const value = getPath(document, ["version"]);
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return typeof value === "string" ? value : null;
}

function arrayAt(document: ThemeDocument, path: string[]): JsonValue[] {
  const value = getPath(document, path);
  return Array.isArray(value) ? value : [];
}

function parseCssLength(value: string | null): number | null {
  if (!value) return null;
  const match = /^(-?\d+(?:\.\d+)?)(px|rem|em|vw|vh)?$/i.exec(value.trim());
  if (!match) return null;
  const amount = Number(match[1]);
  const unit = (match[2] ?? "px").toLowerCase();
  if (unit === "px") return amount;
  if (unit === "rem" || unit === "em") return amount * 16;
  return null;
}

function isColorValue(value: JsonValue): boolean {
  if (typeof value !== "string") return false;
  return normalizeHex(value).ok || /^(rgb|rgba|hsl|hsla)\(/i.test(value.trim());
}

function countColorStrings(value: JsonValue): number {
  if (typeof value === "string") return isColorValue(value) ? 1 : 0;
  if (Array.isArray(value)) {
    return value.reduce<number>((sum, item) => sum + countColorStrings(item), 0);
  }
  if (isRecord(value)) {
    return Object.values(value).reduce<number>(
      (sum, item) => sum + countColorStrings(item),
      0,
    );
  }
  return 0;
}

export function analyzeThemeJson(document: ThemeDocument): ThemeAnalysis {
  const contentSize = stringAt(document, ["settings", "layout", "contentSize"]);
  const wideSize = stringAt(document, ["settings", "layout", "wideSize"]);
  const contentPx = parseCssLength(contentSize);
  const widePx = parseCssLength(wideSize);

  const palette = arrayAt(document, ["settings", "color", "palette"]);
  const solidCount = palette.filter((entry) => {
    if (!isRecord(entry)) return false;
    return isColorValue(entry.color);
  }).length;

  const blocks = getPath(document, ["styles", "blocks"]);
  const blockStyleColorOccurrences = isRecord(blocks)
    ? Object.values(blocks).reduce<number>(
        (sum, block) => sum + countColorStrings(block),
        0,
      )
    : 0;

  const warnings: string[] = [];
  for (const key of Object.keys(document)) {
    if (!KNOWN_TOP_LEVEL.has(key)) {
      warnings.push(`Unrecognized top-level property: ${key}`);
    }
  }
  for (const entry of palette) {
    if (isRecord(entry) && typeof entry.color === "string" && !isColorValue(entry.color)) {
      warnings.push(`Unrecognized color form for palette entry ${String(entry.slug ?? "unknown")}`);
    }
  }

  return {
    valid: true,
    schemaVersion: versionAt(document),
    layout: {
      contentSize,
      wideSize,
      widthDifferencePx:
        contentPx !== null && widePx !== null ? Math.abs(widePx - contentPx) : null,
    },
    colors: {
      solidCount,
      gradientCount: arrayAt(document, ["settings", "color", "gradients"]).length,
      duotoneCount: arrayAt(document, ["settings", "color", "duotone"]).length,
      blockStyleColorOccurrences,
    },
    typography: {
      fontFamilies: arrayAt(document, ["settings", "typography", "fontFamilies"]).length,
      fontSizes: arrayAt(document, ["settings", "typography", "fontSizes"]).length,
      fontWeights: arrayAt(document, ["settings", "typography", "fontWeights"]).length,
    },
    spacing: {
      presetCount: arrayAt(document, ["settings", "spacing", "spacingSizes"]).length,
    },
    warnings,
  };
}
