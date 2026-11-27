import { analyzeThemeJson } from "./analyze";
import { replaceThemeJson, type DiffEntry, type DiffKind } from "./merge";
import type { ThemeDocument } from "./json";

export type ThemeSummary = {
  name: string;
  schemaVersion: string | null;
  solidColors: number;
  fontFamilies: number;
  gradients: number;
};

export type ThemeComparison = {
  base: ThemeSummary;
  target: ThemeSummary;
  diff: DiffEntry[];
  summary: Record<DiffKind, number>;
};

function summarize(name: string, document: ThemeDocument): ThemeSummary {
  const analysis = analyzeThemeJson(document);
  return {
    name,
    schemaVersion: analysis.schemaVersion,
    solidColors: analysis.colors.solidCount,
    fontFamilies: analysis.typography.fontFamilies,
    gradients: analysis.colors.gradientCount,
  };
}

/** Compares two documents from `base` toward `target`. `target` is treated as incoming. */
export function compareThemes(
  baseName: string,
  base: ThemeDocument,
  targetName: string,
  target: ThemeDocument,
): ThemeComparison {
  const result = replaceThemeJson(base, target);
  const summary: Record<DiffKind, number> = {
    added: 0,
    updated: 0,
    removed: 0,
    preserved: 0,
  };
  for (const entry of result.diff) summary[entry.kind] += 1;

  return {
    base: summarize(baseName, base),
    target: summarize(targetName, target),
    diff: result.diff,
    summary,
  };
}
