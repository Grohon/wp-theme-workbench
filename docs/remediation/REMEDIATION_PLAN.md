# WordPress Theme Workbench — Remediation Plan

**Status:** Planning document. No finding is claimed to be fixed.  
**Baseline:** `AUDIT_REPORT.md`, commit `576672d`, dated 30 November 2026.  
**Revision:** Architecture-review corrections, 30 November 2026.  
**Source of truth:** `.agents/wordpress-theme-workbench-prd.md` v1.4.  
**Restrictions observed:** No application source code, existing migration, environment variable, or hosted data was modified. No migration was created or executed. No TLS verification was weakened. The only local files used for the SSRF proof of concept were created in the approved temp directory and removed afterwards.

---

## 1. Executive summary

The audit identified four critical security defects and several high-severity correctness, authorization, concurrency, and performance problems. The dominant root cause is a repeated pattern: authorize with a user-scoped **read**, then mutate with a **service-role** client that bypasses RLS. This occurs in project save, soft-delete, revision restore, import commit, and project move. It must be fixed uniformly; fixing one endpoint while leaving another would preserve the same vulnerability through a different path.

This revision adds the architecture-review corrections:

- Complete, operation-by-operation coverage for every privileged project mutation.
- An exact `SECURITY DEFINER` RPC security model using the authenticated user's Supabase client, not service-role invocation.
- A deterministic lock-ordering strategy for project writes, membership revocation, folder movement, parent-permission changes, and project movement.
- A recoverable account-deletion saga with explicit states, FK inventory, and product decisions requiring approval.
- A runtime-validated SSRF connection-pinning design based on the installed Undici version; the previously proposed `connect.address` option is not supported.
- Complete folder permission semantics for root/folder, private/shared, nested sharing, soft-delete, restore, and purge, with preview and enforcement sharing the same database logic.
- Explicit tasks for AUD-018 (admin status trigger), CD-11 (user lookup privacy), and AUD-016 (isolated CI E2E infrastructure), with CI security coverage moved to Phase 0.
- Stronger color-learning rules separating primary-evidence abstention from supplementary observations.

Final verdict remains **NOT READY** until P0 work is implemented and independently verified.

---

## 2. Finding validation matrix

