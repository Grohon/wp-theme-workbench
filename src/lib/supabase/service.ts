import "server-only";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { getServiceRoleKey, getSupabasePublicEnv } from "@/lib/env";

/** Bypasses RLS. Only call from authorized route handlers or trusted jobs. */
export function createServiceClient() {
  const { url } = getSupabasePublicEnv();
  return createSupabaseClient(url, getServiceRoleKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
    // Service-role reads must see current rows. Next can otherwise cache a
    // PostgREST GET and replay a stale empty result inside a write path.
    global: {
      fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }),
    },
  });
}
