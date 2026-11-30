# WordPress Theme Workbench — Remediation Plan

**Status:** Planning document. No finding is claimed to be fixed.  
**Baseline:** `AUDIT_REPORT.md`, commit `576672d`, dated 30 November 2026.  
**Source of truth:** `.agents/wordpress-theme-workbench-prd.md` v1.4.  
**Scope:** Validate audit findings, answer the additional audit questions, and produce a dependency-aware, staged implementation plan.  
**Restrictions observed:** No application source code, existing migration, environment variable, or hosted data was modified. No migration was created or executed. No TLS verification was weakened.

---

## 1. Executive summary

The audit identified four critical security defects and a set of high-severity correctness, authorization, and performance problems. The dominant root cause is that several handlers authorize with a user-scoped **read** and then mutate with a **service-role** client that bypasses RLS. This pattern appears in project save, delete, revision restore, import commit, and project move. It must be fixed uniformly; fixing one endpoint while leaving another would preserve the same vulnerability through a different path.

The plan below groups work into eight small phases. Security-critical changes that share a root cause are marked **must ship together**:

- Invitation role escalation and its database enforcement.
- All service-role project writes plus atomic compare-and-set.
- Folder move authorization, cross-boundary rules, and cycle prevention in the database.
- Account deletion ownership resolution plus the FK/soft-delete changes that make it reversible.
- URL-fetch authentication plus the shared URL helper hardening.

Testing must use isolated, reproducible fixtures in a disposable Supabase instance. Production or mutable hosted data must never be used. Direct PostgREST tests are required because several confirmed issues bypass the UI entirely.

Final verdict remains **NOT READY** until P0 work is implemented and independently verified.

---

## 2. Finding validation matrix

| Finding | Audit severity | Validation method | Evidence reviewed | Adjusted severity | Verification status |
|---|---|---|---|---|---|
| AUD-001 | CRITICAL | Code + RLS cross-read | `save/route.ts:26-80`, `projects/[id]/route.ts:17-34`, `revisions/route.ts:43-93`, `import/commit/route.ts:95-134`, `projects.ts:173-195`, `initial.sql:206-248,477-505` | **CRITICAL** | Confirmed at code level; runtime RLS not executed |
| AUD-002 | CRITICAL | RLS policy inspection | `initial.sql:472-475` | **CRITICAL** | Confirmed at code level |
| AUD-003 | CRITICAL | Code + FK inspection | `account.ts:47-63`, `initial.sql:39-76` | **CRITICAL** | Confirmed at code level |
| AUD-004 | CRITICAL | Route handler inspection | `analyze:12-24`, `validate:14-41`, `compare:32-56`, `typography:14-42`, `import/preview:21-31` | **CRITICAL** | Confirmed at code level |
| AUD-005 | HIGH | RLS + action inspection | `retention_and_trash.sql:20-23`, `nested_folders.sql:8-9`, `folders.ts:90-121` | **HIGH** | Confirmed at code level |
| AUD-006 | HIGH | UI/action inspection | `folders/[id]/page.tsx:177-189`, `folders.ts:90-121` | **HIGH** | Confirmed at code level |
| AUD-007 | HIGH | Migration inspection | `nested_folders.sql:22-31`, applied version `20261128000000` | **HIGH** | Confirmed at code level |
| AUD-008 | HIGH | Route + action inspection | `save/route.ts:37-83`, `revisions/route.ts:66-93`, `import/commit/route.ts:105-134` | **HIGH** | Confirmed at code level |
| AUD-009 | HIGH | Policy + role helper inspection | `retention_and_trash.sql:15-27`, `nested_folders.sql:46-67` | **HIGH** | Confirmed at code level |
| AUD-010 | HIGH | Unit-level reasoning + code | `naming.ts:104-137`, `learning.ts:129-144` | **HIGH** | Confirmed at code level |
| AUD-011 | HIGH | Code inspection | `learning.ts:129-234`, `projects.ts:115`, `projects/[id]/route.ts:36` | **HIGH** | Confirmed at code level |
| AUD-012 | HIGH | Route/UI inspection | `projects/new/page.tsx`, `folders/new/page.tsx`, `page-placeholder.tsx`, `dashboard/page.tsx:21-26` | **MEDIUM** (downgraded) | Confirmed; working creation exists elsewhere |
| AUD-013 | HIGH | Code inspection | `auth/confirm/route.ts:9-10,26` | **HIGH** | Confirmed at code level; not executed |
| AUD-014 | HIGH | URL helper inspection | `url-fetch.ts:43-55,66-70` | **HIGH** | Confirmed code-level TOCTOU; runtime DNS attack not executed |
| AUD-015 | HIGH | URL helper inspection | `url-fetch.ts:4-6,84-89` | **HIGH** | Confirmed at code level |
| AUD-016 | HIGH | CI/config inspection | `.github/workflows/ci.yml:27-41`, `playwright.config.ts` | **HIGH** | Confirmed by configuration |
| AUD-017 | HIGH | Data loader inspection | `projects.ts:29-59`, `folder-detail.ts:40-94`, `dashboard.ts:69-96` | **HIGH** | Confirmed at code level |
| AUD-018 | HIGH | Trigger + action inspection | `initial.sql:322-341`, `admin.ts:19-32` | **HIGH** | Medium-high confidence; staging confirmation required |
| E-03 | MEDIUM | API inspection | `colors/identify/route.ts:10-13,72-90` | **MEDIUM** | Confirmed |
| E-09 | POTENTIAL | Threshold inspection | `reference.ts:130-136` | **INFO** (downgraded pending data) | Not validated against dataset |
| CD-11 | MEDIUM | RPC/grant inspection | `initial.sql:250-266` | **MEDIUM** | Confirmed callable by any authenticated user |
| CD-25 | INFO | Code inspection | `sessions.ts:26-30` | **INFO / reject as defect** | Production verifies TLS; non-production relaxation is deliberate |

