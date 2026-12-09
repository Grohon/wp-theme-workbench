# WordPress Theme Workbench — Comprehensive Technical Audit

**Audit date:** 30 November 2026  
**Mode:** Read-only. No source, migration, configuration, environment, database, or hosted data was modified.  
**Source of truth:** `.agents/wordpress-theme-workbench-prd.md` v1.4.  
**Code baseline:** commit `b350bc7`. The only untracked file is `.agents/audit-prompt.md`, supplied for this audit and not modified.

---

## A. Executive summary

**Overall technical health:** Mixed. The project has a clean layered architecture, strict domain boundaries, a working build pipeline, and a substantial feature set. However, the authorization model is not safely enforced at the service-role boundary, and several PRD-critical workflows are either incorrect or unimplemented.

**Security posture:** Not production-ready. There are four confirmed critical issues: a complete role-escalation path through invitation acceptance, a broad service-role write bypass affecting Viewers, irreversible account deletion that destroys shared data, and unauthenticated server-side URL fetching that provides an SSRF primitive.

**Product compliance:** Partial. Core concepts exist — nested folders, color intelligence, project editor, trash, admin tooling — but material gaps include a 50-level folder-depth cap despite unlimited nesting, missing move permission previews, placeholder creation routes, incomplete command menu, and incomplete color learning lifecycle.

**Architectural quality:** Good separation of domain/server/client code, but duplicated navigation fetches, unbounded listing queries, full-document payloads, and sequential observation sync create realistic scaling problems.

**Test reliability:** Unit tests and build are green, but E2E and RLS verification cannot be trusted: CI E2E uses fake Supabase URLs, the local E2E suite depends on hosted mutable data and hard-coded credentials, and there are no multi-user RLS tests. The confirmed authorization flaws would pass the current suite.

**Production readiness:** **NOT READY.** Critical authorization and data-loss defects are confirmed at code level.

---

## B. Critical and high-priority findings

### AUD-001 — CRITICAL — Service-role writes bypass write authorization across primary mutation endpoints

- **Category:** Broken access control / IDOR / privilege escalation
- **Files:**
  - `src/app/api/projects/[id]/save/route.ts:26-35` read; `:50-80` service write
  - `src/app/api/projects/[id]/route.ts:17-23` read; `:25-34` service soft-delete
  - `src/app/api/projects/[id]/revisions/route.ts:43-64` read; `:66-93` service restore
  - `src/app/api/import/commit/route.ts:95-103` read; `:105-134` service write
  - `src/lib/actions/projects.ts:173-195` source read; service update
  - `supabase/migrations/20261126000000_initial.sql:206-248`, `:477-505`
- **Evidence:** `can_read_project()` permits folder `viewer`; `can_write_project()` requires `owner`/`editor`. The handlers confirm only that the project is *readable* with the user client, then write with `createServiceClient()`, which bypasses RLS. No `can_write_project` or equivalent check exists before the service write. `moveProject` checks only the destination folder role, not the source.
- **Reproduction:** A Viewer on a shared folder calls `PUT /api/projects/<id>/save`, `DELETE /api/projects/<id>`, `POST /api/projects/<id>/revisions`, or `POST /api/import/commit` with `mode:"replace"` and a readable project id. The read passes; the service client performs the mutation.
- **Expected:** Viewers cannot modify, delete, restore, import over, or move projects.
- **Actual:** Read access is treated as write authority.
- **Impact:** Viewer-to-editor privilege escalation, unauthorized content replacement, deletion, and revision restoration.
- **Remediation:** Before every service-role write, call `can_write_project(id)` with the user client or enforce `assertFolderRole(..., ["owner","editor"])` on the source. Prefer user-scoped writes where RLS already expresses the policy. Add compare-and-set for import commit.
- **PRD:** §3.3, §6.4, §9.4, §11.1, §11.5, §14.1, §14.4.
- **Confidence:** High (code-level; runtime RLS not executed).

---

### AUD-002 — CRITICAL — Pending invitee can self-promote to folder Owner

- **Category:** Authorization / RLS escalation
- **Files:** `supabase/migrations/20261126000000_initial.sql:472-475`; `src/lib/actions/folders.ts:266-289`
- **Evidence:** The `folder_members_self_accept` policy uses `with check (user_id = auth.uid() and status in ('accepted', 'declined'))`; it does not constrain `role`.
- **Reproduction:** Alice invites Bob as Viewer. Bob sends a direct PostgREST `PATCH` to his own pending membership with `{"role":"owner","status":"accepted"}`. The policy accepts it; `folder_role()` then returns `owner` for Bob.
- **Expected:** Acceptance changes only `status`; the invited role is preserved.
- **Actual:** Bob becomes an effective Owner and can manage members, rename, delete folders, and drive owner-only server actions.
- **Impact:** Complete folder takeover from a Viewer invitation.
- **Remediation:** Add `and role in ('editor','viewer')` to the `WITH CHECK`, or replace direct UPDATE with a security-definer RPC that ignores client-supplied `role`.
- **PRD:** §3.3, §3.5, §3.6, §14.1.
- **Confidence:** High.

---

### AUD-003 — CRITICAL — Account deletion hard-deletes shared folders and projects

