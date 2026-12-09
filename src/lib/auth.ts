import "server-only";
import { cache } from "react";
import { cacheLife } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { AppUser } from "@/lib/user";

export { userDisplayName } from "@/lib/user";

/**
 * Private cache keeps the session read in the browser only. A five-minute
 * stale window lets the authenticated App Shell be prefetched per session.
 */
async function getCachedCurrentUser(): Promise<AppUser | null> {
  "use cache: private";
  cacheLife({ stale: 300 });

  const supabase = await createClient();
  let user: Awaited<ReturnType<typeof supabase.auth.getUser>>["data"]["user"] = null;
  try {
    const result = await supabase.auth.getUser();
    user = result.data.user;
    if (result.error) return null;
  } catch {
    return null;
  }
  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("email, first_name, last_name, display_name, is_admin, last_login_at")
    .eq("id", user.id)
    .maybeSingle();

  return {
    id: user.id,
    email: profile?.email ?? user.email ?? "",
    firstName: profile?.first_name ?? "",
    lastName: profile?.last_name ?? "",
    displayName: profile?.display_name ?? null,
    isAdmin: profile?.is_admin ?? false,
    lastLoginAt: profile?.last_login_at ?? user.last_sign_in_at ?? null,
  };
}

export const getCurrentUser = cache(getCachedCurrentUser);

export async function requireUser(): Promise<AppUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/**
 * Admin checks must not rely on the five-minute private cache: a demotion has
 * to take effect on the next action, including irreversible purge operations.
 */
export async function requireAdmin(): Promise<AppUser> {
  const user = await requireUser();
  const supabase = await createClient();
  const {
    data: { user: authUser },
  } = await supabase.auth.getUser();
  if (!authUser) redirect("/login");
  const { data: profile } = await supabase
    .from("profiles")
    .select("is_admin")
    .eq("id", authUser.id)
    .maybeSingle();
  if (!profile?.is_admin) throw new Error("Administrator access required.");
  return { ...user, isAdmin: true };
}