---

## 3. Corrected severity classification

### Upgraded
- **AUD-001** remains critical and is broadened to explicitly include `moveProject`, revision restore, and import commit, not only save/delete.
- **CD-11** is treated as a confirmed medium information-disclosure issue: `find_user_by_email` is granted to `authenticated` with no owner-only restriction in repository code.

### Downgraded
- **AUD-012** (placeholder creation routes): HIGH → MEDIUM. The affected dashboard actions are wrong, but project and folder creation still work via `/projects` and `/folders`.
- **E-09** (reference-name threshold): POTENTIAL → INFO until an empirical dataset evaluation demonstrates misleading names.
- **CD-25** (non-production TLS relaxation): INFO only; production is correctly strict. Do not treat as a production vulnerability.

### Rejected as defect
- **E-09** as a confirmed naming defect — insufficient evidence.
- **CD-25** as a security defect — hardening observation only.
- **A-03** unused dependencies — LOW/INFO hygiene, not a functional defect.

### Must remain critical/high
AUD-001, AUD-002, AUD-003, AUD-004, AUD-005, AUD-006, AUD-007, AUD-008, AUD-009, AUD-010, AUD-011, AUD-013, AUD-014, AUD-015, AUD-016, AUD-017, AUD-018.

---

## 4. Additional audit questions — explicit answers

### 4.1 Why does an audit baseline dated 30 November 2026 contain a migration timestamped 2 December 2026?

The migration version `20261202000000` is a **lexical ordering key**, not a creation date. Git history shows the file was introduced on 28 November 2026 in commit `7aa7350`:

```text
7aa7350 2026-11-28 15:24:49 +0600 feat: add trash recovery and revision retention policy
```

The hosted Supabase migration table confirms the version is applied:

```text
20261202000000
20261201000000
20261130000000
20261129000000
...
```

The timestamp was chosen to sort after `20261201000000_admin_intelligence.sql`, which was itself future-dated relative to 28 November. This is a **documentation/versioning inconsistency**, not evidence that the audit was run in the future. Future migrations should use real UTC dates or a documented monotonic sequence. Renaming an already-applied migration is high risk: Supabase records applied versions in `supabase_migrations.schema_migrations`, so any rename must be coordinated with that table and deployment history. Do not rename it as part of these fixes unless a migration-history correction task is explicitly approved.

### 4.2 Does the recommended AUD-001 remediation fully eliminate authorization races?

