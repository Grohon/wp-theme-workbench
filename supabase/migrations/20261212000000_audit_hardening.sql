-- Conflict evidence must keep one supplementary row per distinct name. Without
-- `name` in the key, two conflicting primary names for the same HEX collide on
-- the supplementary unique index and the save/import RPC fails.
drop index if exists public.color_observations_one_supplementary;
create unique index color_observations_one_supplementary
  on public.color_observations (project_id, hex, source_kind, source_path, coalesce(name, ''))
  where active and not is_primary;

-- folder_owner_in_chain is an internal helper for definer RPCs. It must not be
-- callable directly by authenticated users: that would expose ownership of
-- arbitrary (folder, user) pairs, including trashed folders.
revoke all on function public.folder_owner_in_chain(uuid, uuid) from authenticated;
