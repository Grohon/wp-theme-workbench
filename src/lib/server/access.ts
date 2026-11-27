import "server-only";
import { createClient } from "@/lib/supabase/server";

export type FolderRole = "owner" | "editor" | "viewer";

export async function effectiveFolderRole(
  folderId: string,
  userId: string,
): Promise<FolderRole | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("folder_role", {
    p_folder_id: folderId,
    p_user_id: userId,
  });
  if (error) throw new Error(error.message);
  return (data as FolderRole | null) ?? null;
}

export async function assertFolderRole(
  folderId: string,
  userId: string,
  allowed: FolderRole[],
) {
  const role = await effectiveFolderRole(folderId, userId);
  if (!role || !allowed.includes(role)) {
    throw new Error("You do not have permission for this folder.");
  }
  return role;
}

/** Prevents moving a folder into itself or one of its descendants. */
export async function isDescendantFolder(
  candidateParentId: string,
  folderId: string,
): Promise<boolean> {
  if (candidateParentId === folderId) return true;
  const supabase = await createClient();
  let current: string | null = candidateParentId;
  const visited = new Set<string>();

  while (current && !visited.has(current)) {
    if (current === folderId) return true;
    visited.add(current);
    const { data, error } = (await supabase
      .from("folders")
      .select("parent_id")
      .eq("id", current)
      .maybeSingle()) as {
      data: { parent_id: string | null } | null;
      error: Error | null;
    };
    if (error) throw new Error(error.message);
    current = (data?.parent_id as string | null) ?? null;
  }
  return false;
}