| Finding | Audit severity | Validation method | Evidence reviewed | Adjusted severity | Verification status | Task |
|---|---|---|---|---|---|---|
| AUD-001 | CRITICAL | Code + RLS cross-read | `save/route.ts:26-80`, `projects/[id]/route.ts:17-34`, `revisions/route.ts:43-93`, `import/commit/route.ts:95-134`, `projects.ts:173-195`, `initial.sql:206-248,477-505` | **CRITICAL** | Confirmed at code level; runtime RLS not executed | T-01 |
| AUD-002 | CRITICAL | RLS policy inspection | `initial.sql:472-475` | **CRITICAL** | Confirmed at code level | T-02 |
| AUD-003 | CRITICAL | Code + FK inventory | `account.ts:47-63`, `initial.sql:39-76`, all profile FKs | **CRITICAL** | Confirmed at code level | T-04 |
| AUD-004 | CRITICAL | Route handler inspection | `analyze:12-24`, `validate:14-41`, `compare:32-56`, `typography:14-42`, `import/preview:21-31` | **CRITICAL** | Confirmed at code level | T-05 |
| AUD-005 | HIGH | RLS + action inspection | `retention_and_trash.sql:20-23`, `nested_folders.sql:8-9`, `folders.ts:90-121` | **HIGH** | Confirmed at code level | T-03 |
| AUD-006 | HIGH | UI/action inspection | `folders/[id]/page.tsx:177-189`, `folders.ts:90-121` | **HIGH** | Confirmed at code level | T-03 |
| AUD-007 | HIGH | Migration inspection | `nested_folders.sql:22-31`, applied version `20261128000000` | **HIGH** | Confirmed at code level | T-03 |
| AUD-008 | HIGH | Route + action inspection | `save/route.ts:37-83`, `revisions/route.ts:66-93`, `import/commit/route.ts:105-134` | **HIGH** | Confirmed at code level | T-01 |
| AUD-009 | HIGH | Policy + role helper inspection | `retention_and_trash.sql:15-27`, `nested_folders.sql:46-67` | **HIGH** | Confirmed at code level | T-03 |
| AUD-010 | HIGH | Domain reasoning + code | `naming.ts:104-137`, `learning.ts:129-144` | **HIGH** | Confirmed at code level | T-08 |
| AUD-011 | HIGH | Code inspection | `learning.ts:129-234`, `projects.ts:115`, `projects/[id]/route.ts:36` | **HIGH** | Confirmed at code level | T-08 |
| AUD-012 | HIGH | Route/UI inspection | `projects/new/page.tsx`, `folders/new/page.tsx`, `page-placeholder.tsx`, `dashboard/page.tsx:21-26` | **MEDIUM** (downgraded) | Confirmed; creation works elsewhere | T-11 |
| AUD-013 | HIGH | Code inspection | `auth/confirm/route.ts:9-10,26` | **HIGH** | Confirmed at code level; not executed | T-05 |
| AUD-014 | HIGH | URL helper inspection | `url-fetch.ts:43-55,66-70` | **HIGH** | Confirmed code-level TOCTOU; runtime DNS attack not executed | T-05 |
| AUD-015 | HIGH | URL helper inspection | `url-fetch.ts:4-6,84-89` | **HIGH** | Confirmed at code level | T-05 |
| AUD-016 | HIGH | CI/config inspection | `.github/workflows/ci.yml:27-41`, `playwright.config.ts` | **HIGH** | Confirmed by configuration | T-00 |
| AUD-017 | HIGH | Data loader inspection | `projects.ts:29-59`, `folder-detail.ts:40-94`, `dashboard.ts:69-96` | **HIGH** | Confirmed at code level | T-10 |
| AUD-018 | HIGH | Trigger + action inspection | `initial.sql:322-341`, `admin.ts:19-32` | **HIGH** | Medium-high confidence; staging confirmation required | T-06 |
| E-03 | MEDIUM | API inspection | `colors/identify/route.ts:10-13,72-90` | **MEDIUM** | Confirmed | T-08 |
| E-04 | MEDIUM | Schema + code search | `initial.sql:137-146`, no writes to `naming_recommendations` | **MEDIUM** | Confirmed | T-08 |
| E-05 | MEDIUM | Settings wiring inspection | `admin_intelligence.sql:21-30`, `naming-settings.ts:4-20`, `learning.ts:39-51` | **MEDIUM** | Confirmed | T-08 |
| E-06 | MEDIUM | Extractor inspection | `extract.ts:33-106`, `normalize.ts:34-37` | **MEDIUM** | Confirmed | T-08 |
| E-09 | POTENTIAL | Threshold inspection | `reference.ts:130-136` | **INFO** (downgraded) | Not validated against dataset | T-11 (evaluate only) |
| CD-11 | MEDIUM | RPC/grant inspection | `initial.sql:250-266` | **MEDIUM** | Confirmed callable by any authenticated user | T-07 |
| CD-25 | INFO | Code inspection | `sessions.ts:26-30` | **INFO / reject as defect** | Production verifies TLS | No task; hardening note only |

---

## 3. Corrected severity classification

### Upgraded / clarified
- **AUD-001** remains critical and now explicitly includes save, soft-delete, revision restore, import commit, and project move.
- **AUD-008** is retained as HIGH and folded into T-01 because its concurrency fix belongs in the same RPCs as the authorization fix.
- **CD-11** is treated as a confirmed MEDIUM information-disclosure issue: `find_user_by_email` is granted to `authenticated` with no owner-only restriction in repository code.

### Downgraded
- **AUD-012**: HIGH → MEDIUM. The dashboard links are wrong, but project and folder creation still work via `/projects` and `/folders`.
- **E-09**: POTENTIAL → INFO until an empirical dataset evaluation demonstrates misleading names.
- **CD-25**: INFO only; production verifies TLS. Do not treat as a production vulnerability.

### Rejected as defect
- **E-09** as a confirmed naming defect — insufficient evidence.
- **CD-25** as a security defect — hardening observation only.
- **A-03** unused dependencies — LOW/INFO hygiene, not a functional defect.

### Must remain critical/high
AUD-001, AUD-002, AUD-003, AUD-004, AUD-005, AUD-006, AUD-007, AUD-008, AUD-009, AUD-010, AUD-011, AUD-013, AUD-014, AUD-015, AUD-016, AUD-017, AUD-018.

Each has a corresponding implementation task in section 9.

---

## 4. Additional audit questions — explicit answers

### 4.1 Why does an audit baseline dated 30 November 2026 contain a migration timestamped 2 December 2026?

The migration version `20261202000000` is a **lexical ordering key**, not a creation date. Git history shows the file was introduced on 28 November 2026 in commit `7aa7350`. The hosted Supabase migration table confirms it is applied. The timestamp was chosen to sort after `20261201000000_admin_intelligence.sql`, which was itself future-dated relative to 28 November. This is a versioning/documentation inconsistency, not evidence the audit ran in the future. Do not rename applied migrations as part of these fixes; future migrations should use real UTC dates or a documented monotonic sequence.

