-- Phase 0 initial schema for WordPress Theme Workbench.
-- Hosted Supabase: run this file in order in the SQL Editor, or use `npm run db:push`.

create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_trgm with schema extensions;

-- ---------------------------------------------------------------------------
-- Trigger helper
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  first_name text not null default '',
  last_name text not null default '',
  display_name text,
  avatar_preference text not null default 'initials'
    check (avatar_preference in ('gravatar', 'upload', 'initials')),
  avatar_url text,
  is_admin boolean not null default false,
  created_at timestamptz not null default now(),
  last_login_at timestamptz
);

create table if not exists public.folders (
  id uuid primary key default extensions.gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.folder_members (
  folder_id uuid not null references public.folders(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('owner', 'editor', 'viewer')),
  status text not null check (status in ('pending', 'accepted', 'declined', 'revoked', 'expired')),
  invited_by uuid references public.profiles(id) on delete set null,
  invited_at timestamptz not null default now(),
  responded_at timestamptz,
  primary key (folder_id, user_id)
);

create table if not exists public.projects (
  id uuid primary key default extensions.gen_random_uuid(),
  creator_id uuid not null references public.profiles(id) on delete cascade,
  folder_id uuid references public.folders(id) on delete set null,
  name text not null check (char_length(name) between 1 and 160),
  description text,
  document jsonb not null default '{}'::jsonb,
  theme_name text,
  theme_version text,
  schema_version text,
  source_type text not null default 'scratch'
    check (source_type in ('scratch', 'file', 'url', 'paste', 'duplicate')),
  source_url text,
  head_revision_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null,
  deleted_at timestamptz
);

create table if not exists public.revisions (
  id uuid primary key default extensions.gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  document jsonb not null,
  kind text not null check (kind in ('created', 'edit', 'import_replace', 'merge', 'restored')),
  summary text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.projects
  drop constraint if exists projects_head_revision_id_fkey;
alter table public.projects
  add constraint projects_head_revision_id_fkey
  foreign key (head_revision_id) references public.revisions(id) on delete set null;

create table if not exists public.canonical_colors (
  hex char(7) primary key check (hex ~ '^#[0-9A-F]{6}$'),
  name text not null,
  slug text not null unique,
  naming_type text not null check (naming_type in ('standard', 'descriptive')),
  aliases text[] not null default '{}',
  source text,
  algorithm_version text not null,
  review_status text not null default 'approved'
    check (review_status in ('approved', 'provisional', 'needs_review')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.color_observations (
  id uuid primary key default extensions.gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  hex char(7) not null references public.canonical_colors(hex) on delete cascade,
  name text,
  is_primary boolean not null default false,
  source_kind text not null check (
    source_kind in (
      'palette', 'gradient', 'duotone', 'global_style',
      'block_style', 'preset_reference', 'other'
    )
  ),
  source_path text not null,
  active boolean not null default true,
  observed_at timestamptz not null default now()
);

create unique index if not exists color_observations_one_active_primary
  on public.color_observations (project_id, hex)
  where is_primary and active;

create table if not exists public.naming_dictionary (
  hex char(7) not null,
  name text not null,
  slug text not null,
  source text not null check (source in ('css', 'curated')),
  primary key (hex, name)
);

create table if not exists public.naming_recommendations (
  id uuid primary key default extensions.gen_random_uuid(),
  hex char(7) not null,
  suggested_name text not null,
  evidence jsonb not null default '{}'::jsonb,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'rejected')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.activities (
  id uuid primary key default extensions.gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  project_id uuid references public.projects(id) on delete cascade,
  folder_id uuid references public.folders(id) on delete cascade,
  event_type text not null,
  summary text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default extensions.gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  payload jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Access helper functions (defined after tables so SQL bodies can resolve them)
-- ---------------------------------------------------------------------------

create or replace function public.app_is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.is_admin from public.profiles p where p.id = auth.uid()),
    false
  );
$$;

create or replace function public.folder_role(p_folder_id uuid, p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select m.role
  from public.folder_members m
  where m.folder_id = p_folder_id
    and m.user_id = p_user_id
    and m.status = 'accepted'
  limit 1;
$$;

create or replace function public.can_read_project(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.projects p
    where p.id = p_project_id
      and p.deleted_at is null
      and (
        (p.folder_id is null and p.creator_id = auth.uid())
        or (
          p.folder_id is not null
          and public.folder_role(p.folder_id, auth.uid()) in ('owner', 'editor', 'viewer')
        )
      )
  );
$$;

create or replace function public.can_write_project(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.projects p
    where p.id = p_project_id
      and p.deleted_at is null
      and (
        (p.folder_id is null and p.creator_id = auth.uid())
        or (
          p.folder_id is not null
          and public.folder_role(p.folder_id, auth.uid()) in ('owner', 'editor')
        )
      )
  );
$$;

create or replace function public.find_user_by_email(p_email text)
returns table (id uuid, display_name text, avatar_url text)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.id,
    coalesce(nullif(p.display_name, ''), trim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, ''))),
    p.avatar_url
  from public.profiles p
  where lower(p.email) = lower(trim(p_email));
$$;

revoke all on function public.find_user_by_email(text) from public, anon;
grant execute on function public.find_user_by_email(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------

create index if not exists folders_owner_idx on public.folders (owner_id);
create index if not exists folder_members_user_idx on public.folder_members (user_id);
create index if not exists projects_folder_idx on public.projects (folder_id);
create index if not exists projects_creator_idx on public.projects (creator_id);
create index if not exists revisions_project_created_idx
  on public.revisions (project_id, created_at desc);
create index if not exists activities_created_idx on public.activities (created_at desc);
create index if not exists notifications_user_read_idx on public.notifications (user_id, read_at);
create index if not exists observations_hex_idx on public.color_observations (hex);
create index if not exists canonical_aliases_idx on public.canonical_colors using gin (aliases);

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

drop trigger if exists trg_folders_updated_at on public.folders;
create trigger trg_folders_updated_at before update on public.folders
  for each row execute function public.set_updated_at();

drop trigger if exists trg_projects_updated_at on public.projects;
create trigger trg_projects_updated_at before update on public.projects
  for each row execute function public.set_updated_at();

drop trigger if exists trg_canonical_colors_updated_at on public.canonical_colors;
create trigger trg_canonical_colors_updated_at before update on public.canonical_colors
  for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, first_name, last_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'first_name', ''),
    coalesce(new.raw_user_meta_data ->> 'last_name', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.guard_profile_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.is_admin is distinct from old.is_admin and not public.app_is_admin() then
    raise exception 'is_admin is administrator-controlled';
  end if;
  if new.email is distinct from old.email and not public.app_is_admin() then
    raise exception 'email is managed by Supabase Auth';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_profile_changes on public.profiles;
create trigger trg_guard_profile_changes before update on public.profiles
  for each row execute function public.guard_profile_changes();

-- ---------------------------------------------------------------------------
-- Sanitized administrator view of learning evidence (no private project data)
-- ---------------------------------------------------------------------------

create or replace function public.admin_color_evidence(p_hex char(7) default null)
returns table (hex char(7), name text, source_kind text, project_votes bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select o.hex, o.name, o.source_kind, count(distinct o.project_id) as project_votes
  from public.color_observations o
  where public.app_is_admin()
    and o.active
    and o.is_primary
    and (p_hex is null or o.hex = p_hex)
  group by o.hex, o.name, o.source_kind;
$$;

revoke all on function public.admin_color_evidence(char(7)) from public, anon, authenticated;
grant execute on function public.admin_color_evidence(char(7)) to authenticated;

-- ---------------------------------------------------------------------------
-- Grants (RLS still controls which rows are visible)
-- ---------------------------------------------------------------------------

grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.profiles,
  public.folders,
  public.folder_members,
  public.projects,
  public.revisions,
  public.canonical_colors,
  public.color_observations,
  public.naming_dictionary,
  public.naming_recommendations,
  public.activities,
  public.notifications,
  public.app_settings
to authenticated;

grant all on
  public.profiles,
  public.folders,
  public.folder_members,
  public.projects,
  public.revisions,
  public.canonical_colors,
  public.color_observations,
  public.naming_dictionary,
  public.naming_recommendations,
  public.activities,
  public.notifications,
  public.app_settings
to service_role;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.folders enable row level security;
alter table public.folder_members enable row level security;
alter table public.projects enable row level security;
alter table public.revisions enable row level security;
alter table public.canonical_colors enable row level security;
alter table public.color_observations enable row level security;
alter table public.naming_dictionary enable row level security;
alter table public.naming_recommendations enable row level security;
alter table public.activities enable row level security;
alter table public.notifications enable row level security;
alter table public.app_settings enable row level security;

-- profiles
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.app_is_admin());

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- folders
drop policy if exists folders_select on public.folders;
create policy folders_select on public.folders for select to authenticated
  using (owner_id = auth.uid() or public.folder_role(id, auth.uid()) is not null);

drop policy if exists folders_insert on public.folders;
create policy folders_insert on public.folders for insert to authenticated
  with check (owner_id = auth.uid());

drop policy if exists folders_update on public.folders;
create policy folders_update on public.folders for update to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists folders_delete on public.folders;
create policy folders_delete on public.folders for delete to authenticated
  using (owner_id = auth.uid());

-- folder_members
drop policy if exists folder_members_select on public.folder_members;
create policy folder_members_select on public.folder_members for select to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.folders f
      where f.id = folder_id and f.owner_id = auth.uid()
    )
  );

drop policy if exists folder_members_owner_write on public.folder_members;
create policy folder_members_owner_write on public.folder_members for all to authenticated
  using (
    exists (
      select 1 from public.folders f
      where f.id = folder_id and f.owner_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.folders f
      where f.id = folder_id and f.owner_id = auth.uid()
    )
  );

drop policy if exists folder_members_self_accept on public.folder_members;
create policy folder_members_self_accept on public.folder_members for update to authenticated
  using (user_id = auth.uid() and status = 'pending')
  with check (user_id = auth.uid() and status in ('accepted', 'declined'));

-- projects
drop policy if exists projects_select on public.projects;
create policy projects_select on public.projects for select to authenticated
  using (public.can_read_project(id));

drop policy if exists projects_insert on public.projects;
create policy projects_insert on public.projects for insert to authenticated
  with check (
    creator_id = auth.uid()
    and (
      (folder_id is null)
      or public.folder_role(folder_id, auth.uid()) in ('owner', 'editor')
    )
  );

drop policy if exists projects_update on public.projects;
create policy projects_update on public.projects for update to authenticated
  using (public.can_write_project(id))
  with check (
    creator_id = auth.uid()
    and (
      (folder_id is null)
      or public.folder_role(folder_id, auth.uid()) in ('owner', 'editor')
    )
  );

drop policy if exists projects_delete on public.projects;
create policy projects_delete on public.projects for delete to authenticated
  using (public.can_write_project(id));

-- revisions: read-only to clients; writes use the service role.
drop policy if exists revisions_select on public.revisions;
create policy revisions_select on public.revisions for select to authenticated
  using (public.can_read_project(project_id));

-- canonical colors and dictionary
drop policy if exists canonical_colors_select on public.canonical_colors;
create policy canonical_colors_select on public.canonical_colors for select to authenticated
  using (true);

drop policy if exists canonical_colors_admin_write on public.canonical_colors;
create policy canonical_colors_admin_write on public.canonical_colors for all to authenticated
  using (public.app_is_admin())
  with check (public.app_is_admin());

drop policy if exists naming_dictionary_select on public.naming_dictionary;
create policy naming_dictionary_select on public.naming_dictionary for select to authenticated
  using (true);

drop policy if exists naming_dictionary_admin_write on public.naming_dictionary;
create policy naming_dictionary_admin_write on public.naming_dictionary for all to authenticated
  using (public.app_is_admin())
  with check (public.app_is_admin());

-- color_observations and naming_recommendations: no client policies. Service role only.
drop policy if exists naming_recommendations_admin_select on public.naming_recommendations;
create policy naming_recommendations_admin_select on public.naming_recommendations for select to authenticated
  using (public.app_is_admin());

-- activities
drop policy if exists activities_select on public.activities;
create policy activities_select on public.activities for select to authenticated
  using (
    actor_id = auth.uid()
    or public.can_read_project(project_id)
    or (folder_id is not null and public.folder_role(folder_id, auth.uid()) is not null)
  );

-- notifications
drop policy if exists notifications_select on public.notifications;
create policy notifications_select on public.notifications for select to authenticated
  using (user_id = auth.uid());

drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- app settings
drop policy if exists app_settings_admin_select on public.app_settings;
create policy app_settings_admin_select on public.app_settings for select to authenticated
  using (public.app_is_admin());

drop policy if exists app_settings_admin_write on public.app_settings;
create policy app_settings_admin_write on public.app_settings for all to authenticated
  using (public.app_is_admin())
  with check (public.app_is_admin());

-- ---------------------------------------------------------------------------
-- Storage: avatars bucket
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do nothing;

drop policy if exists avatar_select on storage.objects;
create policy avatar_select on storage.objects for select to authenticated
  using (bucket_id = 'avatars');

drop policy if exists avatar_insert on storage.objects;
create policy avatar_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and split_part(name, '/', 2) = auth.uid()::text
  );

