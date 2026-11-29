-- Stage 6: defects
-- Defect walks, defects tagged to a trade, their photos (with markup), comments and
-- history, sending each trade only their own list (with a secure read-only link),
-- and overdue reminders to trades. Status changes go through set_defect_status,
-- so the rules (who can fix, close and reopen) can't be skipped.

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------

create type public.defect_status as enum ('open', 'fixed', 'closed');
create type public.defect_priority as enum ('low', 'normal', 'high');
create type public.defect_photo_purpose as enum ('logged', 'fix');
create type public.defect_event_kind as enum (
  'created', 'edited', 'trade', 'status', 'photo_added', 'photo_removed', 'photo_linked', 'sent', 'removed'
);

alter type public.notification_kind add value 'defect_list';
alter type public.notification_kind add value 'defect_overdue';
alter type public.qa_event_kind add value 'defect_created';

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.defect_walks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  started_by uuid references public.profiles (id) on delete set null default auth.uid(),
  started_at timestamptz not null default now(),
  ended_at timestamptz
);

create index defect_walks_project_id_idx on public.defect_walks (project_id, started_at desc);
-- One walk on the go per person per project.
create unique index defect_walks_one_active on public.defect_walks (project_id, started_by) where ended_at is null;

create table public.defects (
  -- Usually made by the browser, so saving again (weak signal) never makes a copy.
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  -- #1, #2… per project. Set by a trigger.
  number integer not null,
  description text not null check (length(trim(description)) > 0),
  project_trade_id uuid not null references public.project_trades (id) on delete restrict,
  level text,
  zone text,
  qa_item_id uuid references public.qa_items (id) on delete set null,
  qa_sheet_id uuid references public.qa_sheets (id) on delete set null,
  walk_id uuid references public.defect_walks (id) on delete set null,
  priority public.defect_priority not null default 'normal',
  due_date date,
  status public.defect_status not null default 'open',
  status_changed_at timestamptz,
  status_changed_by uuid references public.profiles (id) on delete set null,
  fixed_at timestamptz,
  closed_at timestamptz,
  reopened_count integer not null default 0,
  -- The NZ day the trade was last emailed about it being overdue.
  overdue_reminded_on date,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Hidden, never deleted.
  removed_at timestamptz,
  removed_by uuid references public.profiles (id) on delete set null,
  removed_reason text,
  unique (project_id, number),
  constraint defects_removal_has_reason check (
    removed_at is null or length(trim(coalesce(removed_reason, ''))) > 0
  )
);

create index defects_project_id_idx on public.defects (project_id, status);
create index defects_trade_idx on public.defects (project_trade_id);
create index defects_walk_idx on public.defects (walk_id);
create index defects_qa_item_idx on public.defects (qa_item_id);

create trigger defects_set_updated_at
before update on public.defects
for each row execute function public.set_updated_at();