- **Category:** Data loss / PRD compliance
- **Files:** `src/lib/actions/account.ts:47-63`; `supabase/migrations/20261126000000_initial.sql:39-45`, `:47-56`, `:58-76`; `supabase/migrations/20261202000000_retention_and_trash.sql:3-13`
- **Evidence:** `deleteAccount()` calls `service.auth.admin.deleteUser(user.id)` with no ownership transfer, soft-delete fallback, or resource inventory. Schema FKs cascade from deleted profiles to owned folders and created projects.
- **Reproduction:** A user who owns a shared folder with other members deletes their account. The folder, all its projects, and other members' memberships are permanently removed.
- **Expected:** PRD §11.7 requires transfer to an eligible accepted Owner/Editor, otherwise soft-delete into Trash, plus a confirmation inventory.
- **Actual:** Irreversible cascade delete.
- **Impact:** Permanent loss of other users' collaborative data.
- **Remediation:** Implement the documented pre-deletion resolution flow transactionally before `deleteUser`; convert relevant cascades to soft-delete where feasible.
- **PRD:** §11.7, §11.6, §14.4.
- **Confidence:** High.

---

### AUD-004 — CRITICAL — URL-fetching API routes are unauthenticated

- **Category:** SSRF / authentication
- **Files:** `src/app/api/analyze/route.ts:12-31`; `src/app/api/validate/route.ts:14-41`, `:47-50`; `src/app/api/compare/route.ts:32-56`, `:65-83`; `src/app/api/typography/route.ts:14-42`; `src/app/api/import/preview/route.ts:21-38`
- **Evidence:** These routes call `fetchSafeJson()` before, or entirely without, any `getUser()`/`requireUser()` check. `import/preview` in create mode has no auth check anywhere.
- **Reproduction:** Anonymous `POST /api/analyze` with `{"source":"url","url":"https://attacker.example/theme.json"}` causes a server-side fetch and response analysis.
- **Expected:** All server-side URL fetches require an authenticated user.
- **Actual:** Anonymous SSRF primitive.
- **Impact:** Internal network probing and JSON response retrieval through the application server.
- **Remediation:** Add authentication at the top of all five handlers before parsing/fetching; centralize URL fetching behind an authenticated server-only helper.
- **PRD:** §6.6, §13.1.
- **Confidence:** High.

---

### AUD-005 — HIGH — Folder movement rules are not enforced in the database

- **Category:** Authorization / cycle / cross-boundary moves
- **Files:** `supabase/migrations/20261202000000_retention_and_trash.sql:20-23`; `supabase/migrations/20261128000000_nested_folders.sql:8-9`; `src/lib/server/access.ts:31-56`; `src/lib/actions/folders.ts:90-121`
- **Evidence:** `folders_update` RLS permits any owner to change `parent_id`; the only DB constraint is `parent_id <> id`. Cycle detection exists only in the server action and is not transactional.
- **Reproduction:** A folder owner can directly PATCH their folder under another user's folder, creating cross-boundary inheritance; two concurrent moves can create a cycle.
- **Expected:** Source and destination owner authorization, atomic subtree move, cycle prevention, no unintended exposure.
- **Actual:** DB permits arbitrary reparenting; app guard is bypassable and TOCTOU.
- **Impact:** Unauthorized access to unrelated folders/projects and possible permanent hierarchy corruption.
- **Remediation:** Enforce move rules in a transactional security-definer RPC with row locks and cycle detection.
- **PRD:** §3.4, §3.6, §11.3, §14.1.
- **Confidence:** High.

---

### AUD-006 — HIGH — Folder moves lack permission-impact preview and cross-boundary confirmation

- **Category:** UX / PRD compliance
- **Files:** `src/lib/actions/folders.ts:90-121`; `src/app/(app)/folders/[id]/page.tsx:177-189`
- **Evidence:** Move is a select + immediate submit; no code computes users gaining/losing access and no confirmation is shown.
- **Expected:** PRD §3.6 and §11.3 require a permission-impact preview and explicit confirmation across permission boundaries.
- **Actual:** Silent immediate move.
- **Impact:** Users cannot foresee privilege changes.
- **Remediation:** Add preview endpoint/UI showing before/after effective roles and require confirmation.
- **PRD:** §3.6, §11.3, §14.1.
- **Confidence:** High.

---

### AUD-007 — HIGH — `folder_role()` caps ancestry at 50 levels

- **Category:** Nested folders / PRD compliance
- **Files:** `supabase/migrations/20261128000000_nested_folders.sql:22-31`, specifically `:30`
- **Evidence:** Recursive CTE contains `where a.depth < 50`.
- **Reproduction:** In a 55-level chain, the root owner loses inherited access to folder 55; its projects become unreadable.
- **Expected:** Unlimited nesting.
- **Actual:** Access silently disappears beyond 50 ancestors.
- **Impact:** Headline product capability is false at depth.
- **Remediation:** Remove the depth cap; the existing `path` cycle guard is sufficient.
- **PRD:** §3.4, §14.1.
- **Confidence:** High.

---

### AUD-008 — HIGH — Save/restore conflict checks are TOCTOU; import commit has no stale check

