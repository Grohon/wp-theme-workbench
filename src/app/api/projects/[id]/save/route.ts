import { NextResponse } from "next/server";
import { z } from "zod";
import type { ThemeDocument } from "@/lib/domain/theme-json";
import { syncProjectObservations } from "@/lib/server/learning";
import { createClient } from "@/lib/supabase/server";

const saveSchema = z.object({
  baseRevisionId: z.string().uuid().nullable(),
  document: z.record(z.string(), z.unknown()),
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

  // Transaction boundary: the RPC re-checks authorization, locks the project,
  // CAS-checks the head revision, inserts the revision and updates the project.
  const { data: revisionId, error } = await supabase.rpc("save_project_document", {
    p_project_id: id,
    p_base_revision_id: parsed.data.baseRevisionId,
    p_document: parsed.data.document,
  });

  if (error) {
    const status = rpcStatus(error);
    if (status === 409) {
      const { data: current } = await supabase
        .from("projects")
        .select("head_revision_id, updated_at")
        .eq("id", id)
        .maybeSingle();
      return NextResponse.json(
        {
          error: error.message || "Project changed since you opened it",
          headRevisionId: current?.head_revision_id ?? null,
          updatedAt: current?.updated_at ?? null,
        },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { error: error.message || (status === 403 ? "Cannot edit this project" : "Save failed") },
      { status },
    );
  }

  const updatedAt = new Date().toISOString();

  // Revision pruning already ran inside the RPC. Observation naming lives in the
  // app layer, so it is reconciled after the write commits: TODO(T-07) move it
  // into the same database transaction. A failure here must not turn a committed
  // save into a client-visible failure, because retrying with the old base
  // revision would then hit the CAS guard and appear to lose the user's edits.
  try {
    await syncProjectObservations(id, parsed.data.document as ThemeDocument);
  } catch (error) {
    console.error("Post-save observation sync failed", error);
    return NextResponse.json({
      revisionId,
      updatedAt,
      warning: "Saved, but color suggestions could not be refreshed.",
    });
  }

  return NextResponse.json({ revisionId, updatedAt });
}