**No.** A pre-write `can_write_project()` check followed by a separate service-role write is still time-of-check/time-of-use. Between the check and the write:

- a folder role can be revoked or changed;
- a project can be moved to a different folder;
- a project can be soft-deleted;
- the head revision can advance.

A safe design must enforce authorization **at write time**:

1. Prefer user-scoped Supabase client writes so RLS evaluates on the actual mutation.
2. Where service role is unavoidable, use a `SECURITY DEFINER` RPC that:
   - re-checks `can_write_project` or effective folder role inside the same transaction;
   - locks the project row (`SELECT ... FOR UPDATE`);
   - performs compare-and-set on `head_revision_id`;
   - inserts the revision and updates the project atomically;
   - returns success/failure based on affected rows.

The same pattern must be applied to import commit and revision restore. A simple helper called before the write is insufficient.

### 4.3 Does the invitation fix preserve all intended role-assignment behavior?

The originally suggested RLS change — adding `role in ('editor','viewer')` to the self-accept `WITH CHECK` — does **not** fully preserve intended behavior. It still lets an invitee change a pending Viewer invitation into an accepted Editor membership.

Intended behavior:

- Owner chooses `editor` or `viewer` when inviting (`folders.ts:190-218`).
- Invitee can only set `status` to `accepted` or `declined`.
- Invitee cannot change `role`.
- Owner can later change an accepted member's role via `updateFolderMember` (`folders.ts:235-250`).

PostgreSQL RLS `WITH CHECK` expressions do not provide a reliable old-row/new-row comparison for this purpose. Recommended fix:

- Revoke direct UPDATE on `folder_members` from invitees.
- Add a `SECURITY DEFINER` RPC `respond_to_folder_invitation(p_folder_id, p_status)` that verifies `auth.uid()` owns the pending row and updates only `status`/`responded_at`.
- Add a `BEFORE UPDATE` trigger as defense in depth: if `OLD.status = 'pending'` and the actor is `OLD.user_id`, raise when `NEW.role IS DISTINCT FROM OLD.role`.
- Keep owner role changes on accepted members working through the service-role action.

### 4.4 Can account deletion be safely rolled back if ownership transfer fails?

**Not in the current implementation.** `deleteAccount()` calls `auth.admin.deleteUser()` first, and profile deletion cascades to owned folders and created projects (`initial.sql:39-76`). There is no transaction spanning the Admin API call and application tables.

A safe design requires two phases:

1. **Reversible preflight transaction** on application tables:
   - compute resource inventory;
   - transfer ownership to an eligible accepted Owner/Editor, promoting if explicitly configured;
   - otherwise soft-delete the folder subtree and root projects into Trash;
   - save before/after state in an audit/compensation table;
   - commit.
2. **Auth deletion**:
   - call `auth.admin.deleteUser()` only after preflight succeeds;
   - if it fails, run a compensation transaction that restores the saved before-state.
3. **Post-delete verification**:
   - confirm no active folder/project is still owned by the deleted profile;
   - if soft-deleted rows would cascade on profile deletion, reassign them to a designated Trash/system owner or change FK behavior so Trash survives.

Without schema changes to avoid cascade of soft-deleted rows, simply “soft-deleting first” is not enough. Rollback must be designed and tested, not assumed.

### 4.5 Are all URL-fetching routes covered by a shared, secure implementation?

**Coverage:** yes. Repository search found exactly five server-side URL fetchers, and all call `fetchSafeJson`:

- `api/analyze/route.ts:24`
- `api/validate/route.ts:40`
- `api/compare/route.ts:54`
- `api/typography/route.ts:41`
- `api/import/preview/route.ts:31`

No other server-side `fetch()` was found; other `fetch()` calls are browser-side calls to local API routes.

**Security:** no. The shared helper enforces HTTPS, blocks credentials, resolves DNS, revalidates redirects, and has a 10-second timeout, but it has three confirmed defects:

- DNS check/use TOCTOU (`url-fetch.ts:43-55,66-70`);
- full-body buffering with spoofable `content-length` (`:84-89`);
- no content-type validation.

Additionally, all five routes lack authentication before fetching. Fixing only the helper does not fix unauthenticated access; fixing only the routes does not fix SSRF hardening.