- **Category:** Concurrency / data integrity
- **Files:** `src/app/api/projects/[id]/save/route.ts:37-47`, `:50-83`; `src/app/api/projects/[id]/revisions/route.ts:52-54`, `:66-93`; `src/app/api/import/commit/route.ts:105-134`
- **Evidence:** Head comparison and service write are separate round trips with no transaction or conditional update. Import commit has no `baseRevisionId`.
- **Reproduction:** Two editors save from the same head; both pass and the second silently overwrites the first.
- **Expected:** Stale editors cannot silently overwrite newer revisions.
- **Actual:** Last writer wins.
- **Impact:** Silent data loss.
- **Remediation:** Atomic compare-and-set RPC or `UPDATE ... WHERE head_revision_id = $base` with row-count check; add the same guard to import commit.
- **PRD:** §9.4, §14.4.
- **Confidence:** High.

---

### AUD-009 — HIGH — Soft-deleted folders remain writable

- **Category:** Trash semantics / RLS
- **Files:** `supabase/migrations/20261202000000_retention_and_trash.sql:15-27`; `supabase/migrations/20261128000000_nested_folders.sql:46-67`; `supabase/migrations/20261126000000_initial.sql:206-248`
- **Evidence:** `folder_role()` ignores `deleted_at`; relevant insert/update policies do not check the target folder's deletion state.
- **Reproduction:** After a folder is soft-deleted, an Editor can still create/update projects in it via PostgREST.
- **Expected:** Soft-deleted folders and contents leave normal workspace access.
- **Actual:** Hidden folders remain writable.
- **Impact:** Data written into Trash locations; loss on purge.
- **Remediation:** Add `deleted_at is null` checks to folder-dependent policies and role helpers.
- **PRD:** §11.4, §11.6, §14.4.
- **Confidence:** High.

---

### AUD-010 — HIGH — Conflicting project names do not abstain from consensus

- **Category:** Color intelligence correctness
- **Files:** `src/lib/domain/color/naming.ts:104-137`; `src/lib/server/learning.ts:129-144`; `src/lib/domain/color/extract.ts:39-54`
- **Evidence:** Sync keeps only the first primary observation per `(project, hex)`, silently erasing conflicts. `consensusName()` would count both names if both rows existed.
- **Reproduction:** One project uses two names for `#123456`; that project still votes and can push a name to global consensus.
- **Expected:** That project abstains; denominator counts only eligible projects.
- **Actual:** Conflict erased; ambiguous project influences global naming.
- **Impact:** Unreliable canonical names.
- **Remediation:** Store an explicit abstaining observation with source paths; exclude abstainers from consensus; add tests at both layers.
- **PRD:** §8.4, §14.3, §15 decision 3.
- **Confidence:** High.

---

### AUD-011 — HIGH — Soft delete hard-deletes observations; restore loses identity

- **Category:** Learning data integrity
- **Files:** `src/lib/actions/projects.ts:105-124`; `src/app/api/projects/[id]/route.ts:25-36`; `src/lib/actions/folders.ts:163-169`; `src/lib/server/learning.ts:129-234`
- **Evidence:** Every soft-delete path calls `removeProjectObservations()`, which physically deletes rows. Restore calls sync, which reinserts with new IDs and `first_observed_at`.
- **Expected:** Deactivate on soft delete; reactivate on restore with stable identity and first-seen time.
- **Actual:** Physical delete/reinsert; provenance can reset.
- **Impact:** Learning history falsified after Trash cycles.
- **Remediation:** Replace with `deactivateProjectObservations()`; include inactive rows in sync reactivation.
- **PRD:** §8.4, §11.4, §14.4.
- **Confidence:** High.

---

### AUD-012 — HIGH — Dashboard primary quick actions are placeholders

- **Category:** Functional dead code
- **Files:** `src/app/(app)/projects/new/page.tsx:1-5`; `src/app/(app)/folders/new/page.tsx:1-5`; `src/components/app/page-placeholder.tsx:18-23`; `src/app/(app)/dashboard/page.tsx:21-26`
- **Evidence:** Both routes render a card titled “Planned”.
- **Expected:** Working creation flows from the dashboard.
- **Actual:** Dead-end placeholder.
- **Impact:** Two of four primary quick actions do nothing useful.
- **Remediation:** Replace with real forms or redirect to working inline creation UI with preselection.
- **PRD:** §4.4, §5.1, §14.1.
- **Confidence:** High.

---

### AUD-013 — HIGH — Open redirect in email confirmation

- **Category:** Authentication / phishing
- **Files:** `src/app/auth/confirm/route.ts:9-10`, `:26`
- **Evidence:** `nextParam?.startsWith("/")` accepts `//evil.example`; `new URL(next, request.url)` resolves it externally.
- **Expected:** Same-origin local path only.
- **Actual:** Redirect to attacker origin after OTP verification.
- **Remediation:** Reject `//` and backslash variants; verify resolved origin equals request origin.
- **PRD:** §3.1.
- **Confidence:** High.

---

### AUD-014 — HIGH — DNS rebinding in URL safety check

- **Category:** SSRF
- **Files:** `src/lib/server/url-fetch.ts:43-55`, `:66-70`
- **Evidence:** DNS is validated once; `fetch(url)` re-resolves independently. No IP pinning or custom dispatcher.
- **Expected:** The validated address is the address connected to, including on redirects.
- **Actual:** Check/use TOCTOU permits private/metadata targets.
- **Remediation:** Pin the validated IP with a custom dispatcher and revalidate each hop.
- **PRD:** §6.6.
- **Confidence:** High.

