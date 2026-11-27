"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import type { ThemeDocument } from "@/lib/domain/theme-json";
import { logActivity } from "@/lib/server/activity";
import { removeProjectObservations, syncProjectObservations } from "@/lib/server/learning";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function optionalFolderId(formData: FormData): string | null {
  const value = field(formData, "folderId");
  return value || null;
}

async function assertCanEditFolder(folderId: string) {
  const user = await requireUser();
  const supabase = await createClient();
  const { data: membership } = await supabase
    .from("folder_members")
    .select("role")
    .eq("folder_id", folderId)
    .eq("user_id", user.id)
    .eq("status", "accepted")
    .in("role", ["owner", "editor"])
    .maybeSingle();
  if (!membership) throw new Error("You cannot edit projects in that folder.");
  return user;
}

async function createInitialRevision(projectId: string, document: unknown, userId: string) {
  const service = createServiceClient();
  const { data: revision, error } = await service
    .from("revisions")
    .insert({
      project_id: projectId,
      document,
      kind: "created",
      summary: "Project created",
      created_by: userId,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  await service
    .from("projects")
    .update({ head_revision_id: revision.id })
    .eq("id", projectId);
}

export async function createProject(formData: FormData): Promise<void> {
  const name = field(formData, "name");
  if (!name) throw new Error("Project name is required.");
  const folderId = optionalFolderId(formData);
  const user = folderId ? await assertCanEditFolder(folderId) : await requireUser();
  const service = createServiceClient();
  const document = {};

  const { data: project, error } = await service
    .from("projects")
    .insert({
      name,
      creator_id: user.id,
      folder_id: folderId,
      document,
      source_type: "scratch",
      updated_by: user.id,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);

  await createInitialRevision(project.id, document, user.id);
  await syncProjectObservations(project.id, document as ThemeDocument);
  await logActivity({
    actorId: user.id,
    projectId: project.id,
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
  const { error } = await supabase
    .from("projects")
    .update({ name, updated_by: user.id })
    .eq("id", projectId)
    .is("deleted_at", null);
  if (error) throw new Error(error.message);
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
  const { error } = await supabase
    .from("projects")
    .update({ deleted_at: new Date().toISOString(), updated_by: user.id })
    .eq("id", projectId);
  if (error) throw new Error(error.message);
  await removeProjectObservations(projectId);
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
  const { data: source, error: sourceError } = await supabase
    .from("projects")
    .select("name, folder_id, document, theme_name, theme_version, schema_version, source_type, source_url")
    .eq("id", projectId)
    .is("deleted_at", null)
    .maybeSingle();
  if (sourceError) throw new Error(sourceError.message);
  if (!source) throw new Error("Project not found.");
  if (source.folder_id) await assertCanEditFolder(source.folder_id);

  const service = createServiceClient();
  const { data: copy, error } = await service
    .from("projects")
    .insert({
      name: `${source.name} (Copy)`,
      creator_id: user.id,
      folder_id: source.folder_id,
      document: source.document,
      theme_name: source.theme_name,
      theme_version: source.theme_version,
      schema_version: source.schema_version,
      source_type: "duplicate",
      source_url: source.source_url,
      updated_by: user.id,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);

  await createInitialRevision(copy.id, source.document, user.id);
  await syncProjectObservations(copy.id, source.document as ThemeDocument);
  await logActivity({
    actorId: user.id,
    projectId: copy.id,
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
  if (folderId) await assertCanEditFolder(folderId);

  const user = await requireUser();
  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("projects")
    .select("id")
    .eq("id", projectId)
    .is("deleted_at", null)
    .maybeSingle();
  if (!existing) throw new Error("Project not found or you cannot edit it.");

  const service = createServiceClient();
  const { error } = await service
    .from("projects")
    .update({ folder_id: folderId, updated_by: user.id })
    .eq("id", projectId)
    .is("deleted_at", null);
  if (error) throw new Error(error.message);
  await logActivity({
    actorId: user.id,
    projectId,
    folderId,
    eventType: "project_moved",
    summary: folderId ? "Moved project into a folder" : "Moved project to My Projects",
  });
  revalidatePath("/projects");
  revalidatePath("/folders");
  revalidatePath("/dashboard");
}
