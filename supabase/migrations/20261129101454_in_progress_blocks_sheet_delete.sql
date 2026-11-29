-- A sheet can only be deleted if nothing has happened on it: every item still
-- Not started and never changed. In progress now counts as progress too (even if
-- it was set back to Not started), so a sheet with any work on it can only be archived.
create or replace function public.sheet_has_progress(target_sheet_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    exists (
      select 1 from public.qa_items i
      where i.sheet_id = target_sheet_id
        and (i.status <> 'not_started' or i.status_changed_at is not null or i.first_failed_at is not null)
    )
    or exists (select 1 from public.qa_photos where sheet_id = target_sheet_id)
    or exists (
      select 1 from public.qa_comments c join public.qa_items i on i.id = c.item_id
      where i.sheet_id = target_sheet_id
    )
    or exists (
      select 1 from public.defects d
      where d.qa_sheet_id = target_sheet_id
         or d.qa_item_id in (select id from public.qa_items where sheet_id = target_sheet_id)
    );
$$;
