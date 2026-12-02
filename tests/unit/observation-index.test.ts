import { describe, expect, it } from "vitest";
import { indexExistingObservations } from "@/lib/server/learning";

const row = (overrides: Record<string, unknown>) => ({
  id: "id",
  hex: "#FFFFFF",
  name: "White",
  is_primary: true,
  conflict: false,
  source_kind: "palette",
  source_path: "settings.color.palette[0]",
  active: true,
  source_type: "imported",
  first_observed_at: "2026-01-01T00:00:00Z",
  ...overrides,
});

describe("indexExistingObservations", () => {
  it("includes the first row for each key", () => {
    const index = indexExistingObservations([
      row({ id: "a", hex: "#FFFFFF" }),
      row({ id: "b", hex: "#000000" }),
    ]);
    expect(index.get("primary:#FFFFFF")?.id).toBe("a");
    expect(index.get("primary:#000000")?.id).toBe("b");
  });

  it("prefers an active row over an inactive duplicate", () => {
    const index = indexExistingObservations([
      row({ id: "inactive", active: false, first_observed_at: "2025-01-01T00:00:00Z" }),
      row({ id: "active", active: true, first_observed_at: "2026-01-01T00:00:00Z" }),
    ]);
    expect(index.get("primary:#FFFFFF")?.id).toBe("active");
  });

  it("keeps the oldest row when both have the same active state", () => {
    const index = indexExistingObservations([
      row({ id: "newer", first_observed_at: "2026-01-01T00:00:00Z" }),
      row({ id: "older", first_observed_at: "2025-01-01T00:00:00Z" }),
    ]);
    expect(index.get("primary:#FFFFFF")?.id).toBe("older");
  });
});
