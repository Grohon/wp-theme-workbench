# WordPress Theme Workbench

Collaborative editor and analyzer for WordPress `theme.json`.

Product requirements: `.agents/wordpress-theme-workbench-prd.md`  
Implementation plan: `.agents/implementation-plan.md`

## Stack

- Next.js 16 (App Router), React 19, TypeScript (strict)
- Tailwind CSS 4, shadcn/ui
- Supabase: Postgres, Auth, Storage, RLS
- Zod validation, Vitest, Playwright

Deploys to Vercel or any Node.js host. `vercel.json` contains deployment settings only; the application code uses no Vercel-specific runtime APIs.

## Hosted Supabase setup

1. Create a Supabase project at <https://supabase.com/dashboard>. Save the database password.
2. Copy `.env.example` to `.env.local` and fill:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (server-only; never commit)
3. Supabase dashboard -> Authentication -> Providers -> Email: enable, keep email confirmation on.
4. Authentication -> URL Configuration:
   - Site URL: `http://localhost:3000`
   - Redirect URLs: `http://localhost:3000/**` (add production URL when deployed)
5. Configure SMTP under Authentication -> SMTP Settings if invite emails must be delivered.
6. Apply migrations (choose one):
   - CLI: `npm run db:link <YOUR_PROJECT_REF>`, set `SUPABASE_ACCESS_TOKEN` and `SUPABASE_DB_PASSWORD` in `.env.local`, then `npm run db:push`. The script targets the linked hosted project with `--remote`.
   - SQL Editor: paste `supabase/migrations/*.sql` in filename order and run.
7. Verify in Table Editor that tables exist and RLS is enabled. The `avatars` storage bucket is created by the migration.

## Vercel deployment

1. Push the repository to GitHub/GitLab/Bitbucket and import it as a new Vercel project. Vercel detects Next.js automatically; the root directory is the repository root.
2. Keep the build settings from `vercel.json`:
   - Install command: `npm ci`
   - Build command: `npm run build`
3. Add these project environment variables in Vercel (Production, Preview, and Development as needed):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (server-only; never expose it to the browser)
   
   `NEXT_PUBLIC_*` values are inlined at build time, so changing them requires a redeploy. `SUPABASE_ACCESS_TOKEN` and `SUPABASE_DB_PASSWORD` are only needed locally for `npm run db:push`; the running app does not use them.
4. In Supabase -> Authentication -> URL Configuration, set the Site URL to your Vercel deployment URL and add redirect URLs for both the preview and production domains, for example `https://your-app.vercel.app/**` and `https://your-custom-domain.com/**`.
5. Apply all Supabase migrations before the first deploy using the CLI or SQL Editor as described above.
6. Deploy. Server-side Supabase clients read cookies through `next/headers`, which works on Vercel's Node runtime. Remember-me uses a 30-day cookie and sign-out clears it; no server-local session state is required.

The app remains portable: remove `vercel.json` and run `npm ci && npm run build && npm start` on any Node.js host with the same environment variables.

## Local commands

```bash
npm install
npm run dev
npm run typecheck
npm run lint
npm test
npm run build
npm run test:e2e
npm run test:rls:remote
```

`test:rls:remote` verifies RLS directly against a Supabase database without Docker. It creates fixtures in a transaction and rolls them back. Point it only at a dedicated disposable test project via `.env.local`; never run it against production. Certificate verification must stay enabled — do not set `NODE_TLS_REJECT_UNAUTHORIZED=0`. If TLS fails, fix the CA/proxy configuration instead.

Node.js does not include Supabase's private database root CA in its default trust store, so direct `pg` connections can fail with `self-signed certificate in certificate chain` even though the chain is valid (`Supabase Root 2021 CA` → `Supabase Intermediate 2021 CA` → `*.pooler.supabase.com`). Download the root certificate from Supabase Dashboard → Database settings → SSL → Download Certificate, save it as a PEM file outside the repository, and set `NODE_EXTRA_CA_CERTS` to that file before running database scripts:

```bash
export NODE_EXTRA_CA_CERTS=/path/to/supabase-root.crt
```

```powershell
$env:NODE_EXTRA_CA_CERTS = 'C:\path\to\supabase-root.crt'
```

Keep `rejectUnauthorized: true` (or `sslmode=verify-full`) in the client. Disabling TLS verification is not an acceptable workaround.