---

### AUD-015 — HIGH — Unbounded URL response body and missing content-type validation

- **Category:** DoS / resource exhaustion
- **Files:** `src/lib/server/url-fetch.ts:4-6`, `:84-89`
- **Evidence:** Size check relies on attacker-controlled `content-length`; `response.text()` buffers the full body before checking; no content-type validation.
- **Expected:** Streaming bounded read with early abort and JSON/text content-type enforcement.
- **Actual:** Memory exhaustion possible; non-JSON content parsed.
- **Remediation:** Stream via `ReadableStreamDefaultReader`, abort above limit, validate content type.
- **PRD:** §6.6.
- **Confidence:** High.

---

### AUD-016 — HIGH — CI E2E job cannot exercise the application

- **Category:** Test reliability
- **Files:** `.github/workflows/ci.yml:27-41`; `tests/e2e/full.spec.ts:3-17`; `playwright.config.ts:13-21`
- **Evidence:** CI sets `NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co` and dummy keys; no real backend, migrations, or seeded demo account.
- **Expected:** E2E validates critical flows or is gated with documented prerequisites.
- **Actual:** Login-dependent tests cannot pass.
- **Impact:** E2E coverage is not enforced.
- **Remediation:** Use seeded ephemeral Supabase credentials via secrets, or gate the job with documented fixture setup.
- **PRD:** §13.3.
- **Confidence:** High.

---

### AUD-017 — HIGH — Listing pages load and analyze every project document

- **Category:** Performance
- **Files:** `src/lib/data/projects.ts:29-33`, `:47-59`; `src/lib/data/folder-detail.ts:40-54`, `:68-94`; `src/lib/data/dashboard.ts:69-96`
- **Evidence:** Full `document` columns are selected and `analyzeThemeJson()` is called for every row with no folder filter in folder detail.
- **Expected:** Bounded queries or precomputed counts.
- **Actual:** O(projects × document size) work per page load.
- **Impact:** Severe latency with thousands of projects.
- **Remediation:** Store `color_count`/`font_family_count` on save; filter by folder; paginate.
- **PRD:** Audit §11 performance expectations.
- **Confidence:** High.

---

### AUD-018 — HIGH — Admin status changes are likely blocked by the profile guard

- **Category:** Administration
- **Files:** `supabase/migrations/20261126000000_initial.sql:322-341`; `src/lib/actions/admin.ts:19-32`
- **Evidence:** `guard_profile_changes` calls `app_is_admin()`, which reads `auth.uid()`. Service-role writes have no user JWT, so `auth.uid()` is NULL and the trigger raises.
- **Expected:** Administrators can promote/demote users.
- **Actual:** UI action likely fails.
- **Remediation:** Allow trusted service-role context or use an RPC that validates the acting user's JWT.
- **PRD:** §3.2, §12.3.
- **Confidence:** Medium-high (not runtime-verified).

---

## C. Complete PRD compliance matrix

| Area | Requirement | Status | Evidence / finding |
|---|---|:---:|---|
| Auth | Registration, login, logout, reset, email verify | PASS/PARTIAL | Implemented; open-redirect gap AUD-013 |
| Auth | Session management, remember-me, sign-out others | PARTIAL | G-13, G-14; proxy fixes present but narrow |
| Auth | Account deletion with ownership transfer | **FAIL** | AUD-003 |
| Roles | Viewer read-only | **FAIL** | AUD-001 |
| Roles | Admin user management | PARTIAL | AUD-018 |
| Workspace | Personal Workspace / Root projects | PASS | terminology aligned in PRD v1.4 |
| Workspace | Unlimited nested folders | **FAIL** | AUD-007 |
| Workspace | Folder move authorization / preview / cycle guard | **FAIL** | AUD-005, AUD-006 |
| Workspace | Effective role inheritance | PARTIAL | AUD-002, AUD-005, AUD-009 |
| Workspace | Independent nested sharing | PARTIAL | RLS supports; member display broken (CD-14) |
| Workspace | Invitations | PARTIAL | AUD-002, duplicate reinvite resets access (CD-13) |
| Workspace | Trash and restoration | PARTIAL | AUD-009, AUD-011, non-atomic CD-12 |
| Projects | Create, duplicate, delete, restore | PASS/PARTIAL | CRUD exists; restore lacks observation sync CD-17 |
| Projects | Autosave, revisions, undo/redo | PARTIAL | AUD-008, AUD-019, F-05 |
| Projects | Concurrent edit protection | **FAIL** | AUD-008 |
| Editor | Settings / Colors / JSON tabs | PARTIAL | A-01 placeholders outside editor; F-05, K-04 |
| Editor | Unknown-property preservation | PASS | `json.ts:75-93`; F-10 palette-filter loss noted |
| Editor | Visual/JSON sync | PARTIAL | F-05 |
| Import | File/paste/URL, analyzer, preview | PARTIAL | AUD-004, AUD-014, AUD-015, F-03 |
| Import | Replace/merge policy | PARTIAL | F-01, F-02, F-03 |
| Import | URL safety | **FAIL** | AUD-004, AUD-014, AUD-015 |
| Color | Canonical library, identity, normalization | PASS/PARTIAL | E-10 opaque 8-digit HEX rejected |
| Color | Identification preview-only | PARTIAL | UI compliant; API defaults to write (E-03) |
| Color | Consensus 3/75%, abstention | **FAIL** | AUD-010 |
| Color | Reference matching, confidence, alternatives | PASS/PARTIAL | E-09 threshold quality unverified |
| Color | Observation lifecycle | **FAIL** | AUD-011 |
| Color | Admin review, suggestions, audit | PARTIAL | E-04 recommendations never populated; E-05 inert setting |
| Color | Privacy of learning data | PASS | Sanitized aggregate evidence only |
| Tools | Contrast, compare, similarity, validation, typography | PASS/PARTIAL | Routes exist; F-04, F-09 diagnostics gaps |
| Activity | Notifications, activity history | PASS | Implemented |
| Admin | Canonical/alias/settings/audit | PARTIAL | E-04, E-05, E-11 |
| Docs | PRD ↔ plan ↔ README ↔ actual code | **FAIL** | L-01, L-02, L-04, L-05, L-06 |

