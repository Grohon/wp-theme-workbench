import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ThemeDocument } from "@/lib/domain/theme-json";
import { logActivity } from "@/lib/server/activity";
import { syncProjectObservations } from "@/lib/server/learning";
import { createClient } from "@/lib/supabase/server";

const commitSchema = z.object({
  mode: z.enum(["create", "replace", "merge"]),
  name: z.string().min(1).max(160),
  folderId: z.string().uuid().nullable().optional(),
  projectId: z.string().uuid().optional(),
  document: z.record(z.string(), z.unknown()),
  sourceType: z.enum(["file", "url", "paste"]),
  sourceUrl: z.union([z.string().url(), z.literal(""), z.null()]).optional(),
});

/** SQLSTATE contract of the project-write RPCs (see 20261203000000_project_write_rpcs.sql). */
function rpcStatus(error: { code?: string }): number {
  switch (error.code) {
    case "22023":
      return 400;
    case "42501":
      return 403;
    case "P0002":
      return 404;
    case "40001":
      return 409;
    default:
      return 500;
  }
}

export async function POST(request: Request) {
  const parsed = commitSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid import request." }, { status: 400 });
  }
  const input = parsed.data;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Optional source metadata is set after the RPC; the authenticated user still
  // has RLS update rights on the project they just created or imported into.
  async function setSourceMetadata(projectId: string): Promise<NextResponse | null> {
    const { error } = await supabase
      .from("projects")
      .update({ source_type: input.sourceType, source_url: input.sourceUrl || null })
      .eq("id", projectId);
    if (!error) return null;
    return NextResponse.json(
      { error: error.message || "Could not save import source." },
      { status: rpcStatus(error) },
    );
  }

  if (input.mode === "create") {
    // Transaction boundary: the RPC validates folder authority under lock and
    // inserts the project plus its initial revision in one transaction.
    const { data: projectId, error } = await supabase.rpc("create_project", {
      p_name: input.name,
      p_folder_id: input.folderId ?? null,
      p_document: input.document,
    });
    if (error) {
      const status = rpcStatus(error);
      return NextResponse.json(
        { error: error.message || (status === 403 ? "Cannot create projects in that folder." : "Create failed.") },
        { status },
      );
    }

    const metadataError = await setSourceMetadata(projectId);
    if (metadataError) return metadataError;

    await syncProjectObservations(projectId, input.document as ThemeDocument);
    await logActivity({
      actorId: user.id,
      projectId,
      folderId: input.folderId ?? null,
      eventType: "theme_json_imported",
      summary: `Imported theme.json as ${input.name}`,
    });

    revalidatePath("/projects");
    revalidatePath("/dashboard");
    return NextResponse.json({ projectId });
  }

  if (!input.projectId) {
    return NextResponse.json({ error: "Choose a destination project." }, { status: 400 });
  }

  // Read-only head lookup for the compare-and-set token supplied to the RPC.
  const { data: project, error: projectError } = await supabase
    .from("projects")
    .select("id, name, head_revision_id")
    .eq("id", input.projectId)
    .is("deleted_at", null)
    .maybeSingle();
  if (projectError || !project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  // Transaction boundary: permission, lock, CAS, revision and project update are
  // atomic in the RPC. A null name selects "merge" (keep the existing name);
  // a non-null name selects "import_replace" and renames the project.
  const { data: revisionId, error } = await supabase.rpc("commit_project_import", {
    p_project_id: input.projectId,
    p_base_revision_id: project.head_revision_id ?? null,
    p_document: input.document,
    p_name: input.mode === "replace" ? input.name : null,
  });
  if (error) {
    const status = rpcStatus(error);
    return NextResponse.json(
      {
        error:
          error.message ||
          (status === 409
            ? "Project changed since it was opened."
            : "You do not have permission to import into this project."),
      },
      { status },
    );
  }
  void revisionId;

  const metadataError = await setSourceMetadata(input.projectId);
  if (metadataError) return metadataError;

  await syncProjectObservations(input.projectId, input.document as ThemeDocument);
  await logActivity({
    actorId: user.id,
    projectId: input.projectId,
    eventType: input.mode === "merge" ? "theme_json_merged" : "theme_json_replaced",
    summary: `Imported theme.json (${input.mode})`,
  });

  revalidatePath("/projects");
  revalidatePath(`/projects/${input.projectId}`);
  return NextResponse.json({ projectId: input.projectId });
}