### 4.2 Does the recommended AUD-001 remediation fully eliminate authorization races?

No. A pre-write `can_write_project()` check followed by a separate service-role write is still TOCTOU: roles, folder membership, project folder, soft-delete state, and head revision can all change between check and write. Authorization must be enforced **inside the same transaction as the mutation**, with deterministic row locks and compare-and-set. See R-01 and R-02.

### 4.3 Does the invitation fix preserve all intended role-assignment behavior?

The previously suggested `role in ('editor','viewer')` RLS check does not. It still allows a Viewer invitee to self-promote to Editor. The correct design is a `SECURITY DEFINER` acceptance RPC that updates only `status`/`responded_at`, plus a trigger rejecting role changes during pending self-accept. Owner-initiated role changes on accepted members must remain supported. See R-03.

### 4.4 Can account deletion be safely rolled back if ownership transfer fails?

Not in the current implementation, and deleting an Auth identity cannot be atomically rolled back by restoring application tables. The fix must be a saga: reversible preflight transaction → Auth deletion → verification; failure before Auth deletion compensates application state; failure after Auth deletion is handled by idempotent finalization, not rollback of Auth. See R-05.

### 4.5 Are all URL-fetching routes covered by a shared, secure implementation?

All five server-side URL fetchers call `fetchSafeJson` (`url-fetch.ts`):
`api/analyze`, `api/validate`, `api/compare`, `api/typography`, `api/import/preview`. No other server-side `fetch()` was found. Coverage of a shared implementation is therefore yes, but the helper is not secure (DNS rebinding, body buffering, no content-type checks) and the routes lack authentication. See R-06.

### 4.6 Are there additional service-role writes that the original audit missed?

The call-site inventory found 35 `createServiceClient()` uses. No additional critical authorization bypass was found beyond AUD-001/AUD-003, but the full inventory must be regression-tested. Categories and disposition are in R-01 and section 6.

### 4.7 Do current RLS policies preserve intended nested-folder inheritance at every depth?

No. `folder_role()` stops at depth 50; it ignores `deleted_at`; `folders_update` permits arbitrary reparenting; and self-accept can grant `owner`. The `path` array prevents infinite recursion but not database-permitted cycles. See R-04.

---

## 5. Detailed technical remediation designs

### R-01 — Complete privileged project mutation coverage (AUD-001, AUD-008)

#### Exact RPC security model

- Invoke RPCs with the **authenticated user's Supabase client**, never the service-role client.
- In each migration:
  - `revoke all on function public.<rpc>(...) from public, anon;`
  - `grant execute on function public.<rpc>(...) to authenticated;`
- Function owner: the migration/postgres role used by Supabase migrations, explicitly documented per function. Do not use a role with broad interactive application access.
- Each function:
  - `language plpgsql security definer set search_path = ''`;
  - schema-qualifies all objects (`public.projects`, `public.revisions`, `public.folder_members`), with `pg_catalog` qualification for built-ins where needed;
  - validates all inputs and rejects caller-supplied `user_id`, `role`, `actor_id`, or `status` that should be derived from `auth.uid()`;
  - requires `auth.uid() is not null`;
  - raises typed errors mapped to 400/403/404/409.
- Why service-role invocation is not acceptable: the service key carries no user JWT, so `auth.uid()` is empty unless someone spoofs JWT claims. A definer function called with service role therefore cannot reliably know the acting user; relying on caller-supplied user IDs would reintroduce IDOR. User-client invocation preserves the real JWT claims.

#### Operation matrix

