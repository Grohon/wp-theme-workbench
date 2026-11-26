"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { createServiceClient } from "@/lib/supabase/service";

async function requireAdmin() {
  const user = await requireUser();
  if (!user.isAdmin) throw new Error("Administrator access required.");
  return user;
}

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export async function setAdminStatus(formData: FormData): Promise<void> {
  await requireAdmin();
  const userId = field(formData, "userId");
  const isAdmin = field(formData, "isAdmin") === "true";
  if (!userId) throw new Error("User is required.");

  const service = createServiceClient();
  const { error } = await service
    .from("profiles")
    .update({ is_admin: isAdmin })
    .eq("id", userId);
  if (error) throw new Error(error.message);
  revalidatePath("/admin");
}

export async function setCanonicalReviewStatus(formData: FormData): Promise<void> {
  await requireAdmin();
  const hex = field(formData, "hex");
  const status = field(formData, "status");
  if (!hex || !["approved", "provisional", "needs_review"].includes(status)) {
    throw new Error("Invalid review update.");
  }

  const service = createServiceClient();
  const { error } = await service
    .from("canonical_colors")
    .update({ review_status: status })
    .eq("hex", hex);
  if (error) throw new Error(error.message);
  revalidatePath("/admin");
}