### 4.6 Are there additional service-role writes that the original audit missed?

Repository search found 35 `createServiceClient()` call sites. Categorization:

| Area | Examples | Authorization disposition |
|---|---|---|
| Confirmed missing write auth | `api/projects/[id]/save:50`, `api/projects/[id]/route.ts:25`, `api/projects/[id]/revisions:66`, `api/import/commit:43/105`, `actions/projects.ts:189` | AUD-001; P0 |
| Account deletion | `actions/account.ts:55` | AUD-003; P0 |
| Admin actions | `actions/admin.ts:25,42,63,107,133,156,226,265` | `requireAdmin()` present; AUD-018 trigger issue |
| Folder actions | `actions/folders.ts:21,51,62,104` | Owner/editor checks mostly present; move still P0 via AUD-005 |
| Trash actions | `actions/trash.ts:28,58,86,130` | Auth/role checks present; non-atomic and soft-delete issues remain |
| Project create/rename/delete/duplicate | `actions/projects.ts:29,53,141` | Create/duplicate check folder role; rename/delete use user client; move is the gap |
| Learning writes | `server/learning.ts:12,26,153,232` | Called from authorized flows, but `identify` API default write is E-03 |
| Activity logging | `server/activity.ts:12` | Actor ID supplied by server actions; validate and keep internal |
| Color API reads | `api/colors/identify:30`, `api/colors/suggest:29` | Read uses service role; identify write default is E-03 |
| Trash reads | `data/trash.ts:22` | Filters by current user; acceptable |

No additional critical service-role authorization bypass was found beyond AUD-001/AUD-003, but the full inventory must be added to regression tests so future call sites cannot silently repeat the pattern.

### 4.7 Do current RLS policies preserve intended nested-folder inheritance at every depth?

**No.** Four confirmed gaps:

1. `folder_role()` stops at depth 50 (`nested_folders.sql:30`), so inherited access vanishes beyond 50 ancestors.
2. `folder_role()` ignores `deleted_at`, so soft-deleted folders still grant roles (`retention_and_trash.sql` policies).
3. `folders_update` allows arbitrary reparenting by an owning user, enabling cross-boundary inheritance and cycles (`retention_and_trash.sql:20-23`).
4. Direct membership overrides inherited roles as intended, but self-accept can set `role = owner` (AUD-002), breaking the authority ceiling.

The recursive CTE’s `path` array correctly prevents infinite recursion, but cycles can still be created through RLS-permitted reparenting. The model must be enforced in the database, not only in application code.

---

## 5. Detailed technical remediation designs

### R-01 — Unified write authorization (AUD-001)

**Design principles**

- Never authorize with a user-scoped read and mutate with an unguarded service client.
- Use the user-scoped client for project mutations wherever RLS policies already express the correct rule.
- For atomic operations, add one `SECURITY DEFINER` RPC:
  - `save_project_document(p_project_id uuid, p_base_revision_id uuid, p_document jsonb)`
  - `restore_project_revision(p_project_id uuid, p_revision_id uuid)`
  - `commit_project_import(p_project_id uuid, p_base_revision_id uuid, p_document jsonb, p_name text)`
- Each RPC:
  - checks `can_write_project(p_project_id)`;
  - locks the project row;
  - verifies `head_revision_id = p_base_revision_id`;
  - inserts the revision and updates the project in one transaction;
  - calls observation sync and pruning in the same transaction where possible;
  - returns structured success/conflict/forbidden.
- `moveProject` must check source authorization (`can_write_project`) and destination folder role before an atomic update, with private-to-shared confirmation at the UI layer.

**Migration requirements:** New migration with RPCs and grants revoked from `anon`/`authenticated`; service role or authenticated execution as appropriate. Do not modify existing migrations.

**Acceptance criteria:** Viewer direct API calls return 403 and leave data unchanged. Concurrent saves yield one success and one 409. Import commit without a matching head returns 409.

---

### R-02 — Invitation acceptance hardening (AUD-002)

**Design:** RPC `respond_to_folder_invitation(p_folder_id uuid, p_status text)`; revoke invitee UPDATE on `folder_members`; add role-immutability trigger for pending self-accept. Preserve owner role changes on accepted rows.

