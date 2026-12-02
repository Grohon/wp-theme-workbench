import { describe, expect, it } from "vitest";
import {
  compareThemes,
  analyzeThemeJson,
  extractTypography,
  exportPalette,
  groupFontFamilies,
  previewTheme,
  getPath,
  mergeThemeJson,
  parseThemeJson,
  replaceThemeJson,
  setPath,
  validateThemeJson,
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

    const kinds = new Set(result.diff.map((entry) => entry.detail ?? entry.kind));
    expect(kinds.has("updated")).toBe(true);
    expect(kinds.has("preserved")).toBe(true);
    expect(kinds.has("added")).toBe(true);

    const slugs = entries.map((entry) => entry.slug);
    expect(slugs).toEqual(["deep-teal", "paper", "coral"]);
  });

  it("replace reports removals", () => {
    const result = replaceThemeJson(complex as ThemeDocument, incoming as ThemeDocument);
    expect(getPath(result.document, ["vendorProperty"])).toBeUndefined();
    expect(result.diff.some((entry) => entry.kind === "removed")).toBe(true);
  });

  it("reports explicit deletions with before/after values", () => {
    const base = {
      settings: {
        color: {
          palette: [
            { slug: "keep", name: "Keep", color: "#FFFFFF" },
            { slug: "drop", name: "Drop", color: "#000000" },
          ],
        },
      },
    } as unknown as ThemeDocument;
    const deletion = {
      settings: {
        color: { palette: [{ slug: "drop", name: "Drop", _delete: true }] },
      },
    } as unknown as ThemeDocument;
    const result = mergeThemeJson(base, deletion);
    const palette = getPath(result.document, ["settings", "color", "palette"]);
    expect(Array.isArray(palette) && palette.map((item) => (item as { slug: string }).slug)).toEqual(["keep"]);

    const entry = result.diff.find((item) => item.detail === "explicit_delete");
    expect(entry?.explicitDelete).toBe(true);
    expect(entry?.before).toMatchObject({ slug: "drop" });
    expect(entry?.after).toMatchObject({ slug: "drop", _delete: true });
  });

  it("flags unsafe array replacement when entries have no stable identities", () => {
    const base = { settings: { color: { palette: ["#FFFFFF", "#000000"] } } } as unknown as ThemeDocument;
    const incoming = { settings: { color: { palette: ["#123456"] } } } as unknown as ThemeDocument;
    const result = mergeThemeJson(base, incoming);
    expect(result.diff.some((entry) => entry.detail === "array_replaced_unsafe")).toBe(true);
    expect(getPath(result.document, ["settings", "color", "palette"])).toEqual(["#123456"]);
  });
});

describe("analyzeThemeJson", () => {
  it("reports layout, colors, and typography", () => {
    const analysis = analyzeThemeJson(basic as ThemeDocument);
    expect(analysis.schemaVersion).toBe("3");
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

describe("validateThemeJson", () => {
  it("reports actionable diagnostics without rejecting unknown properties", () => {
    const diagnostics = validateThemeJson({
      version: "three" as never,
      customThing: true,
      settings: {
        layout: { contentSize: "wide" },
        color: {
          palette: [
            { name: "A", slug: "same", color: "not-a-color" },
            { name: "B", slug: "same", color: "#FFFFFF" },
          ],
        },
      },
      styles: { color: { background: "var:preset|color|missing" } },
    } as ThemeDocument);

    const codes = diagnostics.map((item) => item.code);
    expect(codes).toContain("invalid_version");
    expect(codes).toContain("invalid_length");
    expect(codes).toContain("duplicate_slug");
    expect(codes).toContain("unsupported_color");
    expect(codes).toContain("unresolved_preset");
    expect(codes).toContain("unknown_top_level");
    expect(diagnostics.every((item) => item.severity !== "error")).toBe(true);
  });
});

describe("extractTypography", () => {
  it("returns usable specimen data", () => {
    const spec = extractTypography(basic as ThemeDocument);
    expect(spec.fontFamilies).toHaveLength(1);
    expect(spec.fontSizes).toHaveLength(1);
    expect(spec.fontFamilies[0].fontFamily).toContain("system-ui");
  });
});

describe("groupFontFamilies", () => {
  const aliases: JsonValue[] = [
    { fontFamily: "Lato, helvetica neue, helvetica, sans-serif", name: "Lato", slug: "lato" },
    {
      fontFamily: "Crimson Pro, georgia, times new roman, serif",
      name: "Crimson Pro",
      slug: "crimson-pro",
    },
    {
      _comment: "Setting Default font",
      fontFamily: "Lato, helvetica neue, helvetica, sans-serif",
      slug: "sans",
    },
    {
      _comment: "Setting Default Serif font",
      fontFamily: "Crimson Pro, georgia, times new roman, serif",
      slug: "serif",
    },
  ];

  it("collapses nameless aliases onto the family with the same stack", () => {
    const groups = groupFontFamilies(aliases);
    expect(groups).toHaveLength(2);
    expect(groups[0]).toMatchObject({
      name: "Lato",
      slugs: ["lato", "sans"],
      indexes: [0, 2],
    });
    expect(groups[1]).toMatchObject({
      name: "Crimson Pro",
      slugs: ["crimson-pro", "serif"],
      indexes: [1, 3],
    });
  });

  it("matches a nameless entry even when it precedes the named one", () => {
    const groups = groupFontFamilies([
      { fontFamily: "Georgia, serif", slug: "serif" },
      { fontFamily: "Georgia, serif", name: "Georgia", slug: "georgia" },
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].name).toBe("Georgia");
    expect(groups[0].slugs).toEqual(["georgia", "serif"]);
    expect(groups[0].indexes).toEqual([1, 0]);
  });

  it("keeps a nameless entry with no named counterpart as its own row", () => {
    const groups = groupFontFamilies([{ fontFamily: "Menlo, monospace", slug: "mono" }]);
    expect(groups).toHaveLength(1);
    expect(groups[0].name).toBe("");
    expect(groups[0].slugs).toEqual(["mono"]);
  });

  it("matches stacks regardless of case and spacing", () => {
    const groups = groupFontFamilies([
      { fontFamily: "Lato,  Helvetica, sans-serif", name: "Lato", slug: "lato" },
      { fontFamily: "lato, helvetica, SANS-SERIF", slug: "sans" },
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].slugs).toEqual(["lato", "sans"]);
  });

  it("surfaces every alias slug through the typography spec", () => {
    const spec = extractTypography({
      settings: { typography: { fontFamilies: aliases } },
    } as ThemeDocument);
    expect(spec.fontFamilies).toHaveLength(2);
    expect(spec.fontFamilies[0].slugs).toEqual(["lato", "sans"]);
    expect(spec.fontFamilies[0].slug).toBe("lato");
  });
});

describe("exportPalette", () => {
  it("exports CSS variables and CSV from the solid palette", () => {
    expect(exportPalette(basic as ThemeDocument, "css")).toContain("--wp--preset--color--primary");
    expect(exportPalette(basic as ThemeDocument, "csv")).toContain('"slug","name","hex"');
  });
});

describe("previewTheme", () => {
  it("extracts document details for import preview", () => {
    const preview = previewTheme(complex as ThemeDocument);
    expect(preview.palette).toHaveLength(2);
    expect(preview.gradients).toHaveLength(1);
    expect(preview.duotone).toHaveLength(1);
    expect(preview.fontFamilies).toHaveLength(1);
    expect(preview.layout.widthDifferencePx).toBe(672);
  });
});
