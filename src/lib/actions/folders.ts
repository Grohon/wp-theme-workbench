"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { assertFolderRole } from "@/lib/server/access";
import { logActivity } from "@/lib/server/activity";
import { removeProjectObservations } from "@/lib/server/learning";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function optionalId(formData: FormData, name: string): string | null {
  return field(formData, name) || null;
}

async function subtreeFolderIds(folderId: string): Promise<string[]> {
  const service = createServiceClient();
  const { data, error } = await service
    .from("folders")
    .select("id, parent_id")
    .is("deleted_at", null);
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

async function requireFolderOwner(folderId: string) {
  const user = await requireUser();
  await assertFolderRole(folderId, user.id, ["owner"]);
  return { user, service: createServiceClient() };
}

export async function createFolder(formData: FormData): Promise<void> {
  const name = field(formData, "name");
  const parentId = optionalId(formData, "parentId");
  if (!name) throw new Error("Folder name is required.");

  const user = await requireUser();
  if (parentId) await assertFolderRole(parentId, user.id, ["owner", "editor"]);

  const service = createServiceClient();
  const { data: folder, error } = await service
    .from("folders")
    .insert({ name, owner_id: user.id, parent_id: parentId })
    .select("id")
    .single();
  if (error) throw new Error(error.message);

  const { error: memberError } = await service.from("folder_members").insert({
    folder_id: folder.id,
    user_id: user.id,
    role: "owner",
    status: "accepted",
  });
  if (memberError) throw new Error(memberError.message);

  await logActivity({
    actorId: user.id,
    folderId: folder.id,
    eventType: "folder_created",
    summary: `Created folder ${name}`,
  });
  revalidatePath("/folders");
  revalidatePath("/projects");
  revalidatePath("/dashboard");
  revalidatePath("/trash");
}

export async function moveFolder(formData: FormData): Promise<void> {
  const folderId = field(formData, "folderId");
  const parentId = optionalId(formData, "parentId");
  const boundaryConfirmed = field(formData, "boundaryConfirmed") === "true";
  if (!folderId) throw new Error("Folder is required.");

  const user = await requireUser();
  const supabase = await createClient();
  // The RPC validates auth.uid(), permissions, cycles, trash state and boundary
  // consent inside one transaction with deterministic row locks.
  const { error } = await supabase.rpc("move_folder", {
    p_folder_id: folderId,
    p_parent_id: parentId,
    p_boundary_confirmed: boundaryConfirmed,
  });
  if (error) throw new Error(error.message);

  await logActivity({
    actorId: user.id,
    folderId,
    eventType: "folder_moved",
    summary: parentId ? "Moved folder" : "Moved folder to workspace root",
  });
  revalidatePath("/folders");
  revalidatePath("/projects");
  revalidatePath("/dashboard");
  revalidatePath("/trash");
}

export async function renameFolder(formData: FormData): Promise<void> {
  const folderId = field(formData, "folderId");
  const name = field(formData, "name");
  if (!folderId || !name) throw new Error("Folder and name are required.");
  const { user, service } = await requireFolderOwner(folderId);
  const { error } = await service.from("folders").update({ name }).eq("id", folderId);
  if (error) throw new Error(error.message);
  await logActivity({
    actorId: user.id,
    folderId,
    eventType: "folder_renamed",
    summary: `Renamed folder to ${name}`,
  });
  revalidatePath("/folders");
  revalidatePath("/projects");
  revalidatePath("/dashboard");
  revalidatePath("/trash");
}

export async function deleteFolder(formData: FormData): Promise<void> {
  const folderId = field(formData, "folderId");
  const moveProjects = field(formData, "moveProjects") === "true";
  if (!folderId) throw new Error("Folder is required.");
  const { user, service } = await requireFolderOwner(folderId);
  const { data: target } = await service
    .from("folders")
    .select("id")
    .eq("id", folderId)
    .is("deleted_at", null)
    .maybeSingle();
  if (!target) throw new Error("Folder not found or already in the trash.");
  const subtree = await subtreeFolderIds(folderId);

  const { data: projectRows, error: projectError } = await service
    .from("projects")
    .select("id, deleted_at")
    .in("folder_id", subtree);
  if (projectError) throw new Error(projectError.message);
  // Projects already in the trash keep their own deleted_at; they only need to
  // be reparented so they stay restorable once the folder is gone.
  const activeProjectIds = (projectRows ?? [])
    .filter((row) => row.deleted_at === null)
    .map((row) => row.id);

  const deletedAt = new Date().toISOString();
  if (moveProjects) {
    // Reparent every project in the subtree, trashed or not: a project left
    // inside a trashed folder can never be restored on its own.
    const { error } = await service
      .from("projects")
      .update({ folder_id: null })
      .in("folder_id", subtree);
    if (error) throw new Error(error.message);
  } else {
    for (const id of activeProjectIds) await removeProjectObservations(id);
    if (activeProjectIds.length > 0) {
      const { error } = await service
        .from("projects")
        .update({ deleted_at: deletedAt, deleted_by: user.id, deleted_folder_id: folderId })
        .in("id", activeProjectIds)
        .is("deleted_at", null);
      if (error) throw new Error(error.message);
    }
  }

  const { data: trashedFolders, error } = await service
    .from("folders")
    .update({ deleted_at: deletedAt, deleted_by: user.id })
    .in("id", subtree)
    .is("deleted_at", null)
    .select("id");
  if (error) throw new Error(error.message);
  // The owner check above ran outside this update; a concurrent delete or move
  // could otherwise leave the folder silently untouched.
  if (!(trashedFolders ?? []).some((folder) => folder.id === folderId)) {
    throw new Error("The folder changed while it was being deleted. Reload and try again.");
  }

  await logActivity({
    actorId: user.id,
    eventType: "folder_deleted",
    summary: `Deleted folder (projects ${moveProjects ? "moved" : "deleted"})`,
  });
  revalidatePath("/folders");
  revalidatePath("/projects");
  revalidatePath("/dashboard");
  revalidatePath("/trash");
}

export async function inviteFolderMember(formData: FormData): Promise<void> {
  const folderId = field(formData, "folderId");
  const email = field(formData, "email");
  const role = field(formData, "role");
  if (!folderId || !email) throw new Error("Folder and email are required.");
  if (role !== "editor" && role !== "viewer") throw new Error("Invalid role.");

  const { user, service } = await requireFolderOwner(folderId);
  // find_user_by_email is service-role only after CD-11. The folder-owner
  // check above is the authorization gate and effective rate limit.
  const { data: invitee, error: lookupError } = await service.rpc("find_user_by_email", {
    p_email: email,
  });
  if (lookupError) throw new Error(lookupError.message);
  const target = invitee?.[0];
  if (!target) throw new Error("No registered user with that email.");
  if (target.id === user.id) throw new Error("You already own this folder.");

  // Never downgrade an accepted member back to a pending invitation.
  const { data: existing } = await service
    .from("folder_members")
    .select("status")
    .eq("folder_id", folderId)
    .eq("user_id", target.id)
    .maybeSingle();
  if (existing?.status === "accepted") {
    throw new Error("User is already a member of this folder. Change their role instead.");
  }

  const { error } = await service.from("folder_members").upsert(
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

  await service.from("notifications").insert({
    user_id: target.id,
    type: "folder_invitation",
    payload: { folderId, role, invitedBy: user.id },
  });
  await logActivity({
    actorId: user.id,
    folderId,
    eventType: "member_invited",
    summary: `Invited a member as ${role}`,
  });
  revalidatePath("/folders");
}

export async function updateFolderMember(formData: FormData): Promise<void> {
  const folderId = field(formData, "folderId");
  const userId = field(formData, "userId");
  const role = field(formData, "role");
  if (!folderId || !userId) throw new Error("Folder and member are required.");
  if (role !== "editor" && role !== "viewer") throw new Error("Invalid role.");
  const { service } = await requireFolderOwner(folderId);
  const { error } = await service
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
  const { service } = await requireFolderOwner(folderId);
  const { error } = await service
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
  // The definer RPC derives the invitee from auth.uid() and updates only
  // status/responded_at; the role cannot be changed by the invitee.
  const { error } = await supabase.rpc("respond_to_folder_invitation", {
    p_folder_id: folderId,
    p_status: status,
  });
  if (error) throw new Error(error.message);
  await logActivity({
    actorId: user.id,
    folderId,
    eventType: status === "accepted" ? "invitation_accepted" : "invitation_declined",
    summary: status === "accepted" ? "Accepted a folder invitation" : "Declined a folder invitation",
  });
  revalidatePath("/folders");
  revalidatePath("/shared");
  revalidatePath("/dashboard");
}
