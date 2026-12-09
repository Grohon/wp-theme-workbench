import { afterEach, describe, expect, it, vi } from "vitest";
import { assertAllowedProject } from "../../scripts/guard-writes.mjs";

const url = "https://disposable-ref.supabase.co";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("assertAllowedProject", () => {
  it("allows a matching disposable project with explicit opt-in", () => {
    vi.stubEnv("DEMO_PROJECT_REF", "disposable-ref");
    vi.stubEnv("ALLOW_DESTRUCTIVE_WRITES", "1");
    expect(assertAllowedProject(url, { destructive: true })).toBe("disposable-ref");
  });

  it("rejects when no allowlist is configured", () => {
    vi.stubEnv("DEMO_PROJECT_REF", "");
    expect(() => assertAllowedProject(url)).toThrow(/set DEMO_PROJECT_REF/);
  });

  it("rejects a different project even with opt-in", () => {
    vi.stubEnv("DEMO_PROJECT_REF", "another-ref");
    vi.stubEnv("ALLOW_DESTRUCTIVE_WRITES", "1");
    expect(() => assertAllowedProject(url, { destructive: true })).toThrow(/only allowed for/);
  });

  it("requires the destructive opt-in for mutating scripts", () => {
    vi.stubEnv("DEMO_PROJECT_REF", "disposable-ref");
    vi.stubEnv("ALLOW_DESTRUCTIVE_WRITES", "");
    expect(() => assertAllowedProject(url, { destructive: true })).toThrow(/ALLOW_DESTRUCTIVE_WRITES/);
  });
});