create table public.defect_photos (
  -- Made by the browser before uploading, so retrying never creates a duplicate.
  id uuid primary key,
  defect_id uuid not null references public.defects (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  purpose public.defect_photo_purpose not null default 'logged',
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
  -- The marked-up copy (red arrows, circles, lines), kept beside the stamped one.
  marked_path text,
  markup jsonb,
  width integer,
  height integer,
  status public.photo_status not null default 'uploading',
  removed_at timestamptz,
  removed_by uuid references public.profiles (id) on delete set null,
  removed_reason text,
  created_at timestamptz not null default now(),
  constraint defect_photos_location_given check (
    (location_status = 'ok') = (latitude is not null and longitude is not null)
  ),
  constraint defect_photos_removal_has_reason check (
    removed_at is null or length(trim(coalesce(removed_reason, ''))) > 0
  )
);

create index defect_photos_defect_id_idx on public.defect_photos (defect_id);

-- QA photos shown on a defect made from a QA item. Same files, same stamp.
create table public.defect_photo_links (
  defect_id uuid not null references public.defects (id) on delete cascade,
  qa_photo_id uuid not null references public.qa_photos (id) on delete cascade,
  linked_by uuid references public.profiles (id) on delete set null default auth.uid(),
  linked_at timestamptz not null default now(),
  primary key (defect_id, qa_photo_id)
);

create index defect_photo_links_photo_idx on public.defect_photo_links (qa_photo_id);

create table public.defect_comments (
  id uuid primary key default gen_random_uuid(),
  defect_id uuid not null references public.defects (id) on delete cascade,
  author_id uuid references public.profiles (id) on delete set null default auth.uid(),
  body text not null check (length(trim(body)) > 0),
  created_at timestamptz not null default now()
);

create index defect_comments_defect_id_idx on public.defect_comments (defect_id);

-- Each time a trade is sent its list (by a person, or the overdue reminder).
create table public.defect_list_sends (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  project_trade_id uuid not null references public.project_trades (id) on delete cascade,
  kind text not null default 'manual' check (kind in ('manual', 'reminder')),
  sent_by uuid references public.profiles (id) on delete set null,
  sent_at timestamptz not null default now(),
  open_only boolean not null default false,
  defect_ids uuid[] not null,
  defect_count integer not null,
  recipients text[] not null default '{}',
  -- The secure link. Only a hash of its token is kept here.
  token_hash text not null unique,
  expires_at timestamptz not null
);

create index defect_list_sends_project_idx on public.defect_list_sends (project_id, sent_at desc);

-- The history: one row per change, written only by triggers and the status function.
create table public.defect_events (
  id uuid primary key default gen_random_uuid(),
  defect_id uuid not null references public.defects (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  kind public.defect_event_kind not null,
  field text,
  old_value text,
  new_value text,
  note text,
  photo_id uuid,
  send_id uuid references public.defect_list_sends (id) on delete set null,
  created_at timestamptz not null default now()
);

create index defect_events_defect_id_idx on public.defect_events (defect_id, created_at);

-- ---------------------------------------------------------------------------
-- Permission helpers
-- ---------------------------------------------------------------------------

-- Staff and viewers see every defect on the project; a subcontractor sees only
-- their own trade's.
create function public.can_see_defect_row(defect_project_id uuid, defect_trade_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    public.is_project_staff(defect_project_id)
    or public.my_project_role(defect_project_id) = 'viewer'
    or (
      public.my_project_role(defect_project_id) = 'subcontractor'
      and defect_trade_id = public.my_project_trade_id(defect_project_id)
    );
$$;

create function public.can_see_defect(target_defect_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.defects d
    where d.id = target_defect_id
      and public.can_see_defect_row(d.project_id, d.project_trade_id)
      and (d.removed_at is null or public.is_project_staff(d.project_id))
  );
$$;

-- Staff, and the subcontractor on that trade. Not viewers.
create function public.can_comment_on_defect(target_defect_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.defects d
    where d.id = target_defect_id
      and d.removed_at is null
      and (
        public.is_project_staff(d.project_id)
        or (
          public.my_project_role(d.project_id) = 'subcontractor'
          and d.project_trade_id = public.my_project_trade_id(d.project_id)
        )
      )
  );
$$;

-- "Overdue": the due date has passed (NZ time) and it isn't closed.
create function public.defect_is_overdue(defect_due date, defect_status public.defect_status, on_day date default null)
returns boolean
language sql
stable
set search_path = ''
as $$
  select defect_due is not null
    and defect_status <> 'closed'
    and defect_due < coalesce(on_day, (now() at time zone 'Pacific/Auckland')::date);
$$;

create function public.defect_status_label(s public.defect_status)
returns text
language sql
immutable
set search_path = ''
as $$
  select case s when 'open' then 'Open' when 'fixed' then 'Fixed (awaiting check)' else 'Closed' end;
$$;

-- ---------------------------------------------------------------------------
-- Defects: business rules (triggers)
-- ---------------------------------------------------------------------------

-- New defects: number, company and starting status come from here, not the app.
create function public.prepare_new_defect()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  item record;
begin
  new.company_id := public.project_company_id(new.project_id);
  -- One numbering per project, even when two people save at once.
  perform pg_advisory_xact_lock(hashtext('defect-number:' || new.project_id::text));
  select coalesce(max(number), 0) + 1 into new.number from public.defects where project_id = new.project_id;

  new.status := 'open';
  new.status_changed_at := null;
  new.status_changed_by := null;
  new.fixed_at := null;
  new.closed_at := null;
  new.reopened_count := 0;
  new.overdue_reminded_on := null;
  new.removed_at := null;
  new.removed_by := null;
  new.removed_reason := null;
  if auth.uid() is not null then
    new.created_by := auth.uid();
    new.created_at := now();
  end if;
  new.level := nullif(trim(new.level), '');
  new.zone := nullif(trim(new.zone), '');
  new.description := trim(new.description);

  if new.qa_item_id is not null then
    select id, sheet_id, project_id into item from public.qa_items where id = new.qa_item_id;
    if item.id is null or item.project_id <> new.project_id then
      raise exception 'That QA item isn''t on this project.' using errcode = 'P0001';
    end if;
    new.qa_sheet_id := item.sheet_id;
  end if;
  return new;
end;
$$;

create trigger defects_prepare_new
before insert on public.defects
for each row execute function public.prepare_new_defect();

-- The trade, QA sheet and walk must belong to the same project.
create function public.check_defect_links()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.project_trades where id = new.project_trade_id and project_id = new.project_id
  ) then
    raise exception 'That trade isn''t on this project''s trade list.' using errcode = 'P0001';
  end if;
  if new.qa_sheet_id is not null and not exists (
    select 1 from public.qa_sheets where id = new.qa_sheet_id and project_id = new.project_id
  ) then
    raise exception 'That QA sheet isn''t on this project.' using errcode = 'P0001';
  end if;
  if new.qa_item_id is not null and not exists (
    select 1 from public.qa_items where id = new.qa_item_id and project_id = new.project_id
  ) then
    raise exception 'That QA item isn''t on this project.' using errcode = 'P0001';
  end if;
  if new.walk_id is not null and not exists (
    select 1 from public.defect_walks where id = new.walk_id and project_id = new.project_id
  ) then
    raise exception 'That walk isn''t on this project.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger defects_check_links
before insert or update on public.defects
for each row execute function public.check_defect_links();

-- What people may change directly. Status changes go through set_defect_status
-- (column grants stop direct updates); removal is staff only, with a reason, and
-- can't be undone.
create function public.guard_defect_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.project_id <> old.project_id or new.company_id <> old.company_id or new.number <> old.number
     or new.created_by is distinct from old.created_by or new.created_at <> old.created_at then
    raise exception 'A defect''s project, number and creator can''t be changed.' using errcode = 'P0001';
  end if;

  if old.removed_at is not null and (
    new.removed_at is distinct from old.removed_at or new.removed_reason is distinct from old.removed_reason
  ) then
    raise exception 'That defect has already been removed.' using errcode = 'P0001';
  end if;

  if new.removed_at is not null and old.removed_at is null then
    if auth.uid() is not null and not public.is_project_staff(old.project_id) then
      raise exception 'Only site staff can remove defects.' using errcode = 'P0001';
    end if;
    new.removed_at := now();
    new.removed_by := auth.uid();
  else
    new.removed_by := old.removed_by;
  end if;

  new.level := nullif(trim(new.level), '');
  new.zone := nullif(trim(new.zone), '');
  new.description := trim(new.description);
  if new.qa_item_id is distinct from old.qa_item_id then
    new.qa_sheet_id := (select sheet_id from public.qa_items where id = new.qa_item_id);
  end if;
  return new;
end;
$$;

create trigger defects_guard_update
before update on public.defects
for each row execute function public.guard_defect_update();

-- History for everything except status (logged by set_defect_status with its note).
create function public.log_defect_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := coalesce(auth.uid(), new.created_by);
begin
  if tg_op = 'INSERT' then
    insert into public.defect_events (defect_id, actor_id, kind, new_value, created_at)
    values (new.id, new.created_by, 'created', public.trade_entry_label(new.project_trade_id), new.created_at);
    -- The QA item's history says a defect was made from it.
    if new.qa_item_id is not null then
      insert into public.qa_events (sheet_id, item_id, actor_id, kind, new_value, created_at)
      select i.sheet_id, i.id, new.created_by, 'defect_created', '#' || new.number, new.created_at
      from public.qa_items i where i.id = new.qa_item_id;
    end if;
    return new;
  end if;

  actor := auth.uid();
  if new.project_trade_id <> old.project_trade_id then
    insert into public.defect_events (defect_id, actor_id, kind, old_value, new_value)
    values (new.id, actor, 'trade', public.trade_entry_label(old.project_trade_id), public.trade_entry_label(new.project_trade_id));
  end if;
  if new.description <> old.description then
    insert into public.defect_events (defect_id, actor_id, kind, field, old_value, new_value)
    values (new.id, actor, 'edited', 'description', old.description, new.description);
  end if;
  if new.level is distinct from old.level then
    insert into public.defect_events (defect_id, actor_id, kind, field, old_value, new_value)
    values (new.id, actor, 'edited', 'level', old.level, new.level);
  end if;
  if new.zone is distinct from old.zone then
    insert into public.defect_events (defect_id, actor_id, kind, field, old_value, new_value)
    values (new.id, actor, 'edited', 'zone', old.zone, new.zone);
  end if;
  if new.priority <> old.priority then
    insert into public.defect_events (defect_id, actor_id, kind, field, old_value, new_value)
    values (new.id, actor, 'edited', 'priority', old.priority::text, new.priority::text);
  end if;
  if new.due_date is distinct from old.due_date then
    insert into public.defect_events (defect_id, actor_id, kind, field, old_value, new_value)
    values (new.id, actor, 'edited', 'due_date', old.due_date::text, new.due_date::text);
  end if;
  if new.walk_id is distinct from old.walk_id then
    insert into public.defect_events (defect_id, actor_id, kind, field, old_value, new_value)
    values (new.id, actor, 'edited', 'walk',
            (select name from public.defect_walks where id = old.walk_id),
            (select name from public.defect_walks where id = new.walk_id));
  end if;
  if new.removed_at is not null and old.removed_at is null then
    insert into public.defect_events (defect_id, actor_id, kind, note)
    values (new.id, actor, 'removed', new.removed_reason);
  end if;
  return new;
end;
$$;

create trigger defects_log_changes
after insert or update on public.defects
for each row execute function public.log_defect_changes();

-- ---------------------------------------------------------------------------
-- Status changes
-- ---------------------------------------------------------------------------

-- Open -> Fixed: site staff, or the trade's own subcontractor with a fix photo.
-- Open or Fixed -> Closed: site staff. Fixed or Closed -> Open (reopen): site
-- staff, with a note. Every change is logged.
create function public.set_defect_status(
  target_defect_id uuid,
  new_status public.defect_status,
  status_note text default null,
  fix_photo_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d record;
  is_staff boolean;
  is_trade boolean;
  clean_note text := nullif(trim(coalesce(status_note, '')), '');
begin
  select * into d from public.defects where id = target_defect_id for update;
  if d.id is null or not public.can_see_defect(d.id) or d.removed_at is not null then
    raise exception 'That defect doesn''t exist, or you can''t see it.' using errcode = 'P0001';
  end if;

  is_staff := public.is_project_staff(d.project_id);
  is_trade := public.my_project_role(d.project_id) = 'subcontractor'
    and d.project_trade_id = public.my_project_trade_id(d.project_id);

  if new_status = d.status then
    raise exception 'It''s already %.', public.defect_status_label(d.status) using errcode = 'P0001';
  end if;

  if new_status = 'fixed' then
    if d.status <> 'open' then
      raise exception 'Reopen it before marking it fixed.' using errcode = 'P0001';
    end if;
    if not is_staff then
      if not is_trade then
        raise exception 'Only site staff or the trade it''s for can mark it fixed.' using errcode = 'P0001';
      end if;
      if fix_photo_id is null or not exists (
        select 1 from public.defect_photos p
        where p.id = fix_photo_id and p.defect_id = d.id and p.purpose = 'fix'
          and p.status = 'ready' and p.removed_at is null and p.uploaded_by = auth.uid()
      ) then
        raise exception 'Add a photo of the fix first.' using errcode = 'P0001';
      end if;
    end if;
  elsif new_status = 'closed' then
    if not is_staff then
      raise exception 'Only site staff can close defects.' using errcode = 'P0001';
    end if;
  else
    if not is_staff then
      raise exception 'Only site staff can reopen defects.' using errcode = 'P0001';
    end if;
    if clean_note is null then
      raise exception 'Add a note saying why it''s being reopened.' using errcode = 'P0001';
    end if;
  end if;

  update public.defects set
    status = new_status,
    status_changed_at = now(),
    status_changed_by = auth.uid(),
    fixed_at = case when new_status = 'fixed' then now() when new_status = 'open' then null else fixed_at end,
    closed_at = case when new_status = 'closed' then now() else null end,
    reopened_count = reopened_count + case when new_status = 'open' then 1 else 0 end,
    -- A reopened defect that's overdue gets a fresh reminder.
    overdue_reminded_on = case when new_status = 'open' then null else overdue_reminded_on end
  where id = d.id;

  insert into public.defect_events (defect_id, actor_id, kind, old_value, new_value, note, photo_id)
  values (d.id, auth.uid(), 'status', d.status::text, new_status::text, clean_note, fix_photo_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Photos
-- ---------------------------------------------------------------------------

create function public.check_defect_photo_links()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.defects d
    where d.id = new.defect_id and d.project_id = new.project_id and d.company_id = new.company_id
  ) then
    raise exception 'That photo doesn''t match its defect.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger defect_photos_check_links
before insert or update on public.defect_photos
for each row execute function public.check_defect_photo_links();

-- The evidence and markup can't be changed. Only the upload status (uploading ->
-- ready, by the uploader) and removal (site staff, with a reason) can change.
create function public.guard_defect_photo_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.defect_id <> old.defect_id or new.project_id <> old.project_id or new.company_id <> old.company_id
     or new.purpose <> old.purpose
     or new.taken_at <> old.taken_at or new.taken_at_source <> old.taken_at_source
     or new.uploaded_at <> old.uploaded_at or new.uploaded_by <> old.uploaded_by
     or new.latitude is distinct from old.latitude or new.longitude is distinct from old.longitude
     or new.accuracy_m is distinct from old.accuracy_m or new.location_status <> old.location_status
     or new.stamp_text <> old.stamp_text
     or new.stamped_path <> old.stamped_path or new.original_path <> old.original_path
     or new.thumb_path <> old.thumb_path or new.marked_path is distinct from old.marked_path
     or new.markup is distinct from old.markup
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
    if new.removed_at is not null and old.removed_at is null and not public.is_project_staff(old.project_id) then
      raise exception 'Only site staff can remove photos.' using errcode = 'P0001';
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

create trigger defect_photos_guard_update
before update on public.defect_photos
for each row execute function public.guard_defect_photo_update();

create function public.log_defect_photo_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (tg_op = 'INSERT' and new.status = 'ready') or (tg_op = 'UPDATE' and new.status = 'ready' and old.status = 'uploading') then
    insert into public.defect_events (defect_id, actor_id, kind, new_value, photo_id, created_at)
    values (new.defect_id, new.uploaded_by, 'photo_added', new.purpose::text, new.id,
            case when tg_op = 'INSERT' then new.uploaded_at else now() end);
  end if;
  if tg_op = 'UPDATE' and new.removed_at is not null and old.removed_at is null then
    insert into public.defect_events (defect_id, actor_id, kind, note, photo_id)
    values (new.defect_id, auth.uid(), 'photo_removed', new.removed_reason, new.id);
  end if;
  return new;
end;
$$;

create trigger defect_photos_log_changes
after insert or update on public.defect_photos
for each row execute function public.log_defect_photo_changes();

-- A linked QA photo must be from the same project, and the person must see it.
create function public.check_defect_photo_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.qa_photos p join public.defects d on d.id = new.defect_id
    where p.id = new.qa_photo_id and p.project_id = d.project_id and p.status = 'ready' and p.removed_at is null
  ) then
    raise exception 'That photo isn''t on this project.' using errcode = 'P0001';
  end if;
  insert into public.defect_events (defect_id, actor_id, kind, photo_id)
  values (new.defect_id, coalesce(auth.uid(), new.linked_by), 'photo_linked', new.qa_photo_id);
  return new;
end;
$$;

create trigger defect_photo_links_check
before insert on public.defect_photo_links
for each row execute function public.check_defect_photo_link();

-- QA photos can now also be seen through a defect they're linked to (a
-- subcontractor may see the defect without seeing the QA item).
create function public.can_see_qa_photo(target_photo_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.qa_photos p
    where p.id = target_photo_id
      and (
        (public.can_see_item(p.item_id) and (p.status = 'ready' or p.uploaded_by = auth.uid()))
        or (
          p.status = 'ready' and p.removed_at is null
          and exists (
            select 1 from public.defect_photo_links l
            where l.qa_photo_id = p.id and public.can_see_defect(l.defect_id)
          )
        )
      )
  );