## E2E and demo scripts

The Playwright suite and the demo/RLS scripts write to Supabase. Point `.env.local` at a dedicated **disposable** project and set:

- `DEMO_PROJECT_REF` — the exact project ref that mutating scripts may target.
- `ALLOW_DESTRUCTIVE_WRITES=1` — explicit opt-in for `create-demo-login.mjs` and `seed-demo-learning.mjs`.
- `E2E_EMAIL` / `E2E_PASSWORD` — credentials for the seeded test user, or the one-time password printed by `create-demo-login.mjs`.

Every mutating script calls `scripts/guard-writes.mjs` and refuses to run unless the project ref in `NEXT_PUBLIC_SUPABASE_URL` matches `DEMO_PROJECT_REF`. This prevents an `.env.local` that points at production from being used by the demo seeders by mistake. CI performs the same check before its isolated E2E job.

## Layout

```
src/
  app/                 routes and route handlers
  components/ui/       shadcn/ui primitives
  lib/
    domain/            pure TypeScript: theme-json, color, access
    server/            Supabase server clients and authorized data access
    supabase/          browser/server/proxy client factories
    api/               Zod request contracts
supabase/migrations/   schema, RLS, seed dictionary
tests/unit/            domain tests
tests/e2e/             critical user flows
```

Domain modules never import Next.js, React, or Supabase. Keep it that way.

## Color intelligence engine

All phases of `.agents/writing-block.md` are implemented. The app bundles the `color-name-list` vocabulary locally (full dataset plus the curated `bestof` subset), uses Culori for perceptual analysis, and preprocesses an indexed reference table at module initialization. Naming resolves in this order: exact canonical HEX, project consensus, exact dictionary name, perceptually matched reference name, then deterministic descriptive fallback. The algorithm version is `1.1.0`. Reference matching is server-side only, so the dataset is not shipped in client bundles.

Naming suggestions include a confidence level, alternatives, and an evidence summary. These appear on the Identify page and in the project Colors tab, which also supports add-from-library and bulk rename/remove. The Admin Center includes naming conflict review, configurable consensus thresholds, reference dataset version tracking, and an audit history for canonical changes.

## Security notes

- RLS is the permission boundary. UI checks are hints only.
- `SUPABASE_SERVICE_ROLE_KEY` is read only in server-only modules.
- Administrators do not automatically gain access to private projects.
- Learning data exposes no private project names, folders, owners, or source JSON.

## Theme

The app uses a developer-workbench visual system: cool neutral surfaces, a single blue accent, Geist Sans for all UI text, tabular numerals for data, themed selection/caret/scrollbars/focus, and a compact density mode. The header has a one-click light/dark toggle; Settings also offers system preference and density controls. Appearance is applied before hydration to avoid a flash, and preferences are stored in the browser.

## Status

Phase 1 feature set is implemented: authentication, protected shell, a virtual workspace tree with nested folders and root-level projects, role-based access with inherited folder permissions, a dashboard with an inline Identify a color tool, project workspace with Settings/Colors/JSON tabs, autosave and revisions with configurable retention, a 30-day Trash with restore, analyzer and import flow, global Color Library with deterministic naming and learning, notifications, activity, settings, account, and Admin Center.

Phase 2 features are implemented: WCAG contrast checker, theme-to-theme comparison at `/compare`, OKLab similarity explorer at `/similar`, validation diagnostics at `/validation`, typography specimen tools at `/typography`, block-specific color editing, palette exports (CSS, SCSS, Tailwind, CSV, JSON), property-level revision comparison, and a per-device session list in Account.

Account settings include last sign-in, active sessions, sign out other sessions, and confirmed account deletion. The JSON tab uses CodeMirror with syntax highlighting, folding, validation, and in-editor search.

The Playwright suite covers desktop and mobile layout/overflow across every route, mobile navigation, auth, folder/project lifecycle, Trash, project editor with autosave, revisions, color suggestions, and bulk palette operations, analyzer/import, color tools including preview-only identification, diagnostics, typography, settings, account, notifications, and access control.

All Color Intelligence Engine phases A–F are complete, and all product-policy decisions in PRD §15 are resolved. Color search filters the locally cached library instantly; navigation links and form submissions show pending indicators so interactions never appear stalled. See `.agents/implementation-plan.md`.
