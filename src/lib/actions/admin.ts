"use server";

import { revalidatePath } from "next/cache";
import { slugify } from "@/lib/domain/color";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

type ServiceClient = ReturnType<typeof createServiceClient>;

function assertNoError(error: { message?: string } | null, fallback: string): void {
  if (error) throw new Error(error.message || fallback);
}

type AuditRow = {
  hex?: string;
  action: string;
  previous_name?: string | null;
  new_name?: string | null;
  actor_id: string;
};

async function insertAudit(service: ServiceClient, row: AuditRow): Promise<void> {
  const { error } = await service.from("color_naming_audit_logs").insert(row);
  assertNoError(error, "Could not write the audit log.");
}

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export async function setAdminStatus(formData: FormData): Promise<void> {
  await requireAdmin();
  const userId = field(formData, "userId");
  const isAdmin = field(formData, "isAdmin") === "true";
  if (!userId) throw new Error("User is required.");

  // Service-role writes have no JWT, so guard_profile_changes rejects them.
  // The definer RPC validates the acting admin's JWT and is invoked with the
  // authenticated user's client.
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_admin_status", {
    p_user_id: userId,
    p_is_admin: isAdmin,
  });
  if (error) throw new Error(error.message);
  revalidatePath("/admin");
}

export async function setCanonicalReviewStatus(formData: FormData): Promise<void> {
  const user = await requireAdmin();
  const hex = field(formData, "hex");
  const status = field(formData, "status");
  if (!hex || !["approved", "provisional", "needs_review"].includes(status)) {
    throw new Error("Invalid review update.");
  }

  const service = createServiceClient();
  const { error } = await service
    .from("canonical_colors")
    .update({ review_status: status, approved_by: status === "approved" ? user.id : null })
    .eq("hex", hex);
  if (error) throw new Error(error.message);
  await insertAudit(service, {
    hex,
    action: "review_status",
    new_name: status,
    actor_id: user.id,
  });
  revalidatePath("/admin");
}

export async function renameCanonicalColor(formData: FormData): Promise<void> {
  const user = await requireAdmin();
  const hex = field(formData, "hex");
  const name = field(formData, "name");
  if (!hex || name.length < 1 || name.length > 80) throw new Error("Invalid canonical name.");

  const service = createServiceClient();
  const { data: current } = await service
    .from("canonical_colors")
    .select("name")
    .eq("hex", hex)
    .maybeSingle();
  if (!current) throw new Error("Canonical color not found.");

  if (current.name !== name) {
    const { error: aliasError } = await service.from("color_aliases").upsert(
      {
        hex,
        alias: current.name,
        alias_normalized: current.name.trim().toLowerCase(),
        created_by: user.id,
      },
      { onConflict: "hex,alias_normalized", ignoreDuplicates: true },
    );
    assertNoError(aliasError, "Could not preserve the previous name as an alias.");
  }

  const slug = slugify(name);
  if (!slug) throw new Error("Name must contain letters or numbers.");
  const { error } = await service
    .from("canonical_colors")
    .update({ name, slug, approved_by: user.id, updated_at: new Date().toISOString() })
    .eq("hex", hex);
  if (error) throw new Error(error.message);
  await insertAudit(service, {
    hex,
    action: "renamed",
    previous_name: current.name,
    new_name: name,
    actor_id: user.id,
  });
  revalidatePath("/admin");
  revalidatePath(`/library/${encodeURIComponent(hex)}`);
}

export async function addCanonicalAlias(formData: FormData): Promise<void> {
  const user = await requireAdmin();
  const hex = field(formData, "hex");
  const alias = field(formData, "alias");
  if (!hex || alias.length < 1 || alias.length > 80) throw new Error("Invalid alias.");

  const service = createServiceClient();
  const { error } = await service.from("color_aliases").upsert(
    {
      hex,
      alias,
      alias_normalized: alias.trim().toLowerCase(),
      created_by: user.id,
    },
    { onConflict: "hex,alias_normalized", ignoreDuplicates: true },
  );
  if (error) throw new Error(error.message);
  await insertAudit(service, {
    hex,
    action: "alias_added",
    new_name: alias,
    actor_id: user.id,
  });
  revalidatePath("/admin");
}

