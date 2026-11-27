import "server-only";
import { connection } from "next/server";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type FolderItem = {
  id: string;
  name: string;
  role: "owner" | "editor" | "viewer";
  ownerId: string;
  ownerName: string | null;
  projectCount: number;
};

export type MemberItem = {
  userId: string;
  name: string;
  email: string;
  role: string;
  status: string;
};

export type InvitationItem = {
  folderId: string;
  folderName: string;
  role: string;
};

export type FoldersData = {
  folders: FolderItem[];
  membersByFolder: Record<string, MemberItem[]>;
  invitations: InvitationItem[];
};

export async function getFoldersData(): Promise<FoldersData> {
  await connection();
  const user = await requireUser();
  const supabase = await createClient();

  const [{ data: ownedRows }, { data: membershipRows }, { data: invitationRows }] =
    await Promise.all([
      supabase.from("folders").select("id, name, owner_id").eq("owner_id", user.id),
      supabase
        .from("folder_members")
        .select("folder_id, role, status")
        .eq("user_id", user.id)
        .eq("status", "accepted"),
      supabase
        .from("folder_members")
        .select("folder_id, role")
        .eq("user_id", user.id)
        .eq("status", "pending"),
    ]);

  const ownedIds = new Set((ownedRows ?? []).map((folder) => folder.id));
  const sharedIds = (membershipRows ?? [])
    .map((membership) => membership.folder_id)
    .filter((id) => !ownedIds.has(id));

  const { data: sharedRows } = sharedIds.length
    ? await supabase.from("folders").select("id, name, owner_id").in("id", sharedIds)
    : { data: [] };

  const allFolders = [
    ...(ownedRows ?? []).map((folder) => ({ ...folder, role: "owner" as const })),
    ...(sharedRows ?? []).map((folder) => ({
      ...folder,
      role: (membershipRows?.find((m) => m.folder_id === folder.id)?.role ?? "viewer") as
        | "owner"
        | "editor"
        | "viewer",
    })),
  ];

  const folderIds = allFolders.map((folder) => folder.id);
  const [{ data: projectRows }, { data: memberRows }, { data: invitationFolders }] =
    await Promise.all([
      folderIds.length
        ? supabase
            .from("projects")
            .select("folder_id")
            .in("folder_id", folderIds)
            .is("deleted_at", null)
        : Promise.resolve({ data: [] }),
      folderIds.length
        ? supabase
            .from("folder_members")
            .select("folder_id, user_id, role, status")
            .in("folder_id", folderIds)
        : Promise.resolve({ data: [] }),
      (invitationRows ?? []).length
        ? supabase
            .from("folders")
            .select("id, name")
            .in("id", (invitationRows ?? []).map((invitation) => invitation.folder_id))
        : Promise.resolve({ data: [] }),
    ]);

  const userIds = Array.from(new Set((memberRows ?? []).map((member) => member.user_id)));
  const { data: profiles } = userIds.length
    ? await supabase
        .from("profiles")
        .select("id, display_name, first_name, last_name, email")
        .in("id", userIds)
    : { data: [] };

  const profileById = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
  const projectCounts = new Map<string, number>();
  for (const row of projectRows ?? []) {
    projectCounts.set(row.folder_id, (projectCounts.get(row.folder_id) ?? 0) + 1);
  }

  const membersByFolder: Record<string, MemberItem[]> = {};
  for (const member of memberRows ?? []) {
    const profile = profileById.get(member.user_id);
    const name =
      profile?.display_name?.trim() ||
      `${profile?.first_name ?? ""} ${profile?.last_name ?? ""}`.trim() ||
      profile?.email ||
      member.user_id;
    (membersByFolder[member.folder_id] ??= []).push({
      userId: member.user_id,
      name,
      email: profile?.email ?? "",
      role: member.role,
      status: member.status,
    });
  }

  const folderNameById = new Map((invitationFolders ?? []).map((folder) => [folder.id, folder.name]));

  return {
    folders: allFolders.map((folder) => {
      const ownerProfile = profileById.get(folder.owner_id);
      return {
        id: folder.id,
        name: folder.name,
        role: folder.role,
        ownerId: folder.owner_id,
        ownerName:
          ownerProfile?.display_name?.trim() ||
          `${ownerProfile?.first_name ?? ""} ${ownerProfile?.last_name ?? ""}`.trim() ||
          null,
        projectCount: projectCounts.get(folder.id) ?? 0,
      };
    }),
    membersByFolder,
    invitations: (invitationRows ?? []).map((invitation) => ({
      folderId: invitation.folder_id,
      folderName: folderNameById.get(invitation.folder_id) ?? "Shared folder",
      role: invitation.role,
    })),
  };
}
