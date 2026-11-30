import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

function sameOriginNext(nextParam: string | null, requestUrl: string): string {
  if (!nextParam || !nextParam.startsWith("/") || nextParam.startsWith("//")) {
    return "/dashboard";
  }
  // Backslashes are treated as separators by some browsers; reject them too.
  if (nextParam.includes("\\")) return "/dashboard";
  try {
    const origin = new URL(requestUrl).origin;
    const target = new URL(nextParam, requestUrl);
    if (target.origin !== origin) return "/dashboard";
    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return "/dashboard";
  }
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const next = sameOriginNext(searchParams.get("next"), request.url);

  if (!tokenHash || !type) {
    return NextResponse.redirect(new URL("/login?error=invalid_confirmation", request.url));
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({
    type: type as EmailOtpType,
    token_hash: tokenHash,
  });

  if (error) {
    return NextResponse.redirect(new URL("/login?error=confirmation_failed", request.url));
  }

  return NextResponse.redirect(new URL(next, request.url));
}
