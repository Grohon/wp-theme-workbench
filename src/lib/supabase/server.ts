import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { getSupabasePublicEnv } from "@/lib/env";
import { REMEMBER_MAX_AGE } from "@/lib/session";

export async function createClient(options?: { persistent?: boolean }) {
  const cookieStore = await cookies();
  const { url, anonKey } = getSupabasePublicEnv();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options: cookieOptions } of cookiesToSet) {
            const nextOptions = options?.persistent
              ? { ...cookieOptions, maxAge: REMEMBER_MAX_AGE, expires: undefined }
              : { ...cookieOptions, maxAge: undefined, expires: undefined };
            cookieStore.set(name, value, nextOptions);
          }
        } catch {
          // Server Components cannot write cookies. Proxy refreshes them.
        }
      },
    },
  });
}
