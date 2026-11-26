"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function markNotificationRead(formData: FormData): Promise<void> {
  const id = formData.get("id");
  if (typeof id !== "string" || !id) return;
  const user = await requireUser();
  const supabase = await createClient();
  await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", user.id);
  revalidatePath("/notifications");
  revalidatePath("/dashboard");
}

export async function markAllNotificationsRead(): Promise<void> {
  const user = await requireUser();
  const supabase = await createClient();
  await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", user.id)
    .is("read_at", null);
  revalidatePath("/notifications");
  revalidatePath("/dashboard");
}

export async function respondToFolderInvitation(formData: FormData): Promise<void> {
  const folderId = formData.get("folderId");
  const status = formData.get("status");
  if (typeof folderId !== "string" || typeof status !== "string") return;

  const { respondToInvitation } = await import("@/lib/actions/folders");
  const shim = new FormData();
  shim.set("folderId", folderId);
  shim.set("status", status);
  await respondToInvitation(shim);
}
