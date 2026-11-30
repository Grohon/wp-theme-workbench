-- R-05 / T-04: recoverable account deletion saga (AUD-003).
--
-- No existing FK cascade is changed by this migration. The tables below store
-- preflight state, a resource inventory, and an audit trail so that the app can
-- show consent before Auth deletion and compensate if Auth deletion fails.
--
-- FK strategy still required before hard-delete can be considered safe (future
-- product-approved migration):
--   * folders.owner_id / projects.creator_id currently ON DELETE CASCADE.
--     Transfer ownership to an accepted Owner/Editor, or soft-delete into Trash
--     with a designated Trash owner, BEFORE auth.admin.deleteUser is called.
--   * folder_members.user_id / notifications.user_id currently CASCADE; these
--     are safe to cascade because they are private to the deleted user.
--   * invited_by, updated_by, deleted_by, created_by, approved_by, reviewed_by,
--     actor_id are ON DELETE SET NULL and preserve shared audit history.
--   * Auth identity deletion cannot be transactionally rolled back. Once Auth
--     deletion succeeds, finalization must be idempotent; never attempt to
--     "undo" it by restoring application rows alone.

alter table public.profiles
  add column if not exists deletion_pending_at timestamptz;

create table if not exists public.account_deletion_state (
  user_id uuid not null,
  state text not null check (state in (
    'active',
    'deletion_pending',
    'app_data_resolved',
    'auth_deleted',
    'verified_complete',
    'compensation_required',
    'manual_intervention',
    'cancelled'
  )),
  inventory jsonb not null default '{}'::jsonb,
  snapshot jsonb not null default '{}'::jsonb,
  requested_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  error text,
  primary key (user_id)
);

-- Intentionally no FK to profiles or auth.users: the audit row must survive
-- the cascading removal of the profile after Auth deletion.
comment on table public.account_deletion_state is
  'Preflight/audit state for the account-deletion saga. No FK to profiles so the audit trail survives Auth deletion.';

alter table public.account_deletion_state enable row level security;

drop policy if exists account_deletion_state_select on public.account_deletion_state;
create policy account_deletion_state_select on public.account_deletion_state for select to authenticated
  using (user_id = auth.uid());

grant select on public.account_deletion_state to authenticated;
grant all on public.account_deletion_state to service_role;

-- ---------------------------------------------------------------------------
-- RLS-safe inventory for the authenticated user. Reads only auth.uid()-owned
-- rows and returns minimal aggregate data (no documents or email addresses).
-- ---------------------------------------------------------------------------
create or replace function public.account_deletion_inventory()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required.';
  end if;

  return jsonb_build_object(
    'folders_owned', (
      select count(*) from public.folders
       where owner_id = v_uid and deleted_at is null
    ),
    'folders_trashed', (
      select count(*) from public.folders
       where owner_id = v_uid and deleted_at is not null
    ),
    'accepted_folder_memberships', (
      select count(*) from public.folder_members
       where user_id = v_uid and status = 'accepted'
    ),
    'pending_invitations', (
      select count(*) from public.folder_members
       where user_id = v_uid and status = 'pending'
    ),
    'projects_created', (
      select count(*) from public.projects
       where creator_id = v_uid and deleted_at is null
    ),
    'projects_trashed', (
      select count(*) from public.projects
       where creator_id = v_uid and deleted_at is not null
    ),
    'notifications', (
      select count(*) from public.notifications where user_id = v_uid
    ),
    'revisions_authored', (
      select count(*) from public.revisions where created_by = v_uid
    ),
    'activities', (
      select count(*) from public.activities where actor_id = v_uid
    ),
    'canonical_colors_created', (
      select count(*) from public.canonical_colors where created_by = v_uid
    ),
    'canonical_colors_approved', (
      select count(*) from public.canonical_colors where approved_by = v_uid
    ),
    'color_aliases_created', (
      select count(*) from public.color_aliases where created_by = v_uid
    ),
    'naming_suggestions_created', (
      select count(*) from public.color_naming_suggestions where created_by = v_uid
    ),
    'naming_suggestions_reviewed', (
      select count(*) from public.color_naming_suggestions where reviewed_by = v_uid
    ),
    'naming_audit_entries', (
      select count(*) from public.color_naming_audit_logs where actor_id = v_uid
    )
  );
end;
$$;

