import { describe, expect, it } from "vitest";
import { analyzeColor } from "@/lib/domain/color/analysis";
import { bestReferenceName, findReferenceColors } from "@/lib/domain/color/reference";
import { nameHex } from "@/lib/domain/color";

describe("color analysis", () => {
  it("analyzes neutral and chromatic colors", () => {
    const black = analyzeColor("#000000");
    const blue = analyzeColor("#0000FF");
    expect(black?.isNeutral).toBe(true);
    expect(black?.isVeryDark).toBe(true);
    expect(blue?.family).toBe("Blue");
    expect(blue?.isNeutral).toBe(false);
  });
});

describe("reference dataset matching", () => {
  it("finds established names for common colors", () => {
    const matches = findReferenceColors("#FF0000", 5);
    expect(matches.some((match) => /red/i.test(match.name))).toBe(true);
  });

  it("returns a reference name only for close matches", () => {
    const red = bestReferenceName("#FF0000");
    expect(red).not.toBeNull();
  });

  it("prefers natural color vocabulary over obscure dataset names", () => {
    expect(bestReferenceName("#CCCCCC")?.name).toMatch(/^(Silver|Light Gray)$/);
    const name = bestReferenceName("#A1B2C3")?.name ?? "";
    expect(name).not.toMatch(/[-']/);
  });

  it("uses reference naming when supplied to the engine", () => {
    const result = nameHex("#A1B2C3", {
      findReference: () => ({ name: "Slate Blue", slug: "slate-blue", hex: "#A1B2C3" }),
    });
    expect(result.ok && result.decision).toMatchObject({
      name: "Slate Blue",
      source: "reference",
      algorithmVersion: "1.1.0",
    });
  });

  it("only learns from exact-HEX primary evidence, not a nearby reference name", () => {
    const result = nameHex("#FF0001", {
      getEvidence: () => [
        { projectId: "a", name: "Crimson" },
        { projectId: "b", name: "Crimson" },
        { projectId: "c", name: "Crimson" },
      ],
      findReference: () => ({ name: "Red", slug: "red", hex: "#FF0000" }),
    });
    expect(result.ok && result.decision).toMatchObject({ name: "Crimson", source: "learned" });
  });

  it("does not learn from conflicting primary evidence", () => {
    const result = nameHex("#123456", {
      getEvidence: () => [
        { projectId: "a", name: "Slate Blue", isPrimary: true },
        { projectId: "b", name: "Slate Blue", isPrimary: true },
        { projectId: "c", name: "Ocean", isPrimary: true },
        { projectId: "d", name: "Ocean", isPrimary: true },
      ],
      findReference: () => null,
    });
    expect(result.ok && result.decision.source).not.toBe("learned");
  });

  it("keeps a stable learned name across revisions, duplicates, and restore-like cycles", () => {
    const evidence = [
      { projectId: "a", name: "Slate Blue", isPrimary: true },
      { projectId: "a", name: "Slate Blue", isPrimary: true },
      { projectId: "b", name: "Slate Blue", isPrimary: true },
      { projectId: "b", name: "Slate Blue", isPrimary: true },
      { projectId: "c", name: "slate blue", isPrimary: true },
    ];
    const rules = () => ({ minProjects: 3, agreement: 1, autoApproveHigh: true });
    const first = nameHex("#123456", { getEvidence: () => evidence, getConsensusRules: rules });
    const afterRestore = nameHex("#123456", {
      getEvidence: () => [...evidence].reverse(),
      getConsensusRules: rules,
    });
    expect(first.ok && first.decision.name).toBe("Slate Blue");
    expect(afterRestore.ok && afterRestore.decision.name).toBe(first.ok && first.decision.name);
  });
});
