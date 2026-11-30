import { describe, expect, it } from "vitest";
import {
  contrastRatio,
  evaluateContrast,
  findSimilarColors,
  suggestAccessibleForeground,
  consensusName,
  descriptiveName,
  eligiblePrimaryProjectCount,
  extractColorObservations,
  hexToOklch,
  isCssColorFunction,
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

  it("counts at most one naming vote per project", () => {
    expect(consensusName([
      { projectId: "a", name: "Slate Blue" },
      { projectId: "a", name: "Slate Blue" },
      { projectId: "b", name: "Ocean" },
      { projectId: "c", name: "Ocean" },
    ])).toBeNull();
  });

  it("requires agreement from at least three projects", () => {
    expect(consensusName([
      { projectId: "a", name: "Slate Blue" },
      { projectId: "a", name: "Slate Blue" },
      { projectId: "b", name: "Slate Blue" },
    ])).toBeNull();
  });

  it("honors configurable consensus thresholds", () => {
    const evidence = [
      { projectId: "a", name: "Slate Blue" },
      { projectId: "b", name: "Slate Blue" },
    ];
    expect(consensusName(evidence)).toBeNull();
    expect(consensusName(evidence, { minProjects: 2, agreement: 1 })).toBe("Slate Blue");
  });

  it("rejects conflicting project names", () => {
    expect(consensusName([
      { projectId: "a", name: "Slate Blue" },
      { projectId: "b", name: "Slate Blue" },
      { projectId: "c", name: "Ocean" },
      { projectId: "d", name: "Ocean" },
    ])).toBeNull();
  });

  it("rejects functional role labels as naming votes", () => {
    expect(consensusName([
      { projectId: "a", name: "Primary" },
      { projectId: "b", name: "Background" },
      { projectId: "c", name: "Accent" },
    ])).toBeNull();
    expect(isFunctionalName("MAIN TEXT")).toBe(true);
    expect(isFunctionalName("Brand Color")).toBe(true);
    expect(isFunctionalName("primary color")).toBe(true);
    expect(consensusName([
      { projectId: "a", name: "Brand Color" },
      { projectId: "b", name: "Secondary Color" },
      { projectId: "c", name: "Accent Color" },
    ])).toBeNull();
  });

  it("generates natural names without numbered suffixes", () => {
    const name = descriptiveName("#123456");
    expect(name).not.toMatch(/\d/);
    expect(slugify(name)).toBe(name.toLowerCase().replace(/[^a-z0-9]+/g, "-"));
  });

  it("does not borrow an existing canonical name for an unknown HEX", () => {
    const result = nameHex("#CCCCCC", {
      getDictionary: () => [],
      getExistingNames: () => ["Black", "Blue"],
    });
    expect(result.ok && result.decision).toMatchObject({
      name: "Light Gray",
      source: "generated",
    });
  });
});

