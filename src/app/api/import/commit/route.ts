import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ThemeDocument } from "@/lib/domain/theme-json";
import { logActivity } from "@/lib/server/activity";
import { syncProjectObservations } from "@/lib/server/learning";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

const commitSchema = z.object({
  mode: z.enum(["create", "replace", "merge"]),
  name: z.string().min(1).max(160),
  folderId: z.string().uuid().nullable().optional(),
  projectId: z.string().uuid().optional(),
  document: z.record(z.string(), z.unknown()),
  sourceType: z.enum(["file", "url", "paste"]),
  sourceUrl: z.union([z.string().url(), z.literal(""), z.null()]).optional(),
});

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

  if (input.folderId) {
    const { data: membership } = await supabase
      .from("folder_members")
      .select("role")
      .eq("folder_id", input.folderId)
      .eq("user_id", user.id)
      .eq("status", "accepted")
      .in("role", ["owner", "editor"])
      .maybeSingle();
    if (!membership) {
      return NextResponse.json({ error: "Cannot create projects in that folder." }, { status: 403 });
    }
  }

  const service = createServiceClient();

  if (input.mode === "create") {
    const { data: project, error } = await service
      .from("projects")
      .insert({
        name: input.name,
        creator_id: user.id,
        folder_id: input.folderId ?? null,
        document: input.document,
        source_type: input.sourceType,
        source_url: input.sourceUrl ?? null,
        updated_by: user.id,
      })
      .select("id")
      .single();
    if (error || !project) {
      return NextResponse.json({ error: error?.message ?? "Create failed." }, { status: 500 });
    }

    const { data: revision } = await service
      .from("revisions")
      .insert({
        project_id: project.id,
        document: input.document,
        kind: "created",
        summary: "Imported theme.json",
        created_by: user.id,
      })
      .select("id")
      .single();
    if (revision) {
      await service.from("projects").update({ head_revision_id: revision.id }).eq("id", project.id);
    }
    await syncProjectObservations(project.id, input.document as ThemeDocument);
    await logActivity({
      actorId: user.id,
      projectId: project.id,
      folderId: input.folderId ?? null,
      eventType: "theme_json_imported",
      summary: `Imported theme.json as ${input.name}`,
    });

    revalidatePath("/projects");
    revalidatePath("/dashboard");
    return NextResponse.json({ projectId: project.id });
  }

  if (!input.projectId) {
    return NextResponse.json({ error: "Choose a destination project." }, { status: 400 });
  }

  const { data: project, error: projectError } = await supabase
    .from("projects")
    .select("id, name")
    .eq("id", input.projectId)
    .is("deleted_at", null)
    .maybeSingle();
  if (projectError || !project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  const { data: revision, error: revisionError } = await service
    .from("revisions")
    .insert({
      project_id: input.projectId,
      document: input.document,
      kind: input.mode === "merge" ? "merge" : "import_replace",
      summary: `theme.json ${input.mode}`,
      created_by: user.id,
    })
    .select("id")
    .single();
  if (revisionError || !revision) {
    return NextResponse.json({ error: revisionError?.message ?? "Revision failed." }, { status: 500 });
  }

  const { error: updateError } = await service
    .from("projects")
    .update({
      name: input.mode === "replace" ? input.name : project.name,
      document: input.document,
      head_revision_id: revision.id,
      source_type: input.sourceType,
      source_url: input.sourceUrl ?? null,
      updated_at: new Date().toISOString(),
      updated_by: user.id,
    })
    .eq("id", input.projectId);
  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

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
