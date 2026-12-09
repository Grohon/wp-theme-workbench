// Backfills canonical colors and observations for the seeded demo projects.
// The app normally does this through src/lib/server/learning.ts on save/import.

import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { assertAllowedProject } from "./guard-writes.mjs";

config({ path: ".env.local" });

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local");
}
const projectRef = assertAllowedProject(url, { destructive: true });
console.log(`Target project: ${projectRef} (disposable demo project)`);

const supabase = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function normalizeHex(value) {
  if (typeof value !== "string") return null;
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim());
  if (!match) return null;
  const digits = match[1];
  const full = digits.length === 3 ? digits.split("").map((c) => c + c).join("") : digits;
  return `#${full.toUpperCase()}`;
}

const { data: profile } = await supabase
  .from("profiles")
  .select("id")
  .eq("email", "demo@wpworkbench.test")
  .maybeSingle();
if (!profile) throw new Error("Demo profile not found. Run create-demo-login.mjs first.");

const { data: projects } = await supabase
  .from("projects")
  .select("id, name, document")
  .eq("creator_id", profile.id)
  .is("deleted_at", null);

let canonicalCount = 0;
let observationCount = 0;

for (const project of projects ?? []) {
  const palette = project.document?.settings?.color?.palette;
  if (!Array.isArray(palette)) continue;

  const primaryByHex = new Map();
  for (const entry of palette) {
    const hex = normalizeHex(entry?.color);
    if (!hex || primaryByHex.has(hex)) continue;
    primaryByHex.set(hex, {
      name: typeof entry.name === "string" ? entry.name : hex,
      slug: typeof entry.slug === "string" ? entry.slug : null,
    });
  }

  await supabase.from("color_observations").delete().eq("project_id", project.id);

  for (const [hex, value] of primaryByHex) {
    const { data: existing } = await supabase
      .from("canonical_colors")
      .select("hex")
      .eq("hex", hex)
      .maybeSingle();
    if (!existing) {
      let slug = (value.slug ?? value.name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const { data: clash } = await supabase
        .from("canonical_colors")
        .select("hex")
        .eq("slug", slug)
        .maybeSingle();
      if (clash && clash.hex !== hex) slug = `${slug}-${hex.slice(1).toLowerCase()}`;
      await supabase.from("canonical_colors").insert({
        hex,
        name: value.name,
        slug,
        naming_type: "descriptive",
        aliases: [],
        source: "learned",
        algorithm_version: "1.0.0",
        review_status: "approved",
      });
      canonicalCount += 1;
    }

    await supabase.from("color_observations").insert({
      project_id: project.id,
      hex,
      name: value.name,
      is_primary: true,
      source_kind: "palette",
      source_path: "settings.color.palette",
      active: true,
    });
    observationCount += 1;
  }
}

console.log(`Seeded ${canonicalCount} canonical colors and ${observationCount} observations.`);
