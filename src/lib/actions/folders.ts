"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { removeProjectObservations } from "@/lib/server/learning";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

async function requireFolderOwner(folderId: string) {
  const user = await requireUser();
  const supabase = await createClient();
  const { data: folder } = await supabase
    .from("folders")
    .select("id")
    .eq("id", folderId)
    .eq("owner_id", user.id)
    .maybeSingle();
  if (!folder) throw new Error("Folder not found or you are not the owner.");
  return { user, supabase };
}

export async function createFolder(formData: FormData): Promise<void> {
  const name = field(formData, "name");
  if (!name) throw new Error("Folder name is required.");
  const user = await requireUser();
  const supabase = await createClient();
  const { error } = await supabase.from("folders").insert({ name, owner_id: user.id });
  if (error) throw new Error(error.message);
  revalidatePath("/folders");
  revalidatePath("/dashboard");
}

export async function renameFolder(formData: FormData): Promise<void> {
  const folderId = field(formData, "folderId");
  const name = field(formData, "name");
  if (!folderId || !name) throw new Error("Folder and name are required.");
  const { supabase } = await requireFolderOwner(folderId);
  const { error } = await supabase.from("folders").update({ name }).eq("id", folderId);
  if (error) throw new Error(error.message);
  revalidatePath("/folders");
  revalidatePath("/dashboard");
}

export async function deleteFolder(formData: FormData): Promise<void> {
  const folderId = field(formData, "folderId");
  const moveProjects = field(formData, "moveProjects") === "true";
  if (!folderId) throw new Error("Folder is required.");
  const { supabase } = await requireFolderOwner(folderId);
  const service = createServiceClient();

  if (moveProjects) {
    const { error } = await service
      .from("projects")
      .update({ folder_id: null })
      .eq("folder_id", folderId)
      .is("deleted_at", null);
    if (error) throw new Error(error.message);
  } else {
    const { data: projectRows } = await service
      .from("projects")
      .select("id")
      .eq("folder_id", folderId);
    for (const row of projectRows ?? []) await removeProjectObservations(row.id);
    const { error } = await service.from("projects").delete().eq("folder_id", folderId);
    if (error) throw new Error(error.message);
  }

  const { error } = await supabase.from("folders").delete().eq("id", folderId);
  if (error) throw new Error(error.message);
  revalidatePath("/folders");
  revalidatePath("/projects");
  revalidatePath("/dashboard");
}

export async function inviteFolderMember(formData: FormData): Promise<void> {
  const folderId = field(formData, "folderId");
  const email = field(formData, "email");
  const role = field(formData, "role");
  if (!folderId || !email) throw new Error("Folder and email are required.");
  if (role !== "editor" && role !== "viewer") throw new Error("Invalid role.");

  const { user, supabase } = await requireFolderOwner(folderId);
  const { data: invitee, error: lookupError } = await supabase.rpc("find_user_by_email", {
    p_email: email,
  });
  if (lookupError) throw new Error(lookupError.message);
  const target = invitee?.[0];
  if (!target) throw new Error("No registered user with that email.");
  if (target.id === user.id) throw new Error("You are already the folder owner.");

  const { error } = await supabase.from("folder_members").upsert(
    {
      folder_id: folderId,
      user_id: target.id,
      role,
      status: "pending",
      invited_by: user.id,
      invited_at: new Date().toISOString(),
      responded_at: null,
    },
    { onConflict: "folder_id,user_id" },
  );
  if (error) throw new Error(error.message);

  const service = createServiceClient();
  await service.from("notifications").insert({
    user_id: target.id,
    type: "folder_invitation",
    payload: { folderId, role, invitedBy: user.id },
  });

  revalidatePath("/folders");
}

export async function updateFolderMember(formData: FormData): Promise<void> {
  const folderId = field(formData, "folderId");
  const userId = field(formData, "userId");
  const role = field(formData, "role");
  if (!folderId || !userId) throw new Error("Folder and member are required.");
  if (role !== "editor" && role !== "viewer") throw new Error("Invalid role.");
  const { supabase } = await requireFolderOwner(folderId);
  const { error } = await supabase
    .from("folder_members")
    .update({ role })
    .eq("folder_id", folderId)
    .eq("user_id", userId)
    .eq("status", "accepted");
  if (error) throw new Error(error.message);
  revalidatePath("/folders");
}

export async function removeFolderMember(formData: FormData): Promise<void> {
  const folderId = field(formData, "folderId");
  const userId = field(formData, "userId");
  if (!folderId || !userId) throw new Error("Folder and member are required.");
  const { supabase } = await requireFolderOwner(folderId);
  const { error } = await supabase
    .from("folder_members")
    .delete()
    .eq("folder_id", folderId)
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  revalidatePath("/folders");
}

export async function respondToInvitation(formData: FormData): Promise<void> {
  const folderId = field(formData, "folderId");
  const status = field(formData, "status");
  if (!folderId) throw new Error("Folder is required.");
  if (status !== "accepted" && status !== "declined") throw new Error("Invalid response.");
  const user = await requireUser();
  const supabase = await createClient();
  const { error } = await supabase
    .from("folder_members")
    .update({ status, responded_at: new Date().toISOString() })
    .eq("folder_id", folderId)
    .eq("user_id", user.id)
    .eq("status", "pending");
  if (error) throw new Error(error.message);
  revalidatePath("/folders");
  revalidatePath("/shared");
  revalidatePath("/dashboard");
}
