// Creates or resets a demo login and seeds a small amount of sample data.
// The generated password is printed once and is not stored anywhere.

import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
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

const email = "demo@wpworkbench.test";
const password = `Dw${randomBytes(12).toString("base64url")}`;
const supabase = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const { data: users, error: listError } = await supabase.auth.admin.listUsers({ perPage: 1000 });
if (listError) throw new Error(listError.message);

const existing = users.users.find((user) => user.email === email);
let userId;

if (existing) {
  const { data: updated, error } = await supabase.auth.admin.updateUserById(existing.id, {
    password,
    email_confirm: true,
    user_metadata: { first_name: "Demo", last_name: "User" },
  });
  if (error) throw new Error(error.message);
  userId = updated.user.id;
} else {
  const { data: created, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { first_name: "Demo", last_name: "User" },
  });
  if (error) throw new Error(error.message);
  userId = created.user.id;
}

await supabase
  .from("profiles")
  .upsert({
    id: userId,
    email,
    first_name: "Demo",
    last_name: "User",
    display_name: "Demo User",
    avatar_preference: "initials",
  })
  .eq("id", userId);

let { data: folder } = await supabase
  .from("folders")
  .select("id")
  .eq("owner_id", userId)
  .eq("name", "Demo Folder")
  .maybeSingle();
if (!folder) {
  const { data: createdFolder, error } = await supabase
    .from("folders")
    .insert({ owner_id: userId, name: "Demo Folder" })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  folder = createdFolder;
}

const { error: memberError } = await supabase.from("folder_members").upsert(
  { folder_id: folder.id, user_id: userId, role: "owner", status: "accepted" },
  { onConflict: "folder_id,user_id" },
);
if (memberError) throw new Error(memberError.message);

const fixtures = [
  { name: "Demo Theme", folderId: null, file: "tests/fixtures/theme-json/basic.json" },
  { name: "Client Theme", folderId: folder.id, file: "tests/fixtures/theme-json/complex.json" },
];

for (const fixture of fixtures) {
  const { data: existingProject } = await supabase
    .from("projects")
    .select("id")
    .eq("creator_id", userId)
    .eq("name", fixture.name)
    .is("deleted_at", null)
    .maybeSingle();
  if (existingProject) continue;

  const document = JSON.parse(readFileSync(fixture.file, "utf8"));
  const { data: project, error } = await supabase
    .from("projects")
    .insert({
      name: fixture.name,
      creator_id: userId,
      folder_id: fixture.folderId,
      document,
      source_type: "scratch",
      updated_by: userId,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);

  const { data: revision } = await supabase
    .from("revisions")
    .insert({
      project_id: project.id,
      document,
      kind: "created",
      summary: "Demo project created",
      created_by: userId,
    })
    .select("id")
    .single();
  if (revision) {
    await supabase.from("projects").update({ head_revision_id: revision.id }).eq("id", project.id);
  }
}

console.log(`Demo login created/reset.`);
console.log(`Email: ${email}`);
console.log(`Password: ${password}`);
