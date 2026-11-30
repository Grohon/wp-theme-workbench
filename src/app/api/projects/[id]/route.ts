import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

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

export async function DELETE(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "Invalid project id." }, { status: 400 });
  }

  await requireUser();
  const supabase = await createClient();

  // Transaction boundary: the RPC locks the project, verifies write permission,
  // sets deleted_at/deleted_by and deactivates observations atomically, and is idempotent.
  const { error } = await supabase.rpc("soft_delete_project", { p_project_id: id });
  if (error) {
    const status = rpcStatus(error);
    return NextResponse.json(
      {
        error:
          error.message ||
          (status === 404 ? "Project not found." : "You do not have permission to delete this project."),
      },
      { status },
    );
  }

  revalidatePath("/trash");
  revalidatePath("/projects");
  revalidatePath("/dashboard");
  return NextResponse.json({ ok: true });
}
