-- M01 (R-01/R-02, T-01): transactional, user-authorized project write RPCs.
--
-- Owner: every function in this file is created and owned by the Supabase
-- migration role (`postgres`). Do not reassign ownership to a role with
-- interactive application access; SECURITY DEFINER intentionally executes with
-- the owner's rights so revisions/observations can be written in one transaction.
--
-- Invoke these functions ONLY with the authenticated user's Supabase client.
-- The service-role key carries no user JWT, so auth.uid() would be null and the
-- real actor could not be derived. No caller-supplied user_id/role/actor_id is
-- accepted anywhere in this API; all actors come from auth.uid().
--
-- Error contract (SQLSTATE -> client mapping):
--   22023 invalid_parameter_value -> 400 (invalid input)
--   42501 insufficient_privilege  -> 403 (denied / unconfirmed boundary)
--   P0002  no_data_found          -> 404 (missing or deleted resource)
--   40001  serialization_failure  -> 409 (CAS conflict / concurrent state change)
--
-- Lock order (R-02): project row first, then the union of source/destination
-- folder chains ordered by folder id. Never take network/external locks here.

-- ---------------------------------------------------------------------------
-- Internal helpers (revoked from every client role)
-- ---------------------------------------------------------------------------

create or replace function public._project_assert_authenticated()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;
end;
$$;

