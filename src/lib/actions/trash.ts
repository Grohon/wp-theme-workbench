"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { logActivity } from "@/lib/server/activity";
import { syncProjectObservations } from "@/lib/server/learning";
import type { ThemeDocument } from "@/lib/domain/theme-json";
import { createClient } from "@/lib/supabase/server";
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

  const supabase = await createClient();
  // The definer RPC derives permission from auth.uid(), locks the project and
  // folder chain, and reactivates observations in the same transaction.
  const { error } = await supabase.rpc("restore_project_from_trash", {
    p_project_id: projectId,
  });
  if (error) throw new Error(error.message);

  await logActivity({
    actorId: user.id,
    projectId,
    eventType: "project_restored",
    summary: "Restored project from trash",
  });
  revalidateWorkspace();
}

export async function restoreFolder(formData: FormData): Promise<void> {
  const user = await requireUser();
  const folderId = field(formData, "folderId");
  if (!folderId) throw new Error("Folder is required.");

  const supabase = await createClient();
  const { data: projectIds, error } = await supabase.rpc("restore_folder_from_trash", {
    p_folder_id: folderId,
  });
  if (error) throw new Error(error.message);

  // The RPC returns the restored project ids; derived observations are synced
  // here until the learning RPCs are folded into the restore transaction.
  const service = createServiceClient();
  for (const projectId of (projectIds ?? []) as string[]) {
    const { data: project } = await service
      .from("projects")
      .select("document")
      .eq("id", projectId)
      .maybeSingle();
    if (project) await syncProjectObservations(projectId, project.document as ThemeDocument);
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
