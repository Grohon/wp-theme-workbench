import "server-only";
import { cacheLife } from "next/cache";
import { requireUser } from "@/lib/auth";
import {
  flattenFolderTree,
  getNavigationData,
  type SidebarFolder,
} from "@/lib/data/navigation";
import { createClient } from "@/lib/supabase/server";

export type ProjectItem = {
  id: string;
  name: string;
  folderId: string | null;
  folderName: string | null;
  updatedAt: string;
  colorCount: number;
  fontFamilyCount: number;
};

export type ProjectsData = {
  projects: ProjectItem[];
  folders: Array<{ id: string; name: string; label: string; canEdit: boolean }>;
};

function collectRoles(
  folders: SidebarFolder[],
  roles: Map<string, "owner" | "editor" | "viewer">,
) {
  for (const folder of folders) {
    roles.set(folder.id, folder.role);
    collectRoles(folder.children, roles);
  }
}

export async function getProjectsData(): Promise<ProjectsData> {
  "use cache: private";
  cacheLife({ stale: 300 });
  const user = await requireUser();
  const supabase = await createClient();
  const navigation = await getNavigationData(user);

  const { data: projectRows } = await supabase
    .from("projects")
    .select("id, name, folder_id, updated_at, color_count, font_family_count")
    .is("deleted_at", null)
    .order("updated_at", { ascending: false });

  const roles = new Map<string, "owner" | "editor" | "viewer">();
  collectRoles(navigation.workspaceFolders, roles);
  collectRoles(navigation.sharedFolders, roles);

  const folderLabels = new Map<string, { name: string; label: string; canEdit: boolean }>();
  for (const folder of [
    ...flattenFolderTree(navigation.workspaceFolders),
    ...flattenFolderTree(navigation.sharedFolders),
  ]) {
    const role = roles.get(folder.id);
    folderLabels.set(folder.id, {
      name: folder.name,
      label: folder.label,
      canEdit: role === "owner" || role === "editor",
    });
  }

  const projects = (projectRows ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    folderId: row.folder_id,
    folderName: row.folder_id ? folderLabels.get(row.folder_id)?.label ?? null : null,
    updatedAt: row.updated_at,
    colorCount: row.color_count ?? 0,
    fontFamilyCount: row.font_family_count ?? 0,
  }));

  return {
    projects,
    folders: [...folderLabels.entries()].map(([id, folder]) => ({
      id,
      name: folder.name,
      label: folder.label,
      canEdit: folder.canEdit,
    })),
  };
}