| Operation | Current evidence | Strategy | Authorization | Transaction boundary | Concurrency | Error responses | Regression tests |
|---|---|---|---|---|---|---|---|
| Save project | `save/route.ts:26-83` | `save_project_document(project_id, base_revision_id, document)` RPC called via user client | `can_write_project(project_id)` | Lock project; CAS head; insert revision; update project; sync observations; prune | 409 if head changed; one of two concurrent saves wins | 400 invalid, 403 forbidden, 404 missing, 409 conflict | Viewer save denied; two concurrent saves; stale head |
| Soft-delete project | `projects/[id]/route.ts:17-34` | `soft_delete_project(project_id)` RPC or user-scoped RLS update; deactivate observations in same transaction | `can_write_project` | Lock project; set `deleted_at/deleted_by`; deactivate observations; log activity | Idempotent if already deleted; lock serializes with restore | 403, 404, 409 if concurrently modified | Viewer delete denied; delete→restore observation identity |
| Restore revision | `revisions/route.ts:43-93` | `restore_project_revision(project_id, revision_id, base_revision_id)` RPC | `can_write_project`; revision belongs to project | Lock project + revision; insert new `restored` revision; update head/document; sync observations | 409 if head changed | 400, 403, 404, 409 | Viewer restore denied; stale restore; observation sync after restore |
| Commit import | `import/commit/route.ts:95-134` | `commit_project_import(project_id, base_revision_id, document, name)` RPC | `can_write_project` | Lock project; CAS head; insert revision; update document/name; sync observations; prune | 409 if head changed; no silent overwrite | 400, 403, 404, 409 | Viewer replace/merge denied; concurrent import conflict |
| Move project | `projects.ts:173-195` | `move_project(project_id, folder_id, boundary_confirmed)` RPC | Source: `can_write_project`; destination: folder owner/editor or root creator; private-to-shared requires `boundary_confirmed` | Lock project, source folder chain, destination folder chain; update `folder_id` | 409 if source/dest folder moved or deleted; lock order prevents deadlock | 400, 403, 404, 409 | Viewer move denied; private→shared without confirmation; concurrent folder move |
| Create project | `projects.ts:48-81` | Keep user-side validation but use `create_project` RPC for insert + initial revision + observation sync | Folder owner/editor or personal root | Lock destination folder; insert project/revision; sync | 409 if folder deleted/moved | 400, 403, 404, 409 | Viewer cannot create in folder; deleted folder rejected |
| Duplicate project | `projects.ts:126-171` | `duplicate_project(project_id, destination_folder_id)` RPC | Source read + destination write; if same folder, source folder owner/editor | Lock source project + destination folder; insert copy/revision; sync | 409 on destination change | 400, 403, 404, 409 | Viewer cannot duplicate into own folder without source write right |
| Initial revision creation | `projects.ts:28-46` | Fold into create/duplicate RPC; no standalone callable path | Derived from parent operation | Same transaction as project insert | N/A | Internal only | No orphan revisions |
| Trash restore project | `trash.ts:28-47` | `restore_project_from_trash(project_id)` RPC | Current permissions: root creator or folder owner/editor; deleted project | Lock project + folder chain; restore with observation reactivation | Idempotent; 409 on conflict | 403, 404, 409 | Restore by former viewer denied; observation identity preserved |
| Folder-delete subtree project soft-delete | `folders.ts:142-188` | Folder-delete RPC handles descendant projects atomically | Folder owner | Lock folder subtree + contained projects | Whole subtree serialized | 403, 404, 409 | Partial failure impossible; no orphan projects |
| Observation sync/prune | `learning.ts`, save route | Internal to write RPCs; no public endpoint | Derived from authorized write | Same transaction as document commit | N/A | Internal only | No post-commit 500 |
| Admin purge | `trash.ts:130`, retention RPC | `purge_deleted_workspace()` remains service/admin only | `requireAdmin()` | Transactional purge of expired subtrees | Advisory lock for single purge run | 403 admin only | Concurrent purge no-op |

---

### R-02 — Authorization concurrency and lock ordering

Project-row locking alone does not serialize permission changes. Use one canonical lock order in every RPC:

1. **Project rows**, sorted by UUID (`SELECT ... FOR UPDATE`).
2. **Folder hierarchy rows** for current and destination ancestry, unioned and sorted by folder UUID (`FOR UPDATE`).
3. **folder_members rows** for affected users in locked folders, sorted by `(folder_id, user_id)` (`FOR SHARE` for reads, `FOR UPDATE` for revocation/role change).
4. **Revision rows**: insert only; no separate row lock needed because the project row is locked.
5. **Observation/canonical rows**: idempotent upserts only; no application-level lock.

Rules:

- Folder movement locks both source and destination ancestor chains in the same global order before updating `parent_id`.
- Membership revocation/role change locks the folder chain first, then the membership row.
- Parent-folder owner change locks the folder chain first, then updates `folders.owner_id`.
- Project movement locks project → source chain → destination chain.
- Keep transactions short; no network calls inside locks except DB work.
- Optional `pg_advisory_xact_lock(hashtext(resource_key))` may guard cross-resource operations, but row locks remain authoritative.

**Concurrency tests:** simultaneous project mutation + permission revocation; simultaneous project move + folder move; simultaneous save + import commit; deadlock detection with inverse call order. Expected: one transaction succeeds, the other receives 403/409 or waits and rechecks; no unauthorized write and no deadlock abort.

---

### R-03 — Invitation acceptance hardening (AUD-002)