drop policy if exists avatar_update on storage.objects;
create policy avatar_update on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and split_part(name, '/', 2) = auth.uid()::text)
  with check (bucket_id = 'avatars' and split_part(name, '/', 2) = auth.uid()::text);

drop policy if exists avatar_delete on storage.objects;
create policy avatar_delete on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and split_part(name, '/', 2) = auth.uid()::text);

-- ---------------------------------------------------------------------------
-- Seed: standard CSS color dictionary (subset)
-- ---------------------------------------------------------------------------

insert into public.naming_dictionary (hex, name, slug, source) values
  ('#000000', 'Black', 'black', 'css'),
  ('#FFFFFF', 'White', 'white', 'css'),
  ('#FF0000', 'Red', 'red', 'css'),
  ('#00FF00', 'Lime', 'lime', 'css'),
  ('#0000FF', 'Blue', 'blue', 'css'),
  ('#FFFF00', 'Yellow', 'yellow', 'css'),
  ('#00FFFF', 'Cyan', 'cyan', 'css'),
  ('#FF00FF', 'Magenta', 'magenta', 'css'),
  ('#808080', 'Gray', 'gray', 'css'),
  ('#FFA500', 'Orange', 'orange', 'css'),
  ('#800080', 'Purple', 'purple', 'css'),
  ('#008080', 'Teal', 'teal', 'css'),
  ('#FFC0CB', 'Pink', 'pink', 'css'),
  ('#A52A2A', 'Brown', 'brown', 'css'),
  ('#000080', 'Navy', 'navy', 'css'),
  ('#808000', 'Olive', 'olive', 'css')
on conflict (hex, name) do nothing;
