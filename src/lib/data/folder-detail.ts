import "server-only";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { analyzeThemeJson, isRecord, type ThemeDocument } from "@/lib/domain/theme-json";
import { createClient } from "@/lib/supabase/server";

export type FolderProject = {
  id: string;
  name: string;
  updatedAt: string;
  colorCount: number;
  fontFamilyCount: number;
};

export type FolderMember = {
  userId: string;
  name: string;
  email: string;
  role: string;
  status: string;
};

export async function getFolderDetail(id: string) {
  await connection();
  if (!z.string().uuid().safeParse(id).success) notFound();
  const user = await requireUser();
  const supabase = await createClient();

  const { data: folder, error } = await supabase
    .from("folders")
    .select("id, name, owner_id, created_at, updated_at")
    .eq("id", id)
    .maybeSingle();
  if (error || !folder) notFound();

  const [{ data: projectRows }, { data: memberRows }, { data: membership }, { data: ownerProfile }] =
    await Promise.all([
      supabase
        .from("projects")
        .select("id, name, updated_at, document")
        .eq("folder_id", id)
        .is("deleted_at", null)
        .order("updated_at", { ascending: false }),
      supabase
        .from("folder_members")
        .select("user_id, role, status")
        .eq("folder_id", id),
      supabase
        .from("folder_members")
        .select("role")
        .eq("folder_id", id)
        .eq("user_id", user.id)
        .eq("status", "accepted")
        .maybeSingle(),
      supabase
        .from("profiles")
        .select("display_name, first_name, last_name, email")
        .eq("id", folder.owner_id)
        .maybeSingle(),
    ]);

  const userIds = Array.from(new Set((memberRows ?? []).map((member) => member.user_id)));
  const { data: profiles } = userIds.length
    ? await supabase
        .from("profiles")
        .select("id, display_name, first_name, last_name, email")
        .in("id", userIds)
    : { data: [] };
  const profileById = new Map((profiles ?? []).map((profile) => [profile.id, profile]));

  const projects: FolderProject[] = (projectRows ?? []).map((row) => {
    const analysis = isRecord(row.document) ? analyzeThemeJson(row.document as ThemeDocument) : null;
    return {
      id: row.id,
      name: row.name,
      updatedAt: row.updated_at,
      colorCount: analysis?.colors.solidCount ?? 0,
      fontFamilyCount: analysis?.typography.fontFamilies ?? 0,
    };
  });

  const members: FolderMember[] = (memberRows ?? []).map((member) => {
    const profile = profileById.get(member.user_id);
    const name =
      profile?.display_name?.trim() ||
      `${profile?.first_name ?? ""} ${profile?.last_name ?? ""}`.trim() ||
      profile?.email ||
      member.user_id;
    return {
      userId: member.user_id,
      name,
      email: profile?.email ?? "",
      role: member.role,
      status: member.status,
    };
  });

  const ownerName =
    ownerProfile?.display_name?.trim() ||
    `${ownerProfile?.first_name ?? ""} ${ownerProfile?.last_name ?? ""}`.trim() ||
    ownerProfile?.email ||
    "Unknown";

  return {
    folder: {
      id: folder.id,
      name: folder.name,
      ownerId: folder.owner_id,
      ownerName,
      createdAt: folder.created_at,
      updatedAt: folder.updated_at,
    },
    role: (folder.owner_id === user.id
      ? "owner"
      : membership?.role ?? "viewer") as "owner" | "editor" | "viewer",
    canEdit:
      folder.owner_id === user.id ||
      membership?.role === "owner" ||
      membership?.role === "editor",
    projects,
    members,
  };
}
