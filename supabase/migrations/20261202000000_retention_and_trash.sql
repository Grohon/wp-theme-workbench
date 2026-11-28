-- Product policy: 30-day trash recovery and admin-configurable revision retention.

alter table public.folders
  add column if not exists deleted_at timestamptz,
  add column if not exists deleted_by uuid references public.profiles(id) on delete set null;

alter table public.projects
  add column if not exists deleted_by uuid references public.profiles(id) on delete set null,
  add column if not exists deleted_folder_id uuid references public.folders(id) on delete set null;

create index if not exists folders_deleted_at_idx on public.folders (deleted_at);
create index if not exists projects_deleted_at_idx on public.projects (deleted_at);
create index if not exists projects_deleted_folder_idx on public.projects (deleted_folder_id);

-- Soft-deleted folders are hidden from ordinary reads and writes.
drop policy if exists folders_select on public.folders;
create policy folders_select on public.folders for select to authenticated
  using (deleted_at is null and (owner_id = auth.uid() or public.folder_role(id, auth.uid()) is not null));

drop policy if exists folders_update on public.folders;
create policy folders_update on public.folders for update to authenticated
  using (deleted_at is null and owner_id = auth.uid())
  with check (deleted_at is null and owner_id = auth.uid());

drop policy if exists folders_delete on public.folders;
create policy folders_delete on public.folders for delete to authenticated
  using (deleted_at is not null and owner_id = auth.uid());

create table if not exists public.retention_settings (
  id boolean primary key default true check (id),
  trash_days integer not null default 30 check (trash_days between 1 and 365),
  max_revisions integer not null default 100 check (max_revisions between 10 and 1000),
  revision_days integer not null default 90 check (revision_days between 1 and 3650),
  protect_initial boolean not null default true,
  protect_recent integer not null default 10 check (protect_recent between 0 and 100),
  updated_at timestamptz not null default now()
);

insert into public.retention_settings (id) values (true) on conflict (id) do nothing;

alter table public.retention_settings enable row level security;

drop policy if exists retention_settings_select on public.retention_settings;
create policy retention_settings_select on public.retention_settings for select to authenticated
  using (true);

drop policy if exists retention_settings_admin_write on public.retention_settings;
create policy retention_settings_admin_write on public.retention_settings for all to authenticated
  using (public.app_is_admin())
  with check (public.app_is_admin());

grant select, insert, update, delete on public.retention_settings to authenticated;
grant all on public.retention_settings to service_role;

-- Server-only maintenance functions.
create or replace function public.prune_project_revisions(p_project_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_max integer;
  v_days integer;
  v_protect_recent integer;
  v_protect_initial boolean;
  v_head uuid;
  v_deleted integer;
begin
  select max_revisions, revision_days, protect_recent, protect_initial
    into v_max, v_days, v_protect_recent, v_protect_initial
    from public.retention_settings where id = true;

  select head_revision_id into v_head from public.projects where id = p_project_id;

  with ranked as (
    select id,
           row_number() over (order by created_at desc, id desc) as recent_rank,
           row_number() over (order by created_at asc, id asc) as oldest_rank
      from public.revisions
     where project_id = p_project_id
  ), keep as (
    select id from ranked where recent_rank <= greatest(coalesce(v_max, 100), coalesce(v_protect_recent, 10))
    union
    select id from ranked where oldest_rank = 1 and coalesce(v_protect_initial, true)
    union
    select id from public.revisions
     where project_id = p_project_id
       and created_at >= now() - make_interval(days => coalesce(v_days, 90))
    union
    select v_head where v_head is not null
  )
  delete from public.revisions r
   where r.project_id = p_project_id
     and not exists (select 1 from keep where keep.id = r.id);

  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.prune_project_revisions(uuid) from public, anon, authenticated;
grant execute on function public.prune_project_revisions(uuid) to service_role;

create or replace function public.purge_deleted_workspace()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_days integer;
  v_projects integer;
  v_folders integer;
begin
  select trash_days into v_days from public.retention_settings where id = true;
  v_days := coalesce(v_days, 30);

  delete from public.projects
   where deleted_at is not null
     and deleted_at < now() - make_interval(days => v_days);
  get diagnostics v_projects = row_count;

  delete from public.folders
   where deleted_at is not null
     and deleted_at < now() - make_interval(days => v_days);
  get diagnostics v_folders = row_count;

  return v_projects + v_folders;
end;
$$;

revoke all on function public.purge_deleted_workspace() from public, anon, authenticated;
grant execute on function public.purge_deleted_workspace() to service_role;
