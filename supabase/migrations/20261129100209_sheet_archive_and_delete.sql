-- QA sheets list tweaks: archive and delete sheets.
-- Sheets with any progress can only be archived: hidden from lists and totals,
-- read-only, with every record and its history kept, and can be restored.
-- A sheet with no progress can be deleted. That's the one hard delete in the
-- app, and it's logged in qa_sheet_deletions. Only the sheet's creator or a
-- company admin can do either. Also remembers each person's "My sheets" choice.

alter type public.qa_event_kind add value 'archived';
alter type public.qa_event_kind add value 'restored';

alter table public.qa_sheets
  add column archived_at timestamptz,
  add column archived_by uuid references public.profiles (id) on delete set null;

alter table public.profiles add column qa_sheets_mine_only boolean not null default false;

-- The record of a deleted sheet (its own rows are gone).
create table public.qa_sheet_deletions (
  id uuid primary key default gen_random_uuid(),
  sheet_id uuid not null,
  project_id uuid not null references public.projects (id) on delete cascade,
  name text not null,
  level_zone text,
  item_count integer not null,
  created_by uuid references public.profiles (id) on delete set null,
  deleted_by uuid references public.profiles (id) on delete set null,
  deleted_at timestamptz not null default now()
);

create index qa_sheet_deletions_project_idx on public.qa_sheet_deletions (project_id, deleted_at desc);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create function public.sheet_is_archived(target_sheet_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select archived_at is not null from public.qa_sheets where id = target_sheet_id), false);
$$;

-- The sheet's creator, or a company admin.
create function public.can_remove_sheet(target_sheet_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.qa_sheets s
    where s.id = target_sheet_id
      and (
        (s.created_by = auth.uid() and public.is_project_staff(s.project_id))
        or public.is_company_admin(public.project_company_id(s.project_id))
      )
  );
$$;

-- Progress: an item marked Pass, Fail or N/A (now or ever failed), a photo, a
-- comment, or a defect made from one of its items. In progress alone isn't.
create function public.sheet_has_progress(target_sheet_id uuid)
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
        and (i.status in ('pass', 'fail', 'na') or i.first_failed_at is not null)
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

-- ---------------------------------------------------------------------------
-- Delete, archive and restore
-- ---------------------------------------------------------------------------

