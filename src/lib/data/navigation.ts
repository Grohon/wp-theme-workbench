import "server-only";
import { cache } from "react";
import { cacheLife } from "next/cache";
import type { AppUser } from "@/lib/user";
import {
  type NavigationData,
  type SidebarFolder,
  type SidebarProject,
} from "@/lib/navigation/types";
import { createClient } from "@/lib/supabase/server";

export type { NavigationData, SidebarFolder, SidebarProject };
export { collectFolderProjects, flattenFolderTree } from "@/lib/navigation/types";

async function fetchAllRows<T>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  pageSize = 1000,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await fetchPage(from, from + pageSize - 1);
    if (error) throw new Error(error.message);
    const page = data ?? [];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

/** Cached in the browser per session so the sidebar shell can be prefetched. */
async function getCachedNavigationData(user: AppUser): Promise<NavigationData> {
  "use cache: private";
  cacheLife({ stale: 300 });

  const supabase = await createClient();
  const [folderRows, projectRows, membershipRows] = await Promise.all([
    fetchAllRows<{ id: string; name: string; owner_id: string; parent_id: string | null }>(
      (from, to) =>
        supabase
          .from("folders")
          .select("id, name, owner_id, parent_id")
          .is("deleted_at", null)
          .order("name")
          .range(from, to),
    ),
    fetchAllRows<{ id: string; name: string; folder_id: string | null; creator_id: string }>(
      (from, to) =>
        supabase
          .from("projects")
          .select("id, name, folder_id, creator_id")
          .is("deleted_at", null)
          .order("name")
          .range(from, to),
    ),
    fetchAllRows<{ folder_id: string; role: string }>((from, to) =>
      supabase
        .from("folder_members")
        .select("folder_id, role")
        .eq("user_id", user.id)
        .eq("status", "accepted")
        .range(from, to),
    ),
  ]);

  const folderMap = new Map(
    (folderRows ?? []).map((folder) => [folder.id, folder] as const),
  );
  const membershipMap = new Map(
    (membershipRows ?? []).map((membership) => [membership.folder_id, membership.role] as const),
  );

  function roleFor(folderId: string): "owner" | "editor" | "viewer" {
    let current = folderMap.get(folderId);
    const visited = new Set<string>();
    while (current && !visited.has(current.id)) {
      if (current.owner_id === user.id) return "owner";
      const memberRole = membershipMap.get(current.id);
      if (memberRole === "owner" || memberRole === "editor" || memberRole === "viewer") {
        return memberRole;
      }
      visited.add(current.id);
      current = current.parent_id ? folderMap.get(current.parent_id) : undefined;
    }
    return "viewer";
  }

  function isPersonalFolder(folderId: string): boolean {
    let current = folderMap.get(folderId);
    const visited = new Set<string>();
    while (current && !visited.has(current.id)) {
      if (current.owner_id === user.id) return true;
      visited.add(current.id);
      current = current.parent_id ? folderMap.get(current.parent_id) : undefined;
    }
    return false;
  }

  const projects = (projectRows ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    folderId: row.folder_id as string | null,
  }));

  const childrenByParent = new Map<string, string[]>();
  for (const folder of folderMap.values()) {
    const parent = folder.parent_id as string | null;
    if (!parent || !folderMap.has(parent)) continue;
    childrenByParent.set(parent, [...(childrenByParent.get(parent) ?? []), folder.id]);
  }

  function buildFolder(folderId: string): SidebarFolder {
    const folder = folderMap.get(folderId)!;
    const children = (childrenByParent.get(folderId) ?? []).map(buildFolder);
    const folderProjects = projects.filter((project) => project.folderId === folderId);
    const totalCount =
      children.reduce((sum, child) => sum + child.totalCount, 0) + folderProjects.length;
    return {
      id: folder.id,
      name: folder.name,
      parentId: folder.parent_id as string | null,
      role: roleFor(folder.id),
      ownerId: folder.owner_id,
      projects: folderProjects,
      children,
      totalCount,
    };
  }

  const rootFolders = [...folderMap.values()].filter(
    (folder) => !folder.parent_id || !folderMap.has(folder.parent_id),
  );
  const workspaceFolders = rootFolders
    .filter((folder) => isPersonalFolder(folder.id))
    .map((folder) => buildFolder(folder.id));
  const sharedFolders = rootFolders
    .filter((folder) => !isPersonalFolder(folder.id))
    .map((folder) => buildFolder(folder.id));

  return {
    workspaceFolders,
    workspaceProjects: projects.filter((project) => project.folderId === null),
    sharedFolders,
    sharedProjects: [],
  };
}

export const getNavigationData = cache(getCachedNavigationData);
