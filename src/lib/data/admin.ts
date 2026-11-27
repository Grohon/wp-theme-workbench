import "server-only";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function getAdminData() {
  await connection();
  const user = await requireUser();
  if (!user.isAdmin) redirect("/dashboard");
  const supabase = await createClient();

  const [users, colors, recommendations, activities] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, email, display_name, first_name, last_name, is_admin, created_at")
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("canonical_colors")
      .select("hex, name, slug, naming_type, review_status, algorithm_version")
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("naming_recommendations")
      .select("id, hex, suggested_name, status, created_at")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("activities")
      .select("id, summary, event_type, created_at")
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  return {
    users: users.data ?? [],
    colors: colors.data ?? [],
    recommendations: recommendations.data ?? [],
    activities: activities.data ?? [],
  };
}