**Acceptance criteria:** A Viewer invitee cannot become Editor or Owner via PostgREST or RPC. Owner-assigned role is preserved. Decline works. Duplicate invite of an accepted member does not reset status or downgrade role.

---

### R-03 — Account deletion two-phase flow (AUD-003)

**Design:** Preflight transaction + compensation table; transfer or soft-delete; prevent FK cascade of Trash rows; then call Admin API; verify and compensate on failure.

**Migration requirements:** Adjust FKs or add system Trash owner; add `deletion_preflight_state` table or reuse audit with structured metadata; RLS on new table restricted to service role.

**Acceptance criteria:** Deleting an account that owns shared folders either transfers them to an eligible member or soft-deletes them into Trash with intact memberships. Failed Admin API deletion restores prior state. Canonical colors remain.

---

### R-04 — Authenticated and hardened URL fetching (AUD-004/014/015)

**Design:**

- Add a shared `requireUser()` guard helper used at the top of all five URL-fetch routes before parsing/fetching.
- Harden `fetchSafeJson`:
  - resolve DNS once;
  - canonicalize IPs including IPv4-mapped/hex/6to4 forms;
  - connect to validated IP via undici `Agent` with `connect.address`, preserving Host/SNI;
  - re-resolve and pin for every redirect;
  - stream response body with byte counter and early abort;
  - validate content type before parsing.
- Add local-only tests for private IP, redirect to private IP, alternate IPv6 forms, oversized body, missing content-length, and wrong content type.

**Acceptance criteria:** Anonymous requests are rejected before DNS/fetch. DNS rebinding simulation cannot reach a private target. Oversized streamed body aborts before full buffering. Non-JSON content is rejected.

---

### R-05 — Nested folder enforcement (AUD-005/006/007/009)

**Design:**

- Remove `depth < 50` cap; keep `path` cycle guard.
- Add DB trigger/RPC for folder move with row locks, cycle detection, source/destination authority, and cross-boundary confirmation state.
- Add `deleted_at is null` checks to `folder_role` consumers and folder-dependent policies.
- Add permission-impact preview endpoint returning users gaining/losing access; UI requires confirmation before move.

**Acceptance criteria:** 60-level inheritance works. Direct PATCH reparenting is blocked. Cycles impossible. Soft-deleted folders reject new projects. Preview lists affected users before confirmation.

---

### R-06 — Color learning correctness (AUD-010/011, E-03/E-04/E-05/E-06)

**Design:**

- Detect multiple distinct names per `(project, hex)` during extraction and store an abstaining primary observation plus supplementary source rows.
- Replace `removeProjectObservations()` with deactivation; reactivate inactive rows on restore.
- Make identify API preview-only by default; require explicit `persist: true` intent.
- Populate `naming_recommendations` when new consensus conflicts with an existing canonical name; add accept/reject UI.
- Wire `auto_approve_high` into review status.
- Extend extraction for CSS color functions as recognized-but-unsupported diagnostics.

**Acceptance criteria:** Conflicting project abstains. Trash/restore preserves observation ID and first-seen time. Preview calls do not write canonical records. Recommendation queue receives conflicting evidence.

---

### R-07 — Theme.json integrity (AUD-008, F-02–F-07)

**Design:**

- Atomic save/import via R-01 RPCs.
- Merge preserves existing array order; new items appended.
- Add diff kinds for explicit deletion and unsafe array replacement; render before/after.
- Fix numeric `schemaVersion`.
- Make JSON tab derive from document state after undo/restore.
- Add duplicate-HEX confirmation for Add from Library.

**Acceptance criteria:** Merge output order matches PRD. Explicit deletion labeled correctly. Numeric version reported. JSON tab stays synced. No silent duplicate HEX.

---

### R-08 — Performance/scaling (AUD-017, H/I findings)

**Design:**

- Precompute `color_count`/`font_family_count` on project write; stop selecting `document` in list queries.
- Filter folder-detail projects by folder id.
- Memoize `getNavigationData` with React `cache()`.
- Remove/bound 500-row caps with pagination and “showing first N” notice.
- Batch observation writes; debounce Colors tab suggestions; lazy-load revision documents.

