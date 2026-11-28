import { NextResponse } from "next/server";
import { z } from "zod";
import type { ThemeDocument } from "@/lib/domain/theme-json";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { syncProjectObservations } from "@/lib/server/learning";

const saveSchema = z.object({
  baseRevisionId: z.string().uuid().nullable(),
  document: z.record(z.string(), z.unknown()),
});

export async function PUT(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = saveSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid save payload" }, { status: 400 });
  }

  const { data: project, error: projectError } = await supabase
    .from("projects")
    .select("id, head_revision_id, updated_at")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();

  if (projectError || !project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const currentHead = project.head_revision_id as string | null;
  if (currentHead !== parsed.data.baseRevisionId) {
    return NextResponse.json(
      {
        error: "Project changed since you opened it",
        headRevisionId: currentHead,
        updatedAt: project.updated_at,
      },
      { status: 409 },
    );
  }

  const updatedAt = new Date().toISOString();
  const service = createServiceClient();
  const { data: revision, error: revisionError } = await service
    .from("revisions")
    .insert({
      project_id: id,
      document: parsed.data.document,
      kind: "edit",
      summary: "Visual or JSON edit",
      created_by: user.id,
      created_at: updatedAt,
    })
    .select("id")
    .single();

  if (revisionError || !revision) {
    return NextResponse.json({ error: revisionError?.message ?? "Revision failed" }, { status: 500 });
  }

  const { error: updateError } = await service
    .from("projects")
    .update({
      document: parsed.data.document,
      head_revision_id: revision.id,
      updated_at: updatedAt,
      updated_by: user.id,
    })
    .eq("id", id);

  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  await syncProjectObservations(id, parsed.data.document as ThemeDocument);
  await service.rpc("prune_project_revisions", { p_project_id: id });

  return NextResponse.json({ revisionId: revision.id, updatedAt });
}
