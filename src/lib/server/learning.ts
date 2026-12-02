import "server-only";
import {
  consensusName,
  extractColorObservations,
  isFunctionalName,
  nameHex,
  slugify,
  uniqueName,
  type ColorObservation,
} from "@/lib/domain/color";
import { analyzeColor } from "@/lib/domain/color/analysis";
import { bestReferenceName, findReferenceColors } from "@/lib/domain/color/reference";
import { normalizeHex } from "@/lib/domain/color/normalize";
import { getConsensusRules, type ConsensusRules } from "@/lib/server/naming-settings";
import type { ThemeDocument } from "@/lib/domain/theme-json";
import { createServiceClient } from "@/lib/supabase/service";

type Evidence = { projectId: string; name: string };

type SupabaseService = ReturnType<typeof createServiceClient>;

/** Primary evidence excludes supplementary rows and abstaining (conflicted) rows. */
export async function getPrimaryEvidence(hex: string): Promise<Evidence[]> {
  const normalized = normalizeHex(hex);
  if (!normalized.ok) return [];
  const service = createServiceClient();
  const { data, error } = await service
    .from("color_observations")
    .select("project_id, name")
    .eq("hex", normalized.hex)
    .eq("active", true)
    .eq("is_primary", true)
    .eq("conflict", false);
  if (error) throw new Error(error.message);
  return (data ?? [])
    .filter((row): row is { project_id: string; name: string } => typeof row.name === "string")
    .filter((row) => row.name.trim() !== "" && !isFunctionalName(row.name))
    .map((row) => ({ projectId: row.project_id, name: row.name.trim() }));
}

/**
 * Records a pending (or auto-approved) recommendation when primary evidence
 * disagrees with an already established canonical name. Repeated syncs do not
 * duplicate an identical pending recommendation.
 */
async function recordConflictingRecommendation(
  service: SupabaseService,
  hex: string,
  canonicalName: string,
  rules: ConsensusRules,
): Promise<void> {
  const evidence = await getPrimaryEvidence(hex);
  if (evidence.length === 0) return;
  if (evidence.every((item) => item.name.toLowerCase() === canonicalName.trim().toLowerCase())) {
    return;
  }

  const suggested =
    consensusName(evidence, { ...rules, minProjects: 1, agreement: 0 }) ??
    [...evidence]
      .sort((a, b) => a.name.localeCompare(b.name))[0]?.name;
  if (!suggested || suggested.toLowerCase() === canonicalName.trim().toLowerCase()) return;

  const { data: existing } = await service
    .from("naming_recommendations")
    .select("id")
    .eq("hex", hex)
    .eq("suggested_name", suggested)
    .eq("status", "pending")
    .maybeSingle();
  if (existing) return;

  const autoApproved = rules.autoApproveHigh && evidence.length >= rules.minProjects;
  const { error } = await service.from("naming_recommendations").insert({
    hex,
    suggested_name: suggested,
    status: autoApproved ? "accepted" : "pending",
    reviewed_at: autoApproved ? new Date().toISOString() : null,
    evidence: {
      canonicalName,
      conflictingNames: [...new Set(evidence.map((item) => item.name))],
      algorithmVersion: "1.1.0",
    },
  });
  if (error) throw new Error(error.message);
}