**Acceptance criteria:** Listing pages do not load full documents; navigation fetched once per request; large workspaces show complete or explicitly paginated results.

---

## 6. Database and migration strategy

All work must use **new** migrations; existing migrations must remain untouched.

| Migration (planned) | Purpose | Depends on |
|---|---|---|
| `M01_write_authorization_rpc` | Save/restore/import RPCs with role + head checks | none |
| `M02_invitation_rpc_and_trigger` | Safe acceptance RPC, role immutability trigger, revoke invitee UPDATE | none |
| `M03_folder_move_rules` | Move RPC, cycle guard, cross-boundary checks, remove depth cap | M01 patterns |
| `M04_soft_delete_policy_fixes` | `deleted_at` checks in role/policies | M03 |
| `M05_account_deletion_resolution` | FK/Trash owner, preflight state table | M01, M04 |
| `M06_url_fetch_hardening` | No DB change expected; helper/RPC only if needed | none |
| `M07_learning_lifecycle` | Abstention representation, deactivation support | M01 |
| `M08_project_counters` | Persist color/font counts, backfill | M01 |
| `M09_admin_trigger_fix` | Allow trusted service-role admin status change or RPC | none |

Migration ordering rule: M01/M02/M06 can be developed in parallel; M03 depends on M01 patterns; M04 depends on M03; M05 depends on M04; M07 depends on M01; M08 depends on M01 for write maintenance.

---

## 7. Test strategy

**Fixture policy:** Use a disposable local Supabase instance or a dedicated ephemeral test project created by CI. Never use production or the mutable hosted demo data. Credentials come from CI secrets or a local test env file, never hard-coded. Each test run creates its own users, folders, projects, canonical records, and observations, then tears them down.

**Harness**

- Playwright for browser flows with test-only seeded accounts.
- PostgREST direct-call tests using anon key + per-role JWTs for Owner, Editor, Viewer, pending invitee, unrelated user, and admin.
- pgTAP or scripted SQL assertions for RLS and triggers.
- Vitest with mocked Supabase/RPC clients for route handlers and server services.
- Local DNS override or mock resolver for SSRF/rebinding tests; no external network calls.
- TLS verification remains enabled; use a local CA for local Supabase.

**Required scenarios**

| Area | Scenarios |
|---|---|
| Roles | Owner/Editor/Viewer CRUD; Viewer direct PUT/DELETE/restore/import must fail; UI actions agree with RLS |
| PostgREST | Direct `folder_members`, `folders`, `projects`, `color_observations` attempts bypassing UI |
| Invitations | Pending role escalation to Editor/Owner fails; invitee cannot alter role; owner can still change accepted role; duplicate invite does not downgrade |
| Folder moves | Cross-boundary move rejected without authority; cycle attempt rejected; 60-level inheritance works; permission preview accurate |
| Soft delete | Soft-deleted folder hidden and non-writable; restore reconstructs hierarchy; purge does not orphan live children |
| Account deletion | Shared folder transfer; soft-delete fallback; failed Admin API call rolls back preflight; canonical colors remain |
| Concurrency | Two saves from same head; concurrent import commits; restore while another save occurs |
| SSRF | Anonymous fetch rejected; private IP blocked; redirect to private IP blocked; DNS rebinding simulation blocked; IPv4-mapped/6to4 forms blocked; oversized streamed body aborted; wrong content type rejected |
| Color learning | Conflicting names abstain; 3-project/75% threshold; supplementary observations excluded; trash/restore preserves observation identity; preview does not persist; recommendation generated |
| theme.json | Merge order, explicit deletion, unknown preservation, numeric version, JSON-tab sync after undo/restore |

---

## 8. Ordered implementation roadmap

### Phase 0 — Test foundation and finding confirmation

| Field | Detail |
|---|---|
| Task ID | T-00 |
| Related findings | All |
| Files likely to change | `tests/**`, `scripts/test-fixtures/**` (new), CI workflow |
| Migration requirements | None |
| API/action changes | None |
| UI changes | None |
| Test requirements | Isolated fixture harness; role JWT helper; PostgREST test client; teardown |
| Dependencies | None |
| Risk | Low |
| Complexity | Medium |
| Acceptance | Test suite can create disposable users/folders/projects and tear down without touching hosted data; all roles can be simulated |

