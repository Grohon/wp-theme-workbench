import { describe, expect, it } from "vitest";
import { can, canEditPrivate } from "@/lib/domain/access/roles";

describe("folder roles", () => {
  it("lets editors manage projects but not membership or the folder", () => {
    expect(can("editor", "createProjects")).toBe(true);
    expect(can("editor", "deleteProjects")).toBe(true);
    expect(can("editor", "inviteMembers")).toBe(false);
    expect(can("editor", "deleteFolder")).toBe(false);
  });

  it("keeps viewers read-only", () => {
    expect(can("viewer", "view")).toBe(true);
    expect(can("viewer", "editProjects")).toBe(false);
    expect(can(null, "view")).toBe(false);
  });

  it("gives private project creators full project control", () => {
    expect(canEditPrivate(true, "renameProjects")).toBe(true);
    expect(canEditPrivate(false, "view")).toBe(true);
    expect(canEditPrivate(false, "editProjects")).toBe(false);
  });
});
