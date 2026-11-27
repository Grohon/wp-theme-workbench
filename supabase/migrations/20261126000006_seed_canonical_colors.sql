-- The library should be browsable before any project uses a color.
-- Seed canonical records from the standard naming dictionary.

insert into public.canonical_colors (
  hex,
  name,
  slug,
  naming_type,
  aliases,
  source,
  algorithm_version,
  review_status
)
select
  d.hex,
  d.name,
  d.slug,
  'standard',
  '{}',
  'seed',
  '1.0.0',
  'approved'
from public.naming_dictionary d
on conflict (hex) do nothing;
