# WordPress Theme Workbench — Implementation Plan

**Status:** Implemented; Color Intelligence Engine Phases A–F complete  
**Date:** 28 November 2026  
**Source:** `.agents/wordpress-theme-workbench-prd.md` §13 Phase 1, §14 acceptance criteria  
**Stack decision:** Next.js App Router + TypeScript + Tailwind + shadcn/ui + Supabase (Postgres, Auth, Storage, RLS) + Zod. Vercel is a deployment target, not a dependency — keep all code portable to any Node.js host.

---

## 1. Architecture decisions

### 1.1 Layering

```
app/                    # Next.js routes, server components, route handlers
components/             # UI primitives (shadcn/ui) and feature components
lib/
  domain/               # PURE TypeScript. No React, no Supabase, no Next.
    theme-json/         # parse, validate, analyze, merge, diff, editing ops
    color/              # normalize, OKLCH, dictionary, naming engine, learning
    access/             # role/permission rules mirrored from RLS for UI hints
  server/               # Supabase clients, service-role writes, auth guards
  api/                  # Zod contracts, response helpers
  hooks/                # client-side editor state, autosave, undo/redo
supabase/migrations/    # schema, functions, RLS, seed dictionary
tests/
  unit/                 # Vitest — domain layer
  e2e/                  # Playwright — critical flows
```

Hard rule: domain modules import nothing from `next`, `@supabase`, or React. They take data in, return data out. This keeps naming/merge/analyze testable and reusable.

### 1.2 Client vs server responsibility

- **Server Components** fetch initial page data via anon-key client + RLS. No secrets exposed.
- **Route Handlers** (`app/api/**`) own all mutations and any service-role work (learning observations, canonical writes, URL fetch). Every handler validates input with Zod and re-checks permission server-side. UI checks are hints only.
- **Server Actions** only for simple form mutations that do not need a typed API response; if in doubt, use a route handler.
- **Supabase service-role key** used only in `lib/server/*` modules, never in client bundles, never in `NEXT_PUBLIC_*` env vars.

### 1.3 Authentication

- Supabase Auth: email/password, email verification, password reset, in-app profile table.
- `middleware.ts` refreshes sessions and redirects unauthenticated users from `(app)` routes. Also enforce auth inside every route handler.
- PostgREST change to profile fields only via server handlers; `profiles.is_admin` is server-controlled, never client-updatable.

---

## 2. Data model (Supabase Postgres)

### 2.1 Tables

| Table | Key columns | Notes |
|---|---|---|
| `profiles` | `id uuid PK → auth.users`, email, first_name, last_name, display_name, avatar_preference, avatar_url, is_admin bool, created_at, last_login_at | Public read of safe fields only; `is_admin` writable by admin handlers only. |
| `folders` | `id uuid PK`, owner_id, name, created_at, updated_at | Flat, no nesting. |
| `folder_members` | `folder_id`, `user_id`, role (`owner`/`editor`/`viewer`), status (`pending`/`accepted`/`declined`/`revoked`/`expired`), invited_by, timestamps; `UNIQUE(folder_id,user_id)` | One row per invitation; access only when `status='accepted'`. |
| `projects` | `id uuid PK`, creator_id, folder_id nullable, name, description, document jsonb, theme_name, theme_version, schema_version, source_type, source_url, created_at, updated_at, updated_by, head_revision_id, deleted_at | `folder_id NULL` = private project. Soft delete via `deleted_at`. `document` is the single source of truth. |
| `revisions` | `id uuid PK`, project_id, document jsonb, kind, summary, created_by, created_at | Kinds: `created`, `import_replace`, `merge`, `edit`, `restored`. Initial revision always kept. |
| `canonical_colors` | `hex char(7) PK`, name, slug UNIQUE, naming_type (`standard`/`descriptive`), aliases text[], source, algorithm_version, review_status, created_at, updated_at | One record per exact normalized HEX. HEX immutable. |
| `color_observations` | `id uuid PK`, project_id, hex, name, is_primary bool, source_kind, source_path, active bool, observed_at | Active learning snapshot. Admin view hides project/owner identifiers. |
| `naming_dictionary` | `hex`, name, slug, source (`css`/`curated`), UNIQUE(hex,name) | CSS named colors + curated vocabulary. |
| `naming_recommendations` | `id`, hex, suggested_name, evidence jsonb, status, reviewed_by, created_at | Admin review queue; no silent canonical rename. |
| `activities` | `id`, actor_id, project_id?, folder_id?, event_type, summary, metadata jsonb, created_at | Grouped by editing session; no per-keystroke rows. |
| `notifications` | `id`, user_id, type, payload jsonb, read_at, created_at | Invitations, role changes, security events, conflicts. |

