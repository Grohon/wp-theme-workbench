-- Phase 9: materialized project counters for listing pages.

alter table public.projects
  add column if not exists color_count integer not null default 0,
  add column if not exists font_family_count integer not null default 0;

create or replace function public.project_document_counts(p_document jsonb)
returns table (color_count integer, font_family_count integer)
language sql
immutable
set search_path = ''
as $$
  select
    case
      when jsonb_typeof(p_document #> '{settings,color,palette}') = 'array'
      then pg_catalog.jsonb_array_length(p_document #> '{settings,color,palette}')
      else 0
    end::integer as color_count,
    case
      when jsonb_typeof(p_document #> '{settings,typography,fontFamilies}') = 'array'
      then pg_catalog.jsonb_array_length(p_document #> '{settings,typography,fontFamilies}')
      else 0
    end::integer as font_family_count;
$$;

create or replace function public.set_project_document_counts()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  select counts.color_count, counts.font_family_count
    into new.color_count, new.font_family_count
    from public.project_document_counts(new.document) as counts;
  return new;
end;
$$;

drop trigger if exists trg_set_project_document_counts on public.projects;
create trigger trg_set_project_document_counts
  before insert or update of document on public.projects
  for each row execute function public.set_project_document_counts();

update public.projects p
   set color_count = (
         select counts.color_count
           from public.project_document_counts(p.document) as counts
       ),
       font_family_count = (
         select counts.font_family_count
           from public.project_document_counts(p.document) as counts
       )
 where exists (
         select 1
           from public.project_document_counts(p.document) as counts
          where p.color_count is distinct from counts.color_count
             or p.font_family_count is distinct from counts.font_family_count
       );

revoke all on function public.project_document_counts(jsonb) from public, anon;
grant execute on function public.project_document_counts(jsonb) to authenticated;