---

### Phase 1 — Authorization closure (must ship together)

| Field | Detail |
|---|---|
| Task ID | T-01 |
| Related findings | AUD-001, AUD-002 |
| Files likely to change | `src/app/api/projects/[id]/**`, `src/app/api/import/commit/route.ts`, `src/lib/actions/projects.ts`, `src/lib/actions/folders.ts`, migrations M01/M02 |
| Migration requirements | M01, M02 |
| API/action changes | Atomic write RPCs; invitation RPC; revoke invitee UPDATE |
| UI changes | Error handling for 403/409; invitation response calls RPC |
| Test requirements | Role matrix, direct PostgREST, invitation escalation, concurrent saves/imports |
| Dependencies | T-00 |
| Risk | High |
| Complexity | Large |
| Acceptance | Viewer cannot write via any path; invitee cannot alter role; concurrent writes produce one success and one 409 |
| Shipping rule | M01 and M02 must ship together with all call-site updates; partial deployment leaves open bypasses |

---

### Phase 2 — Folder tree enforcement

| Field | Detail |
|---|---|
| Task ID | T-02 |
| Related findings | AUD-005, AUD-006, AUD-007, AUD-009 |
| Files likely to change | `supabase/migrations/**` (new M03/M04), `src/lib/actions/folders.ts`, `src/components/app/app-shell.tsx`, folder pages |
| Migration requirements | M03, M04 |
| API/action changes | Folder move RPC; permission preview; remove depth cap; soft-delete policy fixes |
| UI changes | Preview/confirmation dialog |
| Test requirements | Cross-boundary moves, cycles, 60-level nesting, soft-deleted folder writes |
| Dependencies | T-01 |
| Risk | High |
| Complexity | Large |
| Acceptance | DB rejects invalid moves; preview accurate; depth 60 works; deleted folders non-writable |
| Shipping rule | M03 and M04 ship together; app UI must not rely on removed app-only guards |

---

### Phase 3 — Account deletion lifecycle

| Field | Detail |
|---|---|
| Task ID | T-03 |
| Related findings | AUD-003, K-08 |
| Files likely to change | `src/lib/actions/account.ts`, account page, migrations M05 |
| Migration requirements | M05 |
| API/action changes | Two-phase deletion, compensation, resource inventory |
| UI changes | Confirmation inventory |
| Test requirements | Transfer, soft-delete fallback, failed deletion rollback |
| Dependencies | T-01, T-02 |
| Risk | High |
| Complexity | Large |
| Acceptance | Shared data survives account deletion; failed deletion restores prior state; inventory shown |

---

### Phase 4 — URL fetch hardening

| Field | Detail |
|---|---|
| Task ID | T-04 |
| Related findings | AUD-004, AUD-013, AUD-014, AUD-015 |
| Files likely to change | Five API routes, `src/lib/server/url-fetch.ts`, `src/app/auth/confirm/route.ts` |
| Migration requirements | None (M06 only if helper moved to RPC) |
| API/action changes | Shared auth guard; hardened fetch; open-redirect fix |
| UI changes | None |
| Test requirements | Anonymous/authenticated SSRF, rebinding, redirects, body/content-type, open redirect |
| Dependencies | T-00 |
| Risk | High |
| Complexity | Medium |
| Acceptance | All five routes require auth; SSRF tests fail to reach private targets; redirect restricted to same origin |
| Shipping rule | Auth guard and helper hardening ship together |

---

### Phase 5 — Color learning integrity

| Field | Detail |
|---|---|
| Task ID | T-05 |
| Related findings | AUD-010, AUD-011, E-03, E-04, E-05, E-06 |
| Files likely to change | `naming.ts`, `learning.ts`, `extract.ts`, identify/library APIs, admin page/actions, migration M07 |
| Migration requirements | M07 |
| API/action changes | Abstention, deactivation, preview-only API, recommendations, settings wiring |
| UI changes | Recommendation controls |
| Test requirements | Consensus abstention, restore identity, preview immutability, recommendation generation |
| Dependencies | T-01 |
| Risk | High |
| Complexity | Large |
| Acceptance | Conflicting project abstains; Trash cycles preserve observation identity; identify never writes without explicit add intent |

