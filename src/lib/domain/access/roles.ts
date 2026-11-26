export type FolderRole = "owner" | "editor" | "viewer";

export type Capability =
  | "view"
  | "createProjects"
  | "editProjects"
  | "deleteProjects"
  | "addColors"
  | "renameProjects"
  | "inviteMembers"
  | "changeRoles"
  | "removeMembers"
  | "renameFolder"
  | "deleteFolder";

const MATRIX: Record<Capability, FolderRole[]> = {
  view: ["owner", "editor", "viewer"],
  createProjects: ["owner", "editor"],
  editProjects: ["owner", "editor"],
  deleteProjects: ["owner", "editor"],
  addColors: ["owner", "editor"],
  renameProjects: ["owner", "editor"],
  inviteMembers: ["owner"],
  changeRoles: ["owner"],
  removeMembers: ["owner"],
  renameFolder: ["owner"],
  deleteFolder: ["owner"],
};

/** Folder-role capability check. Null means no accepted folder membership. */
export function can(role: FolderRole | null, capability: Capability): boolean {
  return role !== null && MATRIX[capability].includes(role);
}

/** Private projects have no folder role; only their creator may modify them. */
export function canEditPrivate(isCreator: boolean, capability: Capability): boolean {
  if (!isCreator) return capability === "view";
  return MATRIX[capability].includes("owner");
}
