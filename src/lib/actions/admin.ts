"use server";

import { revalidatePath } from "next/cache";
import { slugify } from "@/lib/domain/color";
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
  const user = await requireAdmin();
  const hex = field(formData, "hex");
  const status = field(formData, "status");
  if (!hex || !["approved", "provisional", "needs_review"].includes(status)) {
    throw new Error("Invalid review update.");
  }

  const service = createServiceClient();
  const { error } = await service
    .from("canonical_colors")
    .update({ review_status: status, approved_by: status === "approved" ? user.id : null })
    .eq("hex", hex);
  if (error) throw new Error(error.message);
  revalidatePath("/admin");
}

export async function renameCanonicalColor(formData: FormData): Promise<void> {
  const user = await requireAdmin();
  const hex = field(formData, "hex");
  const name = field(formData, "name");
  if (!hex || name.length < 1 || name.length > 80) throw new Error("Invalid canonical name.");

  const service = createServiceClient();
  const { data: current } = await service
    .from("canonical_colors")
    .select("name")
    .eq("hex", hex)
    .maybeSingle();
  if (!current) throw new Error("Canonical color not found.");

  if (current.name !== name) {
    await service.from("color_aliases").upsert(
      {
        hex,
        alias: current.name,
        alias_normalized: current.name.trim().toLowerCase(),
        created_by: user.id,
      },
      { onConflict: "hex,alias_normalized", ignoreDuplicates: true },
    );
  }

  const slug = slugify(name);
  if (!slug) throw new Error("Name must contain letters or numbers.");
  const { error } = await service
    .from("canonical_colors")
    .update({ name, slug, approved_by: user.id, updated_at: new Date().toISOString() })
    .eq("hex", hex);
  if (error) throw new Error(error.message);
  revalidatePath("/admin");
  revalidatePath(`/library/${encodeURIComponent(hex)}`);
}

export async function addCanonicalAlias(formData: FormData): Promise<void> {
  const user = await requireAdmin();
  const hex = field(formData, "hex");
  const alias = field(formData, "alias");
  if (!hex || alias.length < 1 || alias.length > 80) throw new Error("Invalid alias.");

  const service = createServiceClient();
  const { error } = await service.from("color_aliases").upsert(
    {
      hex,
      alias,
      alias_normalized: alias.trim().toLowerCase(),
      created_by: user.id,
    },
    { onConflict: "hex,alias_normalized", ignoreDuplicates: true },
  );
  if (error) throw new Error(error.message);
  revalidatePath("/admin");
}

export async function removeCanonicalAlias(formData: FormData): Promise<void> {
  await requireAdmin();
  const hex = field(formData, "hex");
  const aliasId = field(formData, "aliasId");
  if (!hex || !aliasId) throw new Error("Invalid alias.");

  const service = createServiceClient();
  const { error } = await service
    .from("color_aliases")
    .delete()
    .eq("id", aliasId)
    .eq("hex", hex);
  if (error) throw new Error(error.message);
  revalidatePath("/admin");
}
