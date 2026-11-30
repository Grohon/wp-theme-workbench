-- R-09 / T-06: admin status trigger fix and user lookup privacy (AUD-018, CD-11).
--
-- Chosen design for CD-11: service-only lookup. find_user_by_email is revoked
-- from authenticated and granted only to service_role; the invitation action
-- calls it through the service-role client. The action already verifies that
-- the caller owns the destination folder, which is the effective rate limit,
-- and the function returns only id/display name/avatar. The alternative
-- (owner-checked RPC callable by authenticated users) was rejected because it
-- would still expose an email-enumeration oracle to any folder owner.

-- Allow an explicit service-role context to perform guard-protected profile
-- changes. User JWTs remain subject to the administrator check.
create or replace function public.guard_profile_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_jwt_role text := nullif(
    pg_catalog.current_setting('request.jwt.claims', true), ''
  )::jsonb ->> 'role';
begin
  if new.is_admin is distinct from old.is_admin
     and not (public.app_is_admin() or v_jwt_role = 'service_role') then
    raise exception 'is_admin is administrator-controlled';
  end if;
  if new.email is distinct from old.email
     and not (public.app_is_admin() or v_jwt_role = 'service_role') then
    raise exception 'email is managed by Supabase Auth';
  end if;
  return new;
end;
$$;

-- Administrator status changes go through a definer RPC that validates the
-- acting admin's JWT. This is callable with the authenticated user's client,
-- so auth.uid() inside app_is_admin() is the real actor.
create or replace function public.set_admin_status(
  p_user_id uuid,
  p_is_admin boolean
)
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
  if not public.app_is_admin() then
    raise exception 'Administrator access required.';
  end if;
  if p_user_id is null then
    raise exception 'User is required.';
  end if;
  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'User not found.';
  end if;

  update public.profiles
     set is_admin = coalesce(p_is_admin, false)
   where id = p_user_id;
end;
$$;

revoke all on function public.set_admin_status(uuid, boolean) from public, anon;
grant execute on function public.set_admin_status(uuid, boolean) to authenticated;

-- Server-only invitation lookup. EXECUTE is no longer available to any
-- authenticated user, closing arbitrary email enumeration through PostgREST.
revoke all on function public.find_user_by_email(text) from public, anon, authenticated;
grant execute on function public.find_user_by_email(text) to service_role;

comment on function public.find_user_by_email(text) is
  'Server-only invitation lookup. Called with the service-role client after folder-owner authorization; returns minimal fields.';
