-- Account sessions without a direct Postgres connection from the app.
-- Owner: postgres (migration role). The function is SECURITY DEFINER only so it
-- can read the auth schema; callers are always restricted to auth.uid().
-- No caller-supplied user id or role is accepted.

create or replace function public.list_own_auth_sessions()
returns table (
  id uuid,
  created_at timestamptz,
  updated_at timestamptz,
  user_agent text,
  ip text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  return query
    select s.id,
           s.created_at,
           s.updated_at,
           s.user_agent,
           s.ip::text
      from auth.sessions s
     where s.user_id = v_uid
     order by s.created_at desc
     limit 20;
end;
$$;

comment on function public.list_own_auth_sessions() is
  'Owner: postgres (migration role). Returns only the authenticated user''s Auth sessions; no caller-supplied identity.';

revoke all on function public.list_own_auth_sessions() from public, anon;
grant execute on function public.list_own_auth_sessions() to authenticated;
