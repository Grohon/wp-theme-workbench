-- Supabase did not apply default table grants to the authenticated role for
-- tables created by this migration set. RLS still controls row visibility.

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
