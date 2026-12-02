-- Fix: the owner of a folder could delete it but never restore it.
--
-- 20261205000000 rewrote folder_role() so a soft-deleted folder resolves to no
-- role at all (the recursive anchor requires deleted_at is null). The same
-- migration's restore_folder_from_trash() still authorized with
-- folder_role(...) = 'owner', so every restore attempt by the real owner failed
-- with "You do not have permission to restore this folder." while the Trash page
-- kept offering the button.
--
-- folder_role() stays strict for normal reads: a trashed folder must not grant
-- access to anything. The restore path gets its own ownership check that walks
-- the ancestor chain regardless of trash state.
--
-- Note on folder soft delete: folders_update deliberately keeps
-- "deleted_at is null" in WITH CHECK. PostgreSQL applies the SELECT policy to the
-- new row of an UPDATE as well, and folders_select hides trashed rows, so an
-- authenticated client can never write deleted_at itself. deleteFolder() must
-- therefore keep using the service role behind an explicit owner check.

create or replace function public.folder_owner_in_chain(p_folder_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with recursive chain as (
    select f.id, f.parent_id, f.owner_id
      from public.folders f
     where f.id = p_folder_id
    union
    select f.id, f.parent_id, f.owner_id
      from public.folders f
      join chain c on f.parent_id = c.id
  )
  select exists (
    select 1
      from chain c
     where c.owner_id = p_user_id
        or exists (
             select 1
               from public.folder_members m
              where m.folder_id = c.id
                and m.user_id = p_user_id
                and m.status = 'accepted'
                and m.role = 'owner'
           )
  );
$$;

comment on function public.folder_owner_in_chain(uuid, uuid) is
  'Ownership check that keeps working for soft-deleted folders, so the owner can restore what they deleted.';

revoke all on function public.folder_owner_in_chain(uuid, uuid) from public, anon;
grant execute on function public.folder_owner_in_chain(uuid, uuid) to authenticated;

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
  -- Trash state must not erase ownership, otherwise a delete is irreversible.
  if not public.folder_owner_in_chain(p_folder_id, v_uid) then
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
