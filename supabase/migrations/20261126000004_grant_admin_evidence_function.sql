-- The function itself checks public.app_is_admin(); grant execution so admins
-- can call it while ordinary users still receive no rows.

grant execute on function public.admin_color_evidence(char(7)) to authenticated;
