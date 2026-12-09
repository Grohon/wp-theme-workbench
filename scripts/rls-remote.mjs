// Direct-database RLS verification for the linked hosted Supabase project.
// All fixtures are created inside one transaction and rolled back.
// Run with: npm run test:rls:remote

import { config } from "dotenv";
import pg from "pg";
import { assertAllowedProject } from "./guard-writes.mjs";

config({ path: ".env.local" });

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const password = process.env.SUPABASE_DB_PASSWORD;
const accessToken = process.env.SUPABASE_ACCESS_TOKEN;

if (!url || !password || !accessToken) {
  throw new Error(
    "Set NEXT_PUBLIC_SUPABASE_URL, SUPABASE_DB_PASSWORD, and SUPABASE_ACCESS_TOKEN in .env.local",
  );
}

const projectRef = assertAllowedProject(url);
const projectResponse = await fetch(
  `https://api.supabase.com/v1/projects/${projectRef}`,
  { headers: { Authorization: `Bearer ${accessToken}` } },
);
if (!projectResponse.ok) {
  throw new Error(`Could not read project metadata: HTTP ${projectResponse.status}`);
}
const project = await projectResponse.json();
const region = project.region;
if (!region) throw new Error("Project metadata did not include a region");

// Session-mode pooler keeps one backend for the whole transaction, which is
// required for SET LOCAL ROLE and JWT claim switching.
const user = encodeURIComponent(`postgres.${projectRef}`);
const host = `aws-0-${region}.pooler.supabase.com`;
const connectionString = `postgresql://${user}:${encodeURIComponent(password)}@${host}:5432/postgres?sslmode=verify-full`;

const client = new pg.Client({
  connectionString,
  connectionTimeoutMillis: 20_000,
});

const passed = [];

function step(label) {
  console.error(`STEP  ${label}`);
}

function check(label, condition) {
  if (!condition) throw new Error(`FAIL: ${label}`);
  passed.push(label);
  console.log(`PASS  ${label}`);
}

async function expectSuccess(label, fn) {
  try {
    await fn();
    check(label, true);
  } catch (error) {
    throw new Error(`${label}: ${error.message}`);
  }
}

let savepointCounter = 0;

async function expectFailure(label, fn) {
  const savepoint = `rls_expect_fail_${savepointCounter++}`;
  await client.query(`SAVEPOINT ${savepoint}`);
  let failed = false;
  try {
    await fn();
  } catch {
    failed = true;
    await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
  }
  await client.query(`RELEASE SAVEPOINT ${savepoint}`);
  if (!failed) throw new Error(`${label}: unexpectedly succeeded`);
  check(label, true);
}

async function count(sql, params) {
  const result = await client.query(sql, params);
  return Number(result.rows[0].n);
}

async function asUser(userId, fn) {
  await client.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
  await client.query("select set_config('request.jwt.claim.role', 'authenticated', true)");
  await client.query("SET LOCAL ROLE authenticated");
  try {
    return await fn();
  } catch (error) {
    console.error(`STEP  asUser error: ${error.message}`);
    throw error;
  } finally {
    await client.query("RESET ROLE");
    await client.query("select set_config('request.jwt.claim.sub', '', true)");
  }
}

const OWNER = "11111111-1111-4111-8111-111111111111";
const EDITOR = "22222222-2222-4222-8222-222222222222";
const VIEWER = "33333333-3333-4333-8333-333333333333";
const OUTSIDER = "44444444-4444-4444-8444-444444444444";
const ADMIN = "55555555-5555-4555-8555-555555555555";
const EXTRA = "66666666-6666-4666-8666-666666666666";

await client.connect();