$$;

drop policy "Photos follow their item" on public.qa_photos;
create policy "Photos follow their item or a linked defect"
on public.qa_photos for select to authenticated
using (public.can_see_qa_photo(id));

create or replace function public.can_read_photo_object(object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.can_see_qa_photo(public.photo_for_object(object_name));
$$;

-- ---------------------------------------------------------------------------
-- Sending each trade their list
-- ---------------------------------------------------------------------------

-- The details of each defect for an email or the shared page.
create function public.defect_list_json(ids uuid[], on_day date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', d.id,
      'number', d.number,
      'description', d.description,
      'level', d.level,
      'zone', d.zone,
      'priority', d.priority,
      'due_date', d.due_date,
      'status', d.status,
      'overdue', public.defect_is_overdue(d.due_date, d.status, on_day),
      -- The first photo, for a thumbnail: the defect's own (marked-up if it has
      -- markup), otherwise one linked from its QA item.
      'thumb', coalesce(
        (select jsonb_build_object('bucket', 'defect-photos', 'path', p.thumb_path, 'id', p.id)
         from public.defect_photos p
         where p.defect_id = d.id and p.status = 'ready' and p.removed_at is null and p.purpose = 'logged'
         order by p.taken_at limit 1),
        (select jsonb_build_object('bucket', 'qa-photos', 'path', q.thumb_path, 'id', q.id)
         from public.defect_photo_links l join public.qa_photos q on q.id = l.qa_photo_id
         where l.defect_id = d.id and q.status = 'ready' and q.removed_at is null
         order by q.taken_at limit 1)
      )
    )
    order by d.number
  ), '[]'::jsonb)
  from public.defects d
  where d.id = any (ids) and d.removed_at is null;