### 2.2 Constraints and indexes

- Partial unique index: one **active primary** observation per `(project_id, hex)`:
  `UNIQUE INDEX ... ON color_observations(project_id, hex) WHERE is_primary AND active`.
- `projects(folder_id)`, `projects(creator_id)`, `revisions(project_id, created_at DESC)`, `activities(created_at DESC)`, `notifications(user_id, read_at)`.
- GIN on `canonical_colors.aliases` for alias search; trigram index on name/slug for command-menu search if needed.
- Zod validates every document write, but **unknown properties are preserved** — validation is structural, not a whitelist rewrite.

### 2.3 RLS design

Security-definer helper functions with fixed `search_path` avoid recursive policies:

- `public.app_is_admin()` → bool from `profiles.is_admin`
- `public.folder_role(folder_id, user_id)` → role or NULL, only for accepted members
- `public.can_read_project(project_id)` / `public.can_write_project(project_id)`

Policies:
- Private project: read/write only `creator_id = auth.uid()` and `deleted_at IS NULL`.
- Folder project: read if accepted member (viewer+); write if editor/owner; delete per role.
- Folders: read for owner/accepted members; write/rename/delete owner only; member management owner only.
- `canonical_colors`, `naming_dictionary`: authenticated read; write admin only.
- `color_observations`, `naming_recommendations`: **no direct client write**. Writes via service-role handlers; ordinary users cannot read rows. Admin sees only a sanitized view (hex, name, source category, counts) — never project names, folder names, owners, or source documents.
- Administrator role does **not** grant project access. No admin bypass policy.
- Storage bucket `avatars`: users may write only `avatars/<their uid>/...`; public/authenticated read per preference.

---

## 3. Domain layer details

### 3.1 theme-json module

- Permissive Zod schema with `.passthrough()` at every known object level; store raw document as `Json`.
- Editing operations clone the document and write only recognized paths (`settings.layout.contentSize`, `settings.typography.fontFamilies`, etc.). Unknown keys survive.
- `analyze(document) → ThemeAnalysis`: validity/parse errors, schema version, layout, solid color count, font families, typography, spacing, gradients, duotones, unknown-property warnings.
- `merge(base, incoming) → { document, diff }`: recursive object merge; imported primitives win; arrays with stable ids (`slug`, then `name`, then `id`) merge by id; id-less arrays replaced by imported array; unrelated base keys preserved. Diff lists `added`, `updated`, `preserved`, `removed` for the review screen. Validate against representative WP `theme.json` fixtures before release.
- `replace(base, incoming)` returns explicit removal/addition summary.

### 3.2 color module

- `normalizeHex(input)` accepts `fff`, `#fff`, `ffffff`, `#ffffff` → `#FFFFFF`; rejects/flags non-opaque and unsupported CSS forms without converting them.
- `rgbToOklch` / `oklchToRgb` pure functions; used for classification and similarity only — never identity.
- Pipeline per §8.5: exact HEX lookup → primary evidence consensus → standard dictionary → deterministic OKLCH descriptive name → uniqueness check → persist with `algorithm_version`.
- Consensus draft defaults (§15 open item): require ≥3 distinct project votes, ≥75% agreement, valid non-functional name; otherwise provisional + admin queue. Configurable in a settings table, to be calibrated with fixtures.
- Functional labels (`Primary`, `Accent`, `Background`, `Main Text`, …) rejected as canonical descriptive names; kept as project names/contextual aliases only.
- No numbered suffixes. Collision fallback: more specific natural qualifier from OKLCH (e.g. `Warm`, `Cool`, `Deep`, `Pale`, `Vivid`, `Muted`); if still ambiguous, deterministic provisional name flagged for admin review.
- Extraction walks palette entries, gradients/stops, duotones/stops, global styles, block styles, and `var:preset|color|slug` (resolved against palette). Classify primary (named palette entry, manual project edit) vs supplementary (everything else) with `source_kind`/`source_path`. One active primary vote per project per HEX; revisions and repeats do not add votes.
- Learning writes are triggered on committed project saves/deletes via service-role handlers, replacing the project's prior active observation atomically.

