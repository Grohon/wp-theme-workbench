-- Phase E: naming suggestions, settings, dataset versions, and audit history.

create table if not exists public.color_naming_suggestions (
  id uuid primary key default extensions.gen_random_uuid(),
  hex char(7) not null check (hex ~ '^#[0-9A-F]{6}$'),
  suggested_name text not null,
  naming_source text,
  confidence text check (confidence in ('High', 'Medium', 'Low')),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'deferred')),
  evidence jsonb not null default '{}'::jsonb,
  created_by uuid references public.profiles(id) on delete set null,
  reviewed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists color_naming_suggestions_status_idx
  on public.color_naming_suggestions (status, created_at desc);

create table if not exists public.color_naming_settings (
  id boolean primary key default true check (id),
  consensus_min_projects integer not null default 3 check (consensus_min_projects between 1 and 100),
  consensus_agreement numeric(4,3) not null default 0.750 check (consensus_agreement between 0 and 1),
  auto_approve_high boolean not null default true,
  reference_dataset_version text not null default 'color-name-list@14.86.0',
  updated_at timestamptz not null default now()
);

insert into public.color_naming_settings (id) values (true) on conflict (id) do nothing;

create table if not exists public.color_naming_audit_logs (
  id uuid primary key default extensions.gen_random_uuid(),
  hex char(7),
  action text not null check (action in (
    'created', 'renamed', 'alias_added', 'alias_removed', 'review_status',
    'suggestion_approved', 'suggestion_rejected', 'settings_updated'
  )),
  previous_name text,
  new_name text,
  actor_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists color_naming_audit_logs_created_idx
  on public.color_naming_audit_logs (created_at desc);

create table if not exists public.color_dataset_versions (
  version text primary key,
  entry_count integer not null check (entry_count > 0),
  installed_at timestamptz not null default now()
);

insert into public.color_dataset_versions (version, entry_count)
values ('color-name-list@14.86.0', 32004)
on conflict (version) do nothing;

alter table public.color_naming_suggestions enable row level security;
alter table public.color_naming_settings enable row level security;
alter table public.color_naming_audit_logs enable row level security;
alter table public.color_dataset_versions enable row level security;

drop policy if exists color_naming_suggestions_select on public.color_naming_suggestions;
create policy color_naming_suggestions_select on public.color_naming_suggestions for select to authenticated
  using (public.app_is_admin());

drop policy if exists color_naming_suggestions_admin_write on public.color_naming_suggestions;
create policy color_naming_suggestions_admin_write on public.color_naming_suggestions for all to authenticated
  using (public.app_is_admin())
  with check (public.app_is_admin());

drop policy if exists color_naming_settings_select on public.color_naming_settings;
create policy color_naming_settings_select on public.color_naming_settings for select to authenticated
  using (true);

drop policy if exists color_naming_settings_admin_write on public.color_naming_settings;
create policy color_naming_settings_admin_write on public.color_naming_settings for all to authenticated
  using (public.app_is_admin())
  with check (public.app_is_admin());

drop policy if exists color_naming_audit_logs_select on public.color_naming_audit_logs;
create policy color_naming_audit_logs_select on public.color_naming_audit_logs for select to authenticated
  using (public.app_is_admin());

drop policy if exists color_naming_audit_logs_admin_write on public.color_naming_audit_logs;
create policy color_naming_audit_logs_admin_write on public.color_naming_audit_logs for all to authenticated
  using (public.app_is_admin())
  with check (public.app_is_admin());

drop policy if exists color_dataset_versions_select on public.color_dataset_versions;
create policy color_dataset_versions_select on public.color_dataset_versions for select to authenticated
  using (true);

drop policy if exists color_dataset_versions_admin_write on public.color_dataset_versions;
create policy color_dataset_versions_admin_write on public.color_dataset_versions for all to authenticated
  using (public.app_is_admin())
  with check (public.app_is_admin());

grant select, insert, update, delete on
  public.color_naming_suggestions,
  public.color_naming_settings,
  public.color_naming_audit_logs,
  public.color_dataset_versions
to authenticated;

grant all on
  public.color_naming_suggestions,
  public.color_naming_settings,
  public.color_naming_audit_logs,
  public.color_dataset_versions
to service_role;

-- Direct admin SQL changes are audited when an authenticated actor is present.
create or replace function public.log_canonical_color_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return null;
  end if;
  insert into public.color_naming_audit_logs (hex, action, previous_name, new_name, actor_id)
  values (
    new.hex,
    case when old.name is distinct from new.name then 'renamed' else 'review_status' end,
    old.name,
    new.name,
    auth.uid()
  );
  return null;
end;
$$;

drop trigger if exists trg_log_canonical_color_change on public.canonical_colors;
create trigger trg_log_canonical_color_change
  after update of name, review_status on public.canonical_colors
  for each row execute function public.log_canonical_color_change();