export async function removeCanonicalAlias(formData: FormData): Promise<void> {
  const user = await requireAdmin();
  const hex = field(formData, "hex");
  const aliasId = field(formData, "aliasId");
  if (!hex || !aliasId) throw new Error("Invalid alias.");

  const service = createServiceClient();
  const { error } = await service
    .from("color_aliases")
    .delete()
    .eq("id", aliasId)
    .eq("hex", hex);
  if (error) throw new Error(error.message);
  await insertAudit(service, {
    hex,
    action: "alias_removed",
    actor_id: user.id,
  });
  revalidatePath("/admin");
}

export async function reviewNamingSuggestion(formData: FormData): Promise<void> {
  const user = await requireAdmin();
  const suggestionId = field(formData, "suggestionId");
  const status = field(formData, "status");
  if (!suggestionId || !["approved", "rejected", "deferred"].includes(status)) {
    throw new Error("Invalid suggestion review.");
  }

  const service = createServiceClient();
  const { data: suggestion } = await service
    .from("color_naming_suggestions")
    .select("id, hex, suggested_name")
    .eq("id", suggestionId)
    .maybeSingle();
  if (!suggestion) throw new Error("Suggestion not found.");

  if (status === "approved") {
    const { data: current } = await service
      .from("canonical_colors")
      .select("name")
      .eq("hex", suggestion.hex)
      .maybeSingle();
    if (current && current.name !== suggestion.suggested_name) {
      const { error: aliasError } = await service.from("color_aliases").upsert(
        {
          hex: suggestion.hex,
          alias: current.name,
          alias_normalized: current.name.trim().toLowerCase(),
          created_by: user.id,
        },
        { onConflict: "hex,alias_normalized", ignoreDuplicates: true },
      );
      assertNoError(aliasError, "Could not preserve the previous name as an alias.");
      const { error: renameError } = await service
        .from("canonical_colors")
        .update({
          name: suggestion.suggested_name,
          slug: slugify(suggestion.suggested_name),
          approved_by: user.id,
          review_status: "approved",
        })
        .eq("hex", suggestion.hex);
      assertNoError(renameError, "Could not apply the approved name.");
      await insertAudit(service, {
        hex: suggestion.hex,
        action: "suggestion_approved",
        previous_name: current.name,
        new_name: suggestion.suggested_name,
        actor_id: user.id,
      });
    }
  } else {
    await insertAudit(service, {
      hex: suggestion.hex,
      action: "suggestion_rejected",
      new_name: suggestion.suggested_name,
      actor_id: user.id,
    });
  }

  const { error } = await service
    .from("color_naming_suggestions")
    .update({ status, reviewed_by: user.id, updated_at: new Date().toISOString() })
    .eq("id", suggestionId);
  if (error) throw new Error(error.message);
  revalidatePath("/admin");
}

/** Accept or reject a naming recommendation, preserving the old name as an alias. */
export async function reviewNamingRecommendation(formData: FormData): Promise<void> {
  const user = await requireAdmin();
  const recommendationId = field(formData, "recommendationId");
  const status = field(formData, "status");
  if (!recommendationId || !["accepted", "rejected"].includes(status)) {
    throw new Error("Invalid recommendation review.");
  }

  const service = createServiceClient();
  const { data: recommendation } = await service
    .from("naming_recommendations")
    .select("id, hex, suggested_name, status")
    .eq("id", recommendationId)
    .maybeSingle();
  if (!recommendation) throw new Error("Recommendation not found.");
  if (recommendation.status === status) return;

  let previousName: string | null = null;
  if (status === "accepted") {
    const { data: current } = await service
      .from("canonical_colors")
      .select("name")
      .eq("hex", recommendation.hex)
      .maybeSingle();
    if (current && current.name !== recommendation.suggested_name) {
      previousName = current.name;
      const { error: aliasError } = await service.from("color_aliases").upsert(
        {
          hex: recommendation.hex,
          alias: current.name,
          alias_normalized: current.name.trim().toLowerCase(),
          created_by: user.id,
        },
        { onConflict: "hex,alias_normalized", ignoreDuplicates: true },
      );
      assertNoError(aliasError, "Could not preserve the previous name as an alias.");
      const slug = slugify(recommendation.suggested_name);
      if (!slug) throw new Error("Suggested name must contain letters or numbers.");
      const { error } = await service
        .from("canonical_colors")
        .update({
          name: recommendation.suggested_name,
          slug,
          approved_by: user.id,
          review_status: "approved",
          updated_at: new Date().toISOString(),
        })
        .eq("hex", recommendation.hex);
      if (error) throw new Error(error.message);
    }
  }

  const { error } = await service
    .from("naming_recommendations")
    .update({
      status,
      reviewed_by: user.id,
      reviewed_at: new Date().toISOString(),
      previous_name: previousName,
    })
    .eq("id", recommendationId);
  if (error) throw new Error(error.message);

  await insertAudit(service, {
    hex: recommendation.hex,
    action: status === "accepted" ? "suggestion_approved" : "suggestion_rejected",
    previous_name: previousName,
    new_name: recommendation.suggested_name,
    actor_id: user.id,
  });
  revalidatePath("/admin");
  revalidatePath(`/library/${encodeURIComponent(recommendation.hex)}`);
}

