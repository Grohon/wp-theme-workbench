import { NextResponse } from "next/server";
import { z } from "zod";
import { nameHex, normalizeHex } from "@/lib/domain/color";
import { bestReferenceName, findReferenceColors } from "@/lib/domain/color/reference";
import { getPrimaryEvidence } from "@/lib/server/learning";
import { getConsensusRules } from "@/lib/server/naming-settings";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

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

  const service = createServiceClient();
  const [{ data: canonical }, { data: dictionaryRows }, { data: canonicalRows }] = await Promise.all([
    service
      .from("canonical_colors")
      .select("hex, name, slug, naming_type")
      .eq("hex", normalized.hex)
      .maybeSingle(),
    service.from("naming_dictionary").select("name, source").eq("hex", normalized.hex),
    service.from("canonical_colors").select("name"),
  ]);
  const [evidence, rules] = await Promise.all([
    getPrimaryEvidence(normalized.hex),
    getConsensusRules(),
  ]);

  const result = nameHex(normalized.hex, {
    findCanonical: (hex) =>
      canonical
        ? {
            hex,
            name: canonical.name,
            slug: canonical.slug,
            namingType: canonical.naming_type as "standard" | "descriptive",
          }
        : undefined,
    getEvidence: () => evidence,
    getDictionary: () =>
      (dictionaryRows ?? []).map((row) => ({ name: row.name, source: row.source })),
    getExistingNames: () => (canonicalRows ?? []).map((row) => row.name),
    findReference: bestReferenceName,
    getReferenceAlternatives: (hex) => findReferenceColors(hex, 5).map((match) => match.name),
    getConsensusRules: () => rules,
  });

  if (!result.ok) return NextResponse.json({ error: result.message }, { status: 422 });
  return NextResponse.json({
    decision: {
      name: result.decision.name,
      confidence: result.decision.confidence,
      alternatives: result.decision.alternatives,
      evidence: result.decision.evidence,
      source: result.decision.source,
    },
    canonical: canonical ?? null,
  });
}
