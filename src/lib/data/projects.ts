import "server-only";
import { connection } from "next/server";
import { requireUser } from "@/lib/auth";
import { analyzeThemeJson, isRecord, type ThemeDocument } from "@/lib/domain/theme-json";
import { flattenFolderTree, getNavigationData } from "@/lib/data/navigation";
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

export async function getProjectsData(): Promise<ProjectsData> {
  await connection();
  const user = await requireUser();
  const supabase = await createClient();
  const navigation = await getNavigationData(user);

  const { data: projectRows } = await supabase
    .from("projects")
    .select("id, name, folder_id, updated_at, document")
    .is("deleted_at", null)
    .order("updated_at", { ascending: false });

  const folderLabels = new Map<string, { name: string; label: string; canEdit: boolean }>();
  for (const folder of [
    ...flattenFolderTree(navigation.workspaceFolders),
    ...flattenFolderTree(navigation.sharedFolders),
  ]) {
    folderLabels.set(folder.id, {
      name: folder.name,
      label: folder.label,
      canEdit: true,
    });
  }

  const projects = (projectRows ?? []).map((row) => {
    const analysis = isRecord(row.document)
      ? analyzeThemeJson(row.document as ThemeDocument)
      : null;
    return {
      id: row.id,
      name: row.name,
      folderId: row.folder_id,
      folderName: row.folder_id ? folderLabels.get(row.folder_id)?.label ?? null : null,
      updatedAt: row.updated_at,
      colorCount: analysis?.colors.solidCount ?? 0,
      fontFamilyCount: analysis?.typography.fontFamilies ?? 0,
    };
  });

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
