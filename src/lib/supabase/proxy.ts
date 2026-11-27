import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabasePublicEnv } from "@/lib/env";
import { REMEMBER_COOKIE, REMEMBER_MAX_AGE } from "@/lib/session";

/** Optimistic session refresh only. Authorization stays in RLS and route handlers. */
export async function refreshSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { url, anonKey } = getSupabasePublicEnv();

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        const persistent = Boolean(request.cookies.get(REMEMBER_COOKIE));
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          const nextOptions = persistent
            ? { ...options, maxAge: REMEMBER_MAX_AGE, expires: undefined }
            : { ...options, maxAge: undefined, expires: undefined };
          response.cookies.set(name, value, nextOptions);
        }
      },
    },
  });

  await supabase.auth.getUser();
  return response;
}
