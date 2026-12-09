"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import type { ThemeDocument } from "@/lib/domain/theme-json";
import { logActivity } from "@/lib/server/activity";
import { syncProjectObservations } from "@/lib/server/learning";
import { createClient } from "@/lib/supabase/server";

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function optionalFolderId(formData: FormData): string | null {
  const value = field(formData, "folderId");
  return value || null;
}

/** SQLSTATE contract of the project-write RPCs (see 20261203000000_project_write_rpcs.sql). */
function rpcError(error: { code?: string; message?: string }): Error {
  switch (error.code) {
    case "22023": // 400
      return new Error(error.message || "Invalid input.");
    case "42501": // 403
      return new Error(error.message || "You do not have permission for this action.");
    case "P0002": // 404
      return new Error(error.message || "Resource not found.");
    case "40001": // 409
      return new Error(error.message || "The workspace changed; please retry.");
    default:
      return new Error(error.message || "Request failed.");
  }
}

export async function createProject(formData: FormData): Promise<void> {
  const name = field(formData, "name");
  if (!name) throw new Error("Project name is required.");
  const folderId = optionalFolderId(formData);
  const user = await requireUser();
  const supabase = await createClient();
  const document = {};

  // Transaction boundary: the RPC locks the destination folder, authorizes the
  // actor, and inserts the project plus its initial revision atomically.
  const { data: projectId, error } = await supabase.rpc("create_project", {
    p_name: name,
    p_folder_id: folderId,
    p_document: document,
  });
  if (error) throw rpcError(error);

  // Observation naming is app-layer code; reconcile after the write commits.
  // TODO(T-07): fold this into the RPC transaction.
  await syncProjectObservations(projectId, document as ThemeDocument);
  await logActivity({
    actorId: user.id,
    projectId,
    folderId,
    eventType: "project_created",
    summary: `Created project ${name}`,
  });
  revalidatePath("/projects");
  revalidatePath("/dashboard");
}

export async function renameProject(formData: FormData): Promise<void> {
  const projectId = field(formData, "projectId");
  const name = field(formData, "name");
  if (!projectId || !name) throw new Error("Project and name are required.");
  const user = await requireUser();
  const supabase = await createClient();
  // PostgREST silently returns zero rows when RLS rejects an update, so assert
  // the row count instead of treating an empty result as success.
  const { data, error } = await supabase
    .from("projects")
    .update({ name, updated_by: user.id })
    .eq("id", projectId)
    .is("deleted_at", null)
    .select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) {
    throw new Error("You do not have permission to rename this project, or it is in Trash.");
  }
  await logActivity({
    actorId: user.id,
    projectId,
    eventType: "project_renamed",
    summary: `Renamed project to ${name}`,
  });
  revalidatePath("/projects");
  revalidatePath("/dashboard");
}

export async function deleteProject(formData: FormData): Promise<void> {
  const projectId = field(formData, "projectId");
  if (!projectId) throw new Error("Project is required.");
  const user = await requireUser();
  const supabase = await createClient();

  // Transaction boundary: the RPC locks the project, checks write permission for
  // the creator or the owning folder, records deleted_by, and deactivates the
  // observations atomically. A direct UPDATE cannot do that: RLS silently drops
  // rows it rejects, so the action used to report success while nothing changed.
  const { error } = await supabase.rpc("soft_delete_project", { p_project_id: projectId });
  if (error) throw rpcError(error);

  await logActivity({
    actorId: user.id,
    projectId,
    eventType: "project_deleted",
    summary: `Deleted project ${projectId.slice(0, 8)}`,
  });
  revalidatePath("/projects");
  revalidatePath("/dashboard");
}

export async function duplicateProject(formData: FormData): Promise<void> {
  const projectId = field(formData, "projectId");
  if (!projectId) throw new Error("Project is required.");
  const user = await requireUser();
  const supabase = await createClient();

  // Read-only lookup for the observation sync and activity summary. The RPC
  // re-checks source read and destination write rights under lock.
  const { data: source, error: sourceError } = await supabase
    .from("projects")
    .select("name, folder_id, document")
    .eq("id", projectId)
    .is("deleted_at", null)
    .maybeSingle();
  if (sourceError) throw new Error(sourceError.message);
  if (!source) throw new Error("Project not found.");

  // Transaction boundary: source project and destination folder chain are
  // locked before the copy and its initial revision are inserted.
  const { data: copyId, error } = await supabase.rpc("duplicate_project", {
    p_project_id: projectId,
    p_destination_folder_id: source.folder_id,
  });
  if (error) throw rpcError(error);

  await syncProjectObservations(copyId, source.document as ThemeDocument);
  await logActivity({
    actorId: user.id,
    projectId: copyId,
    folderId: source.folder_id,
    eventType: "project_duplicated",
    summary: `Duplicated project ${source.name}`,
  });
  revalidatePath("/projects");
  revalidatePath("/dashboard");
}

export async function moveProject(formData: FormData): Promise<void> {
  const projectId = field(formData, "projectId");
  const folderId = optionalFolderId(formData);
  if (!projectId) throw new Error("Project is required.");
  const user = await requireUser();
  const supabase = await createClient();

  // Transaction boundary: the RPC locks the project then both folder chains,
  // checks write rights on each side, and enforces the shared-folder boundary.
  const { error } = await supabase.rpc("move_project", {
    p_project_id: projectId,
    p_folder_id: folderId,
    p_boundary_confirmed: field(formData, "boundaryConfirmed") === "true",
  });
  if (error) throw rpcError(error);

  await logActivity({
    actorId: user.id,
    projectId,
    folderId,
    eventType: "project_moved",
    summary: folderId ? "Moved project into a folder" : "Moved project to workspace root",
  });
  revalidatePath("/projects");
  revalidatePath("/folders");
  revalidatePath("/dashboard");
}
