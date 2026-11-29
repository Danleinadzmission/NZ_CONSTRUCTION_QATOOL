-- Stage 5: reminders and notifications
-- Item reminders that actually send, automatic notifications (assigned, trade fail,
-- comment), in-app notifications, preferences, and the email outbox the scheduled
-- job sends from. Who gets told is decided here, in the database, so no code path
-- can skip a notification or tell someone about an item they can't see.

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------

create type public.reminder_send_to as enum ('me', 'assignee', 'both');
create type public.reminder_status as enum ('scheduled', 'sent', 'skipped', 'cancelled');
create type public.notification_kind as enum ('assigned', 'trade_fail', 'comment', 'reminder', 'daily_summary');
create type public.delivery_status as enum ('pending', 'sending', 'sent', 'failed');

alter type public.qa_event_kind add value 'reminder_sent';
alter type public.qa_event_kind add value 'reminder_skipped';

-- ---------------------------------------------------------------------------
-- Reminders
-- ---------------------------------------------------------------------------

create table public.qa_reminders (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.qa_items (id) on delete cascade,
  sheet_id uuid not null references public.qa_sheets (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  due_at timestamptz not null,
  send_to public.reminder_send_to not null default 'both',
  channel public.reminder_channel not null default 'email',
  status public.reminder_status not null default 'scheduled',
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  processed_at timestamptz,
  processed_by uuid references public.profiles (id) on delete set null,
  -- Who it went to ("Jo Smith and Ironclad Reo"), why it was skipped, or 'replaced'.
  note text
);

-- One waiting reminder per item. Setting a new one replaces it.
create unique index qa_reminders_one_scheduled on public.qa_reminders (item_id) where status = 'scheduled';
create index qa_reminders_due_idx on public.qa_reminders (due_at) where status = 'scheduled';
create index qa_reminders_item_id_idx on public.qa_reminders (item_id);

-- The item's latest reminder time, kept in step by the trigger below. My tasks,
-- the overview and the daily summary use it for "Overdue" and "Due today".
alter table public.qa_items add column reminder_due_at timestamptz;
create index qa_items_reminder_due_at_idx on public.qa_items (reminder_due_at) where reminder_due_at is not null;

-- Stage 3 saved a reminder date only. Move future ones across at 7:00am NZ time.
insert into public.qa_reminders (item_id, sheet_id, project_id, due_at, send_to, channel, created_by)
select i.id, i.sheet_id, i.project_id,
       (i.reminder_date + time '07:00') at time zone 'Pacific/Auckland',
       'both', 'email', i.status_changed_by
from public.qa_items i
where i.reminder_date is not null
  and (i.reminder_date + time '07:00') at time zone 'Pacific/Auckland' > now();

update public.qa_items i set reminder_due_at = r.due_at
from public.qa_reminders r where r.item_id = i.id;

-- ---------------------------------------------------------------------------
-- Notifications, preferences and the email outbox
-- ---------------------------------------------------------------------------

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind public.notification_kind not null,
  project_id uuid references public.projects (id) on delete cascade,
  sheet_id uuid references public.qa_sheets (id) on delete cascade,
  item_id uuid references public.qa_items (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  title text not null,
  body text,
  -- Stops the same reminder notifying twice if the job runs again.
  dedupe_key text unique,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

-- One row per person and type. No row means the defaults (see notification_wanted).
create table public.notification_preferences (
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind public.notification_kind not null,
  email boolean not null,
  in_app boolean not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind)
);

-- Emails waiting to go, and the record of what went. Only the scheduled job reads it.
create table public.email_deliveries (
  id uuid primary key default gen_random_uuid(),
  -- e.g. "reminder:<id>:<user>". Unique, so a second run can't queue a copy.
  dedupe_key text unique,
  kind public.notification_kind not null,
  to_user_id uuid references public.profiles (id) on delete set null,
  to_email text not null,
  payload jsonb not null,
  status public.delivery_status not null default 'pending',
  attempts integer not null default 0,
  claimed_at timestamptz,
  sent_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);

create index email_deliveries_waiting_idx on public.email_deliveries (created_at)
  where status in ('pending', 'sending', 'failed');

-- One daily summary per person per NZ day, sent or skipped.
create table public.daily_summaries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  summary_date date not null,
  status text not null default 'queued' check (status in ('queued', 'skipped')),
  created_at timestamptz not null default now(),
  unique (user_id, summary_date)
);

-- ---------------------------------------------------------------------------
-- Helpers (internal: not callable from the app)
-- ---------------------------------------------------------------------------