- Revoke direct UPDATE on `folder_members` from invitees for acceptance.
- Add `respond_to_folder_invitation(p_folder_id uuid, p_status text)` as `SECURITY DEFINER`, invoked via authenticated user client, validating `auth.uid()` and pending row ownership, updating only `status` and `responded_at`.
- Add a `BEFORE UPDATE` trigger: when `OLD.status = 'pending'` and actor is `OLD.user_id`, reject any `NEW.role IS DISTINCT FROM OLD.role`.
- Preserve owner role changes on accepted rows through `updateFolderMember` service action.
- Duplicate invite handling: skip accepted members; update only pending invitations or create a new pending row with explicit UI state.

---

### R-04 — Folder permission semantics and unlimited nesting (AUD-005/006/007/009)

The same SQL function `effective_folder_role(folder_id, user_id)` must power both the permission-impact preview and the atomic move operation.

Required semantics:

| Scenario | Rule |
|---|---|
| Root → folder | Allowed if user can write root project and has owner/editor on destination folder |
| Folder → root | Allowed if user can write source project; root ownership remains with creator |
| Private → shared | Requires user can write source project, owner/editor on destination, and `boundary_confirmed=true` |
| Shared → private | Requires source folder owner/editor; existing shared memberships are removed only after explicit preview |
| Independent nested sharing | Direct membership on child grants access even when parent is inaccessible; breadcrumb shows minimal ancestor names only |
| Direct membership override | Effective role = nearest ancestor membership; ancestor `owner_id` always yields owner |
| Subtree access changes | Preview lists users gaining/losing access using before/after `effective_folder_role` for each user in subtree |
| Soft-deleted ancestors/descendants | Deleted folders excluded from active access; children cannot be created under deleted parents; move to/from deleted folder rejected |
| Restore | Restores original hierarchy and project links; projects moved to root during deletion stay at root |
| Purge | Purges entire expired subtree atomically; no live child detached by `ON DELETE SET NULL` |
| Depth | Unlimited; remove `depth < 50` cap; keep `path` cycle guard plus DB-level cycle trigger |

---

### R-05 — Account deletion saga (AUD-003)

**States:** `active` → `deletion_pending` → `app_data_resolved` → `auth_deleted` → `verified_complete`; failure paths → `compensation_required` → `active` or `manual_intervention`.

Steps:

1. **Preflight transaction**
   - Set `profiles.deletion_pending_at`; block new project mutations, folder moves, and invitations involving that user.
   - Generate resource inventory from every user-linked FK:
     - `folders.owner_id` (cascade)
     - `folder_members.user_id` (cascade)
     - `folder_members.invited_by` (set null)
     - `projects.creator_id` (cascade)
     - `projects.updated_by`, `projects.deleted_by` (set null)
     - `revisions.created_by` (set null)
     - `notifications.user_id` (cascade)
     - `activities.actor_id` (set null)
     - `canonical_colors.created_by`, `canonical_colors.approved_by` (set null)
     - `color_aliases.created_by` (set null)
     - `color_naming_suggestions.created_by`, `reviewed_by` (set null)
     - `color_naming_audit_logs.actor_id` (set null)
   - Transfer ownership to eligible accepted Owner/Editor where allowed, or soft-delete into Trash with a designated Trash owner.
   - Save before/after state in a compensation table and audit log.

2. **User consent**
   - Display resource inventory and outcomes.
   - Require typed `DELETE` plus explicit confirmation for transfers/promotions.

3. **Auth deletion**
   - Call `auth.admin.deleteUser` only after preflight commits.
   - If it fails, run compensation transaction to restore preflight state and clear `deletion_pending_at`.
   - If it succeeds, proceed to finalization; Auth deletion itself is not atomically rollbackable.

4. **Finalization**
   - Idempotent retry verifies no active resources remain owned by the deleted profile.
   - Canonical colors and aggregate intelligence remain; audit actor references become null via FK behavior.
   - Mark `verified_complete`.

**Product decisions requiring approval:** automatic promotion of Editor→Owner; ownership model for orphaned Trash resources; whether `deletion_pending` blocks all mutations or only resource-affecting ones.

---

### R-06 — URL fetch authentication, SSRF pinning, and redirect safety (AUD-004/013/014/015)

#### Runtime validation

- Node: `v24.14.1`
- Bundled Undici: `7.24.4`
- Installed `undici` package: `7.30.2`
- Official Undici v7 docs: `ClientOptions.connect` accepts `ConnectOptions | Function | null`. `ConnectOptions` lists TLS options plus `socketPath`, `servername`, timeouts; **no documented `connect.address` option**. `Connector.Options` includes `hostname`, `host`, `protocol`, `port`, `servername`.
- The previous plan's `connect.address` proposal is therefore unsupported and replaced with the documented custom connector approach.

