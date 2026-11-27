import { normalizeHex } from "../color/normalize";
import { analyzeThemeJson } from "./analyze";
import { extractTypography } from "./typography";
import { getPath, isRecord, type ThemeDocument } from "./json";

export type PreviewPaletteEntry = {
  name: string;
  slug: string;
  color: string;
  normalized: string | null;
};

export type ThemePreview = {
  title: string | null;
  version: string | null;
  layout: {
    contentSize: string | null;
    wideSize: string | null;
    widthDifferencePx: number | null;
  };
  palette: PreviewPaletteEntry[];
  gradients: Array<{ name: string; slug: string }>;
  duotone: Array<{ name: string; slug: string }>;
  fontFamilies: Array<{ name: string; slug: string; fontFamily: string }>;
  fontSizes: Array<{ name: string; slug: string; size: string }>;
  fontWeights: Array<{ name: string; weight: string | number }>;
  spacingSizes: number;
  blockStyleColorOccurrences: number;
  warnings: string[];
};

function namedEntries(document: ThemeDocument, path: string[]) {
  const value = getPath(document, path);
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).map((entry) => ({
    name: typeof entry.name === "string" ? entry.name : "",
    slug: typeof entry.slug === "string" ? entry.slug : "",
  }));
}

export function previewTheme(document: ThemeDocument): ThemePreview {
  const analysis = analyzeThemeJson(document);
  const typography = extractTypography(document);

  const paletteValue = getPath(document, ["settings", "color", "palette"]);
  const palette: PreviewPaletteEntry[] = Array.isArray(paletteValue)
    ? paletteValue.filter(isRecord).map((entry) => {
        const color = typeof entry.color === "string" ? entry.color : "";
        const normalized = normalizeHex(color);
        return {
          name: typeof entry.name === "string" ? entry.name : "",
          slug: typeof entry.slug === "string" ? entry.slug : "",
          color,
          normalized: normalized.ok ? normalized.hex : null,
        };
      })
    : [];

  const title = getPath(document, ["title"]);

  return {
    title: typeof title === "string" ? title : null,
    version:
      typeof document.version === "number" ? String(document.version) : null,
    layout: analysis.layout,
    palette,
    gradients: namedEntries(document, ["settings", "color", "gradients"]),
    duotone: namedEntries(document, ["settings", "color", "duotone"]),
    fontFamilies: typography.fontFamilies,
    fontSizes: typography.fontSizes,
    fontWeights: typography.fontWeights.map((entry) => ({
      name: entry.name,
      weight: entry.weight,
    })),
    spacingSizes: analysis.spacing.presetCount,
    blockStyleColorOccurrences: analysis.colors.blockStyleColorOccurrences,
    warnings: analysis.warnings,
  };
}
