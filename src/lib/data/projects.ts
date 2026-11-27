import "server-only";
import { connection } from "next/server";
import { requireUser } from "@/lib/auth";
import { analyzeThemeJson, isRecord, type ThemeDocument } from "@/lib/domain/theme-json";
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
  folders: Array<{ id: string; name: string; canEdit: boolean }>;
};

export async function getProjectsData(): Promise<ProjectsData> {
  await connection();
  const user = await requireUser();
  const supabase = await createClient();

  const [{ data: projectRows }, { data: ownedRows }, { data: editorRows }] = await Promise.all([
    supabase
      .from("projects")
      .select("id, name, folder_id, updated_at, document")
      .is("deleted_at", null)
      .order("updated_at", { ascending: false }),
    supabase.from("folders").select("id, name").eq("owner_id", user.id),
    supabase
      .from("folder_members")
      .select("folder_id, role")
      .eq("user_id", user.id)
      .eq("status", "accepted")
      .in("role", ["owner", "editor"]),
  ]);

  const folderIds = Array.from(
    new Set([
      ...(ownedRows ?? []).map((folder) => folder.id),
      ...(editorRows ?? []).map((membership) => membership.folder_id),
    ]),
  );
  const { data: sharedRows } = folderIds.length
    ? await supabase.from("folders").select("id, name").in("id", folderIds)
    : { data: [] };

  const folderNames = new Map<string, string>();
  for (const folder of ownedRows ?? []) folderNames.set(folder.id, folder.name);
  for (const folder of sharedRows ?? []) folderNames.set(folder.id, folder.name);
  const editableIds = new Set([
    ...(ownedRows ?? []).map((folder) => folder.id),
    ...(editorRows ?? []).map((membership) => membership.folder_id),
  ]);

  const projects = (projectRows ?? []).map((row) => {
    const analysis = isRecord(row.document)
      ? analyzeThemeJson(row.document as ThemeDocument)
      : null;
    return {
      id: row.id,
      name: row.name,
      folderId: row.folder_id,
      folderName: row.folder_id ? folderNames.get(row.folder_id) ?? null : null,
      updatedAt: row.updated_at,
      colorCount: analysis?.colors.solidCount ?? 0,
      fontFamilyCount: analysis?.typography.fontFamilies ?? 0,
    };
  });

  return {
    projects,
    folders: [
      ...(ownedRows ?? []).map((folder) => ({ ...folder, canEdit: true })),
      ...(sharedRows ?? [])
        .filter((folder) => !editableIds.has(folder.id))
        .map((folder) => ({ ...folder, canEdit: editableIds.has(folder.id) })),
    ],
  };
}