---

### Phase 6 — Editor and theme.json correctness

| Field | Detail |
|---|---|
| Task ID | T-06 |
| Related findings | AUD-008, F-02–F-07 |
| Files likely to change | Merge module, import preview/UI, JSON tab, colors tab, revision routes |
| Migration requirements | Uses M01; no separate migration expected |
| API/action changes | Atomic save/import from T-01; numeric version fix; lazy revision docs |
| UI changes | Diff rendering, JSON sync, duplicate-HEX dialog |
| Test requirements | Merge order/deletion, schema version, undo/restore sync, duplicate HEX |
| Dependencies | T-01, T-05 |
| Risk | Medium |
| Complexity | Medium |
| Acceptance | PRD merge behavior verified; no silent duplicates; JSON view stays synchronized |

---

### Phase 7 — Performance and scale

| Field | Detail |
|---|---|
| Task ID | T-07 |
| Related findings | AUD-017, H-01/H-02, I-01/I-02/I-04/I-06/I-07/I-09 |
| Files likely to change | Data loaders, project actions, colors tab, JSON tab, migration M08 |
| Migration requirements | M08 |
| API/action changes | Counter maintenance on writes; batched observation writes |
| UI changes | Pagination/load-more; debounced suggestions |
| Test requirements | Listing payload assertions; large-workspace fixtures; observe query counts |
| Dependencies | T-01, T-05 |
| Risk | Medium |
| Complexity | Large |
| Acceptance | Listing routes do not serialize full documents; navigation fetched once; caps are paginated or disclosed |

---

### Phase 8 — Documentation, CI, and cleanup

| Field | Detail |
|---|---|
| Task ID | T-08 |
| Related findings | AUD-012, AUD-016, L-01/L-02/L-05/L-06, A-03 |
| Files likely to change | README, implementation plan, CI workflow, placeholder routes, package.json |
| Migration requirements | None |
| API/action changes | None |
| UI changes | Replace placeholder creation routes |
| Test requirements | CI E2E with isolated Supabase; document fixtures |
| Dependencies | T-00–T-07 |
| Risk | Medium |
| Complexity | Medium |
| Acceptance | Docs match PRD and code; no TLS-bypass advice; CI E2E reproducible; creation routes functional |

---

## 9. Acceptance criteria summary

A finding is considered remediated only when:

1. A new migration or code change is reviewed and merged.
2. The corresponding isolated test exists and fails on the pre-fix baseline where practical.
3. Direct PostgREST tests confirm UI bypasses are closed.
4. Role matrix and concurrency tests pass.
5. No hosted mutable data was used for verification.
6. The audit report is updated with evidence and a new status.

No vulnerability in this plan is marked fixed by this document.

---

## 10. Risks and unresolved questions

- **Runtime RLS behavior** was not executed; staging confirmation is required for AUD-001/AUD-002/AUD-009/AUD-018.
- **Account deletion compensation** requires schema changes to avoid FK cascade of soft-deleted rows; exact Trash ownership model needs product confirmation.
- **DNS rebinding tests** require a controlled local resolver; implementation must avoid external network calls.
- **Supabase migration history** contains future-dated version keys; renaming is risky and should be a separate, explicitly approved task.
- **Service-role call inventory** must be kept complete; new call sites should be blocked by code review checklist or lint rule.
- **Reference matching threshold** needs empirical dataset evaluation before any naming-quality change.
- **Stronger reasoning model recommendation:** not applied; no explicit model change was requested or available in this environment.

---

## 11. Concise finding adjustment list

- **Downgrade:** AUD-012 HIGH → MEDIUM.
- **Downgrade:** E-09 POTENTIAL → INFO pending evidence.
- **Reject as defect:** CD-25 (non-production TLS relaxation); A-03 (unused dependencies); E-09 as confirmed.
- **Upgrade/clarify:** AUD-001 broadened to all service-role project writes including move, restore, and import.
- **Clarify:** CD-11 treated as confirmed medium information disclosure based on repository code.
- **Keep critical/high:** all other P0 findings listed in section 3.