export async function ensureCanonical(hex: string): Promise<void> {
  const normalized = normalizeHex(hex);
  if (!normalized.ok) return;
  const value = normalized.hex;

  const service = createServiceClient();
  const { data: existingCanonical } = await service
    .from("canonical_colors")
    .select("hex, name")
    .eq("hex", value)
    .maybeSingle();
  const rules = await getConsensusRules();
  if (existingCanonical) {
    await recordConflictingRecommendation(service, value, existingCanonical.name, rules);
    return;
  }

  const [{ data: dictionaryRows }, { data: canonicalRows }] = await Promise.all([
    service.from("naming_dictionary").select("name, source").eq("hex", value),
    service.from("canonical_colors").select("name"),
  ]);

  const evidence = await getPrimaryEvidence(value);
  const decision = nameHex(value, {
    getEvidence: () => evidence,
    getDictionary: () =>
      (dictionaryRows ?? []).map((row) => ({ name: row.name, source: row.source })),
    getExistingNames: () => (canonicalRows ?? []).map((row) => row.name),
    findReference: bestReferenceName,
    getReferenceAlternatives: (candidate) => findReferenceColors(candidate, 5).map((match) => match.name),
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

  const analysis = analyzeColor(value);
  const { error } = await service.from("canonical_colors").insert({
    hex: value,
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
    hex: value,
    action: "created",
    new_name: name,
  });
  if (decision.decision.reviewRequired) {
    await service.from("color_naming_suggestions").insert({
      hex: value,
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
  conflict: boolean;
  source_kind: string;
  source_path: string;
  active: boolean;
  source_type: string;
  first_observed_at: string | null;
};

type DesiredObservation = {
  hex: string;
  name: string | null;
  isPrimary: boolean;
  conflict: boolean;
  sourceKind: string;
  sourcePath: string;
  isEvidence: boolean;
};

function observationKey(observation: {
  hex: string;
  isPrimary: boolean;
  sourceKind: string;
  sourcePath: string;
  name?: string | null;
  isEvidence?: boolean;
}): string {
  if (observation.isPrimary) return `primary:${observation.hex}`;
  // Conflict evidence rows reuse palette paths, so their name disambiguates
  // multiple primary names observed at the same palette index.
  const suffix =
    observation.isEvidence || (observation.sourceKind === "palette" && observation.name)
      ? `:evidence:${(observation.name ?? "").trim().toLowerCase()}`
      : "";
  return `supplementary:${observation.hex}:${observation.sourceKind}:${observation.sourcePath}${suffix}`;
}

/**
 * Builds the desired observation set. At most one primary row per (project, HEX)
 * exists: conflicting primary names produce a single abstaining row, while every
 * source path is retained as a supplementary row. Supplementary diagnostics can
 * never enter this primary set.
 */
function buildDesiredObservations(observations: ColorObservation[]): DesiredObservation[] {
  const primaryNames = new Map<
    string,
    Map<string, { name: string; sourceKind: string; sourcePath: string }>
  >();
  const supplementary = new Map<string, DesiredObservation>();

  for (const observation of observations) {
    // CSS function diagnostics have no canonical HEX identity and are not stored.
    if (!observation.canonicalIdentity || !observation.hex) continue;
    const name = observation.name?.trim() ?? "";
    if (observation.isPrimary && name) {
      if (!primaryNames.has(observation.hex)) primaryNames.set(observation.hex, new Map());
      const byName = primaryNames.get(observation.hex)!;
      const key = name.toLowerCase();
      if (!byName.has(key)) {
        byName.set(key, {
          name,
          sourceKind: observation.sourceKind,
          sourcePath: observation.sourcePath,
        });
      }
      continue;
    }

    const desired: DesiredObservation = {
      hex: observation.hex,
      name: observation.name,
      isPrimary: false,
      conflict: false,
      sourceKind: observation.sourceKind,
      sourcePath: observation.sourcePath,
      isEvidence: false,
    };
    supplementary.set(observationKey(desired), desired);
  }

  const desired: DesiredObservation[] = [];
  for (const [hex, byName] of primaryNames) {
    const validNames = [...byName.values()].filter((item) => !isFunctionalName(item.name));
    const allNames = [...byName.values()];
    const conflicting = validNames.length > 1;
    const winner = validNames[0] ?? allNames[0];

    desired.push({
      hex,
      name: conflicting ? null : winner.name,
      isPrimary: true,
      conflict: conflicting,
      sourceKind: "palette",
      sourcePath: winner.sourcePath,
      isEvidence: false,
    });

    if (conflicting) {
      // Retain every disagreeing source path as supplementary evidence so an
      // administrator can review the conflict without creating extra votes.
      for (const item of allNames) {
        const evidence: DesiredObservation = {
          hex,
          name: item.name,
          isPrimary: false,
          conflict: false,
          sourceKind: item.sourceKind,
          sourcePath: item.sourcePath,
          isEvidence: true,
        };
        desired.push(evidence);
        supplementary.delete(observationKey(evidence));
      }
    }
  }

  desired.push(...supplementary.values());
  return desired;
}

/** Indexes existing rows by stable observation key, preferring the oldest active row. */
export function indexExistingObservations(
  existing: ExistingObservation[],
): Map<string, ExistingObservation> {
  const byKey = new Map<string, ExistingObservation>();
  for (const row of existing) {
    const key = observationKey({
      hex: row.hex,
      isPrimary: row.is_primary,
      sourceKind: row.source_kind,
      sourcePath: row.source_path,
      name: row.name,
      isEvidence: !row.is_primary && row.source_kind === "palette" && row.name !== null,
    });
    const current = byKey.get(key);
    if (!current) {
      byKey.set(key, row);
      continue;
    }
    if (current.active && !row.active) continue;
    if (!current.active && row.active) {
      byKey.set(key, row);
      continue;
    }
    const currentFirst = current.first_observed_at ?? "";
    const rowFirst = row.first_observed_at ?? "";
    if (rowFirst < currentFirst) byKey.set(key, row);
  }
  return byKey;
}

/** Runs async work with a small concurrency cap to avoid both serial RTTs and connection bursts. */
async function mapLimited<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await worker(items[index]);
    }
  });
  await Promise.all(runners);
  return results;
}

export async function syncProjectObservations(
  projectId: string,
  document: ThemeDocument,
): Promise<void> {
  const desired = buildDesiredObservations(extractColorObservations(document));

  // Canonical creation stays serial: each call allocates a unique slug from the
  // current canonical set, so parallel creation could collide on `slug`.
  for (const hex of new Set(desired.map((item) => item.hex))) {
    await ensureCanonical(hex);
  }

  const service = createServiceClient();
  const { data: existingRows, error: fetchError } = await service
    .from("color_observations")
    .select(
      "id, hex, name, is_primary, conflict, source_kind, source_path, active, source_type, first_observed_at",
    )
    .eq("project_id", projectId);
  if (fetchError) throw new Error(fetchError.message);

  // Include inactive rows so a Trash/restore cycle reactivates the original row
  // (with its ID and first-seen timestamp) instead of inserting a new identity.
  const existing = (existingRows ?? []) as ExistingObservation[];
  const existingByKey = indexExistingObservations(existing);

  const now = new Date().toISOString();
  const desiredKeys = new Set<string>();
  const writes: Array<{ id?: string; payload: Record<string, unknown> }> = [];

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
      conflict: observation.conflict,
      source_kind: observation.sourceKind,
      source_path: observation.sourcePath,
      active: true,
      source_type: sourceType,
      observed_at: now,
      last_updated_at: now,
    };
    writes.push(current ? { id: current.id, payload } : { payload: { ...payload, first_observed_at: now } });
  }

  // All desired rows are unique by observation key, so bounded-parallel writes
  // preserve the same identity and unique-index behavior as the serial loop.
  await mapLimited(writes, 6, async ({ id, payload }) => {
    const query = id
      ? service.from("color_observations").update(payload).eq("id", id)
      : service.from("color_observations").insert(payload);
    const { error } = await query;
    if (error) {
      throw new Error(
        `Failed to ${id ? "update" : "insert"} observation ${String(payload.hex)} ` +
          `(primary=${String(payload.is_primary)}, path=${String(payload.source_path)}): ${error.message}`,
      );
    }
  });

  const staleIds = existing
    .filter((row) => {
      if (!row.active) return false;
      const key = observationKey({
        hex: row.hex,
        isPrimary: row.is_primary,
        sourceKind: row.source_kind,
        sourcePath: row.source_path,
        name: row.name,
        isEvidence: !row.is_primary && row.source_kind === "palette" && row.name !== null,
      });
      return !desiredKeys.has(key);
    })
    .map((row) => row.id);

  await mapLimited(staleIds, 6, async (id) => {
    const { error } = await service
      .from("color_observations")
      .update({ active: false, last_updated_at: now })
      .eq("id", id);
    if (error) throw new Error(error.message);
  });
}

/** Soft-delete path: observations are deactivated, never hard deleted. */
export async function deactivateProjectObservations(projectId: string): Promise<void> {
  const service = createServiceClient();
  const { error } = await service
    .from("color_observations")
    .update({ active: false, last_updated_at: new Date().toISOString() })
    .eq("project_id", projectId)
    .eq("active", true);
  if (error) throw new Error(error.message);
}

/** Backward-compatible alias for older soft-delete call sites. */
export async function removeProjectObservations(projectId: string): Promise<void> {
  await deactivateProjectObservations(projectId);
}
