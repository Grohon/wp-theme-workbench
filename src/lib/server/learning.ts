import "server-only";
import { extractColorObservations, nameHex, slugify, uniqueName } from "@/lib/domain/color";
import { analyzeColor } from "@/lib/domain/color/analysis";
import { bestReferenceName, findReferenceColors } from "@/lib/domain/color/reference";
import { getConsensusRules } from "@/lib/server/naming-settings";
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

  const [evidence, rules] = await Promise.all([
    getPrimaryEvidence(hex),
    getConsensusRules(),
  ]);
  const decision = nameHex(hex, {
    getEvidence: () => evidence,
    getDictionary: () =>
      (dictionaryRows ?? []).map((row) => ({ name: row.name, source: row.source })),
    getExistingNames: () => (canonicalRows ?? []).map((row) => row.name),
    findReference: bestReferenceName,
    getReferenceAlternatives: (value) => findReferenceColors(value, 5).map((match) => match.name),
    getConsensusRules: () => rules,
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

  await service.from("color_naming_audit_logs").insert({
    hex,
    action: "created",
    new_name: name,
  });
  if (decision.decision.reviewRequired) {
    await service.from("color_naming_suggestions").insert({
      hex,
      suggested_name: name,
      naming_source: decision.decision.source,
      confidence: decision.decision.confidence,
      evidence: {
        algorithmVersion: decision.decision.algorithmVersion,
        alternatives: decision.decision.alternatives,
        source: decision.decision.source,
      },
    });
  }
}

type ExistingObservation = {
  id: string;
  hex: string;
  name: string | null;
  is_primary: boolean;
  source_kind: string;
  source_path: string;
  active: boolean;
  source_type: string;
};

function observationKey(observation: {
  hex: string;
  isPrimary: boolean;
  sourceKind: string;
  sourcePath: string;
}): string {
  return observation.isPrimary
    ? `primary:${observation.hex}`
    : `supplementary:${observation.hex}:${observation.sourceKind}:${observation.sourcePath}`;
}

export async function syncProjectObservations(
  projectId: string,
  document: ThemeDocument,
): Promise<void> {
  const observations = extractColorObservations(document);
  const primaryByHex = new Map<string, (typeof observations)[number]>();
  const supplementary = new Map<string, (typeof observations)[number]>();

  for (const observation of observations) {
    if (observation.isPrimary && !primaryByHex.has(observation.hex)) {
      primaryByHex.set(observation.hex, observation);
    } else if (!observation.isPrimary) {
      const key = observationKey(observation);
      if (!supplementary.has(key)) supplementary.set(key, observation);
    }
  }

  for (const hex of new Set([
    ...primaryByHex.keys(),
    ...[...supplementary.values()].map((item) => item.hex),
  ])) {
    await ensureCanonical(hex);
  }

  const service = createServiceClient();
  const { data: existingRows, error: fetchError } = await service
    .from("color_observations")
    .select("id, hex, name, is_primary, source_kind, source_path, active, source_type")
    .eq("project_id", projectId);
  if (fetchError) throw new Error(fetchError.message);

  const existing = (existingRows ?? []) as ExistingObservation[];
  const existingByKey = new Map<string, ExistingObservation>();
  for (const row of existing) {
    if (!row.active) continue;
    existingByKey.set(
      row.is_primary
        ? `primary:${row.hex}`
        : `supplementary:${row.hex}:${row.source_kind}:${row.source_path}`,
      row,
    );
  }

  const now = new Date().toISOString();
  const desiredKeys = new Set<string>();
  const desired = [...Array.from(primaryByHex.values()), ...Array.from(supplementary.values())];

  for (const observation of desired) {
    const key = observationKey(observation);
    desiredKeys.add(key);
    const current = existingByKey.get(key);
    const normalizedName = observation.name ? observation.name.trim().toLowerCase() : null;
    const sourceType =
      current?.source_type === "manual" || (current !== undefined && current.name !== observation.name)
        ? "manual"
        : "imported";
    const payload = {
      project_id: projectId,
      hex: observation.hex,
      name: observation.name,
      normalized_name: normalizedName,
      is_primary: observation.isPrimary,
      source_kind: observation.sourceKind,
      source_path: observation.sourcePath,
      active: true,
      source_type: sourceType,
      observed_at: now,
      last_updated_at: now,
    };

    if (current) {
      const { error } = await service
        .from("color_observations")
        .update(payload)
        .eq("id", current.id);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await service.from("color_observations").insert({
        ...payload,
        first_observed_at: now,
      });
      if (error) throw new Error(error.message);
    }
  }

  for (const row of existing) {
    if (!row.active) continue;
    const key = observationKey({
      hex: row.hex,
      isPrimary: row.is_primary,
      sourceKind: row.source_kind,
      sourcePath: row.source_path,
    });
    if (desiredKeys.has(key)) continue;
    const { error } = await service
      .from("color_observations")
      .update({ active: false, last_updated_at: now })
      .eq("id", row.id);
    if (error) throw new Error(error.message);
  }
}

export async function removeProjectObservations(projectId: string): Promise<void> {
  const service = createServiceClient();
  await service.from("color_observations").delete().eq("project_id", projectId);
}
