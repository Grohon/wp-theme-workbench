-- Tables created by the initial migration did not receive default grants for
-- the service_role, which server-only writes need.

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
