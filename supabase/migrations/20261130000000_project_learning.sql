-- Phase C: observation provenance, stable observation identity, and dedup rules.

alter table public.color_observations
  add column if not exists normalized_name text,
  add column if not exists source_type text not null default 'imported'
    check (source_type in ('imported', 'manual')),
  add column if not exists first_observed_at timestamptz not null default now(),
  add column if not exists last_updated_at timestamptz not null default now();

update public.color_observations
   set normalized_name = lower(btrim(name)),
       first_observed_at = coalesce(first_observed_at, observed_at),
       last_updated_at = coalesce(last_updated_at, observed_at)
 where normalized_name is null;

-- One primary vote per project and HEX; supplementary observations stay distinct by source path.
create unique index if not exists color_observations_one_primary_vote
  on public.color_observations (project_id, hex)
  where active and is_primary;

create unique index if not exists color_observations_one_supplementary
  on public.color_observations (project_id, hex, source_kind, source_path)
  where active and not is_primary;

create index if not exists color_observations_norm_name_idx
  on public.color_observations (normalized_name)
  where active and is_primary;
