# WordPress Theme Workbench

Collaborative editor and analyzer for WordPress `theme.json`.

Product requirements: `.agents/wordpress-theme-workbench-prd.md`  
Implementation plan: `.agents/implementation-plan.md`

## Stack

- Next.js 16 (App Router), React 19, TypeScript (strict)
- Tailwind CSS 4, shadcn/ui
- Supabase: Postgres, Auth, Storage, RLS
- Zod validation, Vitest, Playwright

No Vercel-specific APIs. Deploys to any Node.js host.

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
   - CLI: `npm run db:link otshpsutktbrqvsyceud`, set `SUPABASE_ACCESS_TOKEN` and `SUPABASE_DB_PASSWORD` in `.env.local`, then `npm run db:push`. The script targets the linked hosted project with `--remote`.
   - SQL Editor: paste `supabase/migrations/*.sql` in filename order and run.
7. Verify in Table Editor that tables exist and RLS is enabled. The `avatars` storage bucket is created by the migration.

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

`test:rls:remote` verifies RLS directly against the linked hosted database without Docker. It creates fixtures in a transaction and rolls them back. It reads credentials from `.env.local`. If a corporate TLS proxy breaks certificate validation, set `NODE_TLS_REJECT_UNAUTHORIZED=0` for that command only.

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

## Security notes

- RLS is the permission boundary. UI checks are hints only.
- `SUPABASE_SERVICE_ROLE_KEY` is read only in server-only modules.
- Administrators do not automatically gain access to private projects.
- Learning data exposes no private project names, folders, owners, or source JSON.

## Theme

The app uses a developer-workbench visual system: cool neutral surfaces, a single blue accent, Geist Sans for all UI text, tabular numerals for data, themed selection/caret/scrollbars/focus, and a compact density mode. Appearance and density preferences are stored in the browser via Settings.

## Status

Phase 1 feature set is implemented: authentication, protected shell, folders/projects with role-based access, project workspace with Settings/Colors/JSON tabs, autosave and revisions, analyzer and import flow, global Color Library with deterministic naming and learning, notifications, activity, settings, account, and Admin Center.

Phase 2 progress: WCAG contrast checker is available as a standalone page and inside the Colors tab. It reports AA/AAA normal and large-text results and suggests lightness-only foreground adjustments. Theme-to-theme comparison is available at `/compare`, comparing two projects, pasted documents, or safe HTTPS URLs with a property-level diff. The OKLab-based similarity explorer at `/similar` ranks canonical library colors by perceptual distance while keeping exact HEX identities separate.

Not yet covered: detailed per-device session list and remaining Phase 2 features. Account settings include last sign-in, sign out other sessions, and confirmed account deletion. The JSON tab uses CodeMirror with syntax highlighting, folding, validation, and in-editor search. Revision history supports property-level comparison and restore. See `.agents/implementation-plan.md` and PRD §13.
