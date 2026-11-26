import "server-only";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { getServiceRoleKey, getSupabasePublicEnv } from "@/lib/env";

/** Bypasses RLS. Only call from authorized route handlers or trusted jobs. */
export function createServiceClient() {
  const { url } = getSupabasePublicEnv();
  return createSupabaseClient(url, getServiceRoleKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
