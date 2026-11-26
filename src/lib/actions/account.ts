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

/** Irreversible: removes the auth user and cascading application data. */
export async function deleteAccount(formData: FormData): Promise<void> {
  const confirmation = field(formData, "confirmation");
  if (confirmation !== "DELETE") {
    throw new Error("Type DELETE to confirm account deletion.");
  }

  const user = await requireUser();
  const service = createServiceClient();
  const { error } = await service.auth.admin.deleteUser(user.id);
  if (error) throw new Error(error.message);

  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/");
}
