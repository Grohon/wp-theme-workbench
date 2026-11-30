-- R-03 / T-02: invitation acceptance hardening (AUD-002).
--
-- Authorization is derived from auth.uid(); callers never supply a user_id or a
-- role. The invitee's direct UPDATE grant is removed and replaced by a
-- SECURITY DEFINER RPC that may only change status/responded_at.
--
-- Function owner: the postgres/migration role (not a role used by the app).

-- Remove the caller-writable self-accept path. Acceptance now goes through the
-- RPC below, which cannot alter the role or the membership identity.
drop policy if exists folder_members_self_accept on public.folder_members;

-- A pending invitee must never be able to promote their own invitation role.
-- Owner-initiated role changes on accepted rows (and service-role invitations)
-- remain supported because those actors are not OLD.user_id.
create or replace function public.folder_invitation_role_immutable()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'pending'
     and new.user_id = auth.uid()
     and new.role is distinct from old.role then
    raise exception 'Invitation role cannot be changed by the invitee.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_folder_invitation_role_immutable on public.folder_members;
create trigger trg_folder_invitation_role_immutable
  before update on public.folder_members
  for each row execute function public.folder_invitation_role_immutable();

-- Accept or decline a pending invitation for the authenticated user only.
create or replace function public.respond_to_folder_invitation(
  p_folder_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_dummy uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required.';
  end if;
  if p_folder_id is null then
    raise exception 'Folder is required.';
  end if;
  if p_status not in ('accepted', 'declined') then
    raise exception 'Invalid invitation response.';
  end if;

  if exists (
    select 1 from public.folders
     where id = p_folder_id and deleted_at is not null
  ) then
    raise exception 'This invitation is no longer available.';
  end if;

  -- Serialize concurrent accept/decline attempts on the same membership row.
  for v_dummy in
    select user_id
      from public.folder_members
     where folder_id = p_folder_id
       and user_id = v_uid
       and status = 'pending'
     order by folder_id, user_id
     for update
  loop
    -- row is locked; the guarded UPDATE below is authoritative
  end loop;

  update public.folder_members
     set status = p_status,
         responded_at = pg_catalog.now()
   where folder_id = p_folder_id
     and user_id = v_uid
     and status = 'pending';

  if not found then
    raise exception 'Pending invitation not found.';
  end if;
end;
$$;

revoke all on function public.respond_to_folder_invitation(uuid, text) from public, anon;
grant execute on function public.respond_to_folder_invitation(uuid, text) to authenticated;