#### Local POC result

A local HTTPS server with a CA-signed cert for `localhost` was called through an Undici `Agent` whose `connect(opts, cb)` copied `opts`, set `hostname`/`host` to `127.0.0.1`, and preserved `servername: 'localhost'`. Result:

```json
{
  "statusCode": 200,
  "body": "{\"host\":\"localhost:54547\",\"sni\":\"localhost\"}",
  "connectorOpts": [{ "hostname": "localhost", "host": "localhost:54547", "protocol": "https:" }]
}
```

This confirms TCP connection to the validated IP, original Host header, SNI `localhost`, and successful certificate verification with the supplied CA. Temp files were removed.

#### Design

- Add a shared `requireAuthenticatedUser()` guard at the top of all five URL-fetch routes before body parsing.
- Harden `fetchSafeJson`:
  - resolve DNS once per hop; canonicalize IPs including IPv4-mapped/hex/6to4 forms;
  - validate all returned addresses;
  - create a **new** Undici `Agent` per validated hop with a custom connector:
    - preserve original `servername` for TLS SNI and certificate verification;
    - override connector `hostname`/`host` to the validated IP;
    - preserve original URL so Undici sets Host from the URL;
    - `rejectUnauthorized: true` with default CA or documented custom CA config;
  - use `redirect: 'manual'`; on each 3xx, re-run full validation and create a new dispatcher;
  - destroy the Agent after each hop to prevent connection reuse across validation decisions;
  - stream body with `maxResponseSize` and a byte-counting reader; validate content type before parsing.
- Fix open redirect in `auth/confirm` by same-origin verification.

---

### R-07 — Color learning precision (AUD-010/011, E-03/E-04/E-05/E-06)

- **Abstention applies only to conflicting primary evidence.** Supplementary observations must not:
  - trigger primary-name conflicts;
  - count as consensus votes;
  - inflate the eligible-project denominator.
- Conflicting primary names within one project produce one abstaining primary row with all source paths retained in supplementary rows.
- `consensusName` denominator counts only projects with exactly one valid primary name for the exact normalized HEX.
- Deactivate observations on soft delete; reactivate by stable key on restore, preserving ID and first-seen time.
- Identify API becomes preview-only by default; persistence requires explicit `addToLibrary: true`.
- Populate `naming_recommendations` when new evidence conflicts with an existing canonical name; add admin accept/reject that preserves old name as alias.
- Wire `auto_approve_high` into review status.
- Extract CSS color functions as recognized-but-unsupported diagnostics without creating canonical identity.
- Tests: revisions, repeated occurrences, duplicate projects, Trash/restore cycles, supplementary exclusion, exact-HEX-only consensus.

---

### R-08 — theme.json integrity (F-02–F-07)

- Use R-01 RPCs for atomic save/import.
- Merge preserves existing array order; new imported entries appended.
- Add diff kinds for explicit deletion and unsafe array replacement; render before/after.
- Fix numeric `schemaVersion`.
- Make JSON tab reflect document state after undo/restore.
- Confirm before adding a canonical color whose HEX already exists in the palette.

---

### R-09 — Admin status and user lookup (AUD-018, CD-11)

- Change `guard_profile_changes` to allow a service-role context explicitly or replace `setAdminStatus` with a `SECURITY DEFINER` RPC that validates the acting admin's JWT.
- Restrict `find_user_by_email` to a server-only invitation flow; revoke EXECUTE from `authenticated` and use the service role or an owner-checked RPC. Add rate limiting and return minimal fields.
- Tests: admin promotion/demotion works; non-admin cannot call; arbitrary authenticated user cannot enumerate emails.

---

### R-10 — Performance and scaling (AUD-017 and H/I findings)

- Precompute color/font counts on project write; stop selecting full documents in list pages.
- Filter folder-detail projects by folder id.
- Memoize navigation data per request.
- Remove or paginate 500-row caps with visible notices.
- Batch observation writes; debounce Colors tab suggestions; lazy-load revision documents.
- Keep unlimited nesting; avoid new depth caps.

---

## 6. Database and migration strategy

All new migrations must be additive and backward compatible with the current app until call sites are switched.