revoke all on function public.account_deletion_inventory() from public, anon;
grant execute on function public.account_deletion_inventory() to authenticated;

-- ---------------------------------------------------------------------------
-- Phase 1: preflight. Idempotent while a request is fresh. Returns the stored
-- inventory so the UI can display exactly what was frozen at consent time.
-- ---------------------------------------------------------------------------
create or replace function public.begin_account_deletion()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_inventory jsonb;
  v_pending timestamptz;
begin
  if v_uid is null then
    raise exception 'Authentication required.';
  end if;

  select deletion_pending_at into v_pending from public.profiles where id = v_uid;
  if not found then
    raise exception 'Profile not found.';
  end if;

  if v_pending is not null and v_pending > pg_catalog.now() - interval '1 hour' then
    select inventory into v_inventory
      from public.account_deletion_state where user_id = v_uid;
    return coalesce(v_inventory, public.account_deletion_inventory());
  end if;

  v_inventory := public.account_deletion_inventory();

  update public.profiles
     set deletion_pending_at = pg_catalog.now()
   where id = v_uid;

  insert into public.account_deletion_state (
    user_id, state, inventory, snapshot, requested_at, updated_at
  ) values (
    v_uid,
    'deletion_pending',
    v_inventory,
    jsonb_build_object('preflight_at', pg_catalog.now()),
    pg_catalog.now(),
    pg_catalog.now()
  )
  on conflict (user_id) do update
       set state = 'deletion_pending',
           inventory = excluded.inventory,
           snapshot = excluded.snapshot,
           requested_at = excluded.requested_at,
           updated_at = excluded.updated_at,
           error = null;

  return v_inventory;
end;
$$;

revoke all on function public.begin_account_deletion() from public, anon;
grant execute on function public.begin_account_deletion() to authenticated;

-- Compensation path available to the user before Auth deletion.
create or replace function public.cancel_account_deletion()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required.';
  end if;

  update public.profiles set deletion_pending_at = null where id = v_uid;
  update public.account_deletion_state
     set state = 'cancelled',
         error = null,
         updated_at = pg_catalog.now()
   where user_id = v_uid;
end;
$$;

revoke all on function public.cancel_account_deletion() from public, anon;
grant execute on function public.cancel_account_deletion() to authenticated;

-- ---------------------------------------------------------------------------
-- Phases 2-4 are service-only: they run after the Auth Admin API call, where
-- there is no user JWT and auth.uid() would be null.
-- ---------------------------------------------------------------------------
create or replace function public.fail_account_deletion(p_user_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id is null then
    raise exception 'User is required.';
  end if;
  update public.account_deletion_state
     set state = 'compensation_required',
         error = left(coalesce(p_reason, 'Auth deletion failed'), 500),
         updated_at = pg_catalog.now()
   where user_id = p_user_id;
end;
$$;

create or replace function public.mark_auth_deleted(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id is null then
    raise exception 'User is required.';
  end if;
  update public.account_deletion_state
     set state = 'auth_deleted',
         updated_at = pg_catalog.now()
   where user_id = p_user_id;
end;
$$;

create or replace function public.complete_account_deletion(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_clean boolean;
begin
  if p_user_id is null then
    raise exception 'User is required.';
  end if;

  select not (
    exists (select 1 from public.folders where owner_id = p_user_id and deleted_at is null)
    or exists (select 1 from public.projects where creator_id = p_user_id and deleted_at is null)
    or exists (
      select 1 from public.folder_members
       where user_id = p_user_id and status = 'accepted'
    )
  ) into v_clean;

  update public.account_deletion_state
     set state = case when v_clean then 'verified_complete' else 'manual_intervention' end,
         error = case when v_clean then null else 'Active owned resources remain after Auth deletion.' end,
         updated_at = pg_catalog.now()
   where user_id = p_user_id;

  return v_clean;
end;
$$;

revoke all on function public.fail_account_deletion(uuid, text) from public, anon, authenticated;
revoke all on function public.mark_auth_deleted(uuid) from public, anon, authenticated;
revoke all on function public.complete_account_deletion(uuid) from public, anon, authenticated;
grant execute on function public.fail_account_deletion(uuid, text) to service_role;
grant execute on function public.mark_auth_deleted(uuid) to service_role;
grant execute on function public.complete_account_deletion(uuid) to service_role;
