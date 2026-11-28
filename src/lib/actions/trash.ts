"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { assertFolderRole } from "@/lib/server/access";
import { logActivity } from "@/lib/server/activity";
import { syncProjectObservations } from "@/lib/server/learning";
import type { ThemeDocument } from "@/lib/domain/theme-json";
import { createServiceClient } from "@/lib/supabase/service";

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function revalidateWorkspace() {
  revalidatePath("/trash");
  revalidatePath("/folders");
  revalidatePath("/projects");
  revalidatePath("/dashboard");
}

export async function restoreProject(formData: FormData): Promise<void> {
  const user = await requireUser();
  const projectId = field(formData, "projectId");
  if (!projectId) throw new Error("Project is required.");

  const service = createServiceClient();
  const { data: project } = await service
    .from("projects")
    .select("id, creator_id, folder_id, document, deleted_at")
    .eq("id", projectId)
    .maybeSingle();
  if (!project || !project.deleted_at) throw new Error("Deleted project not found.");

  if (project.folder_id) {
    await assertFolderRole(project.folder_id, user.id, ["owner", "editor"]);
  } else if (project.creator_id !== user.id) {
    throw new Error("You do not have permission to restore this project.");
  }

  const { error } = await service
    .from("projects")
    .update({ deleted_at: null, deleted_by: null, deleted_folder_id: null })
    .eq("id", projectId);
  if (error) throw new Error(error.message);
  await syncProjectObservations(projectId, project.document as ThemeDocument);
  await logActivity({
    actorId: user.id,
    projectId,
    eventType: "project_restored",
    summary: "Restored project from trash",
  });
  revalidateWorkspace();
}

async function deletedSubtreeFolderIds(folderId: string): Promise<string[]> {
  const service = createServiceClient();
  const { data, error } = await service.from("folders").select("id, parent_id");
  if (error) throw new Error(error.message);
  const children = new Map<string, string[]>();
  for (const folder of data ?? []) {
    const parent = folder.parent_id as string | null;
    if (!parent) continue;
    children.set(parent, [...(children.get(parent) ?? []), folder.id]);
  }
  const result: string[] = [];
  const queue = [folderId];
  const visited = new Set<string>();
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (visited.has(current)) continue;
    visited.add(current);
    result.push(current);
    queue.push(...(children.get(current) ?? []));
  }
  return result;
}

export async function restoreFolder(formData: FormData): Promise<void> {
  const user = await requireUser();
  const folderId = field(formData, "folderId");
  if (!folderId) throw new Error("Folder is required.");
  await assertFolderRole(folderId, user.id, ["owner"]);

  const service = createServiceClient();
  const { data: folder } = await service
    .from("folders")
    .select("id, deleted_at")
    .eq("id", folderId)
    .maybeSingle();
  if (!folder || !folder.deleted_at) throw new Error("Deleted folder not found.");

  const subtree = await deletedSubtreeFolderIds(folderId);
  const { data: projects } = await service
    .from("projects")
    .select("id, document")
    .in("deleted_folder_id", subtree)
    .not("deleted_at", "is", null);

  const { error: folderError } = await service
    .from("folders")
    .update({ deleted_at: null, deleted_by: null })
    .in("id", subtree);
  if (folderError) throw new Error(folderError.message);

  const { error: projectError } = await service
    .from("projects")
    .update({ deleted_at: null, deleted_by: null, deleted_folder_id: null })
    .in("deleted_folder_id", subtree);
  if (projectError) throw new Error(projectError.message);

  for (const project of projects ?? []) {
    await syncProjectObservations(project.id, project.document as ThemeDocument);
  }

  await logActivity({
    actorId: user.id,
    folderId,
    eventType: "folder_restored",
    summary: "Restored folder from trash",
  });
  revalidateWorkspace();
}

export async function purgeDeletedWorkspace(_formData: FormData): Promise<void> {
  void _formData;
  const user = await requireUser();
  if (!user.isAdmin) throw new Error("Administrator access required.");
  const service = createServiceClient();
  const { error } = await service.rpc("purge_deleted_workspace");
  if (error) throw new Error(error.message);
  revalidateWorkspace();
}
