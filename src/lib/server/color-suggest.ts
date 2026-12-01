import "server-only";
import { nameHex, normalizeHex } from "@/lib/domain/color";
import { bestReferenceName, findReferenceColors } from "@/lib/domain/color/reference";
import { isFunctionalName, type PrimaryEvidence } from "@/lib/domain/color/naming";
import { getConsensusRules, type ConsensusRules } from "@/lib/server/naming-settings";
import { createServiceClient } from "@/lib/supabase/service";

export type ColorSuggestion = {
  hex: string;
  decision: {
    name: string;
    confidence: string;
    alternatives: string[];
    evidence: string;
    source: string;
  };
  canonical: {
    hex: string;
    name: string;
    slug: string;
    naming_type: string;
  } | null;
};

type SharedData = {
  canonicalByHex: Map<string, ColorSuggestion["canonical"]>;
  dictionaryByHex: Map<string, Array<{ name: string; source: string }>>;
  canonicalNames: string[];
  evidenceByHex: Map<string, PrimaryEvidence[]>;
  rules: ConsensusRules;
};

/** Loads all suggestion inputs in a fixed number of queries for a batch of HEX values. */
async function loadSharedData(hexes: string[]): Promise<SharedData> {
  const service = createServiceClient();
  const [canonicalResult, dictionaryResult, canonicalNamesResult, observationsResult, rules] =
    await Promise.all([
      service.from("canonical_colors").select("hex, name, slug, naming_type").in("hex", hexes),
      service.from("naming_dictionary").select("hex, name, source").in("hex", hexes),
      service.from("canonical_colors").select("name"),
      service
        .from("color_observations")
        .select("hex, project_id, name")
        .in("hex", hexes)
        .eq("active", true)
        .eq("is_primary", true)
        .eq("conflict", false),
      getConsensusRules(),
    ]);

  const canonicalByHex = new Map<string, ColorSuggestion["canonical"]>();
  for (const row of canonicalResult.data ?? []) {
    canonicalByHex.set(row.hex as string, {
      hex: row.hex as string,
      name: row.name as string,
      slug: row.slug as string,
      naming_type: row.naming_type as string,
    });
  }

  const dictionaryByHex = new Map<string, Array<{ name: string; source: string }>>();
  for (const row of dictionaryResult.data ?? []) {
    const hex = row.hex as string;
    const list = dictionaryByHex.get(hex) ?? [];
    list.push({ name: row.name as string, source: row.source as string });
    dictionaryByHex.set(hex, list);
  }

  const evidenceByHex = new Map<string, PrimaryEvidence[]>();
  for (const row of observationsResult.data ?? []) {
    const name = typeof row.name === "string" ? row.name.trim() : "";
    if (!name || isFunctionalName(name)) continue;
    const hex = row.hex as string;
    const list = evidenceByHex.get(hex) ?? [];
    list.push({ projectId: row.project_id as string, name });
    evidenceByHex.set(hex, list);
  }

  return {
    canonicalByHex,
    dictionaryByHex,
    canonicalNames: (canonicalNamesResult.data ?? []).map((row) => row.name as string),
    evidenceByHex,
    rules,
  };
}

/** Resolves a normalized HEX using already-loaded shared data. */
export function suggestFromSharedData(hex: string, shared: SharedData): ColorSuggestion | null {
  const canonical = shared.canonicalByHex.get(hex) ?? null;
  const evidence = shared.evidenceByHex.get(hex) ?? [];
  const result = nameHex(hex, {
    findCanonical: (value) =>
      canonical
        ? {
            hex: value,
            name: canonical.name,
            slug: canonical.slug,
            namingType: canonical.naming_type as "standard" | "descriptive",
          }
        : undefined,
    getEvidence: () => evidence,
    getDictionary: () => shared.dictionaryByHex.get(hex) ?? [],
    getExistingNames: () => shared.canonicalNames,
    findReference: bestReferenceName,
    getReferenceAlternatives: (value) => findReferenceColors(value, 5).map((match) => match.name),
    getConsensusRules: () => shared.rules,
  });
  if (!result.ok) return null;
  return {
    hex,
    decision: {
      name: result.decision.name,
      confidence: result.decision.confidence,
      alternatives: result.decision.alternatives,
      evidence: result.decision.evidence,
      source: result.decision.source,
    },
    canonical,
  };
}

/** Normalizes and resolves a list of HEX values with five fixed queries. */
export async function suggestColors(rawHexes: string[]): Promise<ColorSuggestion[]> {
  const normalized = rawHexes
    .map((value) => normalizeHex(value))
    .filter((result): result is { ok: true; hex: string } => result.ok)
    .map((result) => result.hex);
  if (normalized.length === 0) return [];

  const shared = await loadSharedData([...new Set(normalized)]);
  return normalized
    .map((hex) => suggestFromSharedData(hex, shared))
    .filter((item): item is ColorSuggestion => Boolean(item));
}