export async function updateNamingSettings(formData: FormData): Promise<void> {
  const user = await requireAdmin();
  const minProjects = Number(field(formData, "consensusMinProjects"));
  const agreement = Number(field(formData, "consensusAgreement"));
  const datasetVersion = field(formData, "referenceDatasetVersion");
  if (!Number.isInteger(minProjects) || minProjects < 1 || minProjects > 100) {
    throw new Error("Minimum projects must be between 1 and 100.");
  }
  if (!Number.isFinite(agreement) || agreement < 0 || agreement > 1) {
    throw new Error("Agreement must be between 0 and 1.");
  }

  const service = createServiceClient();
  const { error } = await service
    .from("color_naming_settings")
    .update({
      consensus_min_projects: minProjects,
      consensus_agreement: agreement,
      auto_approve_high: field(formData, "autoApproveHigh") === "true",
      reference_dataset_version: datasetVersion || "color-name-list@14.86.0",
      updated_at: new Date().toISOString(),
    })
    .eq("id", true);
  if (error) throw new Error(error.message);
  await insertAudit(service, {
    action: "settings_updated",
    new_name: `${minProjects} projects / ${agreement}`,
    actor_id: user.id,
  });
  revalidatePath("/admin");
}

export async function updateRetentionSettings(formData: FormData): Promise<void> {
  const user = await requireAdmin();
  const trashDays = Number(field(formData, "trashDays"));
  const maxRevisions = Number(field(formData, "maxRevisions"));
  const revisionDays = Number(field(formData, "revisionDays"));
  const protectRecent = Number(field(formData, "protectRecent"));
  if (!Number.isInteger(trashDays) || trashDays < 1 || trashDays > 365) {
    throw new Error("Trash days must be between 1 and 365.");
  }
  if (!Number.isInteger(maxRevisions) || maxRevisions < 10 || maxRevisions > 1000) {
    throw new Error("Maximum revisions must be between 10 and 1000.");
  }
  if (!Number.isInteger(revisionDays) || revisionDays < 1 || revisionDays > 3650) {
    throw new Error("Revision days must be between 1 and 3650.");
  }
  if (!Number.isInteger(protectRecent) || protectRecent < 0 || protectRecent > 100) {
    throw new Error("Protected revisions must be between 0 and 100.");
  }

  const service = createServiceClient();
  const { error } = await service
    .from("retention_settings")
    .update({
      trash_days: trashDays,
      max_revisions: maxRevisions,
      revision_days: revisionDays,
      protect_initial: field(formData, "protectInitial") === "true",
      protect_recent: protectRecent,
      updated_at: new Date().toISOString(),
    })
    .eq("id", true);
  if (error) throw new Error(error.message);
  await insertAudit(service, {
    action: "settings_updated",
    new_name: `retention ${trashDays}d / ${maxRevisions} revs / ${revisionDays}d`,
    actor_id: user.id,
  });
  revalidatePath("/admin");
  revalidatePath("/trash");
}