---

## D. Security audit

**Confirmed vulnerabilities:** AUD-001 through AUD-005, AUD-008 through AUD-011, AUD-013 through AUD-015.

**Confirmed weaknesses without direct exploit execution:**
- AUD-007 depth cap.
- AUD-009 soft-deleted folder writability.
- AUD-016 CI E2E nonfunctional.
- CD-11 user enumeration via `find_user_by_email` (`initial.sql:250-266`).
- G-07 host-header-derived auth links (`auth.ts:20-25`, `:67-76`, `:102-106`) — potential.
- G-08 PostgREST filter injection in library search (`library/colors/route.ts:11-25`) — potential.
- G-09 raw DB error messages returned to clients.
- G-12 no rate limiting.
- CD-19 avatar bucket path/content-type validation gaps; exploitability unverified.

**Unverified:**
- Actual hosted database state and applied migrations.
- Runtime RLS behavior.
- Storage bucket dashboard-side size/MIME configuration.
- Open redirect, SSRF, and admin trigger findings were not executed against a live environment; severity is based on code/path analysis.

**Positive security observations:**
- All user tables have RLS enabled; policies target `authenticated`.
- All inspected `SECURITY DEFINER` functions use fixed `search_path`.
- Service-role key is confined to `server-only` modules.
- Administrators do not automatically receive private-project access.
- No SQL injection or dangerous `dangerouslySetInnerHTML` with user data found.
- Next.js Server Actions provide origin checks.

---

## E. Database and RLS audit

| Area | Status | Key evidence |
|---|---|---|
| RLS coverage | PASS | All application tables enabled; no anonymous write policies |
| `folder_members` self-accept | **FAIL** | AUD-002 |
| Folder update / reparent | **FAIL** | AUD-005 |
| Soft-delete policy consistency | **FAIL** | AUD-009, CD-21 |
| Service-role authorization | **FAIL** | AUD-001 |
| `is_admin` protection from clients | PASS | `guard_profile_changes` trigger; service path issue AUD-018 |
| Admin cannot read private projects | PASS | `can_read_project` contains no admin bypass |
| Function `search_path` hygiene | PASS | CD-20 notes one invoker trigger without fixed path |
| Privileged function grants | PASS | Internal RPCs revoked from `authenticated` |
| Foreign keys / unique / partial indexes | PASS | Initial and learning migrations |
| Transactions / races | **FAIL** | AUD-008, CD-12 |
| Revision retention primitive | PASS | `prune_project_revisions` protects initial/head/recent |
| Color privacy | PASS | `admin_color_evidence` exposes aggregates only |

---

## F. Color intelligence audit

| Finding | Severity | Summary |
|---|---|---|
| AUD-010 | HIGH | Conflicting project names do not abstain |
| AUD-011 | HIGH | Observation hard-delete/reinsert on trash cycles |
| E-03 | MEDIUM | Identify API persists without explicit `preview` |
| E-04 | MEDIUM | `naming_recommendations` never populated or actionable |
| E-05 | MEDIUM | `auto_approve_high` setting inert |
| E-06 | MEDIUM | rgb/hsl/bare HEX extraction silently ignored |
| E-07 | MEDIUM | Canonical insert race + post-commit 500 |
| E-08 | LOW | Consensus display-name casing nondeterministic |
| E-09 | POTENTIAL | Reference acceptance threshold permissive |
| E-10 | LOW | `#RRGGBBFF` rejected even when alpha is opaque |
| E-11 | LOW | No admin dictionary management |
| E-12 | POTENTIAL | Digit-bearing reference names can become canonical |
| E-13 | INFO | Edge-case fixture coverage thin |
| E-14 | POTENTIAL | Two OKLCH implementations may diverge |

**Passing areas:** exact-HEX identity, deterministic descriptive fallback, algorithm version, confidence/alternatives plumbing, automatic creation on project save/import/duplicate, no silent canonical rename, supplementary observations excluded from votes, and privacy-safe aggregate evidence.

---

## G. `theme.json` compatibility audit