try {
  await client.query("BEGIN");
  step("begin");

  await client.query(
    `insert into auth.users (id, email, raw_user_meta_data) values
       ($1, 'rls-owner@example.test', $7::jsonb),
       ($2, 'rls-editor@example.test', $8::jsonb),
       ($3, 'rls-viewer@example.test', $9::jsonb),
       ($4, 'rls-outsider@example.test', $10::jsonb),
       ($5, 'rls-admin@example.test', $11::jsonb),
       ($6, 'rls-extra@example.test', $12::jsonb)`,
    [
      OWNER,
      EDITOR,
      VIEWER,
      OUTSIDER,
      ADMIN,
      EXTRA,
      JSON.stringify({ first_name: "RLS", last_name: "Owner" }),
      JSON.stringify({ first_name: "RLS", last_name: "Editor" }),
      JSON.stringify({ first_name: "RLS", last_name: "Viewer" }),
      JSON.stringify({ first_name: "RLS", last_name: "Outsider" }),
      JSON.stringify({ first_name: "RLS", last_name: "Admin" }),
      JSON.stringify({ first_name: "RLS", last_name: "Extra" }),
    ],
  );

  step("auth users inserted");
  await client.query("alter table public.profiles disable trigger trg_guard_profile_changes");
  await client.query("update public.profiles set is_admin = true where id = $1", [ADMIN]);
  await client.query("alter table public.profiles enable trigger trg_guard_profile_changes");

  step("admin flag set");
  const folderResult = await client.query(
    "insert into public.folders (owner_id, name) values ($1, 'RLS test folder') returning id",
    [OWNER],
  );
  const folderId = folderResult.rows[0].id;

  await client.query(
    `insert into public.folder_members (folder_id, user_id, role, status) values
       ($1, $2, 'owner', 'accepted'),
       ($1, $3, 'editor', 'accepted'),
       ($1, $4, 'viewer', 'accepted'),
       ($1, $5, 'viewer', 'pending')`,
    [folderId, OWNER, EDITOR, VIEWER, OUTSIDER],
  );

  const nestedResult = await client.query(
    "insert into public.folders (owner_id, parent_id, name) values ($1, $2, 'RLS nested folder') returning id",
    [OWNER, folderId],
  );
  const nestedFolderId = nestedResult.rows[0].id;

  step("folder and members inserted");
  const privateResult = await client.query(
    "insert into public.projects (creator_id, name) values ($1, 'RLS private') returning id",
    [OWNER],
  );
  const privateId = privateResult.rows[0].id;

  const folderProjectResult = await client.query(
    "insert into public.projects (creator_id, folder_id, name) values ($1, $2, 'RLS folder project') returning id",
    [OWNER, folderId],
  );
  const folderProjectId = folderProjectResult.rows[0].id;

  step("projects inserted");
  await client.query(
    `insert into public.canonical_colors (hex, name, slug, naming_type, algorithm_version)
     values ('#123456', 'RLS Test Blue', 'rls-test-blue', 'descriptive', '1.0.0')`,
  );
  await client.query(
    `insert into public.color_aliases (hex, alias, alias_normalized)
     values ('#123456', 'RLS Alias', 'rls alias')`,
  );
  await client.query(
    `insert into public.color_observations
       (project_id, hex, name, is_primary, source_kind, source_path)
     values ($1, '#123456', 'RLS Test Blue', true, 'palette', 'settings.color.palette[0]')`,
    [folderProjectId],
  );

  step("fixtures ready; owner assertions");
  await client.query("update public.folders set deleted_at = now() where id = $1", [folderId]);
  await asUser(OWNER, async () => {
    check(
      "soft-deleted folder is hidden from normal reads",
      (await count("select count(*)::int n from public.folders where id = $1", [folderId])) === 0,
    );
  });
  await client.query("update public.folders set deleted_at = null where id = $1", [folderId]);

  await asUser(OWNER, async () => {
    step("owner: switching role and setting claim done");
    check(
      "owner reads private project",
      (await count("select count(*)::int n from public.projects where id = $1", [privateId])) === 1,
    );
    step("owner: private read done");
    check(
      "owner reads folder project",
      (await count("select count(*)::int n from public.projects where id = $1", [folderProjectId])) === 1,
    );
    check(
      "ordinary user cannot read admin color evidence",
      (await count("select count(*)::int n from public.admin_color_evidence('#123456')")) === 0,
    );
    check(
      "ordinary user cannot read naming suggestions",
      (await count("select count(*)::int n from public.color_naming_suggestions")) === 0,
    );
    check(
      "ordinary user cannot read naming audit logs",
      (await count("select count(*)::int n from public.color_naming_audit_logs")) === 0,
    );
    check(
      "ordinary user cannot change naming settings",
      (await client.query("update public.color_naming_settings set consensus_min_projects = 5 where id = true")).rowCount === 0,
    );
    check(
      "ordinary user cannot change retention settings",
      (await client.query("update public.retention_settings set trash_days = 7 where id = true")).rowCount === 0,
    );
    step("owner: folder read done");
    await expectSuccess("owner can invite a folder member", () =>
      client.query(
        "insert into public.folder_members (folder_id, user_id, role, status) values ($1, $2, 'editor', 'pending')",
        [folderId, EXTRA],
      ),
    );
  });

  step("editor assertions");
  await asUser(EDITOR, async () => {
    check(
      "editor reads folder project",
      (await count("select count(*)::int n from public.projects where id = $1", [folderProjectId])) === 1,
    );
    check(
      "editor cannot read private project",
      (await count("select count(*)::int n from public.projects where id = $1", [privateId])) === 0,
    );
    const update = await client.query(
      "update public.projects set name = name where id = $1",
      [folderProjectId],
    );
    check("editor can edit folder project", update.rowCount === 1);
    await expectSuccess("editor can create project in folder", () =>
      client.query(
        "insert into public.projects (creator_id, folder_id, name) values ($1, $2, 'RLS editor project')",
        [EDITOR, folderId],
      ),
    );
    check(
      "editor inherits access to nested folder",
      (await count("select count(*)::int n from public.folders where id = $1", [nestedFolderId])) === 1,
    );
    await expectSuccess("editor can create project in nested folder", () =>
      client.query(
        "insert into public.projects (creator_id, folder_id, name) values ($1, $2, 'RLS nested project')",
        [EDITOR, nestedFolderId],
      ),
    );
    await expectFailure("editor cannot invite members", () =>
      client.query(
        "insert into public.folder_members (folder_id, user_id, role, status) values ($1, $2, 'viewer', 'pending')",
        [folderId, ADMIN],
      ),
    );
    check(
      "editor reads canonical aliases",
      (await count("select count(*)::int n from public.color_aliases where hex = '#123456'")) === 1,
    );
    check(
      "editor cannot rename canonical color",
      (await client.query("update public.canonical_colors set name = 'Editor Blue' where hex = '#123456'")).rowCount === 0,
    );
    await expectFailure("editor cannot add canonical alias", () =>
      client.query(
        "insert into public.color_aliases (hex, alias, alias_normalized) values ('#123456', 'Editor Alias', 'editor alias')",
      ),
    );
  });

  step("viewer assertions");
  await asUser(VIEWER, async () => {
    check(
      "viewer reads folder project",
      (await count("select count(*)::int n from public.projects where id = $1", [folderProjectId])) === 1,
    );
    check(
      "viewer cannot read private project",
      (await count("select count(*)::int n from public.projects where id = $1", [privateId])) === 0,
    );
    const update = await client.query(
      "update public.projects set name = name where id = $1",
      [folderProjectId],
    );
    check("viewer cannot edit folder project", update.rowCount === 0);
    await expectFailure("viewer cannot create project", () =>
      client.query(
        "insert into public.projects (creator_id, folder_id, name) values ($1, $2, 'RLS viewer project')",
        [VIEWER, folderId],
      ),
    );
  });

  step("outsider assertions");
  await asUser(OUTSIDER, async () => {
    check(
      "pending invitee cannot read folder project",
      (await count("select count(*)::int n from public.projects where id = $1", [folderProjectId])) === 0,
    );
    check(
      "outsider cannot read private project",
      (await count("select count(*)::int n from public.projects where id = $1", [privateId])) === 0,
    );
  });

  step("admin assertions");
  await asUser(ADMIN, async () => {
    check(
      "admin does not gain private project access",
      (await count("select count(*)::int n from public.projects where id = $1", [privateId])) === 0,
    );
    check(
      "admin does not gain folder project access",
      (await count("select count(*)::int n from public.projects where id = $1", [folderProjectId])) === 0,
    );
    check(
      "admin reads canonical colors",
      (await count("select count(*)::int n from public.canonical_colors where hex = '#123456'")) === 1,
    );
    check(
      "admin evidence function sees primary observation",
      (await count(
        "select count(*)::int n from public.admin_color_evidence('#123456')",
      )) === 1,
    );
    check(
      "admin reads canonical aliases",
      (await count("select count(*)::int n from public.color_aliases where hex = '#123456'")) === 1,
    );
    check(
      "admin can rename canonical color",
      (await client.query("update public.canonical_colors set name = 'Admin Blue' where hex = '#123456'")).rowCount === 1,
    );
    check(
      "admin can add canonical alias",
      (await client.query(
        "insert into public.color_aliases (hex, alias, alias_normalized) values ('#123456', 'Admin Alias', 'admin alias')",
      )).rowCount === 1,
    );
    check(
      "admin reads naming settings",
      (await count("select count(*)::int n from public.color_naming_settings where id = true")) === 1,
    );
    check(
      "admin reads reference dataset versions",
      (await count("select count(*)::int n from public.color_dataset_versions")) > 0,
    );
    check(
      "admin reads retention settings",
      (await count("select count(*)::int n from public.retention_settings where id = true")) === 1,
    );
    check(
      "admin can update retention settings",
      (await client.query("update public.retention_settings set trash_days = 31 where id = true")).rowCount === 1,
    );
  });

  await asUser(OWNER, async () => {
    check(
      "ordinary user cannot read color observations",
      (await count("select count(*)::int n from public.color_observations")) === 0,
    );
  });

  await client.query("ROLLBACK");
  console.log(`\n${passed.length} RLS checks passed. Fixtures rolled back.`);
} catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  console.error(`\nRLS verification failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  await client.end();
}