-- Same rule as can_see_item, but for any person rather than the logged-in one.
-- tests/notifications.test.ts checks the two agree for every seed user and item.
create function public.user_can_see_item(target_item_id uuid, target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.qa_items i
    join public.projects p on p.id = i.project_id
    where i.id = target_item_id
      and i.removed_at is null
      and (
        exists (
          select 1 from public.company_members cm
          where cm.company_id = p.company_id and cm.user_id = target_user_id and cm.role = 'admin'
        )
        or exists (
          select 1 from public.project_members pm
          where pm.project_id = i.project_id
            and pm.user_id = target_user_id
            and (
              pm.role in ('construction_manager', 'site_manager', 'hs_manager', 'viewer')
              or (
                pm.role = 'subcontractor'
                and (
                  i.assigned_user_id = target_user_id
                  or i.assigned_trade_id = pm.project_trade_id
                  or i.trade_id = pm.project_trade_id
                  or exists (
                    select 1 from public.qa_sheets s
                    where s.id = i.sheet_id and s.project_trade_id = pm.project_trade_id
                  )
                )
              )
            )
        )
      )
  );
$$;

-- Does this person want this kind of notification on this channel ('email' or 'in_app')?
-- Defaults: everything on, except the daily summary. Comments are in-app only and
-- the daily summary is email only.
create function public.notification_wanted(target_user_id uuid, target_kind public.notification_kind, channel text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    not (channel = 'email' and target_kind = 'comment')
    and not (channel = 'in_app' and target_kind = 'daily_summary')
    and coalesce(
      (
        select case when channel = 'email' then np.email else np.in_app end
        from public.notification_preferences np
        where np.user_id = target_user_id and np.kind = target_kind
      ),
      target_kind <> 'daily_summary'
    );
$$;

-- App users linked to a trade on the project's trade list (subcontractor guests).
create function public.trade_app_users(target_trade_id uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select user_id from public.project_members
  where target_trade_id is not null and project_trade_id = target_trade_id and role = 'subcontractor';
$$;

-- "Jo", "Jo and Sam", "Jo, Sam and Ana"
create function public.join_names(names text[])
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when coalesce(array_length(names, 1), 0) = 0 then ''
    when array_length(names, 1) = 1 then names[1]
    else array_to_string(names[1:array_length(names, 1) - 1], ', ') || ' and ' || names[array_length(names, 1)]
  end;
$$;

-- The details an email about an item needs: what, where, and the link parts.
create function public.item_email_payload(target_item_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'item_id', i.id,
    'sheet_id', i.sheet_id,
    'project_id', i.project_id,
    'item_title', i.title,
    'requirement', i.requirement,
    'source', i.source,
    'status', i.status,
    'sheet_name', s.name,
    'level_zone', s.level_zone,
    'project_name', p.name,
    'company_name', c.name,
    'assignee', public.assignee_label(i.assigned_user_id, i.assigned_trade_id),
    'due_at', i.reminder_due_at
  )
  from public.qa_items i
  join public.qa_sheets s on s.id = i.sheet_id
  join public.projects p on p.id = i.project_id
  join public.companies c on c.id = p.company_id
  where i.id = target_item_id;
$$;

-- Tells one person about an item, in the app and/or by email, if they want it.
-- Never about their own action, and never about an item they can't see.
-- Returns true if anything was queued (now or by an earlier run with the same dedupe key).
create function public.notify_user(
  target_user_id uuid,
  target_kind public.notification_kind,
  target_item_id uuid,
  actor uuid,
  notice_title text,
  notice_body text,
  dedupe text,
  extra jsonb
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  item record;
  address text;
  queued boolean := false;
  new_id uuid;
begin
  if target_user_id is null or target_user_id is not distinct from actor then
    return false;
  end if;
  if not public.user_can_see_item(target_item_id, target_user_id) then
    return false;
  end if;

  select id, sheet_id, project_id into item from public.qa_items where id = target_item_id;

  if public.notification_wanted(target_user_id, target_kind, 'in_app') then
    insert into public.notifications (user_id, kind, project_id, sheet_id, item_id, actor_id, title, body, dedupe_key)
    values (target_user_id, target_kind, item.project_id, item.sheet_id, item.id, actor, notice_title, notice_body, dedupe)
    on conflict (dedupe_key) do nothing
    returning id into new_id;
    queued := queued or new_id is not null;
  end if;

  select email into address from public.profiles where id = target_user_id;
  if address is not null and public.notification_wanted(target_user_id, target_kind, 'email') then
    new_id := null;
    insert into public.email_deliveries (dedupe_key, kind, to_user_id, to_email, payload)
    values (
      dedupe, target_kind, target_user_id, address,
      public.item_email_payload(target_item_id)
        || jsonb_build_object('actor_name', coalesce(public.person_label(actor), 'Someone'))
        || coalesce(extra, '{}'::jsonb)
    )
    on conflict (dedupe_key) do nothing
    returning id into new_id;
    queued := queued or new_id is not null;
  end if;

  -- Already queued by an earlier run counts as reached, so a re-run reports the same people.
  return queued or (
    dedupe is not null and (
      exists (select 1 from public.notifications where dedupe_key = dedupe)
      or exists (select 1 from public.email_deliveries where dedupe_key = dedupe)
    )
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Check items: reminder_due_at is only set by the reminder trigger
-- ---------------------------------------------------------------------------

-- The old saved-only reminder fields are replaced by qa_reminders. The guard and
-- history triggers are rewritten without them.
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
    or new.trade_id is distinct from old.trade_id;

  if auth.uid() is not null then
    if content_changed and not public.is_project_manager(old.project_id) then
      raise exception 'Only admins and construction managers can edit or remove items.' using errcode = 'P0001';
    end if;
    if assigning_changed and not public.is_project_staff(old.project_id) then
      raise exception 'Only managers and site staff can assign items or set their trade.'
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

create or replace function public.log_qa_item_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  changed text[] := '{}';
begin
  if tg_op = 'INSERT' then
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

alter table public.qa_items drop column reminder_date, drop column reminder_channel;

-- People can update only the columns the app edits. reminder_due_at (and the
-- fields the guard trigger manages) can't be set directly.
revoke update on public.qa_items from authenticated;
grant update (section_id, title, requirement, source, is_hold_point, position, status,
  assigned_user_id, assigned_trade_id, trade_id, removed_at) on public.qa_items to authenticated;

-- New items start with no reminder, whatever the insert says.
create function public.reset_qa_item_reminder()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.reminder_due_at := null;
  return new;
end;
$$;

create trigger qa_items_reset_reminder
before insert on public.qa_items
for each row execute function public.reset_qa_item_reminder();

-- ---------------------------------------------------------------------------
-- Setting and cancelling reminders (called from the app)
-- ---------------------------------------------------------------------------

create function public.set_item_reminder(
  target_item_id uuid,
  reminder_due_at timestamptz,
  reminder_send_to public.reminder_send_to,
  reminder_channel public.reminder_channel
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  item record;
  new_id uuid;
begin
  select id, sheet_id, project_id, removed_at into item from public.qa_items where id = target_item_id;
  if item.id is null or item.removed_at is not null or not public.can_see_item(target_item_id) then
    raise exception 'Item not found.' using errcode = 'P0001';
  end if;
  if not public.is_project_staff(item.project_id) then
    raise exception 'Only managers and site staff can set reminders.' using errcode = 'P0001';
  end if;
  if reminder_channel = 'text' then
    raise exception 'Text message reminders are coming soon. Choose email for now.' using errcode = 'P0001';
  end if;
  if reminder_due_at is null or reminder_due_at <= now() then
    raise exception 'Choose a time in the future.' using errcode = 'P0001';
  end if;
  if reminder_due_at > now() + interval '1 year' then
    raise exception 'Choose a time within the next year.' using errcode = 'P0001';
  end if;

  update public.qa_reminders
  set status = 'cancelled', processed_at = now(), processed_by = auth.uid(), note = 'replaced'
  where item_id = target_item_id and status = 'scheduled';

  insert into public.qa_reminders (item_id, sheet_id, project_id, due_at, send_to, channel, created_by)
  values (item.id, item.sheet_id, item.project_id, reminder_due_at, reminder_send_to, reminder_channel, auth.uid())
  returning id into new_id;
  return new_id;
end;
$$;

create function public.cancel_item_reminder(target_item_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  item_project uuid;
begin
  select project_id into item_project from public.qa_items where id = target_item_id;
  if item_project is null or not public.can_see_item(target_item_id) then
    raise exception 'Item not found.' using errcode = 'P0001';
  end if;
  if not public.is_project_staff(item_project) then
    raise exception 'Only managers and site staff can cancel reminders.' using errcode = 'P0001';
  end if;
  update public.qa_reminders
  set status = 'cancelled', processed_at = now(), processed_by = auth.uid(), note = null
  where item_id = target_item_id and status = 'scheduled';
end;
$$;

-- "2026-12-04T18:00:00Z|both|email": read by the history view in the app.
create function public.reminder_summary(due timestamptz, sent_to public.reminder_send_to, via public.reminder_channel)
returns text
language sql
immutable
set search_path = ''
as $$
  select to_char(due at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') || '|' || sent_to::text || '|' || via::text;
$$;

-- History for reminders, and keeping qa_items.reminder_due_at in step.
create function public.log_qa_reminder_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  replaced text;
begin
  if tg_op = 'INSERT' then
    select public.reminder_summary(r.due_at, r.send_to, r.channel) into replaced
    from public.qa_reminders r
    where r.item_id = new.item_id and r.status = 'cancelled' and r.note = 'replaced'
      and r.processed_at = now() and r.id <> new.id
    limit 1;
    insert into public.qa_events (sheet_id, item_id, actor_id, kind, old_value, new_value)
    values (new.sheet_id, new.item_id, auth.uid(), 'reminder', replaced,
            public.reminder_summary(new.due_at, new.send_to, new.channel));
    if new.status = 'scheduled' or new.status = 'sent' then
      update public.qa_items set reminder_due_at = new.due_at where id = new.item_id;
    end if;
    return new;
  end if;

  if new.status = old.status then
    return new;
  end if;

  if new.status = 'cancelled' and new.note is distinct from 'replaced' then
    insert into public.qa_events (sheet_id, item_id, actor_id, kind, old_value, new_value)
    values (new.sheet_id, new.item_id, auth.uid(), 'reminder',
            public.reminder_summary(old.due_at, old.send_to, old.channel), null);
    update public.qa_items set reminder_due_at = null
    where id = new.item_id and reminder_due_at = old.due_at;
  elsif new.status = 'sent' then
    insert into public.qa_events (sheet_id, item_id, actor_id, kind, old_value, new_value)
    values (new.sheet_id, new.item_id, null, 'reminder_sent', new.channel::text, new.note);
  elsif new.status = 'skipped' then
    insert into public.qa_events (sheet_id, item_id, actor_id, kind, new_value)
    values (new.sheet_id, new.item_id, null, 'reminder_skipped', new.note);
  end if;
  return new;
end;
$$;

create trigger qa_reminders_log_changes
after insert or update on public.qa_reminders
for each row execute function public.log_qa_reminder_changes();

-- ---------------------------------------------------------------------------
-- Automatic notifications
-- ---------------------------------------------------------------------------

create function public.notify_qa_item_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  actor_name text := coalesce(public.person_label(auth.uid()), 'Someone');
  where_text text;
  uid uuid;
begin
  if new.removed_at is not null then
    return new;
  end if;
  select s.name || ' · ' || p.name into where_text
  from public.qa_sheets s join public.projects p on p.id = s.project_id
  where s.id = new.sheet_id;

  -- Assigned to a person.
  if new.assigned_user_id is distinct from old.assigned_user_id and new.assigned_user_id is not null then
    perform public.notify_user(new.assigned_user_id, 'assigned', new.id, actor,
      actor_name || ' assigned you: ' || new.title, where_text,
      'assigned:' || gen_random_uuid(), null);
  end if;

  -- Assigned to a trade: its people with app access.
  if new.assigned_trade_id is distinct from old.assigned_trade_id and new.assigned_trade_id is not null then
    for uid in select public.trade_app_users(new.assigned_trade_id) loop
      perform public.notify_user(uid, 'assigned', new.id, actor,
        actor_name || ' assigned your trade: ' || new.title, where_text,
        'assigned:' || gen_random_uuid(), null);
    end loop;
  end if;

  -- Marked Fail: the app users of the item's trades (assigned trade and its own trade).
  if new.status = 'fail' and old.status is distinct from 'fail' then
    for uid in
      select public.trade_app_users(new.assigned_trade_id)
      union
      select public.trade_app_users(new.trade_id)
    loop
      perform public.notify_user(uid, 'trade_fail', new.id, actor,
        'Failed: ' || new.title, where_text,
        'trade_fail:' || gen_random_uuid(), null);
    end loop;
  end if;

  return new;
end;
$$;

create trigger qa_items_notify
after update on public.qa_items
for each row execute function public.notify_qa_item_changes();

-- Comments: the assignee (or the assigned trade's people) are told in the app.
create function public.notify_qa_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  item record;
  actor_name text := coalesce(public.person_label(new.author_id), 'Someone');
  uid uuid;
  snippet text := left(new.body, 140);
begin
  select id, title, assigned_user_id, assigned_trade_id into item from public.qa_items where id = new.item_id;
  for uid in
    select item.assigned_user_id where item.assigned_user_id is not null
    union
    select public.trade_app_users(item.assigned_trade_id)
  loop
    perform public.notify_user(uid, 'comment', item.id, new.author_id,
      actor_name || ' commented on ' || item.title, snippet,
      'comment:' || new.id || ':' || uid, null);
  end loop;
  return new;
end;
$$;

create trigger qa_comments_notify
after insert on public.qa_comments
for each row execute function public.notify_qa_comment();

-- ---------------------------------------------------------------------------
-- The scheduled job (service role only)
-- ---------------------------------------------------------------------------

-- Sends every reminder that's due. Rows are taken with "for update skip locked",
-- so two runs at the same moment can't take the same reminder, and the whole run
-- is one transaction: a reminder is either fully queued and marked sent, or not
-- touched. run_at lets tests pretend it's later.
create function public.process_due_reminders(run_at timestamptz default now(), max_rows integer default 200)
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

-- Queues the 7:00am daily summary for everyone who turned it on, once per NZ day.
-- It runs from 7:00 to 10:00am NZ time, so a late job still sends it, and is
-- skipped (but recorded) when there's nothing to report.
create function public.queue_daily_summaries(run_at timestamptz default now())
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

-- Takes up to max_rows emails to send. Like reminders, two runs can't take the
-- same row. Failed sends are retried on later runs, up to 3 attempts. A send that
-- was taken but never finished (the job crashed) is retried after 10 minutes; the
-- delivery id goes to Resend as an idempotency key, so that can't double up.
create function public.claim_email_deliveries(max_rows integer default 50)
returns setof public.email_deliveries
language sql
security definer
set search_path = ''
as $$
  update public.email_deliveries d
  set status = 'sending', attempts = d.attempts + 1, claimed_at = now()
  where d.id in (
    select id from public.email_deliveries
    where status = 'pending'
       or (status = 'failed' and attempts < 3)
       or (status = 'sending' and attempts < 3 and claimed_at < now() - interval '10 minutes')
    order by created_at
    limit max_rows
    for update skip locked
  )
  returning d.*;
$$;

-- ---------------------------------------------------------------------------
-- Row-level security and grants
-- ---------------------------------------------------------------------------

alter table public.qa_reminders enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.email_deliveries enable row level security;
alter table public.daily_summaries enable row level security;

revoke all on public.qa_reminders, public.notifications, public.notification_preferences,
  public.email_deliveries, public.daily_summaries from anon, authenticated;

-- Reminders: visible with their item. Set and cancelled only through the functions above.
grant select on public.qa_reminders to authenticated;
create policy "Reminders follow their item"
on public.qa_reminders for select to authenticated
using (public.can_see_item(item_id));

-- Notifications: your own, about items you can still see. You can only mark them read.
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
create policy "People see their own notifications"
on public.notifications for select to authenticated
using (user_id = auth.uid() and (item_id is null or public.can_see_item(item_id)));
create policy "People mark their own notifications read"
on public.notifications for update to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

-- Preferences: your own.
grant select, insert, update on public.notification_preferences to authenticated;
create policy "People manage their own preferences"
on public.notification_preferences for all to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

-- email_deliveries and daily_summaries: no policies, so only the service role uses them.

-- Internal helpers and the job can't be called from the app.
revoke execute on function public.user_can_see_item(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.notification_wanted(uuid, public.notification_kind, text) from public, anon, authenticated;
revoke execute on function public.trade_app_users(uuid) from public, anon, authenticated;
revoke execute on function public.item_email_payload(uuid) from public, anon, authenticated;
revoke execute on function public.notify_user(uuid, public.notification_kind, uuid, uuid, text, text, text, jsonb)
  from public, anon, authenticated;
revoke execute on function public.process_due_reminders(timestamptz, integer) from public, anon, authenticated;
revoke execute on function public.queue_daily_summaries(timestamptz) from public, anon, authenticated;
revoke execute on function public.claim_email_deliveries(integer) from public, anon, authenticated;
grant execute on function public.user_can_see_item(uuid, uuid) to service_role;
grant execute on function public.process_due_reminders(timestamptz, integer) to service_role;
grant execute on function public.queue_daily_summaries(timestamptz) to service_role;
grant execute on function public.claim_email_deliveries(integer) to service_role;

revoke execute on function public.set_item_reminder(uuid, timestamptz, public.reminder_send_to, public.reminder_channel) from public, anon;
revoke execute on function public.cancel_item_reminder(uuid) from public, anon;
grant execute on function public.set_item_reminder(uuid, timestamptz, public.reminder_send_to, public.reminder_channel) to authenticated;
grant execute on function public.cancel_item_reminder(uuid) to authenticated;