$$;

-- Queues one trade's list: makes the send record and its secure link, and one
-- email per recipient. Returns the send id, or null if there's no one to send to.
-- Internal: called by send_defect_lists and queue_defect_reminders.
create function public.queue_defect_list(
  target_trade_id uuid,
  ids uuid[],
  only_open boolean,
  send_kind text,
  actor uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  trade record;
  addresses text[];
  app_addresses text[];
  token text;
  send_id uuid;
  today date := (now() at time zone 'Pacific/Auckland')::date;
  base jsonb;
  address text;
begin
  select pt.id, pt.project_id, tc.trade, tc.company_name, tc.email, tc.extra_emails,
         p.name as project_name, c.name as company_name_owner
  into trade
  from public.project_trades pt
  join public.trade_companies tc on tc.id = pt.trade_company_id
  join public.projects p on p.id = pt.project_id
  join public.companies c on c.id = p.company_id
  where pt.id = target_trade_id;

  select coalesce(array_agg(distinct lower(trim(a))), '{}') into addresses
  from unnest(array[trade.email] || trade.extra_emails) a
  where a is not null and trim(a) <> '';
  if cardinality(addresses) = 0 or cardinality(ids) = 0 then
    return null;
  end if;

  -- Addresses that belong to this trade's app users get the normal app link.
  select coalesce(array_agg(lower(pr.email)), '{}') into app_addresses
  from public.project_members pm
  join public.profiles pr on pr.id = pm.user_id
  where pm.project_id = trade.project_id and pm.project_trade_id = trade.id and pm.role = 'subcontractor';

  token := rtrim(translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/', '-_'), '=');
  insert into public.defect_list_sends (
    project_id, project_trade_id, kind, sent_by, open_only, defect_ids, defect_count, recipients, token_hash, expires_at
  ) values (
    trade.project_id, trade.id, send_kind, actor, only_open, ids, cardinality(ids), addresses,
    encode(extensions.digest(token, 'sha256'), 'hex'), now() + interval '30 days'
  )
  returning id into send_id;

  base := jsonb_build_object(
    'send_id', send_id,
    'company_name', trade.company_name_owner,
    'project_id', trade.project_id,
    'project_name', trade.project_name,
    'trade_id', trade.id,
    'trade', trade.trade,
    'trade_company', trade.company_name,
    'open_only', only_open,
    'sent_by_name', public.person_label(actor),
    'date', today,
    'defects', public.defect_list_json(ids, today)
  );

  foreach address in array addresses loop
    insert into public.email_deliveries (dedupe_key, kind, to_email, payload)
    values (
      'defects:' || send_id || ':' || address,
      case when send_kind = 'reminder' then 'defect_overdue'::public.notification_kind else 'defect_list'::public.notification_kind end,
      address,
      base || case
        when address = any (app_addresses) then jsonb_build_object('link', 'app')
        else jsonb_build_object('link', 'shared', 'token', token)
      end
    );
  end loop;

  insert into public.defect_events (defect_id, actor_id, kind, new_value, note, send_id)
  select d, actor, 'sent', trade.company_name, cardinality(ids)::text, send_id
  from unnest(ids) d;
  return send_id;
end;
$$;

-- "Send to this trade" (one trade) or "Send each trade their list" (null: every
-- trade with something to send). A normal send has everything not closed; open
-- only leaves out the ones marked fixed. Returns what happened to each trade.
create function public.send_defect_lists(
  target_project_id uuid,
  target_trade_ids uuid[] default null,
  only_open boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  t record;
  ids uuid[];
  send_id uuid;
  results jsonb := '[]'::jsonb;
begin
  if not public.is_project_staff(target_project_id) then
    raise exception 'Only site staff can send defect lists.' using errcode = 'P0001';
  end if;

  for t in
    select pt.id, tc.company_name, tc.trade
    from public.project_trades pt
    join public.trade_companies tc on tc.id = pt.trade_company_id
    where pt.project_id = target_project_id
      and (target_trade_ids is null or pt.id = any (target_trade_ids))
    order by tc.trade, tc.company_name
  loop
    select coalesce(array_agg(d.id order by d.number), '{}') into ids
    from public.defects d
    where d.project_trade_id = t.id and d.removed_at is null
      and (d.status = 'open' or (not only_open and d.status = 'fixed'));

    if cardinality(ids) = 0 then
      -- Looping through every trade skips quiet ones without mentioning them.
      if target_trade_ids is not null then
        results := results || jsonb_build_object('trade_id', t.id, 'company', t.company_name, 'trade', t.trade,
                                                 'status', 'skipped', 'reason', 'nothing_open', 'count', 0);
      end if;
      continue;
    end if;

    send_id := public.queue_defect_list(t.id, ids, only_open, 'manual', auth.uid());
    results := results || jsonb_build_object(
      'trade_id', t.id, 'company', t.company_name, 'trade', t.trade,
      'status', case when send_id is null then 'skipped' else 'sent' end,
      'reason', case when send_id is null then 'no_email' end,
      'count', cardinality(ids), 'send_id', send_id
    );
  end loop;
  return results;
end;
$$;

-- Overdue reminders, run by the scheduled job between 7 and 10am NZ time. Each
-- trade gets one email listing its open overdue defects: the morning after a due
-- date, then every 7 days while it's still overdue. Fixed ones are waiting on the
-- site team, so they're left out. Returns how many trades were emailed.
create function public.queue_defect_reminders(run_at timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  nz_now timestamp := run_at at time zone 'Pacific/Auckland';
  today date := (run_at at time zone 'Pacific/Auckland')::date;
  t record;
  ids uuid[];
  sent integer := 0;
begin
  if nz_now::time < time '07:00' or nz_now::time >= time '10:00' then
    return 0;
  end if;

  for t in
    select distinct d.project_trade_id as id
    from public.defects d
    where d.removed_at is null and d.status = 'open'
      and d.due_date < today
      and (d.overdue_reminded_on is null or d.overdue_reminded_on <= today - 7)
  loop
    -- Lock this trade's overdue defects, so two runs can't both send.
    select coalesce(array_agg(id order by number), '{}') into ids
    from (
      select d.id, d.number from public.defects d
      where d.project_trade_id = t.id and d.removed_at is null and d.status = 'open' and d.due_date < today
        and exists (
          select 1 from public.defects due
          where due.project_trade_id = t.id and due.removed_at is null and due.status = 'open' and due.due_date < today
            and (due.overdue_reminded_on is null or due.overdue_reminded_on <= today - 7)
        )
      for update skip locked
    ) locked;
    if cardinality(ids) = 0 then
      continue;
    end if;

    if public.queue_defect_list(t.id, ids, true, 'reminder', null) is not null then
      sent := sent + 1;
    end if;
    update public.defects set overdue_reminded_on = today where id = any (ids);
  end loop;
  return sent;
end;
$$;

-- ---------------------------------------------------------------------------
-- The secure link (works logged out)
-- ---------------------------------------------------------------------------

-- The list behind a link: only that send's defects (as they are now), the trade,
-- the project and the company. Null if the token is wrong or the link has expired.
create function public.shared_defect_list(link_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'company_name', c.name,
    'project_name', p.name,
    'trade', tc.trade,
    'trade_company', tc.company_name,
    'sent_at', s.sent_at,
    'expires_at', s.expires_at,
    'open_only', s.open_only,
    'defects', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'id', d.id, 'number', d.number, 'description', d.description,
          'level', d.level, 'zone', d.zone, 'priority', d.priority, 'due_date', d.due_date,
          'status', d.status, 'overdue', public.defect_is_overdue(d.due_date, d.status),
          'photos', (
            select coalesce(jsonb_agg(x.photo order by x.taken_at), '[]'::jsonb) from (
              select jsonb_build_object('id', dp.id, 'marked', dp.marked_path is not null, 'purpose', dp.purpose) as photo,
                     dp.taken_at
              from public.defect_photos dp
              where dp.defect_id = d.id and dp.status = 'ready' and dp.removed_at is null
              union all
              select jsonb_build_object('id', q.id, 'marked', false, 'purpose', 'qa'), q.taken_at
              from public.defect_photo_links l join public.qa_photos q on q.id = l.qa_photo_id
              where l.defect_id = d.id and q.status = 'ready' and q.removed_at is null
            ) x
          )
        )
        order by d.number
      ), '[]'::jsonb)
      from public.defects d
      where d.id = any (s.defect_ids) and d.removed_at is null
    )
  )
  from public.defect_list_sends s
  join public.projects p on p.id = s.project_id
  join public.companies c on c.id = p.company_id
  join public.project_trades pt on pt.id = s.project_trade_id
  join public.trade_companies tc on tc.id = pt.trade_company_id
  where link_token is not null
    and s.token_hash = encode(extensions.digest(link_token, 'sha256'), 'hex')
    and s.expires_at > now();
