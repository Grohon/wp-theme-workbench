"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export async function updateProfile(formData: FormData): Promise<void> {
  const user = await requireUser();
  const firstName = field(formData, "firstName");
  const lastName = field(formData, "lastName");
  const displayName = field(formData, "displayName");
  const avatarPreference = field(formData, "avatarPreference");

  if (!["gravatar", "upload", "initials"].includes(avatarPreference)) {
    throw new Error("Invalid avatar preference.");
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({
      first_name: firstName,
      last_name: lastName,
      display_name: displayName || null,
      avatar_preference: avatarPreference,
    })
    .eq("id", user.id);
  if (error) throw new Error(error.message);
  revalidatePath("/account");
  revalidatePath("/", "layout");
}

export async function signOutOtherSessions(): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut({ scope: "others" });
  if (error) throw new Error(error.message);
  revalidatePath("/account");
}

/**
 * Phase 1 of the deletion saga: freeze a resource inventory and mark the
 * profile deletion_pending. No Auth identity is removed at this stage.
 */
export async function prepareAccountDeletion(formData: FormData): Promise<void> {
  const confirmation = field(formData, "confirmation");
  if (confirmation !== "DELETE") {
    throw new Error("Type DELETE to begin account deletion.");
  }

  await requireUser();
  const supabase = await createClient();
  const { error } = await supabase.rpc("begin_account_deletion");
  if (error) throw new Error(error.message);
  revalidatePath("/account");
}

/** Abort the saga before Auth deletion; restores the active profile state. */
export async function cancelAccountDeletion(_formData: FormData): Promise<void> {
  void _formData;
  await requireUser();
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_account_deletion");
  if (error) throw new Error(error.message);
  revalidatePath("/account");
}

/**
 * Phase 2: only after a committed preflight does this call the Auth Admin API.
 * A failed Auth deletion is recorded for compensation; a successful deletion is
 * finalized idempotently because Auth deletion itself cannot be rolled back.
 */
export async function confirmAccountDeletion(formData: FormData): Promise<void> {
  const confirmation = field(formData, "confirmation");
  if (confirmation !== "DELETE") {
    throw new Error("Type DELETE to confirm account deletion.");
  }

  const user = await requireUser();
  const supabase = await createClient();
  const { data: state } = await supabase
    .from("account_deletion_state")
    .select("state")
    .eq("user_id", user.id)
    .maybeSingle();
  if (state?.state !== "deletion_pending") {
    throw new Error("Complete the deletion review before confirming.");
  }

  const service = createServiceClient();
  const { error: deleteError } = await service.auth.admin.deleteUser(user.id);
  if (deleteError) {
    await service.rpc("fail_account_deletion", {
      p_user_id: user.id,
      p_reason: deleteError.message,
    });
    throw new Error(deleteError.message);
  }

  await service.rpc("mark_auth_deleted", { p_user_id: user.id });
  await service.rpc("complete_account_deletion", { p_user_id: user.id });

  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/");
}

/** Backwards-compatible alias: safe first-phase entry point, never deletes Auth. */
export const deleteAccount = prepareAccountDeletion;
