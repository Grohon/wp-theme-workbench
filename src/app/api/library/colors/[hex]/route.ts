import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(_request: Request, ctx: { params: Promise<{ hex: string }> }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { hex } = await ctx.params;
  const { data, error } = await supabase
    .from("canonical_colors")
    .select("hex, name, slug, naming_type, aliases, source, algorithm_version, review_status, created_at, updated_at")
    .eq("hex", hex.toUpperCase())
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Color not found." }, { status: 404 });
  return NextResponse.json({ color: data });
}