| Finding | Severity | Summary |
|---|---|---|
| F-01 | CRITICAL | Service-role write authorization bypass (covered by AUD-001) |
| F-02 | MEDIUM | Merge reorders preserved array entries |
| F-03 | MEDIUM | Explicit deletions reported as generic updates; unsafe array replacement not called out |
| F-04 | MEDIUM | Analyzer reports `schemaVersion: null` for numeric `version: 3` |
| F-05 | MEDIUM | JSON editor text desyncs after undo/restore |
| F-06 | MEDIUM | Post-commit failure yields false failure + blocked retry |
| F-07 | MEDIUM | Add-from-library silently duplicates exact HEX |
| F-08 | LOW | Import review lacks before/after detail |
| F-09 | LOW | Validation false positives and no custom-template structure checks |
| F-10 | LOW | Visual palette edits discard malformed entries |
| F-11 | INFO | Fixture set too small for PRD merge verification |

**Passing areas:** parse/serialize errors, unknown-property preservation through `setPath`, recursive object merge, nested structure preservation, and visual/JSON shared state under normal editing.

---

## H. Testing report

**Commands actually executed in this audit:**

| Command | Result |
|---|---|
| `npm.cmd run typecheck` | PASS |
| `npm.cmd run lint` | PASS |
| `npm.cmd test` | PASS — 4 files, 39 tests |
| `npm.cmd run build` | PASS — 41 static pages |
| `npm.cmd run test:e2e` | NOT RUN — writes hosted data, forbidden by audit brief |
| `npm.cmd run test:rls:remote` | NOT RUN — writes fixtures to hosted DB, forbidden |

**Coverage gaps:**
- No multi-user RLS tests.
- No integration tests for server actions or API route authorization.
- No SSRF helper tests.
- No merge edge-case fixtures for empty arrays, nulls, duplicate/missing slugs, or ordering.
- No E2E for invitations/roles, trash restore, stale-save conflict, save-failure retry, account deletion, replace/merge commit, URL import, or duplicate-HEX prompts.
- CI E2E configuration is invalid (AUD-016).
- Hard-coded demo credentials in E2E (J-02).

---

## I. Architecture and performance findings

| ID | Severity | Summary |
|---|---|---|
| H-01/I-08 | MEDIUM | Navigation fetched multiple times per request; duplicate auth calls |
| H-02/A-02 | MEDIUM | 500-row silent truncation in navigation/admin |
| H-03 | MEDIUM | All folders/projects marked editable in UI |
| H-04 | MEDIUM | Revision history loads 100 full documents while collapsed |
| H-05 | MEDIUM | Save/restore lack `revalidatePath`; restore lacks observation sync |
| I-01/I-02/I-06 | HIGH | Full-document listing/analysis (AUD-017) |
| I-04 | MEDIUM | Colors tab fires up to 24 suggestion requests per document change |
| I-05 | MEDIUM | JSON parses whole document per keystroke |
| I-07 | MEDIUM | Sequential observation sync; N+1 service calls |
| I-09 | MEDIUM | Full deep clone on every visual edit |
| I-10 | POTENTIAL | Reference matching can scan full dataset per request |
| H-06 | LOW | Reset preferences does not persist |
| H-07 | LOW | Monolithic project workspace client component |

---

## J. Documentation inconsistencies

| ID | Severity | Summary |
|---|---|---|
| L-01 | MEDIUM | Implementation plan still says “Flat, no nesting” for folders |
| L-02 | MEDIUM | Resolved decisions still described as open; Phase 2 contradiction |
| L-04 | LOW | Plan documents nonexistent API routes and `lib/api/` |
| L-05 | MEDIUM | README recommends `NODE_TLS_REJECT_UNAUTHORIZED=0` |
| L-06 | LOW | README overstates implementation status; E2E prerequisites undocumented |
| K-06 | LOW | Dashboard says “Root-level projects”; PRD terminology is “Root projects” |
| A-03 | LOW | Unused dependencies: `clsx`, `tailwind-merge`, `shadcn`, `jsdom` |

---

## K. Prioritized remediation roadmap

### P0 — Must fix before production
1. **AUD-001** — Enforce write authorization before every service-role mutation. Effort: Medium
2. **AUD-002** — Close `folder_members_self_accept` role escalation. Effort: Small
3. **AUD-003** — Implement account-deletion ownership transfer/soft-delete. Effort: Large
4. **AUD-004** — Authenticate all URL-fetching endpoints. Effort: Small
5. **AUD-005 / AUD-006** — Database-enforced folder moves, cycle guard, permission preview. Effort: Medium
6. **AUD-008** — Atomic save/restore/import compare-and-set. Effort: Medium
7. **AUD-010 / AUD-011** — Fix consensus abstention and observation lifecycle. Effort: Medium

### P1 — Important reliability/security improvements
8. AUD-007 — Remove 50-level folder cap. Effort: Small
9. AUD-009 — Add soft-delete checks to folder-dependent policies. Effort: Small
10. AUD-012 — Replace placeholder creation routes. Effort: Medium
11. AUD-013 — Fix open redirect. Effort: Small
12. AUD-014 / AUD-015 — Harden URL fetch (DNS pinning, bounded stream, content type). Effort: Medium
13. AUD-016 — Repair CI E2E with seeded backend. Effort: Medium
14. AUD-017 — Eliminate full-document listing queries. Effort: Medium
15. AUD-018 — Fix admin status trigger path. Effort: Small
16. L-01/L-02/L-05 — Synchronize docs; remove TLS-bypass advice. Effort: Small

