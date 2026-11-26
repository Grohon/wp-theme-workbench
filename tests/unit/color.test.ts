import { describe, expect, it } from "vitest";
import {
  consensusName,
  descriptiveName,
  extractColorObservations,
  hexToOklch,
  isFunctionalName,
  nameHex,
  normalizeHex,
  slugify,
} from "@/lib/domain/color";
import complex from "../fixtures/theme-json/complex.json";
import type { ThemeDocument } from "@/lib/domain/theme-json";

describe("normalizeHex", () => {
  it("normalizes shorthand and full HEX to one identity", () => {
    for (const input of ["fff", "#fff", "ffffff", "#ffffff", "#FFFFFF"]) {
      expect(normalizeHex(input)).toEqual({ ok: true, hex: "#FFFFFF" });
    }
  });

  it("rejects alpha HEX without converting it", () => {
    expect(normalizeHex("#ffffff80")).toMatchObject({
      ok: false,
      reason: "non-opaque",
    });
  });
});

describe("oklch", () => {
  it("anchors white and black lightness", () => {
    expect(hexToOklch("#FFFFFF")!.l).toBeCloseTo(1, 2);
    expect(hexToOklch("#000000")!.l).toBeCloseTo(0, 2);
  });

  it("produces a deterministic hue for red", () => {
    expect(hexToOklch("#FF0000")!.h).toBeCloseTo(29, 0);
  });
});

describe("naming", () => {
  it("returns canonical records unchanged", () => {
    const result = nameHex("#ffffff", {
      findCanonical: () => ({
        hex: "#FFFFFF",
        name: "Custom White",
        slug: "custom-white",
        namingType: "descriptive",
      }),
    });
    expect(result.ok && result.decision).toMatchObject({
      name: "Custom White",
      source: "canonical",
    });
  });

  it("prefers learned consensus over generated names", () => {
    const result = nameHex("#123456", {
      getEvidence: () => [
        { projectId: "a", name: "Slate Blue" },
        { projectId: "b", name: "Slate Blue" },
        { projectId: "c", name: "Slate Blue" },
        { projectId: "d", name: "Ocean" },
      ],
    });
    expect(result.ok && result.decision).toMatchObject({
      name: "Slate Blue",
      slug: "slate-blue",
      source: "learned",
      reviewRequired: false,
    });
  });

  it("rejects functional role labels as naming votes", () => {
    expect(consensusName([
      { projectId: "a", name: "Primary" },
      { projectId: "b", name: "Background" },
      { projectId: "c", name: "Accent" },
    ])).toBeNull();
    expect(isFunctionalName("MAIN TEXT")).toBe(true);
  });

  it("generates natural names without numbered suffixes", () => {
    const name = descriptiveName("#123456");
    expect(name).not.toMatch(/\d/);
    expect(slugify(name)).toBe(name.toLowerCase().replace(/[^a-z0-9]+/g, "-"));
  });
});

describe("extraction", () => {
  it("classifies palette entries as primary and other occurrences as supplementary", () => {
    const observations = extractColorObservations(complex as ThemeDocument);
    const palette = observations.filter((item) => item.sourceKind === "palette");
    expect(palette.every((item) => item.isPrimary)).toBe(true);

    const preset = observations.find((item) => item.sourceKind === "preset_reference");
    expect(preset?.hex).toBe("#FAF8F3");
    expect(preset?.isPrimary).toBe(false);

    const gradient = observations.filter((item) => item.sourceKind === "gradient");
    expect(gradient.length).toBe(2);
  });
});