| Migration | Purpose | Depends on | Backward-compatible rollout | Rollback |
|---|---|---|---|---|
| M01 | Project write RPCs (save, delete, restore, import, move, create, duplicate, trash restore) | none | Add functions only; old code still works | Revert app first, then drop functions |
| M02 | Invitation RPC + role-immutability trigger | none | Add RPC/trigger; old UI still works until switched | Revert call sites first |
| M03 | Folder move RPC, cycle trigger, remove depth cap, soft-delete policy checks | M01 patterns | Additive; old move action still present but should be switched quickly | Revert app first |
| M04 | Account deletion saga tables and FK/Trash owner changes | M01, M03 | Add columns/tables; old delete path must be blocked in app | Requires data-aware rollback; treat as irreversible after use |
| M05 | Learning lifecycle columns/triggers for abstention and reactivation | M01 | Additive; old sync still works | Revert app first |
| M06 | Project counters + backfill | M01 | Add columns with defaults; start maintaining on write | Drop columns after app revert |
| M07 | Admin trigger fix + user lookup restriction | none | Coordinate with app deploy | Revert together |

**Deployment order:** migrations first (additive), then app code switched to new RPCs, then old service-role write paths removed in a later release. M04 requires product approval before deployment. M07 can ship independently. M01/M02/M06 can be developed in parallel; M03 depends on M01 patterns; M05 depends on M01.

---

## 7. Test strategy

**Fixture policy:** disposable local Supabase or dedicated ephemeral test project. Never use production or mutable hosted data. Credentials from CI secrets or local test env. Each test run creates and tears down its own users, folders, projects, canonical records, observations, and invitations.

**Harness:** Playwright for browser flows; PostgREST direct calls with role-specific JWTs; pgTAP or scripted SQL for RLS/triggers; Vitest with mocked Supabase/RPC clients for handlers; local HTTPS/DNS mocks for SSRF; TLS verification remains enabled.

Required scenarios:

| Area | Tests |
|---|---|
| Roles | Owner/Editor/Viewer CRUD; direct API attempts bypassing UI |
| PostgREST | folder_members, folders, projects, observations direct writes |
| Invitations | role escalation, role preservation, duplicate invite |
| Folder moves | root/folder, private/shared, cross-boundary, cycle, 60-level nesting, preview parity |
| Soft delete | hidden folders non-writable, restore hierarchy, purge no orphans |
| Account deletion | transfer, soft-delete fallback, failed Auth deletion compensation, inventory |
| Concurrency | project mutation vs permission revocation; save vs import; folder move vs project move |
| SSRF | anonymous, authenticated, private IP, redirect, rebinding, IPv6 forms, body limit, content type, connection reuse |
| Color learning | primary-only abstention, supplementary exclusion, revisions, duplicates, Trash cycles, preview immutability |
| Admin | admin status change, profile guard, user lookup privacy |
| CI | E2E runs against isolated seeded backend in early phases |

---

## 8. Ordered implementation roadmap

### Phase 0 — Isolated test foundation (AUD-016)
**T-00:** Build fixture harness, role JWT helpers, PostgREST client, local HTTPS/DNS mock, teardown, CI job wiring.  
Dependencies: none. Risk: Low. Complexity: Medium.  
Acceptance: all later test scenarios can run without hosted data.

### Phase 1 — Authorization closure (AUD-001, AUD-008; must ship together)
**T-01:** Implement M01 RPCs and switch all privileged project mutations listed in R-01.  
Dependencies: T-00. Risk: High. Complexity: Large.  
Acceptance: Viewer cannot write via any path; concurrent saves/imports produce one success and one 409.

### Phase 2 — Invitation and membership safety (AUD-002; must ship with M02)
**T-02:** Implement M02 RPC/trigger and switch invitation UI.  
Dependencies: T-00. Risk: High. Complexity: Medium.  
Acceptance: invitee cannot alter role; owner role changes still work.

### Phase 3 — Folder tree enforcement (AUD-005/006/007/009)
**T-03:** Implement M03, preview parity, unlimited depth, soft-delete policy fixes.  
Dependencies: T-01. Risk: High. Complexity: Large.  
Acceptance: DB rejects invalid moves/cycles; 60-level inheritance works; deleted folders non-writable.

### Phase 4 — Account deletion saga (AUD-003)
**T-04:** Implement M04 and UI inventory.  
Dependencies: T-01, T-03, product approvals. Risk: High. Complexity: Large.  
Acceptance: shared data survives; compensation works; no orphaned active resources.

### Phase 5 — URL fetch hardening (AUD-004/013/014/015; must ship together)
**T-05:** Auth guard, custom-connector pinning, bounded stream, redirect revalidation, open-redirect fix.  
Dependencies: T-00. Risk: High. Complexity: Medium.  
Acceptance: all SSRF and redirect tests pass; anonymous fetch rejected.

