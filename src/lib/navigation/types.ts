export type SidebarProject = {
  id: string;
  name: string;
  folderId: string | null;
};

export type SidebarFolder = {
  id: string;
  name: string;
  parentId: string | null;
  role: "owner" | "editor" | "viewer";
  ownerId: string;
  projects: SidebarProject[];
  children: SidebarFolder[];
  totalCount: number;
};

export type NavigationData = {
  workspaceFolders: SidebarFolder[];
  workspaceProjects: SidebarProject[];
  sharedFolders: SidebarFolder[];
  sharedProjects: SidebarProject[];
};

export function collectFolderProjects(folders: SidebarFolder[]): SidebarProject[] {
  return folders.flatMap((folder) => [
    ...folder.projects,
    ...collectFolderProjects(folder.children),
  ]);
}

export function flattenFolderTree(
  folders: SidebarFolder[],
  prefix = "",
): Array<{ id: string; name: string; label: string }> {
  const result: Array<{ id: string; name: string; label: string }> = [];
  for (const folder of folders) {
    const label = `${prefix}${folder.name}`;
    result.push({ id: folder.id, name: folder.name, label });
    result.push(...flattenFolderTree(folder.children, `${label} / `));
  }
  return result;
}
