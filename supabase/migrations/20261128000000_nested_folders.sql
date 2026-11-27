-- Virtual workspace tree: folders can contain folders; projects may live at root.

alter table public.folders
  add column if not exists parent_id uuid references public.folders(id) on delete set null;

alter table public.folders
  drop constraint if exists folders_parent_not_self;
alter table public.folders
  add constraint folders_parent_not_self check (parent_id is null or parent_id <> id);

create index if not exists folders_parent_idx on public.folders (parent_id);

-- Effective role walks up the folder ancestry. Direct owner wins; otherwise the
-- nearest accepted membership in the ancestor chain applies.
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
    union all
    select f.id, f.parent_id, f.owner_id, a.depth + 1, a.path || f.id
    from public.folders f
    join ancestors a on f.id = a.parent_id
    where a.depth < 50 and not (f.id = any(a.path))
  )
  select case
    when exists (select 1 from ancestors where owner_id = p_user_id) then 'owner'
    else coalesce((
      select m.role
      from public.folder_members m
      join ancestors a on m.folder_id = a.id
      where m.user_id = p_user_id and m.status = 'accepted'
      order by a.depth asc
      limit 1
    ), null)
  end;
$$;

-- Folder creation: only owner/editor of the parent folder may add children.
drop policy if exists folders_insert on public.folders;
create policy folders_insert on public.folders for insert to authenticated
  with check (
    owner_id = auth.uid()
    and (
      parent_id is null
      or public.folder_role(parent_id, auth.uid()) in ('owner', 'editor')
    )
  );

-- Inherited owners can view and manage members of descendant folders.
drop policy if exists folder_members_select on public.folder_members;
create policy folder_members_select on public.folder_members for select to authenticated
  using (
    user_id = auth.uid()
    or public.folder_role(folder_id, auth.uid()) = 'owner'
  );

drop policy if exists folder_members_owner_write on public.folder_members;
create policy folder_members_owner_write on public.folder_members for all to authenticated
  using (public.folder_role(folder_id, auth.uid()) = 'owner')
  with check (public.folder_role(folder_id, auth.uid()) = 'owner');
