import { NextResponse } from "next/server";
import { z } from "zod";
import { normalizeHex } from "@/lib/domain/color";
import { suggestColors } from "@/lib/server/color-suggest";
import { createClient } from "@/lib/supabase/server";

const querySchema = z.object({ hex: z.string().min(1) });

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = querySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams.entries()),
  );
  if (!parsed.success) return NextResponse.json({ error: "HEX is required." }, { status: 400 });

  const normalized = normalizeHex(parsed.data.hex);
  if (!normalized.ok) {
    return NextResponse.json({ error: normalized.message }, { status: 422 });
  }

  const [suggestion] = await suggestColors([normalized.hex]);
  if (!suggestion) return NextResponse.json({ error: "Naming failed." }, { status: 422 });

  return NextResponse.json({
    decision: suggestion.decision,
    canonical: suggestion.canonical,
  });
}