---

## 4. API surface

All routes: Zod input validation, server-side auth/permission check, typed errors.

| Route | Purpose |
|---|---|
| `GET/POST /api/projects` | List (RLS-filtered), create from scratch/import/duplicate |
| `GET/PATCH/DELETE /api/projects/[id]` | Read, rename, metadata, soft delete |
| `PUT /api/projects/[id]/save` | Autosave with `baseRevisionId`; 409 on stale editor |
| `GET/POST /api/projects/[id]/revisions` | List, restore (new revision, history preserved) |
| `GET/POST /api/folders`, `PATCH/DELETE /api/folders/[id]` | Folder CRUD |
| `GET/POST/PATCH/DELETE /api/folders/[id]/members` | Invite, change role, remove |
| `POST /api/invitations/[id]/accept|decline` | Invitation lifecycle |
| `POST /api/analyze` | Standalone analysis (paste/file/url) |
| `POST /api/import/preview`, `POST /api/import/commit` | Diff preview + atomic commit with revision |
| `POST /api/colors/identify` | Name a HEX; auto-create canonical record |
| `GET /api/library/colors`, `GET /api/library/colors/[hex]` | Library browse/detail |
| `GET /api/search?q=` | Command menu: projects, folders, colors, names, slugs, HEX |
| `GET /api/activity`, `GET/POST /api/notifications` | Activity feed, notification center |
| `GET/PATCH /api/admin/*` | Users, canonical colors, intelligence queue, settings |

URL import safety (`/api/analyze`, `/api/import/*`): HTTPS only, DNS resolve + block private/loopback/link-local/metadata ranges, disable unsafe redirects (re-validate each hop), max payload size, timeout, JSON content-type check. Store source URL as snapshot metadata only.

---

## 5. UI structure

Routes:
- `(auth)/login`, `register`, `verify`, `forgot-password`, `reset-password`
- `(app)/dashboard`
- `(app)/projects`, `(app)/projects/new`, `(app)/projects/[id]?tab=settings|colors|json`
- `(app)/folders/[id]`, `(app)/shared`, `(app)/library/colors/[hex]`
- `(app)/notifications`, `(app)/settings`, `(app)/account`, `(app)/admin/*`

Shell: collapsible persistent sidebar (expansion persisted in localStorage), responsive drawer on small screens, Ctrl/Cmd+K command menu, global save-status indicator.

Project editor:
- Server-rendered initial document; client editor store with undo/redo stack.
- Debounced autosave 1–2s with Saving/Saved/Save-failed states; failed saves retain local edits and offer retry.
- `baseRevisionId` sent on save; 409 triggers conflict dialog showing who/when, with reload/review path — no silent overwrite.
- Settings tab: collapsible sections, inline edits, layout width-difference labeled as calculated, not actual CSS gutter.
- Colors tab: palette grid + table, search/filter, canonical-match badge, add from library, identify HEX, custom color, duplicate-HEX handling prompt, bulk operations, copy JSON.
- JSON tab: CodeMirror 6 (lighter than Monaco), formatting, inline validation errors, search, copy/download, unsaved marker. Visual and JSON edits share the same document state.

Shadcn/ui + Tailwind; dark/light/system + compact/comfortable density via CSS variables and a persisted preference. Keyboard navigation and ARIA on all interactive widgets.

---

## 6. Phase 0 — scaffolding (first milestone)