### Phase 6 — Admin and privacy fixes (AUD-018, CD-11)
**T-06:** Implement M07 admin trigger/RPC and user lookup restriction.  
Dependencies: T-00. Risk: Medium. Complexity: Medium.  
Acceptance: admin status changes work; user enumeration blocked.

### Phase 7 — Color learning integrity (AUD-010/011, E-03/E-04/E-05/E-06)
**T-07:** Implement M05 and learning fixes.  
Dependencies: T-01, T-00. Risk: High. Complexity: Large.  
Acceptance: primary-only abstention, stable observation identity, preview immutability.

### Phase 8 — Editor and theme.json correctness (F-02–F-07)
**T-08:** Merge, diff, schema version, JSON sync, duplicate HEX.  
Dependencies: T-01, T-07. Risk: Medium. Complexity: Medium.  
Acceptance: PRD merge behavior verified.

### Phase 9 — Performance and scaling (AUD-017, H/I)
**T-09:** M06 counters, batched writes, navigation memoization, pagination.  
Dependencies: T-01, T-07. Risk: Medium. Complexity: Large.  
Acceptance: listing pages avoid full documents; caps paginated/disclosed.

### Phase 10 — Documentation and cleanup (AUD-012, L, A-03, E-09 evaluation)
**T-10:** Replace placeholders, sync docs, remove TLS-bypass advice, evaluate E-09 empirically.  
Dependencies: T-00–T-09. Risk: Low. Complexity: Medium.  
Acceptance: docs match PRD/code; no unresolved high finding lacks a task.

---

## 9. Acceptance criteria summary

A finding is remediated only when:

1. Its task is merged with new migrations/code.
2. Its isolated regression test exists and fails on the pre-fix baseline where practical.
3. Direct PostgREST tests confirm UI bypasses are closed.
4. Role, concurrency, and teardown checks pass.
5. No hosted mutable data was used.
6. The audit report is updated with evidence and a new status.

No vulnerability is marked fixed by this document.

---

## 10. Risks and unresolved questions

- Runtime RLS and trigger behavior remain unverified until isolated tests run.
- Product approval required: Editor→Owner promotion, orphaned Trash ownership, deletion_pending scope, cross-boundary move confirmation semantics.
- Auth deletion cannot be atomically rolled back; saga compensation must be tested extensively.
- Undici connector design is validated against installed versions but must be tested in the deployed runtime.
- Supabase migration version keys include future-dated values; do not rename applied migrations.
- CD-25 and E-09 are informational; do not block remediation on them.
- A stronger reasoning model was not explicitly requested by model ID and was not selected.

---

## 11. Architecture Review Change Log

### What changed
- R-01 expanded into a complete operation-by-operation project mutation matrix with RPC strategy, auth, transaction boundaries, concurrency, errors, and tests.
- Added exact `SECURITY DEFINER` RPC security model; rejected service-role invocation for user-derived authorization.
- Added deterministic lock ordering and concurrency test requirements.
- Replaced loosely defined account deletion compensation with explicit saga states, complete FK inventory, consent, idempotency, and rollback limits.
- Validated Undici runtime versions and replaced unsupported `connect.address` with documented custom connector pinning; included local POC evidence.
- Expanded folder move/Trash semantics, preview parity, unlimited nesting, soft-delete and purge behavior.
- Added explicit T-00 (AUD-016 CI), T-06 (AUD-018), and T-06/CD-11 user lookup work, moving essential CI early.
- Clarified primary-only abstention and supplementary-observation exclusions.
- Mapping table now links every retained finding to a task.

### Why it changed
To prevent a security fix in one layer from leaving the same vulnerability exposed through another endpoint, RLS policy, or concurrent path, and to replace unverified implementation assumptions with runtime-validated designs.

### Affected audit findings
AUD-001, AUD-002, AUD-003, AUD-004, AUD-005, AUD-006, AUD-007, AUD-008, AUD-009, AUD-010, AUD-011, AUD-013, AUD-014, AUD-015, AUD-016, AUD-017, AUD-018, CD-11, E-03, E-04, E-05, E-06.

### Product decisions still requiring approval
- Automatic promotion of an Editor to Owner during account deletion.
- Ownership model for orphaned Trash resources.
- Scope of `deletion_pending` blocking rules.
- Cross-boundary move confirmation wording and required approvers.
- Empirical acceptance thresholds for reference-name quality (E-09).

### Technical assumptions remaining unverified
- Runtime behavior of all RLS policies and new RPCs in a clean Supabase environment.
- Deadlock behavior under the specified lock order.
- Undici connector behavior in the deployed serverless runtime (local POC passed).
- Supabase Admin API failure modes during account deletion saga.
- Actual migration-history correction policy for future-dated versions.
