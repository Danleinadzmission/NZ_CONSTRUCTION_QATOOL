-- Stage 4: photos
-- Photos on check items, stamped as evidence; an item-level trade; storage with
-- policies that match the item's permissions.

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------

create type public.photo_status as enum ('uploading', 'ready');
create type public.photo_location_status as enum ('ok', 'denied', 'unavailable');
-- exif: from the photo itself. upload: the phone's clock when it was added.
create type public.photo_time_source as enum ('exif', 'upload');

alter type public.qa_event_kind add value 'trade';
alter type public.qa_event_kind add value 'photo_added';
alter type public.qa_event_kind add value 'photo_trade';
alter type public.qa_event_kind add value 'photo_removed';

-- ---------------------------------------------------------------------------
-- An item's own trade (separate from who it's assigned to)
-- ---------------------------------------------------------------------------

alter table public.qa_items
  add column trade_id uuid references public.project_trades (id) on delete set null;

create index qa_items_trade_id_idx on public.qa_items (trade_id);

-- Visibility now also counts the item's own trade for subcontractors.
create function public.can_see_qa_item(
  item_project_id uuid,
  item_sheet_id uuid,
  item_assigned_trade_id uuid,
  item_user_id uuid,
  item_trade_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    public.is_project_staff(item_project_id)
    or public.my_project_role(item_project_id) = 'viewer'
    or (
      public.my_project_role(item_project_id) = 'subcontractor'
      and (
        item_user_id = auth.uid()
        or item_assigned_trade_id = public.my_project_trade_id(item_project_id)
        or item_trade_id = public.my_project_trade_id(item_project_id)
        or exists (
          select 1 from public.qa_sheets s
          where s.id = item_sheet_id
            and s.project_trade_id = public.my_project_trade_id(item_project_id)
        )
      )
    );
$$;

create or replace function public.can_see_item(target_item_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.qa_items i
    where i.id = target_item_id
      and public.can_see_qa_item(i.project_id, i.sheet_id, i.assigned_trade_id, i.assigned_user_id, i.trade_id)
  );
$$;

create or replace function public.can_comment_on_item(target_item_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.qa_items i
    where i.id = target_item_id
      and public.can_see_qa_item(i.project_id, i.sheet_id, i.assigned_trade_id, i.assigned_user_id, i.trade_id)
      and (public.is_project_staff(i.project_id) or public.my_project_role(i.project_id) = 'subcontractor')
  );
$$;

create or replace function public.can_see_qa_sheet(sheet_id uuid, sheet_project_id uuid, sheet_trade_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    public.is_project_staff(sheet_project_id)
    or public.my_project_role(sheet_project_id) = 'viewer'
    or (
      public.my_project_role(sheet_project_id) = 'subcontractor'
      and (
        sheet_trade_id = public.my_project_trade_id(sheet_project_id)
        or exists (
          select 1 from public.qa_items i
          where i.sheet_id = can_see_qa_sheet.sheet_id
            and i.removed_at is null
            and (
              i.assigned_user_id = auth.uid()
              or i.assigned_trade_id = public.my_project_trade_id(sheet_project_id)
              or i.trade_id = public.my_project_trade_id(sheet_project_id)
            )
        )
      )
    );
$$;

drop policy "People see the items they're allowed to" on public.qa_items;
drop policy "Site staff update items; subcontractors update their own" on public.qa_items;

create policy "People see the items they're allowed to"
on public.qa_items for select to authenticated
using (public.can_see_qa_item(project_id, sheet_id, assigned_trade_id, assigned_user_id, trade_id));

create policy "Site staff update items; subcontractors update their own"
on public.qa_items for update to authenticated
using (
  public.is_project_staff(project_id)
  or (
    public.my_project_role(project_id) = 'subcontractor'
    and public.can_see_qa_item(project_id, sheet_id, assigned_trade_id, assigned_user_id, trade_id)
  )
)
with check (
  public.is_project_staff(project_id)
  or (
    public.my_project_role(project_id) = 'subcontractor'
    and public.can_see_qa_item(project_id, sheet_id, assigned_trade_id, assigned_user_id, trade_id)
  )
);

drop function public.can_see_qa_item(uuid, uuid, uuid, uuid);

-- The item's trade must be on the project's trade list.
create or replace function public.check_qa_item_links()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.sheet_id is distinct from (select sheet_id from public.qa_sections where id = new.section_id) then
    raise exception 'That section isn''t on this sheet.' using errcode = 'P0001';
  end if;
  if new.project_id is distinct from (select project_id from public.qa_sheets where id = new.sheet_id) then
    raise exception 'That sheet isn''t on this project.' using errcode = 'P0001';
  end if;
  if new.assigned_user_id is not null and not exists (
    select 1 from public.project_members where project_id = new.project_id and user_id = new.assigned_user_id
  ) then
    raise exception 'You can only assign people on this project.' using errcode = 'P0001';
  end if;
  if new.assigned_trade_id is not null and not exists (
    select 1 from public.project_trades where id = new.assigned_trade_id and project_id = new.project_id
  ) then
    raise exception 'That trade isn''t on this project''s trade list.' using errcode = 'P0001';
  end if;
  if new.trade_id is not null and not exists (
    select 1 from public.project_trades where id = new.trade_id and project_id = new.project_id
  ) then
    raise exception 'That trade isn''t on this project''s trade list.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- Same rules as before, plus: setting the item's trade counts as assigning.
create or replace function public.guard_qa_item_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  content_changed boolean;
  assigning_changed boolean;
begin
  if new.id <> old.id or new.sheet_id <> old.sheet_id or new.project_id <> old.project_id
     or new.created_at <> old.created_at then
    raise exception 'Items can''t be moved to another sheet or project.' using errcode = 'P0001';
  end if;

  content_changed :=
    new.title is distinct from old.title
    or new.requirement is distinct from old.requirement
    or new.source is distinct from old.source
    or new.is_hold_point is distinct from old.is_hold_point
    or new.position is distinct from old.position
    or new.section_id is distinct from old.section_id
    or new.removed_at is distinct from old.removed_at;

  assigning_changed :=
    new.assigned_user_id is distinct from old.assigned_user_id
    or new.assigned_trade_id is distinct from old.assigned_trade_id
    or new.trade_id is distinct from old.trade_id
    or new.reminder_date is distinct from old.reminder_date
    or new.reminder_channel is distinct from old.reminder_channel;

  if auth.uid() is not null then
    if content_changed and not public.is_project_manager(old.project_id) then
      raise exception 'Only admins and construction managers can edit or remove items.' using errcode = 'P0001';
    end if;
    if assigning_changed and not public.is_project_staff(old.project_id) then
      raise exception 'Only managers and site staff can assign items, set their trade or set reminders.'
        using errcode = 'P0001';
    end if;
    if new.status is distinct from old.status
       and not public.is_project_staff(old.project_id)
       and not (old.status in ('not_started', 'in_progress') and new.status in ('not_started', 'in_progress'))
    then
      raise exception 'Only managers and site staff can set Pass, Fail or N/A, or change a checked item.'
        using errcode = 'P0001';
    end if;
  end if;

  new.status_changed_at := old.status_changed_at;
  new.status_changed_by := old.status_changed_by;
  new.first_failed_at := old.first_failed_at;
  new.last_failed_at := old.last_failed_at;
  new.removed_by := old.removed_by;

  if new.status is distinct from old.status then
    new.status_changed_at := now();
    new.status_changed_by := auth.uid();
    if new.status = 'fail' then
      new.first_failed_at := coalesce(old.first_failed_at, now());
      new.last_failed_at := now();
    end if;
  end if;
  if new.removed_at is not null and old.removed_at is null then
    new.removed_by := auth.uid();
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- Log changes to the item's trade.
create function public.log_qa_item_trade()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.trade_id is distinct from old.trade_id then
    insert into public.qa_events (sheet_id, item_id, actor_id, kind, old_value, new_value)
    values (
      new.sheet_id, new.id, auth.uid(), 'trade',
      public.trade_entry_label(old.trade_id), public.trade_entry_label(new.trade_id)
    );
  end if;
  return new;
end;
$$;

create trigger qa_items_log_trade
after update on public.qa_items
for each row execute function public.log_qa_item_trade();

-- ---------------------------------------------------------------------------
-- Photos
-- ---------------------------------------------------------------------------

create table public.qa_photos (
  -- Made by the browser before uploading, so retrying never creates a duplicate.
  id uuid primary key,
  item_id uuid not null references public.qa_items (id) on delete cascade,
  -- Copied from the item so permission checks and the gallery stay simple.
  sheet_id uuid not null references public.qa_sheets (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  comment_id uuid references public.qa_comments (id) on delete set null,
  project_trade_id uuid references public.project_trades (id) on delete set null,
  -- Evidence. These can't be changed once the photo is saved.
  taken_at timestamptz not null,
  taken_at_source public.photo_time_source not null,
  uploaded_at timestamptz not null default now(),
  uploaded_by uuid not null references public.profiles (id) default auth.uid(),
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  accuracy_m double precision check (accuracy_m >= 0),
  location_status public.photo_location_status not null,
  stamp_text text not null,
  stamped_path text not null,
  original_path text not null,
  thumb_path text not null,
  width integer,
  height integer,
  status public.photo_status not null default 'uploading',
  -- Photos are never deleted. A manager can remove one, with a reason.
  removed_at timestamptz,
  removed_by uuid references public.profiles (id) on delete set null,
  removed_reason text,
  created_at timestamptz not null default now(),
  constraint qa_photos_location_given check (
    (location_status = 'ok') = (latitude is not null and longitude is not null)
  ),
  constraint qa_photos_removal_has_reason check (
    removed_at is null or length(trim(coalesce(removed_reason, ''))) > 0
  )
);

create index qa_photos_item_id_idx on public.qa_photos (item_id);
create index qa_photos_project_id_idx on public.qa_photos (project_id, taken_at desc);

-- The history can point at a photo, so it can show a thumbnail.
alter table public.qa_events add column photo_id uuid references public.qa_photos (id) on delete set null;

-- Checks a new photo points at the right item, sheet, project and company.
create function public.check_qa_photo_links()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.qa_items i
    where i.id = new.item_id and i.sheet_id = new.sheet_id and i.project_id = new.project_id
      and public.project_company_id(i.project_id) = new.company_id
  ) then
    raise exception 'That photo doesn''t match its item.' using errcode = 'P0001';
  end if;
  if new.comment_id is not null and not exists (
    select 1 from public.qa_comments where id = new.comment_id and item_id = new.item_id
  ) then
    raise exception 'That comment isn''t on this item.' using errcode = 'P0001';
  end if;
  if new.project_trade_id is not null and not exists (
    select 1 from public.project_trades where id = new.project_trade_id and project_id = new.project_id
  ) then
    raise exception 'That trade isn''t on this project''s trade list.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger qa_photos_check_links
before insert or update on public.qa_photos
for each row execute function public.check_qa_photo_links();

-- The evidence on a photo can't be changed. Only the trade, the upload status
-- (uploading -> ready) and removal (managers, with a reason) can change.
create function public.guard_qa_photo_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.item_id <> old.item_id or new.sheet_id <> old.sheet_id or new.project_id <> old.project_id
     or new.company_id <> old.company_id
     or new.comment_id is distinct from old.comment_id
     or new.taken_at <> old.taken_at or new.taken_at_source <> old.taken_at_source
     or new.uploaded_at <> old.uploaded_at or new.uploaded_by <> old.uploaded_by
     or new.latitude is distinct from old.latitude or new.longitude is distinct from old.longitude
     or new.accuracy_m is distinct from old.accuracy_m or new.location_status <> old.location_status
     or new.stamp_text <> old.stamp_text
     or new.stamped_path <> old.stamped_path or new.original_path <> old.original_path
     or new.thumb_path <> old.thumb_path
     or new.width is distinct from old.width or new.height is distinct from old.height
     or new.created_at <> old.created_at
  then
    raise exception 'A photo''s stamp and details can''t be changed.' using errcode = 'P0001';
  end if;

  if new.status <> old.status and not (old.status = 'uploading' and new.status = 'ready') then
    raise exception 'That photo has already been saved.' using errcode = 'P0001';
  end if;

  if old.removed_at is not null and (
    new.removed_at is distinct from old.removed_at or new.removed_reason is distinct from old.removed_reason
  ) then
    raise exception 'That photo has already been removed.' using errcode = 'P0001';
  end if;

  if auth.uid() is not null then
    if new.status <> old.status and old.uploaded_by <> auth.uid() then
      raise exception 'Only the person who took a photo can finish uploading it.' using errcode = 'P0001';
    end if;
    if new.project_trade_id is distinct from old.project_trade_id
       and old.uploaded_by <> auth.uid()
       and not public.is_project_staff(old.project_id) then
      raise exception 'Only the person who took the photo, or site staff, can change its trade.' using errcode = 'P0001';
    end if;
    if new.removed_at is not null and old.removed_at is null and not public.is_project_manager(old.project_id) then
      raise exception 'Only admins and construction managers can remove photos.' using errcode = 'P0001';
    end if;
  end if;

  if new.removed_at is not null and old.removed_at is null then
    new.removed_at := now();
    new.removed_by := auth.uid();
  else
    new.removed_by := old.removed_by;
  end if;
  return new;
end;
$$;

create trigger qa_photos_guard_update
before update on public.qa_photos
for each row execute function public.guard_qa_photo_update();

-- Photo history: added (once uploaded), trade changed, removed.
create function public.log_qa_photo_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'ready' then
      insert into public.qa_events (sheet_id, item_id, photo_id, actor_id, kind, new_value, created_at)
      values (new.sheet_id, new.item_id, new.id, new.uploaded_by, 'photo_added',
              public.trade_entry_label(new.project_trade_id), new.uploaded_at);
    end if;
    return new;
  end if;

  if new.status = 'ready' and old.status = 'uploading' then
    insert into public.qa_events (sheet_id, item_id, photo_id, actor_id, kind, new_value)
    values (new.sheet_id, new.item_id, new.id, new.uploaded_by, 'photo_added', public.trade_entry_label(new.project_trade_id));
  elsif new.project_trade_id is distinct from old.project_trade_id and new.status = 'ready' then
    insert into public.qa_events (sheet_id, item_id, photo_id, actor_id, kind, old_value, new_value)
    values (
      new.sheet_id, new.item_id, new.id, auth.uid(), 'photo_trade',
      public.trade_entry_label(old.project_trade_id), public.trade_entry_label(new.project_trade_id)
    );
  end if;

  if new.removed_at is not null and old.removed_at is null then
    insert into public.qa_events (sheet_id, item_id, photo_id, actor_id, kind, new_value)
    values (new.sheet_id, new.item_id, new.id, auth.uid(), 'photo_removed', new.removed_reason);
  end if;
  return new;
end;
$$;

create trigger qa_photos_log_changes
after insert or update on public.qa_photos
for each row execute function public.log_qa_photo_changes();

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.qa_photos enable row level security;
revoke all on public.qa_photos from anon;
grant select, insert, update on public.qa_photos to authenticated;

-- Photos follow their item. People also see their own photos while they upload.
create policy "Photos follow their item"
on public.qa_photos for select to authenticated
using (
  public.can_see_item(item_id)
  and (status = 'ready' or uploaded_by = auth.uid())
);

-- Staff and subcontractors can add photos to items they can see. Viewers can't.
create policy "Staff and subcontractors can add photos"
on public.qa_photos for insert to authenticated
with check (
  uploaded_by = auth.uid()
  and status = 'uploading'
  and removed_at is null
  and public.can_comment_on_item(item_id)
);

-- The guard trigger decides which changes each person may make.
create policy "People who can add photos can update them"
on public.qa_photos for update to authenticated
using (public.can_comment_on_item(item_id))
with check (public.can_comment_on_item(item_id));

-- ---------------------------------------------------------------------------
-- Storage: private bucket, files at {company}/{project}/{item}/{photo}/{variant}.jpg
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('qa-photos', 'qa-photos', false, 5242880, array['image/jpeg']);

-- The photo row a storage path belongs to, if the path is laid out correctly.
create function public.photo_for_object(object_name text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
  from public.qa_photos p
  where (storage.foldername(object_name))[4] = p.id::text
    and object_name in (p.stamped_path, p.original_path, p.thumb_path);
$$;

create function public.can_read_photo_object(object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.qa_photos p
    where p.id = public.photo_for_object(object_name)
      and public.can_see_item(p.item_id)
      and (p.status = 'ready' or p.uploaded_by = auth.uid())
  );
$$;

create function public.can_upload_photo_object(object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.qa_photos p
    where p.id = public.photo_for_object(object_name)
      and p.uploaded_by = auth.uid()
      and p.status = 'uploading'
  );
$$;

create policy "Photo files follow their item"
on storage.objects for select to authenticated
using (bucket_id = 'qa-photos' and public.can_read_photo_object(name));

create policy "People upload files for their own photos"
on storage.objects for insert to authenticated
with check (bucket_id = 'qa-photos' and public.can_upload_photo_object(name));

-- No update or delete policies: photo files are never replaced or deleted from the app.