1. `git init`, `.gitignore`, README, env template (`.env.example`).
2. `create-next-app` with TypeScript strict, Tailwind, ESLint; shadcn/ui init; Vitest + Playwright config.
3. Supabase CLI local stack; base migrations for extensions (`pgcrypto`, `pg_trgm`), helper functions, tables, indexes, RLS policies, seed CSS dictionary.
4. CI: typecheck, lint, unit tests on PR; local Supabase + Playwright for E2E on main.
5. Domain layer skeletons with fixtures from real WordPress `theme.json` samples (include unknown props, gradients, duotone, block styles, preset refs).

**Exit criteria:** app boots locally, migrations apply cleanly, RLS policy tests pass (anon/authenticated/admin cases), domain tests green.

---

## 7. Phase 1 delivery order

| Step | Scope | Exit criteria |
|---|---|---|
| 1A | Auth, profiles, app shell, dashboard skeleton, settings/account shell | Register/login/verify/reset work; sidebar + command menu navigate; RLS blocks unauthenticated reads |
| 1B | Projects, folders, permissions, invitations, movement, soft delete | §14.1 acceptance criteria pass, including pending-invite isolation |
| 1C | theme.json domain: analyze, Settings tab, JSON tab, autosave, revisions, conflict detection | Visual ↔ JSON sync; unknown props survive; stale save blocked (§14.2, §14.4) |
| 1D | Import: file/URL/paste, standalone analyzer, replace/merge preview + commit, SSRF guard | §14.2 import criteria pass; merge fixture suite green |
| 1E | Global Color Library, naming engine, extraction + learning, admin review/tools | §14.3 criteria pass; determinism tests; no private metadata leaks |
| 1F | Activity, notifications, admin center polish, responsive/a11y pass, README runbook | Full §14 checklist green; Playwright E2E on critical paths |

Phase 2 (comparison, WCAG, typography preview, advanced validation/diffs) stays out of scope.

---

## 8. Proposed defaults for open PRD decisions (§15)

1. **Movement:** Owners may move projects between My Projects and folders they own. Editors may edit/delete but not move across permission boundaries. Any private → shared move requires an explicit confirmation warning. *Needs product sign-off.*
2. **Deletion:** soft delete with 30-day recovery; owner/editor can restore within window; scheduled purge after. Never hard-delete immediately.
3. **Learning thresholds:** ≥3 distinct active project votes, ≥75% agreement, valid appearance-based name; otherwise provisional + admin review. Calibrate on fixtures before enabling auto-apply.
4. **Name collisions:** natural OKLCH-derived qualifiers first; if still ambiguous, deterministic provisional name flagged for review — no digits, no random tokens.
5. **Revision retention:** keep last 100 revisions per project and all revisions from last 90 days, whichever is greater; always protect initial and most recent 10. Admin-configurable.

---

## 9. Risks and mitigations

| Risk | Mitigation |
|---|---|
| RLS recursion / policy gaps | security-definer helpers with fixed `search_path`; dedicated RLS test matrix per table and role |
| Unknown JSON properties lost | `.passthrough()` schemas; mutation only on recognized paths; fixture assertions on byte-level key preservation |
| Merge semantics wrong for WP arrays | slug-based merge with fixture suite from real themes; review diff before commit |
| Naming nondeterminism | versioned algorithm, pure functions, snapshot tests; admin curation is the only override |
| Private data leak through learning | no client access to observations; sanitized admin view; E2E leak tests |
| SSRF via URL import | HTTPS + DNS/IP allowlist checks + redirect revalidation + size/time limits |
| Save conflicts / lost edits | `baseRevisionId` optimistic concurrency, 409 dialog, local pending edits retained |
| Vendor lock-in | no Vercel-only APIs; standard Node runtime, env vars, and Supabase HTTP APIs only |

---

## 10. Next action

All implementation phases are complete. The remaining work is product-policy confirmation for deletion recovery and revision retention defaults in PRD §15.

Note: Context7 documentation lookups failed with `Invalid API key`; package documentation was verified directly from npm and the installed packages instead.
