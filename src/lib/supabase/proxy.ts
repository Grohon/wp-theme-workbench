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

/**
 * Top-level URL segments rendered under the authenticated `(app)` layout.
 *
 * These routes are gated here rather than in the `(app)` layout. A layout-level
 * `redirect()` aborts the render *above* the page segment, which makes Next's
 * Cache Components instant validation fail with "the target segment was
 * prevented from rendering" on every prefetch. Redirecting in middleware keeps
 * the render from starting at all, and sends signed-out prefetches straight to
 * the login page.
 *
 * Keep in sync with `src/app/(app)/`.
 */
const PROTECTED_SEGMENTS = new Set([
  "account",
  "admin",
  "analyze",
  "compare",
  "contrast",
  "dashboard",
  "folders",
  "import",
  "library",
  "notifications",
  "projects",
  "settings",
  "shared",
  "similar",
  "trash",
  "typography",
  "validation",
]);

function isProtectedPath(pathname: string): boolean {
  const segment = pathname.split("/")[1] ?? "";
  return PROTECTED_SEGMENTS.has(segment);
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

  let signedIn = false;
  let stale = false;
  try {
    const { data, error } = await supabase.auth.getUser();
    signedIn = Boolean(data?.user);
    stale = !signedIn && isStaleSession(error);
  } catch (error) {
    stale = isStaleSession(error);
  }

  if (stale) {
    // The refresh token no longer exists. Drop the stale session cookies so the
    // next request starts clean instead of retrying the same invalid token.
    const cleared = NextResponse.next({ request });
    for (const cookie of request.cookies.getAll()) {
      if (!isAuthCookie(cookie.name)) continue;
      request.cookies.delete(cookie.name);
      cleared.cookies.set(cookie.name, "", { maxAge: 0, path: "/" });
    }
    return gate(cleared, request, false);
  }

  return gate(response, request, signedIn);
}

/**
 * Sends signed-out requests for authenticated areas to the login page. This
 * runs before the route renders, so Cache Components instant validation never
 * sees a render aborted by an auth redirect.
 */
function gate(response: NextResponse, request: NextRequest, signedIn: boolean): NextResponse {
  if (signedIn) return response;

  const { pathname, search } = request.nextUrl;
  if (!isProtectedPath(pathname)) return response;

  const loginUrl = request.nextUrl.clone();
  loginUrl.pathname = "/login";
  loginUrl.search = "";
  loginUrl.searchParams.set("next", `${pathname}${search}`);

  // Preserve any refreshed session cookies on this same response.
  const redirectResponse = NextResponse.redirect(loginUrl);
  for (const cookie of response.cookies.getAll()) {
    redirectResponse.cookies.set(cookie);
  }
  return redirectResponse;
}
