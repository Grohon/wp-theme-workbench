"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { REMEMBER_COOKIE, REMEMBER_MAX_AGE } from "@/lib/session";

export type AuthState = {
  error?: string;
  message?: string;
  success?: boolean;
};

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

async function getOrigin(): Promise<string> {
  const headerList = await headers();
  return (
    headerList.get("origin") ??
    `${headerList.get("x-forwarded-proto") ?? "http"}://${headerList.get("host") ?? "localhost:3000"}`
  );
}

async function setRememberPreference(remember: boolean) {
  const cookieStore = await cookies();
  if (!remember) {
    cookieStore.delete(REMEMBER_COOKIE);
    return;
  }
  cookieStore.set(REMEMBER_COOKIE, "1", {
    maxAge: REMEMBER_MAX_AGE,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  });
}

export async function signIn(_state: AuthState, formData: FormData): Promise<AuthState> {
  const email = field(formData, "email");
  const password = field(formData, "password");
  const remember = field(formData, "remember") === "true";
  if (!email || !password) return { error: "Email and password are required." };

  const supabase = await createClient({ persistent: remember });
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: error.message };
  await setRememberPreference(remember);

  // Navigation happens with a full page load in the client so the fresh cookie
  // is used on the next request instead of a cached client-router payload.
  return { success: true };
}

export async function signUp(_state: AuthState, formData: FormData): Promise<AuthState> {
  const email = field(formData, "email");
  const password = field(formData, "password");
  const firstName = field(formData, "firstName");
  const lastName = field(formData, "lastName");

  if (!email || !password) return { error: "Email and password are required." };
  if (password.length < 8) return { error: "Password must be at least 8 characters." };

  const supabase = await createClient({ persistent: true });
  const origin = await getOrigin();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${origin}/auth/confirm`,
      data: { first_name: firstName, last_name: lastName },
    },
  });

  if (error) return { error: error.message };
  if (data.session) {
    await setRememberPreference(true);
    return { success: true };
  }
  return { message: "Check your email to confirm your account." };
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  const cookieStore = await cookies();
  cookieStore.delete(REMEMBER_COOKIE);
  revalidatePath("/", "layout");
  redirect("/login");
}

export async function requestPasswordReset(
  _state: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const email = field(formData, "email");
  if (!email) return { error: "Email is required." };

  const supabase = await createClient();
  const origin = await getOrigin();
  // Recovery links must pass through the OTP route so the recovery token is
  // exchanged for a session cookie before the password form is shown.
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/auth/confirm?next=${encodeURIComponent("/reset-password")}`,
  });
  if (error) return { error: error.message };
  return { message: "If that email exists, a reset link is on its way." };
}

export async function updatePassword(
  _state: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const password = field(formData, "password");
  if (password.length < 8) return { error: "Password must be at least 8 characters." };

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: error.message };
  return { message: "Password updated." };
}
