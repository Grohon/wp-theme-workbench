import "server-only";
import { cacheLife } from "next/cache";
import { requireUser } from "@/lib/auth";
import { getNavigationData, type SidebarFolder } from "@/lib/data/navigation";
import { createClient } from "@/lib/supabase/server";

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
  workspaceFolders: SidebarFolder[];
  sharedFolders: SidebarFolder[];
  workspaceProjects: number;
  membersByFolder: Record<string, MemberItem[]>;
  invitations: InvitationItem[];
};

export async function getFoldersData(): Promise<FoldersData> {
  "use cache: private";
  cacheLife({ stale: 300 });
  const user = await requireUser();
  const navigation = await getNavigationData(user);
  const supabase = await createClient();

  const { data: invitationRows } = await supabase
    .from("folder_members")
    .select("folder_id, role")
    .eq("user_id", user.id)
    .eq("status", "pending");

  const allFolders = [...navigation.workspaceFolders, ...navigation.sharedFolders];
  const collectIds = (folders: SidebarFolder[]): string[] =>
    folders.flatMap((folder) => [folder.id, ...collectIds(folder.children)]);
  const folderIds = collectIds(allFolders);

  const [{ data: memberRows }, { data: profileRows }, { data: folderRows }] = await Promise.all([
    folderIds.length
      ? supabase
          .from("folder_members")
          .select("folder_id, user_id, role, status")
          .in("folder_id", folderIds)
      : Promise.resolve({ data: [] }),
    supabase.from("profiles").select("id, display_name, first_name, last_name, email"),
    folderIds.length
      ? supabase.from("folders").select("id, name").in("id", folderIds)
      : Promise.resolve({ data: [] }),
  ]);

  const profileById = new Map((profileRows ?? []).map((profile) => [profile.id, profile]));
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

  const folderNameById = new Map((folderRows ?? []).map((folder) => [folder.id, folder.name]));

  return {
    workspaceFolders: navigation.workspaceFolders,
    sharedFolders: navigation.sharedFolders,
    workspaceProjects: navigation.workspaceProjects.length,
    membersByFolder,
    invitations: (invitationRows ?? []).map((invitation) => ({
      folderId: invitation.folder_id,
      folderName: folderNameById.get(invitation.folder_id) ?? "Shared folder",
      role: invitation.role,
    })),
  };
}
