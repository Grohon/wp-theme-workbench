import { NextResponse } from "next/server";
import { z } from "zod";
import { suggestColors } from "@/lib/server/color-suggest";
import { createClient } from "@/lib/supabase/server";

const requestSchema = z.object({
  hexes: z.array(z.string().min(1)).min(1).max(24),
});

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = requestSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Provide between 1 and 24 HEX values." }, { status: 400 });
  }

  // One fixed set of queries serves the whole palette, instead of one per HEX.
  const suggestions = await suggestColors(parsed.data.hexes);
  return NextResponse.json({ suggestions });
}
