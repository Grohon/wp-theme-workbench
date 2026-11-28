import { NextResponse } from "next/server";
import { z } from "zod";
import { nameHex, normalizeHex } from "@/lib/domain/color";
import { bestReferenceName } from "@/lib/domain/color/reference";
import { ensureCanonical, getPrimaryEvidence } from "@/lib/server/learning";
import { createServiceClient } from "@/lib/supabase/service";
import { createClient } from "@/lib/supabase/server";

const requestSchema = z.object({
  hex: z.string().min(1),
  preview: z.boolean().optional(),
});

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = requestSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "HEX is required." }, { status: 400 });

  const normalized = normalizeHex(parsed.data.hex);
  if (!normalized.ok) {
    return NextResponse.json({ error: normalized.message }, { status: 422 });
  }

  const service = createServiceClient();
  const { data: canonical } = await service
    .from("canonical_colors")
    .select("hex, name, slug, naming_type, aliases, source, algorithm_version, review_status")
    .eq("hex", normalized.hex)
    .maybeSingle();

  if (canonical) {
    return NextResponse.json({ decision: canonical, source: "canonical", persisted: true });
  }

  const [{ data: dictionaryRows }, { data: canonicalRows }] = await Promise.all([
    service.from("naming_dictionary").select("name, source").eq("hex", normalized.hex),
    service.from("canonical_colors").select("name"),
  ]);
  const evidence = await getPrimaryEvidence(normalized.hex);

  const result = nameHex(normalized.hex, {
    findCanonical: () => undefined,
    getEvidence: () => evidence,
    getDictionary: () =>
      (dictionaryRows ?? []).map((row) => ({ name: row.name, source: row.source })),
    getExistingNames: () => (canonicalRows ?? []).map((row) => row.name),
    findReference: bestReferenceName,
  });

  if (!result.ok) return NextResponse.json({ error: result.message }, { status: 422 });

  if (parsed.data.preview) {
    return NextResponse.json({
      decision: {
        hex: result.decision.hex,
        name: result.decision.name,
        slug: result.decision.slug,
        naming_type: result.decision.namingType,
        source: result.decision.source,
        review_status: result.decision.reviewRequired ? "provisional" : "approved",
      },
      source: result.decision.source,
      persisted: false,
    });
  }

  await ensureCanonical(normalized.hex);
  const { data: saved } = await service
    .from("canonical_colors")
    .select("hex, name, slug, naming_type, aliases, source, algorithm_version, review_status")
    .eq("hex", normalized.hex)
    .maybeSingle();

  return NextResponse.json({
    decision: saved ?? result.decision,
    source: result.decision.source,
    persisted: true,
  });
}
