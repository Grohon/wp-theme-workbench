import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

const restoreSchema = z.object({
  revisionId: z.string().uuid(),
  baseRevisionId: z.string().uuid().nullable(),
});

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data, error } = await supabase
    .from("revisions")
    .select("id, kind, summary, created_at, created_by, document")
    .eq("project_id", id)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ revisions: data ?? [] });
}

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = restoreSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid restore payload" }, { status: 400 });
  }

  const { data: project, error: projectError } = await supabase
    .from("projects")
    .select("head_revision_id")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (projectError || !project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }
  if ((project.head_revision_id as string | null) !== parsed.data.baseRevisionId) {
    return NextResponse.json({ error: "Project changed since you opened it" }, { status: 409 });
  }

  const { data: source, error: sourceError } = await supabase
    .from("revisions")
    .select("document")
    .eq("id", parsed.data.revisionId)
    .eq("project_id", id)
    .maybeSingle();
  if (sourceError || !source) {
    return NextResponse.json({ error: "Revision not found" }, { status: 404 });
  }

  const service = createServiceClient();
  const { data: newRevision, error: revisionError } = await service
    .from("revisions")
    .insert({
      project_id: id,
      document: source.document,
      kind: "restored",
      summary: `Restored revision ${parsed.data.revisionId.slice(0, 8)}`,
      created_by: user.id,
    })
    .select("id")
    .single();
  if (revisionError || !newRevision) {
    return NextResponse.json({ error: revisionError?.message ?? "Restore failed" }, { status: 500 });
  }

  const { error: updateError } = await service
    .from("projects")
    .update({
      document: source.document,
      head_revision_id: newRevision.id,
      updated_at: new Date().toISOString(),
      updated_by: user.id,
    })
    .eq("id", id);
  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  return NextResponse.json({
    revisionId: newRevision.id,
    document: source.document,
  });
}