describe("primary-only abstention", () => {
  it("excludes supplementary evidence from votes and the denominator", () => {
    const evidence = [
      { projectId: "a", name: "Slate Blue", isPrimary: true },
      { projectId: "b", name: "Slate Blue", isPrimary: true },
      { projectId: "c", name: "Slate Blue", isPrimary: true },
      { projectId: "x", name: "Ocean", isPrimary: false },
      { projectId: "y", name: "Ocean", isPrimary: false },
      { projectId: "z", name: "Ocean", isPrimary: false },
    ];
    expect(eligiblePrimaryProjectCount(evidence)).toBe(3);
    expect(consensusName(evidence, { minProjects: 4, agreement: 1 })).toBeNull();
    expect(consensusName(evidence, { minProjects: 3, agreement: 1 })).toBe("Slate Blue");
  });

  it("abstains when a single project has conflicting primary names", () => {
    const evidence = [
      { projectId: "a", name: "Slate Blue", isPrimary: true },
      { projectId: "a", name: "Ocean", isPrimary: true },
      { projectId: "b", name: "Slate Blue", isPrimary: true },
      { projectId: "c", name: "Slate Blue", isPrimary: true },
    ];
    expect(eligiblePrimaryProjectCount(evidence)).toBe(2);
    expect(consensusName(evidence, { minProjects: 3, agreement: 1 })).toBeNull();
  });

  it("excludes abstaining conflict rows and repeated occurrences", () => {
    const evidence = [
      { projectId: "a", name: "Slate Blue", isPrimary: true },
      { projectId: "a", name: "Slate Blue", isPrimary: true },
      { projectId: "b", name: "Slate Blue", isPrimary: true },
      { projectId: "c", name: "", isPrimary: true, conflict: true },
      { projectId: "d", name: "Ocean", isPrimary: false },
    ];
    expect(eligiblePrimaryProjectCount(evidence)).toBe(2);
    expect(consensusName(evidence, { minProjects: 3, agreement: 1 })).toBeNull();
  });

  it("uses deterministic display casing independent of evidence order", () => {
    const forward = [
      { projectId: "a", name: "slate blue", isPrimary: true },
      { projectId: "b", name: "Slate Blue", isPrimary: true },
      { projectId: "c", name: "Slate Blue", isPrimary: true },
    ];
    const reverse = [...forward].reverse();
    expect(consensusName(forward, { minProjects: 3, agreement: 1 })).toBe("Slate Blue");
    expect(consensusName(reverse, { minProjects: 3, agreement: 1 })).toBe("Slate Blue");
  });

  it("gates learned review on auto_approve_high", () => {
    const getEvidence = () => [
      { projectId: "a", name: "Slate Blue" },
      { projectId: "b", name: "Slate Blue" },
      { projectId: "c", name: "Slate Blue" },
    ];
    const approved = nameHex("#123456", {
      getEvidence,
      getConsensusRules: () => ({ minProjects: 3, agreement: 1, autoApproveHigh: true }),
    });
    const reviewed = nameHex("#123456", {
      getEvidence,
      getConsensusRules: () => ({ minProjects: 3, agreement: 1, autoApproveHigh: false }),
    });
    expect(approved.ok && approved.decision.reviewRequired).toBe(false);
    expect(reviewed.ok && reviewed.decision.reviewRequired).toBe(true);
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

  it("recognizes rgb/rgba/hsl/hsla as diagnostics without canonical identity", () => {
    const document = {
      version: 3,
      settings: {
        color: {
          palette: [
            { name: "CSS Blue", slug: "css-blue", color: "rgba(0, 0, 255, 0.5)" },
            { name: "Hex Blue", slug: "hex-blue", color: "#0000ff" },
          ],
        },
      },
      styles: { color: { text: "hsl(210, 100%, 50%)" } },
    } as ThemeDocument;
    const observations = extractColorObservations(document);
    const diagnostics = observations.filter((item) => !item.canonicalIdentity);

    expect(isCssColorFunction("rgba(0, 0, 255, 0.5)")).toBe(true);
    expect(isCssColorFunction("#0000FF")).toBe(false);
    expect(diagnostics.map((item) => item.raw)).toEqual([
      "rgba(0, 0, 255, 0.5)",
      "hsl(210, 100%, 50%)",
    ]);
    expect(diagnostics.every((item) => !item.isPrimary && item.hex === "")).toBe(true);
    expect(
      observations.some(
        (item) => item.isPrimary && item.hex === "#0000FF" && item.sourceKind === "palette",
      ),
    ).toBe(true);
  });
});

describe("WCAG contrast", () => {
  it("matches known contrast ratios", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 1);
    expect(contrastRatio("#FF0000", "#FFFFFF")).toBeCloseTo(4, 0);
  });

  it("applies AA and AAA thresholds", () => {
    const result = evaluateContrast("#767676", "#FFFFFF")!;
    expect(result.aaNormal).toBe(true);
    expect(result.aaaNormal).toBe(false);
    expect(result.aaLarge).toBe(true);
  });

  it("suggests an accessible foreground without changing identity inputs", () => {
    const suggestion = suggestAccessibleForeground("#FFFFFF", 7, "#777777")!;
    expect(contrastRatio(suggestion, "#FFFFFF")).toBeGreaterThanOrEqual(7);
    expect(suggestion).toMatch(/^#[0-9A-F]{6}$/);
  });
});

describe("color similarity", () => {
  it("ranks nearby colors and never returns the exact HEX", () => {
    const result = findSimilarColors("#123456", [
      { hex: "#FFFFFF", name: "White" },
      { hex: "#123457", name: "Near Blue" },
      { hex: "123456", name: "Same" },
      { hex: "#12345B", name: "Near Blue B" },
    ])!;
    expect(result.map((item) => item.hex)).toEqual(["#123457", "#12345B", "#FFFFFF"]);
    expect(result.some((item) => item.hex === "#123456")).toBe(false);
  });

  it("returns null for unsupported input", () => {
    expect(findSimilarColors("not-a-color", [])).toBeNull();
  });
});