create function public.delete_qa_sheet(target_sheet_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s record;
begin
  select * into s from public.qa_sheets where id = target_sheet_id for update;
  if s.id is null or not public.can_see_qa_sheet(s.id, s.project_id, s.project_trade_id) then
    raise exception 'That sheet doesn''t exist, or you can''t see it.' using errcode = 'P0001';
  end if;
  if not public.can_remove_sheet(s.id) then
    raise exception 'Only the person who created this sheet, or a company admin, can delete it.' using errcode = 'P0001';
  end if;
  if public.sheet_has_progress(s.id) then
    raise exception 'This sheet has progress, so it can only be archived.' using errcode = 'P0001';
  end if;

  insert into public.qa_sheet_deletions (sheet_id, project_id, name, level_zone, item_count, created_by, deleted_by)
  values (
    s.id, s.project_id, s.name, s.level_zone,
    (select count(*) from public.qa_items where sheet_id = s.id and removed_at is null),
    s.created_by, auth.uid()
  );
  -- Reminders and notifications about its items go with it (nothing was checked).
  delete from public.qa_sheets where id = s.id;
end;
$$;

create function public.archive_qa_sheet(target_sheet_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s record;
begin
  select * into s from public.qa_sheets where id = target_sheet_id for update;
  if s.id is null or not public.can_see_qa_sheet(s.id, s.project_id, s.project_trade_id) then
    raise exception 'That sheet doesn''t exist, or you can''t see it.' using errcode = 'P0001';
  end if;
  if not public.can_remove_sheet(s.id) then
    raise exception 'Only the person who created this sheet, or a company admin, can archive it.' using errcode = 'P0001';
  end if;
  if s.archived_at is not null then
    raise exception 'That sheet is already archived.' using errcode = 'P0001';
  end if;
  perform set_config('app.sheet_archiving', 'on', true);
  update public.qa_sheets set archived_at = now(), archived_by = auth.uid() where id = s.id;
  perform set_config('app.sheet_archiving', '', true);
  insert into public.qa_events (sheet_id, actor_id, kind, new_value) values (s.id, auth.uid(), 'archived', s.name);
end;
$$;

create function public.restore_qa_sheet(target_sheet_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s record;
begin
  select * into s from public.qa_sheets where id = target_sheet_id for update;
  if s.id is null or not public.can_see_qa_sheet(s.id, s.project_id, s.project_trade_id) then
    raise exception 'That sheet doesn''t exist, or you can''t see it.' using errcode = 'P0001';
  end if;
  if not public.can_remove_sheet(s.id) then
    raise exception 'Only the person who created this sheet, or a company admin, can restore it.' using errcode = 'P0001';
  end if;
  if s.archived_at is null then
    raise exception 'That sheet isn''t archived.' using errcode = 'P0001';
  end if;
  perform set_config('app.sheet_archiving', 'on', true);
  update public.qa_sheets set archived_at = null, archived_by = null where id = s.id;
  perform set_config('app.sheet_archiving', '', true);
  insert into public.qa_events (sheet_id, actor_id, kind, new_value) values (s.id, auth.uid(), 'restored', s.name);
end;
$$;

-- ---------------------------------------------------------------------------
-- Archived sheets are read-only
-- ---------------------------------------------------------------------------

-- Sheet details can't change while it's archived, and archived_at only changes
-- through archive_qa_sheet and restore_qa_sheet.
create function public.guard_archived_sheet()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if (new.archived_at is distinct from old.archived_at or new.archived_by is distinct from old.archived_by)
     and coalesce(current_setting('app.sheet_archiving', true), '') <> 'on' then
    raise exception 'Use Archive or Restore to change that.' using errcode = 'P0001';
  end if;
  if old.archived_at is not null and new.archived_at is not null then
    raise exception 'This sheet is archived. Restore it to make changes.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger qa_sheets_guard_archived
before update on public.qa_sheets
for each row execute function public.guard_archived_sheet();

-- Items, sections, comments, photos and reminders on an archived sheet can't be
-- added or changed by people. (System jobs, with no login, aren't blocked.)
create function public.refuse_on_archived_sheet()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target uuid;
begin
  if auth.uid() is null then
    return coalesce(new, old);
  end if;
  if tg_table_name = 'qa_comments' then
    target := (select sheet_id from public.qa_items where id = new.item_id);
  else
    target := coalesce(new.sheet_id, old.sheet_id);
  end if;
  if public.sheet_is_archived(target) then
    raise exception 'This sheet is archived. Restore it to make changes.' using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger qa_items_refuse_archived before insert or update on public.qa_items
for each row execute function public.refuse_on_archived_sheet();
create trigger qa_sections_refuse_archived before insert or update on public.qa_sections
for each row execute function public.refuse_on_archived_sheet();
create trigger qa_comments_refuse_archived before insert on public.qa_comments
for each row execute function public.refuse_on_archived_sheet();
create trigger qa_photos_refuse_archived before insert or update on public.qa_photos
for each row execute function public.refuse_on_archived_sheet();
create trigger qa_reminders_refuse_archived before insert or update on public.qa_reminders
for each row execute function public.refuse_on_archived_sheet();

-- Reminders on archived sheets are skipped (and logged); they aren't in daily summaries.
create or replace function public.process_due_reminders(run_at timestamptz default now(), max_rows integer default 200)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  item record;
  trade record;
  uid uuid;
  address text;
  names text[];
  recipient_ids uuid[];
  done integer := 0;
  new_id uuid;
  payload jsonb;
begin
  for r in
    select * from public.qa_reminders
    where status = 'scheduled' and due_at <= run_at
    order by due_at
    limit max_rows
    for update skip locked
  loop
    done := done + 1;
    select * into item from public.qa_items where id = r.item_id;

    if item.removed_at is not null then
      update public.qa_reminders set status = 'skipped', processed_at = now(), note = 'Item was removed'
      where id = r.id;
      continue;
    end if;
    if public.sheet_is_archived(item.sheet_id) then
      update public.qa_reminders set status = 'skipped', processed_at = now(), note = 'Sheet is archived'
      where id = r.id;
      continue;
    end if;
    if item.status in ('pass', 'na') then
      update public.qa_reminders
      set status = 'skipped', processed_at = now(),
          note = 'Item already ' || case when item.status = 'pass' then 'passed' else 'marked N/A' end
      where id = r.id;
      continue;
    end if;

    names := '{}';
    recipient_ids := '{}';
    if r.send_to in ('me', 'both') and r.created_by is not null then
      recipient_ids := recipient_ids || r.created_by;
    end if;

    if r.send_to in ('assignee', 'both') then
      if item.assigned_user_id is not null then
        recipient_ids := recipient_ids || item.assigned_user_id;
      elsif item.assigned_trade_id is not null then
        select pt.app_access, tc.company_name, tc.email, tc.extra_emails into trade
        from public.project_trades pt join public.trade_companies tc on tc.id = pt.trade_company_id
        where pt.id = item.assigned_trade_id;

        if trade.app_access = 'app' and exists (select 1 from public.trade_app_users(item.assigned_trade_id)) then
          recipient_ids := recipient_ids || array(select public.trade_app_users(item.assigned_trade_id));
        else
          -- Email-only trade: the directory contact and extra recipients.
          payload := public.item_email_payload(item.id)
            || jsonb_build_object('actor_name', coalesce(public.person_label(r.created_by), 'Someone'), 'to_trade', true);
          for address in
            select distinct lower(trim(a)) from unnest(array[trade.email] || trade.extra_emails) a
            where a is not null and trim(a) <> ''
          loop
            insert into public.email_deliveries (dedupe_key, kind, to_email, payload)
            values ('reminder:' || r.id || ':' || address, 'reminder', address, payload)
            on conflict (dedupe_key) do nothing;
            if not (trade.company_name = any (names)) then
              names := names || trade.company_name;
            end if;
          end loop;
        end if;
      end if;
    end if;

    for uid in select distinct u from unnest(recipient_ids) u loop
      -- Reminders are something you asked for, so "your own action" doesn't apply.
      if public.notify_user(uid, 'reminder', item.id, null,
           'Reminder: recheck ' || item.title,
           (select s.name || ' · ' || p.name from public.qa_sheets s join public.projects p on p.id = s.project_id where s.id = item.sheet_id),
           'reminder:' || r.id || ':' || uid,
           jsonb_build_object('actor_name', coalesce(public.person_label(r.created_by), 'Someone'))) then
        names := names || public.person_label(uid);
      end if;
    end loop;

    if coalesce(array_length(names, 1), 0) = 0 then
      update public.qa_reminders set status = 'skipped', processed_at = now(), note = 'No one to send it to'
      where id = r.id;
    else
      update public.qa_reminders set status = 'sent', processed_at = now(), note = public.join_names(names)
      where id = r.id;
    end if;
  end loop;
  return done;
end;
$$;

create or replace function public.queue_daily_summaries(run_at timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  nz_now timestamp := run_at at time zone 'Pacific/Auckland';
  today date := (run_at at time zone 'Pacific/Auckland')::date;
  person record;
  summary_id uuid;
  items jsonb;
  queued integer := 0;
begin
  if nz_now::time < time '07:00' or nz_now::time >= time '10:00' then
    return 0;
  end if;

  for person in
    select p.id, p.email from public.profiles p
    where p.email is not null and public.notification_wanted(p.id, 'daily_summary', 'email')
  loop
    summary_id := null;
    insert into public.daily_summaries (user_id, summary_date) values (person.id, today)
    on conflict (user_id, summary_date) do nothing
    returning id into summary_id;
    if summary_id is null then
      continue;
    end if;

    select jsonb_agg(
             jsonb_build_object(
               'item_id', i.id, 'sheet_id', i.sheet_id, 'project_id', i.project_id,
               'item_title', i.title, 'status', i.status, 'due_at', i.reminder_due_at,
               'sheet_name', s.name, 'project_name', p.name,
               'overdue', i.reminder_due_at <= run_at
             )
             order by p.name, i.reminder_due_at
           )
    into items
    from public.qa_items i
    join public.qa_sheets s on s.id = i.sheet_id
    join public.projects p on p.id = i.project_id
    where i.removed_at is null
      and not public.sheet_is_archived(i.sheet_id)
      and i.reminder_due_at is not null
      and (
        i.assigned_user_id = person.id
        or i.assigned_trade_id in (
          select project_trade_id from public.project_members
          where user_id = person.id and project_trade_id is not null
        )
      )
      and public.user_can_see_item(i.id, person.id)
      and (
        (i.reminder_due_at <= run_at and i.status in ('fail', 'in_progress'))
        or (
          i.reminder_due_at > run_at
          and (i.reminder_due_at at time zone 'Pacific/Auckland')::date = today
          and i.status not in ('pass', 'na')
        )
      );

    if items is null then
      update public.daily_summaries set status = 'skipped' where id = summary_id;
    else
      insert into public.email_deliveries (dedupe_key, kind, to_user_id, to_email, payload)
      values ('summary:' || person.id || ':' || today, 'daily_summary', person.id, person.email,
              jsonb_build_object('date', today, 'items', items))
      on conflict (dedupe_key) do nothing;
      queued := queued + 1;
    end if;
  end loop;
  return queued;
end;
$$;

-- ---------------------------------------------------------------------------
-- RLS and grants
-- ---------------------------------------------------------------------------

-- Sheets: people edit only the details the app edits. Archiving is by function.
revoke update on public.qa_sheets from authenticated;
grant update (name, level_zone, project_trade_id, assigned_to) on public.qa_sheets to authenticated;
-- Sheets are never deleted directly: only through delete_qa_sheet.
revoke delete on public.qa_sheets from authenticated;

alter table public.qa_sheet_deletions enable row level security;
revoke all on public.qa_sheet_deletions from anon, authenticated;
grant select on public.qa_sheet_deletions to authenticated;
create policy "Staff see the project's deleted sheets"
on public.qa_sheet_deletions for select to authenticated
using (public.is_project_staff(project_id));

revoke execute on function public.delete_qa_sheet(uuid) from public, anon;
revoke execute on function public.archive_qa_sheet(uuid) from public, anon;
revoke execute on function public.restore_qa_sheet(uuid) from public, anon;
grant execute on function public.delete_qa_sheet(uuid) to authenticated;
grant execute on function public.archive_qa_sheet(uuid) to authenticated;
grant execute on function public.restore_qa_sheet(uuid) to authenticated;
revoke execute on function public.process_due_reminders(timestamptz, integer) from public, anon, authenticated;
revoke execute on function public.queue_daily_summaries(timestamptz) from public, anon, authenticated;
grant execute on function public.process_due_reminders(timestamptz, integer) to service_role;
grant execute on function public.queue_daily_summaries(timestamptz) to service_role;
