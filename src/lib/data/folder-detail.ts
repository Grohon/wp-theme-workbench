import "server-only";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { effectiveFolderRole } from "@/lib/server/access";
import { analyzeThemeJson, isRecord, type ThemeDocument } from "@/lib/domain/theme-json";
import { createClient } from "@/lib/supabase/server";

export type FolderProject = {
  id: string;
  name: string;
  updatedAt: string;
  colorCount: number;
  fontFamilyCount: number;
};

export type ChildFolder = {
  id: string;
  name: string;
  projectCount: number;
  childCount: number;
};

export async function getFolderDetail(id: string) {
  await connection();
  if (!z.string().uuid().safeParse(id).success) notFound();
  const user = await requireUser();
  const supabase = await createClient();

  const { data: folder, error } = await supabase
    .from("folders")
    .select("id, name, owner_id, parent_id, created_at, updated_at")
    .eq("id", id)
    .maybeSingle();
  if (error || !folder) notFound();

  const role = await effectiveFolderRole(id, user.id);

  const [{ data: folderRows }, { data: allProjects }, { data: memberRows }, { data: ownerProfile }] =
    await Promise.all([
      supabase.from("folders").select("id, name, parent_id").order("name"),
      supabase
        .from("projects")
        .select("id, name, folder_id, updated_at, document")
        .is("deleted_at", null)
        .order("updated_at", { ascending: false }),
      supabase.from("folder_members").select("user_id, role, status").eq("folder_id", id),
      supabase
        .from("profiles")
        .select("display_name, first_name, last_name, email")
        .eq("id", folder.owner_id)
        .maybeSingle(),
    ]);

  const folderMap = new Map((folderRows ?? []).map((row) => [row.id, row] as const));
  const breadcrumbs: Array<{ id: string; name: string }> = [];
  let cursor = folder.parent_id as string | null;
  const visited = new Set<string>();
  while (cursor && !visited.has(cursor)) {
    visited.add(cursor);
    const parent = folderMap.get(cursor);
    if (!parent) break;
    breadcrumbs.unshift({ id: parent.id, name: parent.name });
    cursor = parent.parent_id as string | null;
  }

  const projectCounts = new Map<string, number>();
  for (const project of allProjects ?? []) {
    const folderId = project.folder_id as string | null;
    if (folderId) projectCounts.set(folderId, (projectCounts.get(folderId) ?? 0) + 1);
  }

  const childFolders: ChildFolder[] = (folderRows ?? [])
    .filter((row) => row.parent_id === id)
    .map((row) => ({
      id: row.id,
      name: row.name,
      projectCount: projectCounts.get(row.id) ?? 0,
      childCount: (folderRows ?? []).filter((child) => child.parent_id === row.id).length,
    }));

  const projects: FolderProject[] = (allProjects ?? [])
    .filter((row) => row.folder_id === id)
    .map((row) => {
      const analysis = isRecord(row.document) ? analyzeThemeJson(row.document as ThemeDocument) : null;
      return {
        id: row.id,
        name: row.name,
        updatedAt: row.updated_at,
        colorCount: analysis?.colors.solidCount ?? 0,
        fontFamilyCount: analysis?.typography.fontFamilies ?? 0,
      };
    });

  const userIds = Array.from(new Set((memberRows ?? []).map((member) => member.user_id)));
  const { data: profiles } = userIds.length
    ? await supabase
        .from("profiles")
        .select("id, display_name, first_name, last_name, email")
        .in("id", userIds)
    : { data: [] };
  const profileById = new Map((profiles ?? []).map((profile) => [profile.id, profile]));

  const ownerName =
    ownerProfile?.display_name?.trim() ||
    `${ownerProfile?.first_name ?? ""} ${ownerProfile?.last_name ?? ""}`.trim() ||
    ownerProfile?.email ||
    "Unknown";

  return {
    folder: {
      id: folder.id,
      name: folder.name,
      ownerId: folder.owner_id,
      parentId: folder.parent_id as string | null,
      ownerName,
      createdAt: folder.created_at,
      updatedAt: folder.updated_at,
    },
    breadcrumbs,
    role: (role ?? "viewer") as "owner" | "editor" | "viewer",
    canEdit: role === "owner" || role === "editor",
    projects,
    childFolders,
    members: (memberRows ?? []).map((member) => {
      const profile = profileById.get(member.user_id);
      const name =
        profile?.display_name?.trim() ||
        `${profile?.first_name ?? ""} ${profile?.last_name ?? ""}`.trim() ||
        profile?.email ||
        member.user_id;
      return {
        userId: member.user_id,
        name,
        email: profile?.email ?? "",
        role: member.role,
        status: member.status,
      };
    }),
  };
}
