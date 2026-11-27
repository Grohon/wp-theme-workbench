import { describe, expect, it } from "vitest";
import {
  compareThemes,
  analyzeThemeJson,
  getPath,
  mergeThemeJson,
  parseThemeJson,
  replaceThemeJson,
  setPath,
  type JsonValue,
  type ThemeDocument,
} from "@/lib/domain/theme-json";
import basic from "../fixtures/theme-json/basic.json";
import complex from "../fixtures/theme-json/complex.json";
import incoming from "../fixtures/theme-json/incoming.json";

describe("parseThemeJson", () => {
  it("reports line and column for invalid JSON", () => {
    const result = parseThemeJson('{\n  "version": 3,\n}');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.line).toBeGreaterThan(0);
  });

  it("rejects non-object JSON", () => {
    expect(parseThemeJson("[]").ok).toBe(false);
  });
});

describe("path edits", () => {
  it("preserves unknown sibling properties", () => {
    const document = complex as ThemeDocument;
    const next = setPath(document, ["settings", "layout", "contentSize"], "640px");
    expect(getPath(next, ["vendorProperty"])).toEqual({ keep: true });
    expect(getPath(document, ["settings", "layout", "contentSize"])).toBe("48rem");
  });
});

describe("mergeThemeJson", () => {
  it("imported values win and unknown properties survive", () => {
    const result = mergeThemeJson(complex as ThemeDocument, incoming as ThemeDocument);
    expect(getPath(result.document, ["settings", "layout", "contentSize"])).toBe("640px");
    expect(getPath(result.document, ["settings", "layout", "wideSize"])).toBe("90rem");
    expect(getPath(result.document, ["vendorProperty"])).toEqual({ keep: true });

    const palette = getPath(result.document, ["settings", "color", "palette"]);
    expect(Array.isArray(palette)).toBe(true);
    if (!Array.isArray(palette)) return;
    const entries = palette.filter(
      (entry): entry is Record<string, JsonValue> =>
        typeof entry === "object" && entry !== null && !Array.isArray(entry),
    );
    expect(entries).toHaveLength(3);
    expect(entries.find((entry) => entry.slug === "deep-teal")).toMatchObject({
      name: "Deep Teal Updated",
    });
    expect(entries.some((entry) => entry.slug === "paper")).toBe(true);
    expect(entries.some((entry) => entry.slug === "coral")).toBe(true);

    const kinds = new Set(result.diff.map((entry) => entry.kind));
    expect(kinds.has("updated")).toBe(true);
    expect(kinds.has("preserved")).toBe(true);
    expect(kinds.has("added")).toBe(true);
  });

  it("replace reports removals", () => {
    const result = replaceThemeJson(complex as ThemeDocument, incoming as ThemeDocument);
    expect(getPath(result.document, ["vendorProperty"])).toBeUndefined();
    expect(result.diff.some((entry) => entry.kind === "removed")).toBe(true);
  });
});

describe("analyzeThemeJson", () => {
  it("reports layout, colors, and typography", () => {
    const analysis = analyzeThemeJson(basic as ThemeDocument);
    expect(analysis.layout.widthDifferencePx).toBe(480);
    expect(analysis.colors.solidCount).toBe(3);
    expect(analysis.typography.fontFamilies).toBe(1);
    expect(analysis.warnings).toEqual([]);
  });

  it("warns about unknown properties without rejecting the document", () => {
    const analysis = analyzeThemeJson(complex as ThemeDocument);
    expect(analysis.valid).toBe(true);
    expect(analysis.colors.gradientCount).toBe(1);
    expect(analysis.colors.duotoneCount).toBe(1);
    expect(analysis.warnings.some((warning) => warning.includes("vendorProperty"))).toBe(true);
  });
});

describe("compareThemes", () => {
  it("summarizes both documents and reports directional changes", () => {
    const comparison = compareThemes(
      "Base",
      complex as ThemeDocument,
      "Incoming",
      incoming as ThemeDocument,
    );
    expect(comparison.base.name).toBe("Base");
    expect(comparison.target.name).toBe("Incoming");
    expect(comparison.base.solidColors).toBe(2);
    expect(comparison.summary.added).toBeGreaterThan(0);
    expect(comparison.summary.updated).toBeGreaterThan(0);
    expect(comparison.summary.removed).toBeGreaterThan(0);
  });
});
