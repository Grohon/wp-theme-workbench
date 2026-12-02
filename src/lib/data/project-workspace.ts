import "server-only";
import { cacheLife } from "next/cache";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { ThemeDocument } from "@/lib/domain/theme-json";

export type ProjectWorkspaceData = {
  id: string;
  name: string;
  description: string | null;
  document: ThemeDocument;
  headRevisionId: string | null;
  updatedAt: string;
};

export async function getProjectWorkspace(id: string): Promise<ProjectWorkspaceData> {
  "use cache: private";
  cacheLife({ stale: 300 });
  if (!z.string().uuid().safeParse(id).success) notFound();
  await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("projects")
    .select("id, name, description, document, head_revision_id, updated_at")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();

  if (error || !data) notFound();

  return {
    id: data.id,
    name: data.name,
    description: data.description,
    document: data.document as ThemeDocument,
    headRevisionId: data.head_revision_id as string | null,
    updatedAt: data.updated_at,
  };
}
