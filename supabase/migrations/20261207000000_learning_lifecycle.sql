-- M05: color learning lifecycle.
-- Additive and backward compatible: existing sync code keeps working, while the
-- application gains an explicit representation for conflicting primary evidence,
-- reactivation-safe observation identity, and recommendation review metadata.

alter table public.color_observations
  add column if not exists conflict boolean not null default false;

alter table public.naming_recommendations
  add column if not exists reviewed_at timestamptz,
  add column if not exists previous_name text;

-- Legacy supplementary rows must never be promoted to a primary vote. Primary
-- evidence only originates from the solid palette; every other source kind is
-- diagnostic/supplementary. Primary palette entries can still be demoted when a
-- project disagrees with itself, which is represented by conflict = true.
update public.color_observations
   set is_primary = false
 where is_primary
   and source_kind <> 'palette';

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'color_observations_primary_palette_only'
       and conrelid = 'public.color_observations'::regclass
  ) then
    alter table public.color_observations
      add constraint color_observations_primary_palette_only
      check (not is_primary or source_kind = 'palette');
  end if;

  if not exists (
    select 1 from pg_constraint
     where conname = 'color_observations_conflict_is_primary'
       and conrelid = 'public.color_observations'::regclass
  ) then
    alter table public.color_observations
      add constraint color_observations_conflict_is_primary
      check (not conflict or is_primary);
  end if;
end $$;

-- One abstaining primary row per (project, HEX) is already guaranteed by
-- color_observations_one_active_primary; these indexes serve the consensus
-- query, the conflict queue, and stable reactivation after a Trash cycle.
create index if not exists color_observations_conflict_idx
  on public.color_observations (hex, observed_at desc)
 where active and is_primary and conflict;

create index if not exists color_observations_primary_name_idx
  on public.color_observations (hex, normalized_name)
 where active and is_primary and not conflict;

create index if not exists color_observations_project_active_idx
  on public.color_observations (project_id, active, hex);

create index if not exists naming_recommendations_status_idx
  on public.naming_recommendations (status, created_at desc);

create index if not exists naming_recommendations_hex_name_idx
  on public.naming_recommendations (hex, suggested_name)
 where status = 'pending';
