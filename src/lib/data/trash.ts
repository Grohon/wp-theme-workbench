import "server-only";
import { connection } from "next/server";
import { requireUser } from "@/lib/auth";
import { createServiceClient } from "@/lib/supabase/service";

export type TrashProject = {
  id: string;
  name: string;
  deletedAt: string;
  folderId: string | null;
};

export type TrashFolder = {
  id: string;
  name: string;
  deletedAt: string;
};

export async function getTrashData() {
  await connection();
  const user = await requireUser();
  const service = createServiceClient();

  const [{ data: settings }, { data: profile }, { data: ownedFolders }, { data: ownerMemberships }] =
    await Promise.all([
      service
        .from("retention_settings")
        .select("trash_days")
        .eq("id", true)
        .maybeSingle(),
      service
        .from("profiles")
        .select("deletion_pending_at")
        .eq("id", user.id)
        .maybeSingle(),
      service.from("folders").select("id").eq("owner_id", user.id),
      service
        .from("folder_members")
        .select("folder_id")
        .eq("user_id", user.id)
        .eq("role", "owner")
        .eq("status", "accepted"),
    ]);

  // A deletion-pending account must not keep browsing restorable resources.
  if (profile?.deletion_pending_at) {
    return { trashDays: settings?.trash_days ?? 30, projects: [], folders: [], isAdmin: user.isAdmin };
  }

  const ownedFolderIds = [
    ...(ownedFolders ?? []).map((folder) => folder.id),
    ...(ownerMemberships ?? []).map((member) => member.folder_id),
  ];

  let projectQuery = service
    .from("projects")
    .select("id, name, deleted_at, folder_id")
    .not("deleted_at", "is", null);
  if (ownedFolderIds.length > 0) {
    projectQuery = projectQuery.or(
      `creator_id.eq.${user.id},folder_id.in.(${ownedFolderIds.join(",")})`,
    );
  } else {
    projectQuery = projectQuery.eq("creator_id", user.id);
  }
  const { data: projectRows } = await projectQuery;

  const { data: folderRows } = await service
    .from("folders")
    .select("id, name, deleted_at")
    .not("deleted_at", "is", null)
    .eq("owner_id", user.id);

  return {
    trashDays: settings?.trash_days ?? 30,
    projects: (projectRows ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      deletedAt: row.deleted_at as string,
      folderId: row.folder_id as string | null,
    })),
    folders: (folderRows ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      deletedAt: row.deleted_at as string,
    })),
    isAdmin: user.isAdmin,
  };
}
