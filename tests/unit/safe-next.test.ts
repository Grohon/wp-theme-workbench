import { describe, expect, it } from "vitest";
import { safeNextPath } from "@/lib/navigation/safe-next";

describe("safeNextPath", () => {
  it("keeps a local path", () => {
    expect(safeNextPath("/projects/123?tab=colors")).toBe("/projects/123?tab=colors");
  });

  it.each([null, undefined, "", "https://evil.example", "//evil.example", "/\\evil.example"])(
    "falls back to the dashboard for %s",
    (value) => {
      expect(safeNextPath(value)).toBe("/dashboard");
    },
  );
});
