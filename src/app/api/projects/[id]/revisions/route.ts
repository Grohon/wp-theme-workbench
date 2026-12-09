import { NextResponse } from "next/server";
import { z } from "zod";
import type { ThemeDocument } from "@/lib/domain/theme-json";
import { syncProjectObservations } from "@/lib/server/learning";
import { createClient } from "@/lib/supabase/server";

const restoreSchema = z.object({
  revisionId: z.string().uuid(),
  baseRevisionId: z.string().uuid().nullable(),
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

  // Read-only lookup for the response body; the RPC re-verifies that the
  // revision belongs to the project and that the head revision still matches.
  const { data: source, error: sourceError } = await supabase
    .from("revisions")
    .select("document")
    .eq("id", parsed.data.revisionId)
    .eq("project_id", id)
    .maybeSingle();
  if (sourceError || !source) {
    return NextResponse.json({ error: "Revision not found" }, { status: 404 });
  }

  // Transaction boundary: permission, lock, CAS, ownership check, new revision
  // and head/document update are all enforced inside the definer RPC.
  const { data: revisionId, error } = await supabase.rpc("restore_project_revision", {
    p_project_id: id,
    p_revision_id: parsed.data.revisionId,
    p_base_revision_id: parsed.data.baseRevisionId,
  });
  if (error) {
    const status = rpcStatus(error);
    return NextResponse.json(
      {
        error:
          error.message ||
          (status === 409 ? "Project changed since you opened it" : "Restore failed"),
      },
      { status },
    );
  }

  // Observation naming is app-layer code: reconcile after the RPC commits.
  // TODO(T-07): move this into the same database transaction. A post-commit
  // failure must not report a failed restore, since retrying would hit the CAS
  // guard against the revision that was already restored successfully.
  try {
    await syncProjectObservations(id, source.document as ThemeDocument);
  } catch (error) {
    console.error("Post-restore observation sync failed", error);
    return NextResponse.json({
      revisionId,
      document: source.document,
      warning: "Revision restored, but color suggestions could not be refreshed.",
    });
  }

  return NextResponse.json({ revisionId, document: source.document });
}