### P2 — Maintainability and performance
17. F-02/F-03/F-04/F-05/F-06/F-07 — Merge, analyzer, sync, and duplicate-HEX fixes. Effort: Medium
18. E-03/E-04/E-05/E-06 — Identification intent, recommendations, approval policy, extraction. Effort: Medium
19. H-01/H-02/H-04/H-05 — Navigation dedupe, pagination, revision payloads, revalidation. Effort: Medium
20. I-04/I-05/I-07/I-09 — Batch/cached suggestions, debounced validation, batched observation writes, structural sharing. Effort: Medium
21. K-01/K-02/K-03/K-04/K-05 — Command menu, ARIA, conflict recovery, Colors tab fidelity, confirmations. Effort: Medium

### P3 — Optional refinements
22. A-03 dependency cleanup; E-08/E-10/E-11/E-12/E-14; F-08/F-09/F-10/F-11; K-06/K-07/K-08; CD-20/CD-21; TLS and storage hardening. Effort: Small–Medium

---

## L. Final verdict

**NOT READY.**

The application has a solid domain architecture and a working local build/test pipeline, but the audit confirmed critical authorization failures that allow read-only users to modify or delete projects, an invitee-to-Owner escalation path, unauthenticated server-side URL fetching, and irreversible account deletion that can destroy other users' shared data. These are blocking production issues independent of the remaining feature and documentation gaps.

Reassessment should occur only after all P0 findings are remediated, regression-tested with multi-user authorization tests, and re-audited against PRD v1.4.

---

## M. Remediation evidence update (30 November 2026)

**Scope of this section:** implementation and verification performed after the read-only audit above. The original findings are preserved unchanged as the historical baseline. Nothing in this section retroactively claims the code was safe at commit `b350bc7`.

**Implementation commits:** `8df51a2` (all phased remediation work) and `e57167c` (SQL backfill fix found by fixture testing). **Plan:** `docs/remediation/REMEDIATION_PLAN.md`, commit `2af07a0`.

### M.1 Evidence actually collected

1. **Code-level checks** — `npm run typecheck`, `npm run lint`, `npm test` (50/50), `npm run build` all pass.
2. **Disposable SQL fixture** — a self-contained PostgreSQL 17.12 cluster was created in the approved temp directory with Supabase-compatible scaffolding (`auth.uid()`, `auth.users`, `anon`/`authenticated`/`service_role` roles, `extensions`, `storage`). All **19 migrations** (12 existing + 7 new) applied cleanly in order. This exposed and led to the fix for an invalid `FROM` reference in `20261208000000_project_counters.sql`.
3. **Disposable security regressions** — **22/22 passed** on that fixture, covering: Viewer denied on save/soft-delete/move via RPC and direct table update; Editor save succeeds and creates a revision; concurrent saves with the same base revision produce one winner and one `40001`/409; pending invitee cannot self-promote and the accept RPC preserves the invited role; folder cycles, trashed-folder moves and unconfirmed private→shared moves are rejected; `anon` cannot execute the save RPC; `find_user_by_email` is denied to `authenticated` and allowed to `service_role`; non-admin cannot set admin status; deletion inventory is owner-scoped.
4. **Linked project migration** — with explicit approval, the 7 new migrations were applied to the linked project via `supabase db push --remote --yes`. Read-only verification confirmed `color_observations.conflict`, `projects.color_count` and `profiles.deletion_pending_at` now exist.
5. **Live flow verification** — a real sign-in to `POST /api/colors/identify` with `hex: "ccc"` returned **HTTP 200** and valid JSON (`#CCCCCC` → "Silver"), resolving the empty-body `response.json()` failure demonstrated after deployment.
6. **SSRF verification** — a live dev-server matrix with a real session confirmed anonymous fetch is rejected before any network call, loopback IPv4/localhost are blocked, plain HTTP and URL credentials are rejected, an unsupported content type is rejected, and paste still works. One external redirect test could not be executed because the public redirect service refuses internal targets; that case is covered deterministically by a new mocked unit suite (`tests/unit/url-fetch.test.ts`) asserting that a redirect to a private address is revalidated and blocked before the second request. Total unit suite: **58/58**; typecheck, lint and build pass.

### M.2 Finding status after remediation

