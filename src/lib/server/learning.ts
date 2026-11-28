import "server-only";
import { extractColorObservations, nameHex, slugify, uniqueName } from "@/lib/domain/color";
import { analyzeColor } from "@/lib/domain/color/analysis";
import { bestReferenceName } from "@/lib/domain/color/reference";
import type { ThemeDocument } from "@/lib/domain/theme-json";
import { createServiceClient } from "@/lib/supabase/service";

type Evidence = { projectId: string; name: string };

export async function getPrimaryEvidence(hex: string): Promise<Evidence[]> {
  const service = createServiceClient();
  const { data, error } = await service
    .from("color_observations")
    .select("project_id, name")
    .eq("hex", hex)
    .eq("active", true)
    .eq("is_primary", true);
  if (error) throw new Error(error.message);
  return (data ?? [])
    .filter((row): row is { project_id: string; name: string } => typeof row.name === "string")
    .map((row) => ({ projectId: row.project_id, name: row.name }));
}

export async function ensureCanonical(hex: string): Promise<void> {
  const service = createServiceClient();
  const { data: existing } = await service
    .from("canonical_colors")
    .select("hex")
    .eq("hex", hex)
    .maybeSingle();
  if (existing) return;

  const [{ data: dictionaryRows }, { data: canonicalRows }] = await Promise.all([
    service.from("naming_dictionary").select("name, source").eq("hex", hex),
    service.from("canonical_colors").select("name"),
  ]);

  const evidence = await getPrimaryEvidence(hex);
  const decision = nameHex(hex, {
    getEvidence: () => evidence,
    getDictionary: () =>
      (dictionaryRows ?? []).map((row) => ({ name: row.name, source: row.source })),
    getExistingNames: () => (canonicalRows ?? []).map((row) => row.name),
    findReference: bestReferenceName,
  });
  if (!decision.ok) return;

  let name = decision.decision.name;
  let slug = decision.decision.slug;
  const { data: slugRows } = await service
    .from("canonical_colors")
    .select("name")
    .eq("slug", slug);
  if (slugRows && slugRows.length > 0) {
    const takenNames = [
      ...(canonicalRows ?? []).map((row) => row.name),
      ...(dictionaryRows ?? []).map((row) => row.name),
      ...slugRows.map((row) => row.name),
    ];
    name = uniqueName(name, takenNames);
    slug = slugify(name);
  }

  const analysis = analyzeColor(hex);
  const { error } = await service.from("canonical_colors").insert({
    hex,
    name,
    slug,
    naming_type: decision.decision.namingType,
    aliases: [],
    source: decision.decision.source,
    algorithm_version: decision.decision.algorithmVersion,
    review_status: decision.decision.reviewRequired ? "provisional" : "approved",
    color_family: analysis?.family ?? null,
    oklch_l: analysis?.oklch.l ?? null,
    oklch_c: analysis?.oklch.c ?? null,
    oklch_h: analysis?.oklch.h ?? null,
  });
  if (error) throw new Error(error.message);
}

export async function syncProjectObservations(
  projectId: string,
  document: ThemeDocument,
): Promise<void> {
  const observations = extractColorObservations(document);
  const primaryByHex = new Map<string, (typeof observations)[number]>();
  const supplementary: (typeof observations)[number][] = [];

  for (const observation of observations) {
    if (observation.isPrimary && !primaryByHex.has(observation.hex)) {
      primaryByHex.set(observation.hex, observation);
    } else if (!observation.isPrimary) {
      supplementary.push(observation);
    }
  }

  for (const hex of new Set([...primaryByHex.keys(), ...supplementary.map((item) => item.hex)])) {
    await ensureCanonical(hex);
  }

  const service = createServiceClient();
  const { error: deleteError } = await service
    .from("color_observations")
    .delete()
    .eq("project_id", projectId);
  if (deleteError) throw new Error(deleteError.message);

  const rows = [
    ...Array.from(primaryByHex.values()).map((observation) => ({
      project_id: projectId,
      hex: observation.hex,
      name: observation.name,
      is_primary: true,
      source_kind: observation.sourceKind,
      source_path: observation.sourcePath,
      active: true,
    })),
    ...supplementary.map((observation) => ({
      project_id: projectId,
      hex: observation.hex,
      name: null,
      is_primary: false,
      source_kind: observation.sourceKind,
      source_path: observation.sourcePath,
      active: true,
    })),
  ];

  if (rows.length > 0) {
    const { error } = await service.from("color_observations").insert(rows);
    if (error) throw new Error(error.message);
  }
}

export async function removeProjectObservations(projectId: string): Promise<void> {
  const service = createServiceClient();
  await service.from("color_observations").delete().eq("project_id", projectId);
}