$$;

-- Where a photo's file is, but only if it's on a defect in that link's list.
-- variant: 'full' (marked-up if there is one, else stamped) or 'thumb'.
create function public.shared_defect_photo(link_token text, target_photo_id uuid, variant text)
returns table (bucket text, path text)
language sql
stable
security definer
set search_path = ''
as $$
  with s as (
    select defect_ids from public.defect_list_sends
    where link_token is not null
      and token_hash = encode(extensions.digest(link_token, 'sha256'), 'hex')
      and expires_at > now()
  )
  select 'defect-photos', case when variant = 'thumb' then dp.thumb_path else coalesce(dp.marked_path, dp.stamped_path) end
  from public.defect_photos dp
  join public.defects d on d.id = dp.defect_id
  where dp.id = target_photo_id and dp.status = 'ready' and dp.removed_at is null and d.removed_at is null
    and exists (select 1 from s where d.id = any (s.defect_ids))
  union all
  select 'qa-photos', case when variant = 'thumb' then q.thumb_path else q.stamped_path end
  from public.qa_photos q
  join public.defect_photo_links l on l.qa_photo_id = q.id
  join public.defects d on d.id = l.defect_id
  where q.id = target_photo_id and q.status = 'ready' and q.removed_at is null and d.removed_at is null
    and exists (select 1 from s where d.id = any (s.defect_ids))
  limit 1;
