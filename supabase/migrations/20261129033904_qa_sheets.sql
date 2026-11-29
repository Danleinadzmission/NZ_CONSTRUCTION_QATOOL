-- Stage 3: QA sheets
-- Company template library, QA sheets copied from templates (or built blank),
-- check item statuses, assigning, reminders (saved only), comments, and a full
-- history of every change.

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------

-- Moderator approval comes in a later stage. For now authors publish directly (approved).
create type public.template_status as enum ('draft', 'submitted', 'approved', 'rejected');

create type public.qa_status as enum ('not_started', 'in_progress', 'pass', 'fail', 'na');

create type public.reminder_channel as enum ('email', 'text');

create type public.qa_event_kind as enum (
  'created', 'status', 'assigned', 'reminder', 'edited', 'removed', 'sheet_edited'
);

-- ---------------------------------------------------------------------------
-- Template library
-- ---------------------------------------------------------------------------

create table public.templates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  description text,
  status public.template_status not null default 'draft',
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_by uuid references public.profiles (id) on delete set null default auth.uid(),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index templates_company_id_idx on public.templates (company_id);

create table public.template_sections (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.templates (id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  position integer not null default 0
);

create index template_sections_template_id_idx on public.template_sections (template_id);

create table public.template_items (
  id uuid primary key default gen_random_uuid(),
  section_id uuid not null references public.template_sections (id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  requirement text,
  source text,
  is_hold_point boolean not null default false,
  position integer not null default 0
);

create index template_items_section_id_idx on public.template_items (section_id);

-- ---------------------------------------------------------------------------
-- QA sheets
-- ---------------------------------------------------------------------------

create table public.qa_sheets (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  -- The template it was copied from. For reference only: the sheet has its own copy.
  template_id uuid references public.templates (id) on delete set null,
  name text not null check (length(trim(name)) > 0),
  level_zone text,
  project_trade_id uuid references public.project_trades (id) on delete set null,
  assigned_to uuid references public.profiles (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index qa_sheets_project_id_idx on public.qa_sheets (project_id);

create table public.qa_sections (
  id uuid primary key default gen_random_uuid(),
  sheet_id uuid not null references public.qa_sheets (id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  position integer not null default 0,
  removed_at timestamptz
);

create index qa_sections_sheet_id_idx on public.qa_sections (sheet_id);

create table public.qa_items (
  id uuid primary key default gen_random_uuid(),
  section_id uuid not null references public.qa_sections (id) on delete cascade,
  -- Copied from the section's sheet so permission checks and filters stay simple.
  sheet_id uuid not null references public.qa_sheets (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  requirement text,
  source text,
  is_hold_point boolean not null default false,
  position integer not null default 0,
  status public.qa_status not null default 'not_started',
  status_changed_at timestamptz,
  status_changed_by uuid references public.profiles (id) on delete set null,
  -- Assigned to a person on the project OR a trade on the project's trade list.
  assigned_user_id uuid references public.profiles (id) on delete set null,
  assigned_trade_id uuid references public.project_trades (id) on delete set null,
  -- Saved only for now. Sending reminders comes in stage 5.
  reminder_date date,
  reminder_channel public.reminder_channel,
  -- Kept after the item passes, so the record shows the fail was caught and fixed.
  first_failed_at timestamptz,
  last_failed_at timestamptz,
  -- Items are hidden, never deleted, so nothing leaves the record.
  removed_at timestamptz,
  removed_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint qa_items_one_assignee check (assigned_user_id is null or assigned_trade_id is null)
);

create index qa_items_sheet_id_idx on public.qa_items (sheet_id);
create index qa_items_project_id_idx on public.qa_items (project_id);
create index qa_items_assigned_user_id_idx on public.qa_items (assigned_user_id);
create index qa_items_assigned_trade_id_idx on public.qa_items (assigned_trade_id);

create table public.qa_comments (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.qa_items (id) on delete cascade,
  author_id uuid references public.profiles (id) on delete set null default auth.uid(),
  body text not null check (length(trim(body)) > 0),
  created_at timestamptz not null default now()
);

create index qa_comments_item_id_idx on public.qa_comments (item_id);

-- The history: one row per change, written only by the triggers below.
create table public.qa_events (
  id uuid primary key default gen_random_uuid(),
  sheet_id uuid not null references public.qa_sheets (id) on delete cascade,
  item_id uuid references public.qa_items (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  kind public.qa_event_kind not null,
  old_value text,
  new_value text,
  created_at timestamptz not null default now()
);

create index qa_events_item_id_idx on public.qa_events (item_id);
create index qa_events_sheet_id_idx on public.qa_events (sheet_id);

-- ---------------------------------------------------------------------------
-- Permission helpers
-- ---------------------------------------------------------------------------

create function public.can_author(target_company_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.company_members
    where company_id = target_company_id and user_id = auth.uid() and can_author
  );
$$;

create function public.my_project_role(target_project_id uuid)
returns public.project_role
language sql
stable
security definer
set search_path = ''
as $$
  select role from public.project_members
  where project_id = target_project_id and user_id = auth.uid();
$$;

create function public.can_see_template(target_template_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.templates t
    where t.id = target_template_id
      and public.is_company_member(t.company_id)
      and (t.status = 'approved' or public.can_author(t.company_id))
  );
$$;

create function public.can_edit_template(target_template_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.templates t
    where t.id = target_template_id and public.can_author(t.company_id)
  );
$$;

-- Can the current user see a check item? Takes the item's columns so it also works
-- for a row that's being inserted.
--   Staff (admin, construction, site and H&S managers) and viewers: everything on the project.
--   Subcontractors: items on their trade's sheets, or assigned to their trade or to them.
create function public.can_see_qa_item(
  item_project_id uuid,
  item_sheet_id uuid,
  item_trade_id uuid,
  item_user_id uuid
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
        or item_trade_id = public.my_project_trade_id(item_project_id)
        or exists (
          select 1 from public.qa_sheets s
          where s.id = item_sheet_id
            and s.project_trade_id = public.my_project_trade_id(item_project_id)
        )
      )
    );
$$;

create function public.can_see_item(target_item_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.qa_items i
    where i.id = target_item_id
      and public.can_see_qa_item(i.project_id, i.sheet_id, i.assigned_trade_id, i.assigned_user_id)
  );
$$;

-- A subcontractor sees a sheet if it's their trade's sheet or any item on it is theirs.
create function public.can_see_qa_sheet(sheet_id uuid, sheet_project_id uuid, sheet_trade_id uuid)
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
            )
        )
      )
    );
$$;

create function public.qa_sheet_project_id(target_sheet_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select project_id from public.qa_sheets where id = target_sheet_id;
$$;

create function public.can_see_sheet(target_sheet_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.qa_sheets s
    where s.id = target_sheet_id and public.can_see_qa_sheet(s.id, s.project_id, s.project_trade_id)
  );
$$;

-- Staff and subcontractors can comment on items they can see. Viewers can't.
create function public.can_comment_on_item(target_item_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.qa_items i
    where i.id = target_item_id
      and public.can_see_qa_item(i.project_id, i.sheet_id, i.assigned_trade_id, i.assigned_user_id)
      and (public.is_project_staff(i.project_id) or public.my_project_role(i.project_id) = 'subcontractor')
  );
$$;

-- ---------------------------------------------------------------------------
-- Labels used in the history
-- ---------------------------------------------------------------------------

create function public.person_label(target_user_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(nullif(full_name, ''), email) from public.profiles where id = target_user_id;
$$;

create function public.trade_entry_label(target_trade_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select tc.trade || ' – ' || tc.company_name || coalesce(' (' || pt.scope_note || ')', '')
  from public.project_trades pt
  join public.trade_companies tc on tc.id = pt.trade_company_id
  where pt.id = target_trade_id;
$$;

create function public.assignee_label(user_id uuid, trade_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.person_label(user_id), public.trade_entry_label(trade_id));
$$;

-- ---------------------------------------------------------------------------
-- Business rules on check items (triggers)
-- ---------------------------------------------------------------------------

-- Checks an assignee belongs to the item's project.
create function public.check_qa_item_links()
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
  return new;
end;
$$;

create trigger qa_items_check_links
before insert or update on public.qa_items
for each row execute function public.check_qa_item_links();

-- Who may change what on an item. RLS decides who may update at all; this checks
-- the individual fields, which RLS can't do. Also keeps the bookkeeping columns.
create function public.guard_qa_item_update()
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
    or new.reminder_date is distinct from old.reminder_date
    or new.reminder_channel is distinct from old.reminder_channel;

  -- auth.uid() is empty for system jobs (seed, maintenance): no role checks then.
  if auth.uid() is not null then
    if content_changed and not public.is_project_manager(old.project_id) then
      raise exception 'Only admins and construction managers can edit or remove items.' using errcode = 'P0001';
    end if;
    if assigning_changed and not public.is_project_staff(old.project_id) then
      raise exception 'Only managers and site staff can assign items or set reminders.' using errcode = 'P0001';
    end if;
    if new.status is distinct from old.status
       and not public.is_project_staff(old.project_id)
       and not (old.status in ('not_started', 'in_progress') and new.status in ('not_started', 'in_progress'))
    then
      raise exception 'Only managers and site staff can set Pass, Fail or N/A, or change a checked item.'
        using errcode = 'P0001';
    end if;
  end if;

  -- The bookkeeping columns can't be set by hand: start from the old values.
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

create trigger qa_items_guard_update
before update on public.qa_items
for each row execute function public.guard_qa_item_update();

-- Writes the history for every item change.
create function public.log_qa_item_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  changed text[] := '{}';
begin
  if tg_op = 'INSERT' then
    -- Items copied in while the sheet is being created are covered by the sheet's
    -- "created" event. Log items added to a sheet that already existed.
    if (select created_at from public.qa_sheets where id = new.sheet_id) < now() then
      insert into public.qa_events (sheet_id, item_id, actor_id, kind, new_value)
      values (new.sheet_id, new.id, auth.uid(), 'created', new.title);
    end if;
    if new.status <> 'not_started' then
      insert into public.qa_events (sheet_id, item_id, actor_id, kind, old_value, new_value)
      values (new.sheet_id, new.id, auth.uid(), 'status', 'not_started', new.status::text);
    end if;
    return new;
  end if;

  if new.status is distinct from old.status then
    insert into public.qa_events (sheet_id, item_id, actor_id, kind, old_value, new_value)
    values (new.sheet_id, new.id, auth.uid(), 'status', old.status::text, new.status::text);
  end if;

  if new.assigned_user_id is distinct from old.assigned_user_id
     or new.assigned_trade_id is distinct from old.assigned_trade_id then
    insert into public.qa_events (sheet_id, item_id, actor_id, kind, old_value, new_value)
    values (
      new.sheet_id, new.id, auth.uid(), 'assigned',
      public.assignee_label(old.assigned_user_id, old.assigned_trade_id),
      public.assignee_label(new.assigned_user_id, new.assigned_trade_id)
    );
  end if;

  if new.reminder_date is distinct from old.reminder_date
     or new.reminder_channel is distinct from old.reminder_channel then
    insert into public.qa_events (sheet_id, item_id, actor_id, kind, old_value, new_value)
    values (
      new.sheet_id, new.id, auth.uid(), 'reminder',
      case when old.reminder_date is null then null
           else old.reminder_date::text || ' ' || coalesce(old.reminder_channel::text, '') end,
      case when new.reminder_date is null then null
           else new.reminder_date::text || ' ' || coalesce(new.reminder_channel::text, '') end
    );
  end if;

  if new.removed_at is not null and old.removed_at is null then
    insert into public.qa_events (sheet_id, item_id, actor_id, kind, new_value)
    values (new.sheet_id, new.id, auth.uid(), 'removed', new.title);
  end if;

  if new.title is distinct from old.title then changed := changed || 'title'::text; end if;
  if new.requirement is distinct from old.requirement then changed := changed || 'requirement'::text; end if;
  if new.source is distinct from old.source then changed := changed || 'source'::text; end if;
  if new.is_hold_point is distinct from old.is_hold_point then changed := changed || 'hold point'::text; end if;
  if array_length(changed, 1) > 0 then
    insert into public.qa_events (sheet_id, item_id, actor_id, kind, old_value, new_value)
    values (new.sheet_id, new.id, auth.uid(), 'edited', old.title, array_to_string(changed, ', '));
  end if;

  return new;
end;
$$;

create trigger qa_items_log_changes
after insert or update on public.qa_items
for each row execute function public.log_qa_item_changes();

-- Sheet history: created, and details changed.
create function public.log_qa_sheet_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  changed text[] := '{}';
begin
  if tg_op = 'INSERT' then
    insert into public.qa_events (sheet_id, actor_id, kind, new_value)
    values (new.id, auth.uid(), 'created', new.name);
    return new;
  end if;

  if new.name is distinct from old.name then changed := changed || 'name'::text; end if;
  if new.level_zone is distinct from old.level_zone then changed := changed || 'level/zone'::text; end if;
  if new.project_trade_id is distinct from old.project_trade_id then changed := changed || 'trade'::text; end if;
  if new.assigned_to is distinct from old.assigned_to then changed := changed || 'assigned person'::text; end if;
  if array_length(changed, 1) > 0 then
    insert into public.qa_events (sheet_id, actor_id, kind, old_value, new_value)
    values (new.id, auth.uid(), 'sheet_edited', old.name, array_to_string(changed, ', '));
  end if;
  return new;
end;
$$;

create trigger qa_sheets_log_changes
after insert or update on public.qa_sheets
for each row execute function public.log_qa_sheet_changes();

create function public.check_qa_sheet_links()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.project_id <> old.project_id then
    raise exception 'Sheets can''t be moved to another project.' using errcode = 'P0001';
  end if;
  if new.project_trade_id is not null and not exists (
    select 1 from public.project_trades where id = new.project_trade_id and project_id = new.project_id
  ) then
    raise exception 'That trade isn''t on this project''s trade list.' using errcode = 'P0001';
  end if;
  if new.assigned_to is not null and not exists (
    select 1 from public.project_members where project_id = new.project_id and user_id = new.assigned_to
  ) then
    raise exception 'You can only assign people on this project.' using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger qa_sheets_check_links
before insert or update on public.qa_sheets
for each row execute function public.check_qa_sheet_links();

create trigger templates_set_updated_at
before update on public.templates
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Functions the app calls. Security invoker: RLS applies to everything they do.
-- ---------------------------------------------------------------------------

-- Saves a template's name, description, sections and items in one go.
-- sections: [{ "title": "...", "items": [{ "title", "requirement", "source", "is_hold_point" }] }]
create function public.save_template(
  target_template_id uuid,
  template_name text,
  template_description text,
  sections jsonb
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  section jsonb;
  section_position integer;
  item jsonb;
  item_position integer;
  new_section_id uuid;
begin
  update public.templates
  set name = template_name, description = nullif(trim(template_description), ''), updated_by = auth.uid()
  where id = target_template_id;
  if not found then
    raise exception 'Template not found, or you don''t have authoring rights.' using errcode = 'P0001';
  end if;

  delete from public.template_sections where template_id = target_template_id;

  for section, section_position in select value, ordinality from jsonb_array_elements(sections) with ordinality loop
    insert into public.template_sections (template_id, title, position)
    values (target_template_id, section ->> 'title', section_position)
    returning id into new_section_id;

    for item, item_position in
      select value, ordinality from jsonb_array_elements(coalesce(section -> 'items', '[]'::jsonb)) with ordinality
    loop
      insert into public.template_items (section_id, title, requirement, source, is_hold_point, position)
      values (
        new_section_id,
        item ->> 'title',
        nullif(trim(item ->> 'requirement'), ''),
        nullif(trim(item ->> 'source'), ''),
        coalesce((item ->> 'is_hold_point')::boolean, false),
        item_position
      );
    end loop;
  end loop;
end;
$$;

-- Creates a sheet, copying the template's sections and items (if a template is given).
-- The copy is independent: editing the template later doesn't change the sheet.
create function public.create_sheet(
  target_project_id uuid,
  source_template_id uuid,
  sheet_name text,
  sheet_level_zone text,
  sheet_trade_id uuid,
  sheet_assigned_to uuid
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  new_sheet_id uuid;
  tsection record;
  new_section_id uuid;
begin
  if source_template_id is not null and not exists (
    select 1 from public.templates
    where id = source_template_id
      and status = 'approved'
      and company_id = public.project_company_id(target_project_id)
  ) then
    raise exception 'Choose a published template from your company''s library.' using errcode = 'P0001';
  end if;

  insert into public.qa_sheets (project_id, template_id, name, level_zone, project_trade_id, assigned_to)
  values (
    target_project_id, source_template_id, sheet_name,
    nullif(trim(sheet_level_zone), ''), sheet_trade_id, sheet_assigned_to
  )
  returning id into new_sheet_id;

  if source_template_id is not null then
    for tsection in
      select id, title, position from public.template_sections
      where template_id = source_template_id order by position
    loop
      insert into public.qa_sections (sheet_id, title, position)
      values (new_sheet_id, tsection.title, tsection.position)
      returning id into new_section_id;

      insert into public.qa_items (section_id, sheet_id, project_id, title, requirement, source, is_hold_point, position)
      select new_section_id, new_sheet_id, target_project_id, ti.title, ti.requirement, ti.source, ti.is_hold_point, ti.position
      from public.template_items ti
      where ti.section_id = tsection.id;
    end loop;
  end if;

  return new_sheet_id;
end;
$$;

revoke execute on function public.save_template(uuid, text, text, jsonb) from public, anon;
grant execute on function public.save_template(uuid, text, text, jsonb) to authenticated;
revoke execute on function public.create_sheet(uuid, uuid, text, text, uuid, uuid) from public, anon;
grant execute on function public.create_sheet(uuid, uuid, text, text, uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.templates enable row level security;
alter table public.template_sections enable row level security;
alter table public.template_items enable row level security;
alter table public.qa_sheets enable row level security;
alter table public.qa_sections enable row level security;
alter table public.qa_items enable row level security;
alter table public.qa_comments enable row level security;
alter table public.qa_events enable row level security;

revoke all on public.templates, public.template_sections, public.template_items, public.qa_sheets,
  public.qa_sections, public.qa_items, public.qa_comments, public.qa_events from anon;
grant select, insert, update, delete on public.templates, public.template_sections, public.template_items,
  public.qa_sheets, public.qa_sections, public.qa_items to authenticated;
grant select, insert on public.qa_comments to authenticated;
grant select on public.qa_events to authenticated;

-- templates ---------------------------------------------------------------
create policy "Company members see published templates; authors see all"
on public.templates for select to authenticated
using (public.is_company_member(company_id) and (status = 'approved' or public.can_author(company_id)));

create policy "Authors can create templates"
on public.templates for insert to authenticated
with check (public.can_author(company_id) and created_by = auth.uid());

create policy "Authors can edit templates"
on public.templates for update to authenticated
using (public.can_author(company_id))
with check (public.can_author(company_id));

create policy "Authors can delete templates"
on public.templates for delete to authenticated
using (public.can_author(company_id));

create policy "Template sections follow their template"
on public.template_sections for select to authenticated
using (public.can_see_template(template_id));

create policy "Authors can change template sections"
on public.template_sections for all to authenticated
using (public.can_edit_template(template_id))
with check (public.can_edit_template(template_id));

create policy "Template items follow their template"
on public.template_items for select to authenticated
using (exists (
  select 1 from public.template_sections s
  where s.id = section_id and public.can_see_template(s.template_id)
));

create policy "Authors can change template items"
on public.template_items for all to authenticated
using (exists (
  select 1 from public.template_sections s
  where s.id = section_id and public.can_edit_template(s.template_id)
))
with check (exists (
  select 1 from public.template_sections s
  where s.id = section_id and public.can_edit_template(s.template_id)
));

-- qa_sheets ---------------------------------------------------------------
create policy "People see the sheets they're allowed to"
on public.qa_sheets for select to authenticated
using (public.can_see_qa_sheet(id, project_id, project_trade_id));

create policy "Managers can create sheets"
on public.qa_sheets for insert to authenticated
with check (public.is_project_manager(project_id) and created_by = auth.uid());

create policy "Managers can edit sheets"
on public.qa_sheets for update to authenticated
using (public.is_project_manager(project_id))
with check (public.is_project_manager(project_id));

-- No delete: sheets stay in the record.

-- qa_sections -------------------------------------------------------------
create policy "Sections follow their sheet"
on public.qa_sections for select to authenticated
using (public.can_see_sheet(sheet_id));

create policy "Managers can add sections"
on public.qa_sections for insert to authenticated
with check (public.is_project_manager(public.qa_sheet_project_id(sheet_id)));

create policy "Managers can edit sections"
on public.qa_sections for update to authenticated
using (public.is_project_manager(public.qa_sheet_project_id(sheet_id)))
with check (public.is_project_manager(public.qa_sheet_project_id(sheet_id)));

-- qa_items ----------------------------------------------------------------
create policy "People see the items they're allowed to"
on public.qa_items for select to authenticated
using (public.can_see_qa_item(project_id, sheet_id, assigned_trade_id, assigned_user_id));

create policy "Managers can add items"
on public.qa_items for insert to authenticated
with check (public.is_project_manager(project_id));

-- The guard trigger then limits which fields each role may change.
create policy "Site staff update items; subcontractors update their own"
on public.qa_items for update to authenticated
using (
  public.is_project_staff(project_id)
  or (
    public.my_project_role(project_id) = 'subcontractor'
    and public.can_see_qa_item(project_id, sheet_id, assigned_trade_id, assigned_user_id)
  )
)
with check (
  public.is_project_staff(project_id)
  or (
    public.my_project_role(project_id) = 'subcontractor'
    and public.can_see_qa_item(project_id, sheet_id, assigned_trade_id, assigned_user_id)
  )
);

-- qa_comments -------------------------------------------------------------
create policy "Comments follow their item"
on public.qa_comments for select to authenticated
using (public.can_see_item(item_id));

create policy "Staff and subcontractors can comment"
on public.qa_comments for insert to authenticated
with check (author_id = auth.uid() and public.can_comment_on_item(item_id));

-- qa_events ---------------------------------------------------------------
create policy "History follows its item or sheet"
on public.qa_events for select to authenticated
using (
  (item_id is null and public.can_see_sheet(sheet_id))
  or (item_id is not null and public.can_see_item(item_id))
);
