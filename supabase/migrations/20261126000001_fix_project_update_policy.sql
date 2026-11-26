-- Editors must be able to update folder projects created by other members.
-- The previous WITH CHECK required creator_id = auth.uid(), which blocked that case.

drop policy if exists projects_update on public.projects;
create policy projects_update on public.projects for update to authenticated
  using (public.can_write_project(id))
  with check (
    (folder_id is null and creator_id = auth.uid())
    or (
      folder_id is not null
      and public.folder_role(folder_id, auth.uid()) in ('owner', 'editor')
    )
  );
