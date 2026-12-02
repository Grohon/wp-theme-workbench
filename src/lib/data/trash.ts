import "server-only";
import { cacheLife } from "next/cache";
import { requireUser } from "@/lib/auth";
import { createServiceClient } from "@/lib/supabase/service";

export type TrashProject = {
  id: string;
  name: string;
  deletedAt: string;
  folderId: string | null;
  daysRemaining: number;
};

export type TrashFolder = {
  id: string;
  name: string;
  deletedAt: string;
  daysRemaining: number;
};

export async function getTrashData() {
  "use cache: private";
  cacheLife({ stale: 300 });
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
    .not("deleted_at", "is", null)
    // A project trashed together with its folder comes back with that folder;
    // restoring it on its own is rejected while the folder sits in the trash.
    .is("deleted_folder_id", null);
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

  const trashDays = settings?.trash_days ?? 30;
  const now = Date.now();
  const daysRemaining = (deletedAt: string) => {
    const expires = new Date(deletedAt).getTime() + trashDays * 24 * 60 * 60 * 1000;
    return Math.max(0, Math.ceil((expires - now) / (24 * 60 * 60 * 1000)));
  };

  return {
    trashDays,
    projects: (projectRows ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      deletedAt: row.deleted_at as string,
      folderId: row.folder_id as string | null,
      daysRemaining: daysRemaining(row.deleted_at as string),
    })),
    folders: (folderRows ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      deletedAt: row.deleted_at as string,
      daysRemaining: daysRemaining(row.deleted_at as string),
    })),
    isAdmin: user.isAdmin,
  };
}