/** Locks all ancestors of both folders in one global, id-ordered statement. */
create or replace function public._project_lock_folder_chains(
  p_folder_a uuid,
  p_folder_b uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  with recursive chain as (
    select f.id
      from public.folders f
     where f.id in (p_folder_a, p_folder_b)
    union
    select f.id
      from public.folders f
      join chain c on f.parent_id = c.id
  )
  select array_agg(c.id order by c.id) into v_ids from chain c;

  if coalesce(array_length(v_ids, 1), 0) = 0 then
    return;
  end if;

  perform 1
    from public.folders f
   where f.id = any(v_ids)
   order by f.id
   for update;

  -- Membership rows are read-only here; FOR SHARE prevents a concurrent
  -- revocation/role change from slipping between the permission check and write.
  perform 1
    from public.folder_members m
   where m.folder_id = any(v_ids)
   order by m.folder_id, m.user_id
   for share;
end;
$$;

create or replace function public._project_assert_folder_accessible(p_folder_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted_at timestamptz;
begin
  if p_folder_id is null then
    return; -- personal workspace root
  end if;

  select f.deleted_at into v_deleted_at
    from public.folders f
   where f.id = p_folder_id;
  if not found then
    raise exception 'Folder not found' using errcode = 'P0002';
  end if;
  if v_deleted_at is not null then
    raise exception 'Folder is in trash' using errcode = '40001';
  end if;
end;
$$;

create or replace function public._project_assert_folder_write(p_folder_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._project_assert_folder_accessible(p_folder_id);
  if p_folder_id is not null
     and coalesce(public.folder_role(p_folder_id, auth.uid()), '') not in ('owner', 'editor') then
    raise exception 'Cannot write projects in that folder'
      using errcode = '42501';
  end if;
end;
$$;

/** Same rule as can_write_project, but usable for already soft-deleted rows. */
create or replace function public._project_actor_can_write(
  p_creator_id uuid,
  p_folder_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_folder_id is null then
    return p_creator_id = auth.uid();
  end if;
  return coalesce(public.folder_role(p_folder_id, auth.uid()), '') in ('owner', 'editor');
end;
$$;

/** Operational definition: another user owns or is an accepted member of the chain. */
create or replace function public._project_folder_is_shared(p_folder_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_folder_id is null then
    return false;
  end if;
  return exists (
    with recursive chain as (
      select f.id, f.owner_id
        from public.folders f
       where f.id = p_folder_id
      union
      select f.id, f.owner_id
        from public.folders f
        join chain c on f.parent_id = c.id
    )
    select 1
      from chain c
     where c.owner_id <> auth.uid()
        or exists (
             select 1
               from public.folder_members m
              where m.folder_id = c.id
                and m.status = 'accepted'
                and m.user_id <> auth.uid()
           )
  );
end;
$$;

revoke all on function public._project_assert_authenticated() from public, anon, authenticated;
revoke all on function public._project_lock_folder_chains(uuid, uuid) from public, anon, authenticated;
revoke all on function public._project_assert_folder_accessible(uuid) from public, anon, authenticated;
revoke all on function public._project_assert_folder_write(uuid) from public, anon, authenticated;
revoke all on function public._project_actor_can_write(uuid, uuid) from public, anon, authenticated;
revoke all on function public._project_folder_is_shared(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Public RPCs
-- ---------------------------------------------------------------------------

create or replace function public.save_project_document(
  p_project_id uuid,
  p_base_revision_id uuid,
  p_document jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project public.projects%rowtype;
  v_revision_id uuid;
begin
  perform public._project_assert_authenticated();
  if p_project_id is null then
    raise exception 'Project id is required' using errcode = '22023';
  end if;
  if p_document is null or jsonb_typeof(p_document) <> 'object' then
    raise exception 'Document must be a JSON object' using errcode = '22023';
  end if;

  -- Transaction boundary: lock project, then its folder ancestry (R-02).
  select * into v_project
    from public.projects p
   where p.id = p_project_id
   for update;
  if not found then
    raise exception 'Project not found' using errcode = 'P0002';
  end if;
  perform public._project_lock_folder_chains(v_project.folder_id, null);
  if not public.can_write_project(p_project_id) then
    raise exception 'Cannot write this project' using errcode = '42501';
  end if;
  if v_project.head_revision_id is distinct from p_base_revision_id then
    raise exception 'Project changed since it was opened' using errcode = '40001';
  end if;

  insert into public.revisions (project_id, document, kind, summary, created_by)
  values (p_project_id, p_document, 'edit', 'Visual or JSON edit', auth.uid())
  returning id into v_revision_id;

  update public.projects p
     set document = p_document,
         head_revision_id = v_revision_id,
         updated_by = auth.uid()
   where p.id = p_project_id
     and p.head_revision_id is not distinct from p_base_revision_id;
  if not found then
    raise exception 'Project changed during save' using errcode = '40001';
  end if;

  -- Observation sync stays in the app layer (syncProjectObservations) until the
  -- naming logic is available in SQL: TODO(T-07) integrate it in this transaction.
  perform public.prune_project_revisions(p_project_id);
  return v_revision_id;
end;
$$;

comment on function public.save_project_document(uuid, uuid, jsonb) is
  'Owner: postgres (migration role). Writes an edit revision with in-transaction permission, lock and CAS checks.';

create or replace function public.soft_delete_project(p_project_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project public.projects%rowtype;
begin
  perform public._project_assert_authenticated();
  if p_project_id is null then
    raise exception 'Project id is required' using errcode = '22023';
  end if;

  select * into v_project
    from public.projects p
   where p.id = p_project_id
   for update;
  if not found then
    raise exception 'Project not found' using errcode = 'P0002';
  end if;
  perform public._project_lock_folder_chains(v_project.folder_id, null);

  -- Idempotent: a second delete by an authorized actor is a no-op.
  if v_project.deleted_at is not null then
    if not public._project_actor_can_write(v_project.creator_id, v_project.folder_id) then
      raise exception 'Cannot delete this project' using errcode = '42501';
    end if;
    return;
  end if;
  if not public.can_write_project(p_project_id) then
    raise exception 'Cannot delete this project' using errcode = '42501';
  end if;
  perform public._project_assert_folder_accessible(v_project.folder_id);

  -- Transaction boundary: soft delete and observation deactivation commit together.
  update public.projects p
     set deleted_at = now(),
         deleted_by = auth.uid(),
         updated_by = auth.uid()
   where p.id = p_project_id;
  update public.color_observations o
     set active = false,
         last_updated_at = now()
   where o.project_id = p_project_id
     and o.active;
end;
$$;

comment on function public.soft_delete_project(uuid) is
  'Owner: postgres (migration role). Idempotent soft delete; deactivates observations in the same transaction.';

create or replace function public.restore_project_revision(
  p_project_id uuid,
  p_revision_id uuid,
  p_base_revision_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project public.projects%rowtype;
  v_document jsonb;
  v_revision_id uuid;
begin
  perform public._project_assert_authenticated();
  if p_project_id is null or p_revision_id is null then
    raise exception 'Project and revision ids are required' using errcode = '22023';
  end if;

  select * into v_project
    from public.projects p
   where p.id = p_project_id
   for update;
  if not found then
    raise exception 'Project not found' using errcode = 'P0002';
  end if;
  perform public._project_lock_folder_chains(v_project.folder_id, null);
  if not public.can_write_project(p_project_id) then
    raise exception 'Cannot write this project' using errcode = '42501';
  end if;
  if v_project.head_revision_id is distinct from p_base_revision_id then
    raise exception 'Project changed since it was opened' using errcode = '40001';
  end if;

  select r.document into v_document
    from public.revisions r
   where r.id = p_revision_id
     and r.project_id = p_project_id;
  if not found then
    raise exception 'Revision not found' using errcode = 'P0002';
  end if;

  insert into public.revisions (project_id, document, kind, summary, created_by)
  values (
    p_project_id,
    v_document,
    'restored',
    'Restored revision ' || pg_catalog.left(p_revision_id::text, 8),
    auth.uid()
  )
  returning id into v_revision_id;

  update public.projects p
     set document = v_document,
         head_revision_id = v_revision_id,
         updated_by = auth.uid()
   where p.id = p_project_id
     and p.head_revision_id is not distinct from p_base_revision_id;
  if not found then
    raise exception 'Project changed during restore' using errcode = '40001';
  end if;

  -- TODO(T-07): sync observations after restore once naming logic lives in SQL.
  return v_revision_id;
end;
$$;

comment on function public.restore_project_revision(uuid, uuid, uuid) is
  'Owner: postgres (migration role). Appends a restored revision whose document comes from a revision of the same project.';

create or replace function public.commit_project_import(
  p_project_id uuid,
  p_base_revision_id uuid,
  p_document jsonb,
  p_name text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project public.projects%rowtype;
  v_revision_id uuid;
  v_kind text;
begin
  perform public._project_assert_authenticated();
  if p_project_id is null then
    raise exception 'Project id is required' using errcode = '22023';
  end if;
  if p_document is null or jsonb_typeof(p_document) <> 'object' then
    raise exception 'Document must be a JSON object' using errcode = '22023';
  end if;
  if p_name is not null and (btrim(p_name) = '' or char_length(p_name) > 160) then
    raise exception 'Invalid project name' using errcode = '22023';
  end if;

  select * into v_project
    from public.projects p
   where p.id = p_project_id
   for update;
  if not found then
    raise exception 'Project not found' using errcode = 'P0002';
  end if;
  perform public._project_lock_folder_chains(v_project.folder_id, null);
  if not public.can_write_project(p_project_id) then
    raise exception 'Cannot write this project' using errcode = '42501';
  end if;
  if v_project.head_revision_id is distinct from p_base_revision_id then
    raise exception 'Project changed since it was opened' using errcode = '40001';
  end if;

  -- A non-null name means "replace" (and renames the project); null means
  -- "merge" (preserve the existing name). This keeps the caller from supplying
  -- a role/status/user id and fixes the revision kind inside the transaction.
  v_kind := case when p_name is null then 'merge' else 'import_replace' end;

  insert into public.revisions (project_id, document, kind, summary, created_by)
  values (p_project_id, p_document, v_kind, 'theme.json ' || v_kind, auth.uid())
  returning id into v_revision_id;

  update public.projects p
     set name = coalesce(p_name, p.name),
         document = p_document,
         head_revision_id = v_revision_id,
         updated_by = auth.uid()
   where p.id = p_project_id
     and p.head_revision_id is not distinct from p_base_revision_id;
  if not found then
    raise exception 'Project changed during import' using errcode = '40001';
  end if;

  -- TODO(T-07): sync observations in this transaction once naming logic is in SQL.
  perform public.prune_project_revisions(p_project_id);
  return v_revision_id;
end;
$$;

comment on function public.commit_project_import(uuid, uuid, jsonb, text) is
  'Owner: postgres (migration role). Atomic import commit; p_name null selects merge, otherwise import_replace.';

create or replace function public.move_project(
  p_project_id uuid,
  p_folder_id uuid,
  p_boundary_confirmed boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project public.projects%rowtype;
begin
  perform public._project_assert_authenticated();
  if p_project_id is null then
    raise exception 'Project id is required' using errcode = '22023';
  end if;

  select * into v_project
    from public.projects p
   where p.id = p_project_id
   for update;
  if not found then
    raise exception 'Project not found' using errcode = 'P0002';
  end if;
  if not public.can_write_project(p_project_id) then
    raise exception 'Cannot move this project' using errcode = '42501';
  end if;

  -- Transaction boundary: source project first, then both folder chains in id order.
  perform public._project_lock_folder_chains(v_project.folder_id, p_folder_id);
  if not public.can_write_project(p_project_id) then
    raise exception 'Cannot move this project' using errcode = '42501';
  end if;
  perform public._project_assert_folder_accessible(v_project.folder_id);
  perform public._project_assert_folder_write(p_folder_id);

  if not coalesce(p_boundary_confirmed, false)
     and not public._project_folder_is_shared(v_project.folder_id)
     and public._project_folder_is_shared(p_folder_id) then
    raise exception 'Moving into a shared folder requires boundary confirmation'
      using errcode = '42501';
  end if;

  update public.projects p
     set folder_id = p_folder_id,
         updated_by = auth.uid()
   where p.id = p_project_id;
end;
$$;

comment on function public.move_project(uuid, uuid, boolean) is
  'Owner: postgres (migration role). Source write permission plus destination folder write permission; private-to-shared requires confirmation.';

create or replace function public.create_project(
  p_name text,
  p_folder_id uuid,
  p_document jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project_id uuid;
  v_revision_id uuid;
begin
  perform public._project_assert_authenticated();
  if p_name is null or btrim(p_name) = '' or char_length(p_name) > 160 then
    raise exception 'Invalid project name' using errcode = '22023';
  end if;
  if p_document is null or jsonb_typeof(p_document) <> 'object' then
    raise exception 'Document must be a JSON object' using errcode = '22023';
  end if;

  perform public._project_lock_folder_chains(p_folder_id, null);
  perform public._project_assert_folder_write(p_folder_id);

  -- Transaction boundary: project, initial revision and head pointer commit together.
  insert into public.projects (name, creator_id, folder_id, document, source_type, updated_by)
  values (p_name, auth.uid(), p_folder_id, p_document, 'scratch', auth.uid())
  returning id into v_project_id;

  insert into public.revisions (project_id, document, kind, summary, created_by)
  values (v_project_id, p_document, 'created', 'Project created', auth.uid())
  returning id into v_revision_id;

  update public.projects p
     set head_revision_id = v_revision_id
   where p.id = v_project_id;

  -- TODO(T-07): sync observations in this transaction once naming logic is in SQL.
  return v_project_id;
end;
$$;

comment on function public.create_project(text, uuid, jsonb) is
  'Owner: postgres (migration role). Creates a project and its initial revision with folder-authority checks in one transaction.';

create or replace function public.duplicate_project(
  p_project_id uuid,
  p_destination_folder_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_source public.projects%rowtype;
  v_copy_id uuid;
  v_revision_id uuid;
begin
  perform public._project_assert_authenticated();
  if p_project_id is null then
    raise exception 'Project id is required' using errcode = '22023';
  end if;

  select * into v_source
    from public.projects p
   where p.id = p_project_id
   for update;
  if not found then
    raise exception 'Project not found' using errcode = 'P0002';
  end if;
  if v_source.deleted_at is not null or not public.can_read_project(p_project_id) then
    raise exception 'Cannot read this project' using errcode = '42501';
  end if;

  -- Transaction boundary: lock source project before destination folder chain.
  perform public._project_lock_folder_chains(v_source.folder_id, p_destination_folder_id);
  perform public._project_assert_folder_write(p_destination_folder_id);

  insert into public.projects (
    name, creator_id, folder_id, document, theme_name, theme_version,
    schema_version, source_type, source_url, updated_by
  )
  values (
    pg_catalog.left(v_source.name, 153) || ' (Copy)',
    auth.uid(),
    p_destination_folder_id,
    v_source.document,
    v_source.theme_name,
    v_source.theme_version,
    v_source.schema_version,
    'duplicate',
    v_source.source_url,
    auth.uid()
  )
  returning id into v_copy_id;

  insert into public.revisions (project_id, document, kind, summary, created_by)
  values (v_copy_id, v_source.document, 'created', 'Project created', auth.uid())
  returning id into v_revision_id;

  update public.projects p
     set head_revision_id = v_revision_id
   where p.id = v_copy_id;

  -- TODO(T-07): sync observations in this transaction once naming logic is in SQL.
  return v_copy_id;
end;
$$;

comment on function public.duplicate_project(uuid, uuid) is
  'Owner: postgres (migration role). Requires source read and destination write permission; copy plus initial revision are atomic.';

create or replace function public.restore_project_from_trash(p_project_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project public.projects%rowtype;
begin
  perform public._project_assert_authenticated();
  if p_project_id is null then
    raise exception 'Project id is required' using errcode = '22023';
  end if;

  select * into v_project
    from public.projects p
   where p.id = p_project_id
   for update;
  if not found then
    raise exception 'Project not found' using errcode = 'P0002';
  end if;
  perform public._project_lock_folder_chains(v_project.folder_id, null);

  if v_project.deleted_at is null then
    raise exception 'Project is not in trash' using errcode = '40001';
  end if;
  if not public._project_actor_can_write(v_project.creator_id, v_project.folder_id) then
    raise exception 'Cannot restore this project' using errcode = '42501';
  end if;
  perform public._project_assert_folder_accessible(v_project.folder_id);

  -- Transaction boundary: restore flags and observation reactivation commit together.
  update public.projects p
     set deleted_at = null,
         deleted_by = null,
         deleted_folder_id = null,
         updated_by = auth.uid()
   where p.id = p_project_id;

  -- Reactivate by stable observation key. Only the oldest inactive row per key
  -- is revived, and rows that would still violate the unique primary/
  -- supplementary indexes are left inactive for the app-layer resync.
  update public.color_observations o
     set active = true,
         last_updated_at = now()
   where o.project_id = p_project_id
     and not o.active
     and o.id = (
           select a2.id
             from public.color_observations a2
            where a2.project_id = o.project_id
              and not a2.active
              and (
                (a2.is_primary and o.is_primary and a2.hex = o.hex)
                or (
                  not a2.is_primary and not o.is_primary
                  and a2.hex = o.hex
                  and a2.source_kind = o.source_kind
                  and a2.source_path = o.source_path
                )
              )
            order by a2.first_observed_at, a2.id
            limit 1
         )
     and not exists (
           select 1
             from public.color_observations a
            where a.project_id = o.project_id
              and a.active
              and (
                (a.is_primary and o.is_primary and a.hex = o.hex)
                or (
                  not a.is_primary and not o.is_primary
                  and a.hex = o.hex
                  and a.source_kind = o.source_kind
                  and a.source_path = o.source_path
                )
              )
         );
  -- TODO(T-07): reconcile with the document in SQL once naming logic is available.
end;
$$;

comment on function public.restore_project_from_trash(uuid) is
  'Owner: postgres (migration role). Current-permission trash restore; reactivates observations with stable identities.';

revoke all on function public.save_project_document(uuid, uuid, jsonb) from public, anon;
grant execute on function public.save_project_document(uuid, uuid, jsonb) to authenticated;

revoke all on function public.soft_delete_project(uuid) from public, anon;
grant execute on function public.soft_delete_project(uuid) to authenticated;

revoke all on function public.restore_project_revision(uuid, uuid, uuid) from public, anon;
grant execute on function public.restore_project_revision(uuid, uuid, uuid) to authenticated;

revoke all on function public.commit_project_import(uuid, uuid, jsonb, text) from public, anon;
grant execute on function public.commit_project_import(uuid, uuid, jsonb, text) to authenticated;

revoke all on function public.move_project(uuid, uuid, boolean) from public, anon;
grant execute on function public.move_project(uuid, uuid, boolean) to authenticated;

revoke all on function public.create_project(text, uuid, jsonb) from public, anon;
grant execute on function public.create_project(text, uuid, jsonb) to authenticated;

revoke all on function public.duplicate_project(uuid, uuid) from public, anon;
grant execute on function public.duplicate_project(uuid, uuid) to authenticated;

revoke all on function public.restore_project_from_trash(uuid) from public, anon;
grant execute on function public.restore_project_from_trash(uuid) to authenticated;
