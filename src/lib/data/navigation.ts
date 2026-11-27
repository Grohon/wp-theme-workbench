import "server-only";
import type { AppUser } from "@/lib/user";
import { createClient } from "@/lib/supabase/server";

export type SidebarProject = {
  id: string;
  name: string;
  folderId: string | null;
};

export type SidebarFolder = {
  id: string;
  name: string;
  role: "owner" | "editor" | "viewer";
  projects: SidebarProject[];
};

export type NavigationData = {
  privateProjects: SidebarProject[];
  ownedFolders: SidebarFolder[];
  sharedFolders: SidebarFolder[];
};

export async function getNavigationData(user: AppUser): Promise<NavigationData> {
  const supabase = await createClient();

  const [{ data: ownedRows }, { data: membershipRows }, { data: projectRows }] = await Promise.all([
    supabase.from("folders").select("id, name").eq("owner_id", user.id).order("name"),
    supabase
      .from("folder_members")
      .select("folder_id, role")
      .eq("user_id", user.id)
      .eq("status", "accepted"),
    supabase
      .from("projects")
      .select("id, name, folder_id")
      .is("deleted_at", null)
      .order("name")
      .limit(200),
  ]);

  const ownedFolders = ownedRows ?? [];
  const ownedIds = new Set(ownedFolders.map((folder) => folder.id));
  const sharedMemberships = (membershipRows ?? []).filter(
    (membership) => !ownedIds.has(membership.folder_id),
  );
  const sharedIds = sharedMemberships.map((membership) => membership.folder_id);

  const { data: sharedFolderRows } = sharedIds.length
    ? await supabase.from("folders").select("id, name").in("id", sharedIds).order("name")
    : { data: [] };

  const projects = (projectRows ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    folderId: row.folder_id as string | null,
  }));

  function withProjects(folder: { id: string; name: string }, role: "owner" | "editor" | "viewer"): SidebarFolder {
    return {
      id: folder.id,
      name: folder.name,
      role,
      projects: projects.filter((project) => project.folderId === folder.id),
    };
  }

  return {
    privateProjects: projects.filter((project) => project.folderId === null),
    ownedFolders: ownedFolders.map((folder) => withProjects(folder, "owner")),
    sharedFolders: (sharedFolderRows ?? []).map((folder) =>
      withProjects(
        folder,
        (sharedMemberships.find((membership) => membership.folder_id === folder.id)?.role ??
          "viewer") as "owner" | "editor" | "viewer",
      ),
    ),
  };
}
