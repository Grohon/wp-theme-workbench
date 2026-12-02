import "server-only";
import { cacheLife } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function getAdminData() {
  "use cache: private";
  cacheLife({ stale: 300 });
  const user = await requireUser();
  if (!user.isAdmin) redirect("/dashboard");
  const supabase = await createClient();

  const [users, colors, aliases, recommendations, activities, suggestions, settings, retention, audit, dataset] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, email, display_name, first_name, last_name, is_admin, created_at")
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("canonical_colors")
      .select("hex, name, slug, naming_type, review_status, algorithm_version, color_family, oklch_l, oklch_c, oklch_h, aliases")
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("color_aliases")
      .select("id, hex, alias")
      .order("alias", { ascending: true })
      .limit(500),
    supabase
      .from("naming_recommendations")
      .select("id, hex, suggested_name, status, evidence, previous_name, reviewed_at, created_at")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("activities")
      .select("id, summary, event_type, created_at")
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("color_naming_suggestions")
      .select("id, hex, suggested_name, naming_source, confidence, status, evidence, created_at")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("color_naming_settings")
      .select("consensus_min_projects, consensus_agreement, auto_approve_high, reference_dataset_version")
      .eq("id", true)
      .maybeSingle(),
    supabase
      .from("retention_settings")
      .select("trash_days, max_revisions, revision_days, protect_initial, protect_recent")
      .eq("id", true)
      .maybeSingle(),
    supabase
      .from("color_naming_audit_logs")
      .select("id, hex, action, previous_name, new_name, created_at")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("color_dataset_versions")
      .select("version, entry_count, installed_at")
      .order("installed_at", { ascending: false })
      .limit(10),
  ]);

  return {
    users: users.data ?? [],
    colors: colors.data ?? [],
    aliases: aliases.data ?? [],
    recommendations: recommendations.data ?? [],
    activities: activities.data ?? [],
    suggestions: suggestions.data ?? [],
    settings: settings.data ?? null,
    retention: retention.data ?? null,
    audit: audit.data ?? [],
    dataset: dataset.data ?? [],
  };
}