| Finding | Code fix | Fixture evidence | Full-stack evidence | Status |
|---|---|---|---|---|
| AUD-001 | 8 user-scoped definer RPCs with lock order + CAS | Viewer denied, Editor allowed, concurrent CAS conflict | Hosted migrations applied | Remediated in code; PostgREST/JWT rerun outstanding |
| AUD-002 | Accept RPC + role-immutability trigger | Self-promotion blocked, role preserved | Hosted migrations applied | Remediated in code |
| AUD-003 | Two-phase deletion saga + inventory RPC | Inventory owner-scoped | Auth deletion path not exercised | Partially verified; real GoTrue compensation untested |
| AUD-004 | Auth guards on all 5 URL routes; hardened fetch helper | n/a (HTTP layer) | Live auth-before-fetch matrix passed | Remediated in code |
| AUD-005/007/009 | Atomic `move_folder`, cycle trigger, unbounded `folder_role`, soft-delete policies | Cycle/trashed-folder/boundary rejections pass | Hosted migrations applied | Remediated in code; 60-level E2E outstanding |
| AUD-006 | `effective_folder_role()` preview + confirmation gating | Enforcement side tested | Preview UI not E2E-tested | Partially verified |
| AUD-008 | CAS in all save/import/restore RPCs | Concurrent-save test passes | Hosted migrations applied | Remediated in code |
| AUD-010/011 | Primary-only abstention, conflict rows, stable reactivation | 50 unit tests pass | Multi-project dataset not exercised | Remediated in code; dataset verification outstanding |
| AUD-012 | Real New Project / New Folder pages | Build passes | Browser E2E not run | Remediated in code |
| AUD-013 | Same-origin `next` validation | n/a | Redirect E2E not run | Remediated in code |
| AUD-014/015 | Validated-IP Undici connector, per-hop agents, manual redirects, bounded stream, content type | 8 mocked unit tests pass | Live matrix + local HTTPS connector POC pass | Remediated in code; deployed serverless runtime still untested |
| AUD-016 | CI gated to isolated E2E project with env-driven credentials | n/a | Full fixture harness / E2E run not completed | Partially remediated |
| AUD-017 | Materialized counters, paginated + memoized navigation, filtered folder-detail | Build passes | Performance measurement outstanding | Remediated in code |
| AUD-018 | Admin status via definer RPC | Non-admin denial passes | Hosted migrations applied | Remediated in code |
| CD-11 | `find_user_by_email` service-role only | Grant tests pass | Hosted migrations applied | Remediated in code |
| E-03–E-06, F-02–F-07 | Learning intent, recommendations, merge/diff, JSON sync | Unit tests pass | Browser E2E not run | Remediated in code |

### M.3 Revised verdict

**CONDITIONAL — NOT READY for production.** The critical defects that justified the original NOT READY verdict now have code fixes, the new schema is applied to the linked project, and the SQL/RPC behavior passed 22 isolated regression tests. However, the audit standard requires evidence from a full stack: PostgREST direct calls with real role JWTs, browser E2E against an isolated seeded project, and SSRF tests in the deployed runtime. Until those are completed, the findings are recorded as **remediated in code but not fully verified**, not as closed.

Remaining verification work:
1. PostgREST role-JWT regression suite against a disposable full Supabase stack.
2. Browser E2E with the isolated CI fixture (seeded data, no hosted writes).
3. Deployed-serverless-runtime confirmation of the already-passing local SSRF matrix (DNS rebinding and IPv6 forms remain covered only by unit tests).
4. Account-deletion saga against a real Auth instance, including failed-Auth compensation.
5. Re-run the audit checklist against PRD v1.4 and update this verdict with the resulting evidence.

---

## N. Autonomous remediation pass (09 December 2026)

**Scope:** local code, configuration and tests only. No hosted writes, no E2E run, no `test:rls:remote` run. Typecheck, lint, build and all 83 unit tests pass.

### N.1 Fixed in this pass

- **SSRF hex bypass:** `src/lib/server/url-fetch.ts` now expands IPv6 to eight groups and decodes mapped, compatible, 6to4 and Teredo forms before applying the private-range check; unparseable IPv6 fails closed. Six new regression cases in `tests/unit/url-fetch.test.ts`.
- **Post-commit false failures:** save, restore and import handlers no longer report failure (or trigger a CAS-blocked retry) when observation sync, source metadata or activity logging fails after the RPC commits. They return the committed revision plus a warning.
- **Silent rename failure:** `renameProject` asserts an affected row count so RLS-dropped updates no longer report success.
- **Stale admin authorization:** admin actions and workspace purge re-read `is_admin` instead of trusting the five-minute private cache.
- **Admin write reliability:** all service-role aliases, canonical renames and audit inserts in `src/lib/actions/admin.ts` now check database errors before changing review status.
- **Library search injection:** `.or()` filter values are escaped and query length is capped.
- **Folder move confirmation:** a new client form sends `boundaryConfirmed`, so moving into a shared folder no longer always fails. The Workspace breadcrumb now points to `/projects`.
- **Auth deep links:** login and registration honor a validated local `next` path.
- **UX/reliability:** import and revision restore have catch blocks and busy states; error boundaries and a custom 404 were added; settings reset now persists and system theme changes are observed; creation forms show pending state; JSON palette export is exposed; dead placeholder component removed; mojibake corrected.
- **Script safety:** mutating demo/RLS scripts require `DEMO_PROJECT_REF` and an explicit `ALLOW_DESTRUCTIVE_WRITES=1`, so a production `.env.local` cannot be used accidentally. CI now fails when E2E secrets are missing on non-fork events, provisions the test account, and targets the remote project with `--remote=<ref>`.
- **Dependencies:** `undici` is now declared directly, the Node engine floor matches it, and unused packages were removed.

### N.2 Remaining work (not changed here)

- The account-deletion cascade still needs the transactional ownership-transfer/soft-delete RPC plus real-Auth compensation testing (AUD-003).
- Direct PostgREST `UPDATE`/`DELETE` on `projects` still bypasses the write RPCs; closing it needs a migration verified against a disposable stack.
- Folder-move authorization in the database, `deletion_pending_at` enforcement, deletion-saga state guards, duplicate-project boundary consent, and move CAS need migration work and full-stack tests.
- The new `20261212000000_audit_hardening.sql` migration is local only; it has not been pushed to the hosted project.
- PostgREST role-JWT suite, isolated browser E2E and deployed-runtime SSRF verification remain outstanding from §M.2.
