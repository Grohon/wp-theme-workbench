"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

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
