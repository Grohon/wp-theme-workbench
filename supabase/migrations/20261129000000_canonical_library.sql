-- Phase B: richer canonical color records, a dedicated alias table, and
-- admin-only write policies for both.

alter table public.canonical_colors
  add column if not exists id uuid not null default extensions.gen_random_uuid() unique,
  add column if not exists color_family text,
  add column if not exists oklch_l double precision check (oklch_l between 0 and 1),
  add column if not exists oklch_c double precision check (oklch_c >= 0),
  add column if not exists oklch_h double precision check (oklch_h between 0 and 360),
  add column if not exists created_by uuid references public.profiles(id) on delete set null,
  add column if not exists approved_by uuid references public.profiles(id) on delete set null;

create index if not exists canonical_colors_family_idx on public.canonical_colors (color_family);

-- Backfill the 16 seed colors from the bundled Culori analysis (algorithm 1.1.0).
update public.canonical_colors set color_family = 'Neutral', oklch_l = 0.000000, oklch_c = 0.000000, oklch_h = 0.000000 where hex = '#000000';
update public.canonical_colors set color_family = 'Neutral', oklch_l = 1.000000, oklch_c = 0.000000, oklch_h = 0.000000 where hex = '#FFFFFF';
update public.canonical_colors set color_family = 'Red', oklch_l = 0.627955, oklch_c = 0.257683, oklch_h = 29.233880 where hex = '#FF0000';
update public.canonical_colors set color_family = 'Green', oklch_l = 0.866440, oklch_c = 0.294827, oklch_h = 142.495345 where hex = '#00FF00';
update public.canonical_colors set color_family = 'Blue', oklch_l = 0.452014, oklch_c = 0.313214, oklch_h = 264.052023 where hex = '#0000FF';
update public.canonical_colors set color_family = 'Yellow', oklch_l = 0.967983, oklch_c = 0.211006, oklch_h = 109.769236 where hex = '#FFFF00';
update public.canonical_colors set color_family = 'Teal', oklch_l = 0.905399, oklch_c = 0.154550, oklch_h = 194.768960 where hex = '#00FFFF';
update public.canonical_colors set color_family = 'Violet', oklch_l = 0.701674, oklch_c = 0.322491, oklch_h = 328.363415 where hex = '#FF00FF';
update public.canonical_colors set color_family = 'Neutral', oklch_l = 0.599871, oklch_c = 0.000000, oklch_h = 0.000000 where hex = '#808080';
update public.canonical_colors set color_family = 'Orange', oklch_l = 0.792688, oklch_c = 0.171026, oklch_h = 70.669916 where hex = '#FFA500';
update public.canonical_colors set color_family = 'Violet', oklch_l = 0.420914, oklch_c = 0.193453, oklch_h = 328.363415 where hex = '#800080';
update public.canonical_colors set color_family = 'Teal', oklch_l = 0.543123, oklch_c = 0.092710, oklch_h = 194.768960 where hex = '#008080';
update public.canonical_colors set color_family = 'Red', oklch_l = 0.867738, oklch_c = 0.073542, oklch_h = 7.085489 where hex = '#FFC0CB';
update public.canonical_colors set color_family = 'Red', oklch_l = 0.480613, oklch_c = 0.159657, oklch_h = 25.562106 where hex = '#A52A2A';
update public.canonical_colors set color_family = 'Blue', oklch_l = 0.271150, oklch_c = 0.187888, oklch_h = 264.052023 where hex = '#000080';
update public.canonical_colors set color_family = 'Yellow', oklch_l = 0.580665, oklch_c = 0.126576, oklch_h = 109.769236 where hex = '#808000';

create table if not exists public.color_aliases (
  id uuid primary key default extensions.gen_random_uuid(),
  hex char(7) not null references public.canonical_colors(hex) on delete cascade,
  alias text not null check (length(btrim(alias)) between 1 and 80),
  alias_normalized text not null,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles(id) on delete set null,
  unique (hex, alias_normalized)
);

create index if not exists color_aliases_normalized_idx on public.color_aliases (alias_normalized);

alter table public.color_aliases enable row level security;

drop policy if exists color_aliases_select on public.color_aliases;
create policy color_aliases_select on public.color_aliases for select to authenticated
  using (true);

drop policy if exists color_aliases_admin_write on public.color_aliases;
create policy color_aliases_admin_write on public.color_aliases for all to authenticated
  using (public.app_is_admin())
  with check (public.app_is_admin());

grant select, insert, update, delete on public.color_aliases to authenticated;
grant all on public.color_aliases to service_role;

-- Keep the legacy text[] field in sync for existing API responses.
create or replace function public.sync_canonical_alias_array()
returns trigger
language plpgsql
as $$
declare
  target_hex char(7);
begin
  target_hex := case when tg_op = 'DELETE' then old.hex else new.hex end;
  update public.canonical_colors
     set aliases = coalesce(
           (select array_agg(alias order by alias) from public.color_aliases where hex = target_hex),
           '{}'::text[]
         ),
         updated_at = now()
   where hex = target_hex;

  if tg_op = 'UPDATE' and old.hex is distinct from new.hex then
    update public.canonical_colors
       set aliases = coalesce(
             (select array_agg(alias order by alias) from public.color_aliases where hex = old.hex),
             '{}'::text[]
           ),
           updated_at = now()
     where hex = old.hex;
  end if;

  return null;
end;
$$;

drop trigger if exists trg_sync_canonical_alias_array on public.color_aliases;
create trigger trg_sync_canonical_alias_array
  after insert or update or delete on public.color_aliases
  for each row execute function public.sync_canonical_alias_array();
