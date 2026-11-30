-- R-04 / T-03: folder permission semantics, unlimited nesting, atomic moves.
--
-- Additive/forward migration: the existing migrations are not edited. This file
-- replaces folder_role(), adds preview/enforcement helpers, a database-level
-- cycle guard, an atomic move RPC, a trash-restore RPC, and deleted_at-aware
-- versions of folder-dependent policies.
--
-- Function owner: the postgres/migration role. All RPCs are invoked through the
-- authenticated user's client so auth.uid() reflects the real JWT claims.

-- ---------------------------------------------------------------------------
-- 1. Unbounded inherited role resolution with a path cycle guard.
--    Deleted folders are excluded from active access at every level.
-- ---------------------------------------------------------------------------
create or replace function public.folder_role(p_folder_id uuid, p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  with recursive ancestors as (
    select f.id, f.parent_id, f.owner_id, 1 as depth, array[f.id] as path
      from public.folders f
     where f.id = p_folder_id
       and f.deleted_at is null
    union all
    select f.id, f.parent_id, f.owner_id, a.depth + 1, a.path || f.id
      from public.folders f
      join ancestors a on a.id = f.parent_id
     where f.deleted_at is null
       and not (f.id = any(a.path))
  )
  select case
    when exists (select 1 from ancestors where owner_id = p_user_id) then 'owner'::text
    else coalesce((
      select m.role
        from public.folder_members m
        join ancestors a on a.id = m.folder_id
       where m.user_id = p_user_id
         and m.status = 'accepted'
       order by a.depth asc, m.role asc
       limit 1
    ), null)
  end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Shared preview/enforcement entry point.
--    Omitting p_user_id resolves the caller; inspecting another user requires
--    folder ownership or administrator status.
-- ---------------------------------------------------------------------------
create or replace function public.effective_folder_role(
  p_folder_id uuid,
  p_user_id uuid default null
)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_target uuid := coalesce(p_user_id, auth.uid());
begin
  if v_uid is null then
    raise exception 'Authentication required.';
  end if;
  if v_target is null then
    return null;
  end if;
  if v_target <> v_uid
     and not public.app_is_admin()
     and coalesce(public.folder_role(p_folder_id, v_uid), '') <> 'owner' then
    raise exception 'Not allowed to inspect another user''s folder role.';
  end if;
  return public.folder_role(p_folder_id, v_target);
end;
$$;

revoke all on function public.effective_folder_role(uuid, uuid) from public, anon;
grant execute on function public.effective_folder_role(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Database-level cycle guard (backstop for the RPC and any other writer).
-- ---------------------------------------------------------------------------
create or replace function public.folders_prevent_cycle()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.parent_id is null then
    return new;
  end if;
  if new.parent_id = new.id then
    raise exception 'A folder cannot be its own parent.';
  end if;
  if exists (
    with recursive descendants as (
      select f.id, array[f.id] as path
        from public.folders f
       where f.id = new.id
      union all
      select f.id, d.path || f.id
        from public.folders f
        join descendants d on f.parent_id = d.id
       where not (f.id = any(d.path))
    )
    select 1 from descendants where id = new.parent_id
  ) then
    raise exception 'Moving a folder under its own descendant would create a cycle.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_folders_prevent_cycle on public.folders;
create trigger trg_folders_prevent_cycle
  before insert or update of parent_id on public.folders
  for each row execute function public.folders_prevent_cycle();

-- ---------------------------------------------------------------------------
-- 4. Atomic folder move. Locks both target rows and their ancestor chains in
--    deterministic UUID order; rejects cycles and soft-deleted folders.
-- ---------------------------------------------------------------------------
create or replace function public.move_folder(
  p_folder_id uuid,
  p_parent_id uuid,
  p_boundary_confirmed boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_folder public.folders%rowtype;
  v_dummy uuid;
  v_lock_ids uuid[];
begin
  if v_uid is null then
    raise exception 'Authentication required.';
  end if;
  if p_folder_id is null then
    raise exception 'Folder is required.';
  end if;

  -- Collect the moved folder, the destination, and both ancestor chains.
  with recursive chains as (
    select f.id, f.parent_id, 1 as depth, array[f.id] as path
      from public.folders f
     where f.id = p_folder_id or f.id = p_parent_id
    union all
    select f.id, f.parent_id, c.depth + 1, c.path || f.id
      from public.folders f
      join chains c on c.parent_id = f.id
     where not (f.id = any(c.path))
  )
  select array_agg(distinct id order by id) into v_lock_ids from chains;

  -- One canonical lock order for every participating folder row.
  for v_dummy in
    select id from public.folders where id = any(v_lock_ids) order by id for update
  loop
    null;
  end loop;

  select * into v_folder from public.folders where id = p_folder_id;
  if not found then
    raise exception 'Folder not found.';
  end if;
  if v_folder.deleted_at is not null then
    raise exception 'Folder is in the trash.';
  end if;
  if coalesce(public.folder_role(p_folder_id, v_uid), '') <> 'owner' then
    raise exception 'You do not have permission to move this folder.';
  end if;

  if p_parent_id is not null then
    if p_parent_id = p_folder_id then
      raise exception 'A folder cannot be moved into itself.';
    end if;
    if not exists (select 1 from public.folders where id = p_parent_id and deleted_at is null) then
      raise exception 'Destination folder not found or is in the trash.';
    end if;
    if coalesce(public.folder_role(p_parent_id, v_uid), '') not in ('owner', 'editor') then
      raise exception 'You do not have permission for the destination folder.';
    end if;
    if exists (
      with recursive descendants as (
        select f.id, array[f.id] as path
          from public.folders f
         where f.id = p_folder_id
        union all
        select f.id, d.path || f.id
          from public.folders f
          join descendants d on f.parent_id = d.id
         where not (f.id = any(d.path))
      )
      select 1 from descendants where id = p_parent_id
    ) then
      raise exception 'A folder cannot be moved into its own descendant.';
    end if;
    -- Crossing into a folder shared with other people requires explicit consent.
    if not coalesce(p_boundary_confirmed, false)
       and exists (
         select 1
           from public.folder_members m
          where m.folder_id = p_parent_id
            and m.status = 'accepted'
            and m.user_id <> v_uid
       ) then
      raise exception 'Moving into a shared folder requires boundary confirmation.';
    end if;
  end if;

  update public.folders
     set parent_id = p_parent_id
   where id = p_folder_id;
end;
$$;

revoke all on function public.move_folder(uuid, uuid, boolean) from public, anon;
grant execute on function public.move_folder(uuid, uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Restore a soft-deleted folder subtree. Returns the project ids that were
--    restored so the caller can re-sync derived learning observations.
-- ---------------------------------------------------------------------------
create or replace function public.restore_folder_from_trash(p_folder_id uuid)
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_folder public.folders%rowtype;
  v_dummy uuid;
  v_lock_ids uuid[];
  v_project_ids uuid[];
begin
  if v_uid is null then
    raise exception 'Authentication required.';
  end if;

  select * into v_folder from public.folders where id = p_folder_id;
  if not found or v_folder.deleted_at is null then
    raise exception 'Deleted folder not found.';
  end if;
  if coalesce(public.folder_role(p_folder_id, v_uid), '') <> 'owner' then
    raise exception 'You do not have permission to restore this folder.';
  end if;

  with recursive subtree as (
    select f.id, f.parent_id, array[f.id] as path
      from public.folders f
     where f.id = p_folder_id
    union all
    select f.id, f.parent_id, s.path || f.id
      from public.folders f
      join subtree s on f.parent_id = s.id
     where not (f.id = any(s.path))
  )
  select array_agg(distinct id order by id) into v_lock_ids from subtree;

  for v_dummy in
    select id from public.folders where id = any(v_lock_ids) order by id for update
  loop
    null;
  end loop;

  select * into v_folder from public.folders where id = p_folder_id;
  if v_folder.deleted_at is null then
    raise exception 'Folder was already restored.';
  end if;

  -- Restore the whole subtree; a root whose original parent was deleted (or is
  -- missing) returns to the workspace root. Projects moved to root during
  -- deletion are not touched because they carry no deleted_folder_id.
  update public.folders f
     set deleted_at = null,
         deleted_by = null,
         parent_id = case
           when f.id = p_folder_id
                and not exists (
                  select 1 from public.folders p
                   where p.id = v_folder.parent_id and p.deleted_at is null
                ) then null
           else f.parent_id
         end
   where f.id = any(v_lock_ids)
     and f.deleted_at is not null;

  select array_agg(id order by id) into v_project_ids
    from public.projects
   where deleted_folder_id = any(v_lock_ids)
     and deleted_at is not null;

  update public.projects
     set deleted_at = null,
         deleted_by = null,
         deleted_folder_id = null
   where deleted_folder_id = any(v_lock_ids)
     and deleted_at is not null;

  return coalesce(v_project_ids, '{}'::uuid[]);
end;
$$;

revoke all on function public.restore_folder_from_trash(uuid) from public, anon;
grant execute on function public.restore_folder_from_trash(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. deleted_at-aware folder-dependent policies.
-- ---------------------------------------------------------------------------
drop policy if exists folder_members_select on public.folder_members;
create policy folder_members_select on public.folder_members for select to authenticated
  using (
    exists (
      select 1 from public.folders f
       where f.id = folder_id and f.deleted_at is null
    )
    and (
      user_id = auth.uid()
      or public.folder_role(folder_id, auth.uid()) = 'owner'
    )
  );

drop policy if exists folder_members_owner_write on public.folder_members;
create policy folder_members_owner_write on public.folder_members for all to authenticated
  using (
    exists (
      select 1 from public.folders f
       where f.id = folder_id and f.deleted_at is null
    )
    and public.folder_role(folder_id, auth.uid()) = 'owner'
  )
  with check (
    exists (
      select 1 from public.folders f
       where f.id = folder_id and f.deleted_at is null
    )
    and public.folder_role(folder_id, auth.uid()) = 'owner'
  );

drop policy if exists activities_select on public.activities;
create policy activities_select on public.activities for select to authenticated
  using (
    actor_id = auth.uid()
    or public.can_read_project(project_id)
    or (
      folder_id is not null
      and exists (
        select 1 from public.folders f
         where f.id = folder_id
           and f.deleted_at is null
           and public.folder_role(f.id, auth.uid()) is not null
      )
    )
  );
