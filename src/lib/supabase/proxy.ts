import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabasePublicEnv } from "@/lib/env";
import { REMEMBER_COOKIE, REMEMBER_MAX_AGE } from "@/lib/session";

const STALE_SESSION_CODES = new Set([
  "refresh_token_not_found",
  "invalid_refresh_token",
  "session_not_found",
  "bad_jwt",
]);

type AuthFailure = { code?: string; message?: string };

function isStaleSession(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = (error as AuthFailure).code;
  if (code && STALE_SESSION_CODES.has(code)) return true;
  const message = (error as AuthFailure).message ?? "";
  return /refresh token/i.test(message) && /not found|invalid/i.test(message);
}

function isAuthCookie(name: string): boolean {
  return name === REMEMBER_COOKIE || (name.startsWith("sb-") && name.includes("-auth-token"));
}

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

  try {
    const { error } = await supabase.auth.getUser();
    if (!isStaleSession(error)) return response;
  } catch (error) {
    if (!isStaleSession(error)) return response;
  }

  // The refresh token no longer exists. Drop the stale session cookies so the
  // next request starts clean instead of retrying the same invalid token.
  const cleared = NextResponse.next({ request });
  for (const cookie of request.cookies.getAll()) {
    if (!isAuthCookie(cookie.name)) continue;
    request.cookies.delete(cookie.name);
    cleared.cookies.set(cookie.name, "", { maxAge: 0, path: "/" });
  }
  return cleared;
}