$$;

-- ---------------------------------------------------------------------------
-- Storage: private bucket, files at {company}/{project}/{defect}/{photo}/{variant}.jpg
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('defect-photos', 'defect-photos', false, 5242880, array['image/jpeg']);

create function public.defect_photo_for_object(object_name text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
  from public.defect_photos p
  where (storage.foldername(object_name))[4] = p.id::text
    and object_name in (p.stamped_path, p.original_path, p.thumb_path, p.marked_path);
$$;

create function public.can_read_defect_photo_object(object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.defect_photos p
    where p.id = public.defect_photo_for_object(object_name)
      and public.can_see_defect(p.defect_id)
      and (p.status = 'ready' or p.uploaded_by = auth.uid())
  );
$$;

create function public.can_upload_defect_photo_object(object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.defect_photos p
    where p.id = public.defect_photo_for_object(object_name)
      and p.uploaded_by = auth.uid()
      and p.status = 'uploading'
  );
$$;

create policy "Defect photo files follow their defect"
on storage.objects for select to authenticated
using (bucket_id = 'defect-photos' and public.can_read_defect_photo_object(name));

create policy "People upload files for their own defect photos"
on storage.objects for insert to authenticated
with check (bucket_id = 'defect-photos' and public.can_upload_defect_photo_object(name));

-- ---------------------------------------------------------------------------
-- Row-level security and grants
-- ---------------------------------------------------------------------------

alter table public.defect_walks enable row level security;
alter table public.defects enable row level security;
alter table public.defect_photos enable row level security;
alter table public.defect_photo_links enable row level security;
alter table public.defect_comments enable row level security;
alter table public.defect_list_sends enable row level security;
alter table public.defect_events enable row level security;

revoke all on public.defect_walks, public.defects, public.defect_photos, public.defect_photo_links,
  public.defect_comments, public.defect_list_sends, public.defect_events from anon, authenticated;

-- Walks: site staff start and end them; staff and viewers see them.
grant select on public.defect_walks to authenticated;
grant insert (id, project_id, name) on public.defect_walks to authenticated;
grant update (name, ended_at) on public.defect_walks to authenticated;

create policy "Staff and viewers see walks"
on public.defect_walks for select to authenticated
using (public.is_project_staff(project_id) or public.my_project_role(project_id) = 'viewer');

create policy "Site staff start walks"
on public.defect_walks for insert to authenticated
with check (public.is_project_staff(project_id) and started_by = auth.uid());

create policy "Site staff end walks"
on public.defect_walks for update to authenticated
using (public.is_project_staff(project_id))
with check (public.is_project_staff(project_id));

-- Defects: status, numbering and reminders aren't writable (see set_defect_status).
grant select on public.defects to authenticated;
grant insert (id, project_id, description, project_trade_id, level, zone, qa_item_id, qa_sheet_id, walk_id, priority, due_date)
  on public.defects to authenticated;
grant update (description, project_trade_id, level, zone, qa_item_id, qa_sheet_id, walk_id, priority, due_date,
  removed_at, removed_reason) on public.defects to authenticated;

create policy "People see the defects they're allowed to"
on public.defects for select to authenticated
using (
  public.can_see_defect_row(project_id, project_trade_id)
  and (removed_at is null or public.is_project_staff(project_id))
);

create policy "Site staff log defects"
on public.defects for insert to authenticated
with check (public.is_project_staff(project_id));

create policy "Site staff edit defects"
on public.defects for update to authenticated
using (public.is_project_staff(project_id))
with check (public.is_project_staff(project_id));

-- Defect photos: staff add photos; the trade's subcontractor adds fix photos.
grant select on public.defect_photos to authenticated;
grant insert on public.defect_photos to authenticated;
grant update (status, removed_at, removed_reason) on public.defect_photos to authenticated;

create policy "Defect photos follow their defect"
on public.defect_photos for select to authenticated
using (public.can_see_defect(defect_id) and (status = 'ready' or uploaded_by = auth.uid()));

create policy "Staff add photos; the trade adds fix photos"
on public.defect_photos for insert to authenticated
with check (
  uploaded_by = auth.uid()
  and status = 'uploading'
  and removed_at is null
  and public.can_comment_on_defect(defect_id)
  and (purpose = 'fix' or public.is_project_staff(project_id))
);

create policy "People who can add photos can update them"
on public.defect_photos for update to authenticated
using (public.can_comment_on_defect(defect_id))
with check (public.can_comment_on_defect(defect_id));

grant select on public.defect_photo_links to authenticated;
grant insert (defect_id, qa_photo_id) on public.defect_photo_links to authenticated;

create policy "Linked photos follow their defect"
on public.defect_photo_links for select to authenticated
using (public.can_see_defect(defect_id));

create policy "Site staff link QA photos they can see"
on public.defect_photo_links for insert to authenticated
with check (
  exists (select 1 from public.defects d where d.id = defect_id and public.is_project_staff(d.project_id))
  and public.can_see_qa_photo(qa_photo_id)
);

grant select on public.defect_comments to authenticated;
grant insert (defect_id, body) on public.defect_comments to authenticated;

create policy "Comments follow their defect"
on public.defect_comments for select to authenticated
using (public.can_see_defect(defect_id));

create policy "Staff and the trade can comment"
on public.defect_comments for insert to authenticated
with check (author_id = auth.uid() and public.can_comment_on_defect(defect_id));

grant select on public.defect_events to authenticated;

create policy "History follows its defect"
on public.defect_events for select to authenticated
using (public.can_see_defect(defect_id));

-- The send log: staff see it, without the link's token hash.
grant select (id, project_id, project_trade_id, kind, sent_by, sent_at, open_only, defect_ids, defect_count,
  recipients, expires_at) on public.defect_list_sends to authenticated;

create policy "Staff see the send log"
on public.defect_list_sends for select to authenticated
using (public.is_project_staff(project_id));

-- Functions
revoke execute on function public.queue_defect_list(uuid, uuid[], boolean, text, uuid) from public, anon, authenticated;
revoke execute on function public.queue_defect_reminders(timestamptz) from public, anon, authenticated;
revoke execute on function public.defect_list_json(uuid[], date) from public, anon, authenticated;
grant execute on function public.queue_defect_reminders(timestamptz) to service_role;

revoke execute on function public.set_defect_status(uuid, public.defect_status, text, uuid) from public, anon;
revoke execute on function public.send_defect_lists(uuid, uuid[], boolean) from public, anon;
grant execute on function public.set_defect_status(uuid, public.defect_status, text, uuid) to authenticated;
grant execute on function public.send_defect_lists(uuid, uuid[], boolean) to authenticated;

-- The secure link is the only thing logged-out visitors can use.
grant execute on function public.shared_defect_list(text) to anon, authenticated;
grant execute on function public.shared_defect_photo(text, uuid, text) to anon, authenticated;
