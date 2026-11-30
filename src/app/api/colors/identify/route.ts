import { NextResponse } from "next/server";
import { z } from "zod";
import { nameHex, normalizeHex } from "@/lib/domain/color";
import { bestReferenceName, findReferenceColors } from "@/lib/domain/color/reference";
import { ensureCanonical, getPrimaryEvidence } from "@/lib/server/learning";
import { DEFAULT_CONSENSUS_RULES, getConsensusRules } from "@/lib/server/naming-settings";
import { createServiceClient } from "@/lib/supabase/service";
import { createClient } from "@/lib/supabase/server";

const requestSchema = z.object({
  hex: z.string().min(1),
  // Legacy clients may still send `preview`. It no longer authorizes a write;
  // persistence requires an explicit add intent.
  preview: z.boolean().optional(),
  addToLibrary: z.boolean().optional(),
});

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const parsed = requestSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "HEX is required." }, { status: 400 });

  const normalized = normalizeHex(parsed.data.hex);
  if (!normalized.ok) {
    return NextResponse.json({ error: normalized.message }, { status: 422 });
  }

  // Anonymous previews may not persist a canonical record.
  if (!user && parsed.data.addToLibrary === true) {
    return NextResponse.json({ error: "Sign in to add colors to the library." }, { status: 401 });
  }

  const service = createServiceClient();
  const { data: canonical } = await service
    .from("canonical_colors")
    .select("hex, name, slug, naming_type, aliases, source, algorithm_version")
    .eq("hex", normalized.hex)
    .maybeSingle();

  if (canonical) {
    return NextResponse.json({
      decision: {
        ...canonical,
        confidence: "High",
        alternatives: [],
        evidence: "Exact canonical HEX match",
      },
      source: "canonical",
      persisted: true,
    });
  }

  const [{ data: dictionaryRows }, { data: canonicalRows }] = await Promise.all([
    service.from("naming_dictionary").select("name, source").eq("hex", normalized.hex),
    service.from("canonical_colors").select("name"),
  ]);
  // Project-derived evidence is private; anonymous previews use only public
  // canonical/dictionary/reference data and default naming rules.
  const [evidence, rules] = user
    ? await Promise.all([getPrimaryEvidence(normalized.hex), getConsensusRules()])
    : [[], DEFAULT_CONSENSUS_RULES];

  const result = nameHex(normalized.hex, {
    findCanonical: () => undefined,
    getEvidence: () => evidence,
    getDictionary: () =>
      (dictionaryRows ?? []).map((row) => ({ name: row.name, source: row.source })),
    getExistingNames: () => (canonicalRows ?? []).map((row) => row.name),
    findReference: bestReferenceName,
    getReferenceAlternatives: (hex) => findReferenceColors(hex, 5).map((match) => match.name),
    getConsensusRules: () => rules,
  });

  if (!result.ok) return NextResponse.json({ error: result.message }, { status: 422 });

  // Preview-only by default. Any write needs an explicit, separate intent.
  if (parsed.data.addToLibrary !== true) {
    return NextResponse.json({
      decision: {
        hex: result.decision.hex,
        name: result.decision.name,
        slug: result.decision.slug,
        naming_type: result.decision.namingType,
        source: result.decision.source,
        confidence: result.decision.confidence,
        alternatives: result.decision.alternatives,
        evidence: result.decision.evidence,
      },
      source: result.decision.source,
      persisted: false,
    });
  }

  await ensureCanonical(normalized.hex);
  const { data: saved } = await service
    .from("canonical_colors")
    .select("hex, name, slug, naming_type, aliases, source, algorithm_version")
    .eq("hex", normalized.hex)
    .maybeSingle();

  return NextResponse.json({
    decision: saved
      ? {
          ...saved,
          confidence: result.decision.confidence,
          alternatives: result.decision.alternatives,
          evidence: result.decision.evidence,
        }
      : result.decision,
    source: result.decision.source,
    persisted: true,
  });
}
