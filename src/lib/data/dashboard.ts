import "server-only";
import { connection } from "next/server";
import { requireUser } from "@/lib/auth";
import { analyzeThemeJson, isRecord, type ThemeDocument } from "@/lib/domain/theme-json";
import { createClient } from "@/lib/supabase/server";
import type { AppUser } from "@/lib/user";

export type FolderCard = {
  id: string;
  name: string;
  role: "owner" | "editor" | "viewer";
  ownerName: string | null;
  projectCount: number;
  memberCount: number;
  updatedAt: string;
};

export type ProjectCard = {
  id: string;
  name: string;
  folderId: string | null;
  updatedAt: string;
  colorCount: number;
  fontFamilyCount: number;
};

export type ActivityItem = {
  id: string;
  summary: string;
  eventType: string;
  createdAt: string;
};

export type DashboardData = {
  user: AppUser;
  folders: FolderCard[];
  sharedFolders: FolderCard[];
  privateProjects: ProjectCard[];
  folderProjects: ProjectCard[];
  activities: ActivityItem[];
  unreadNotifications: number;
};

function projectCard(row: {
  id: string;
  name: string;
  folder_id: string | null;
  updated_at: string;
  document: unknown;
}): ProjectCard {
  const analysis = isRecord(row.document)
    ? analyzeThemeJson(row.document as ThemeDocument)
    : null;
  return {
    id: row.id,
    name: row.name,
    folderId: row.folder_id,
    updatedAt: row.updated_at,
    colorCount: analysis?.colors.solidCount ?? 0,
    fontFamilyCount: analysis?.typography.fontFamilies ?? 0,
  };
}

export async function getDashboardData(): Promise<DashboardData> {
  await connection();
  const user = await requireUser();
  const supabase = await createClient();

  const [{ data: ownedRows }, { data: membershipRows }, { data: projectRows }, { data: activityRows }, notificationResult] =
    await Promise.all([
      supabase
        .from("folders")
        .select("id, name, updated_at")
        .eq("owner_id", user.id)
        .order("updated_at", { ascending: false }),
      supabase
        .from("folder_members")
        .select("folder_id, role")
        .eq("user_id", user.id)
        .eq("status", "accepted"),
      supabase
        .from("projects")
        .select("id, name, folder_id, updated_at, document")
        .is("deleted_at", null)
        .order("updated_at", { ascending: false })
        .limit(40),
      supabase
        .from("activities")
        .select("id, summary, event_type, created_at")
        .order("created_at", { ascending: false })
        .limit(8),
      supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .is("read_at", null),
    ]);

  const ownedFolders = ownedRows ?? [];
  const memberships = membershipRows ?? [];
  const ownedIds = new Set(ownedFolders.map((folder) => folder.id));
  const sharedIds = memberships
    .map((membership) => membership.folder_id)
    .filter((id) => !ownedIds.has(id));

  const { data: sharedFolderRows } = sharedIds.length
    ? await supabase
        .from("folders")
        .select("id, name, owner_id, updated_at")
        .in("id", sharedIds)
        .order("updated_at", { ascending: false })
    : { data: [] };

  const allFolderRows = [
    ...ownedFolders.map((folder) => ({ ...folder, owner_id: user.id })),
    ...(sharedFolderRows ?? []),
  ];
  const folderIds = allFolderRows.map((folder) => folder.id);

  const [{ data: memberRows }, { data: folderProjectRows }, { data: ownerProfileRows }] =
    await Promise.all([
      folderIds.length
        ? supabase.from("folder_members").select("folder_id").in("folder_id", folderIds)
        : Promise.resolve({ data: [] }),
      folderIds.length
        ? supabase.from("projects").select("folder_id").in("folder_id", folderIds).is("deleted_at", null)
        : Promise.resolve({ data: [] }),
      allFolderRows.length
        ? supabase
            .from("profiles")
            .select("id, display_name, first_name, last_name")
            .in("id", allFolderRows.map((folder) => folder.owner_id))
        : Promise.resolve({ data: [] }),
    ]);

  const memberCounts = new Map<string, number>();
  for (const row of memberRows ?? []) {
    memberCounts.set(row.folder_id, (memberCounts.get(row.folder_id) ?? 0) + 1);
  }
  const projectCounts = new Map<string, number>();
  for (const row of folderProjectRows ?? []) {
    projectCounts.set(row.folder_id, (projectCounts.get(row.folder_id) ?? 0) + 1);
  }
  const profilesById = new Map(
    (ownerProfileRows ?? []).map((profile) => [profile.id, profile]),
  );

  function toFolderCard(
    folder: { id: string; name: string; owner_id: string; updated_at: string },
    role: "owner" | "editor" | "viewer",
  ): FolderCard {
    const owner = profilesById.get(folder.owner_id);
    const ownerName = owner
      ? owner.display_name?.trim() ||
        `${owner.first_name ?? ""} ${owner.last_name ?? ""}`.trim() ||
        null
      : null;
    return {
      id: folder.id,
      name: folder.name,
      role,
      ownerName,
      projectCount: projectCounts.get(folder.id) ?? 0,
      memberCount: memberCounts.get(folder.id) ?? 0,
      updatedAt: folder.updated_at,
    };
  }

  const projects = (projectRows ?? []).map(projectCard);
  const roleByFolder = new Map(memberships.map((membership) => [membership.folder_id, membership.role]));

  return {
    user,
    folders: ownedFolders.map((folder) =>
      toFolderCard({ ...folder, owner_id: user.id }, "owner"),
    ),
    sharedFolders: (sharedFolderRows ?? []).map((folder) =>
      toFolderCard(folder, roleByFolder.get(folder.id) ?? "viewer"),
    ),
    privateProjects: projects.filter((project) => project.folderId === null),
    folderProjects: projects.filter((project) => project.folderId !== null),
    activities: (activityRows ?? []).map((activity) => ({
      id: activity.id,
      summary: activity.summary,
      eventType: activity.event_type,
      createdAt: activity.created_at,
    })),
    unreadNotifications: notificationResult.count ?? 0,
  };
}
