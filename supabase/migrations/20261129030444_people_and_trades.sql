-- Stage 2: people and trades
-- Invites, the company trade directory, project trade lists, and tighter rules for
-- what guests (subcontractors and viewers) can see.

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------

create type public.invite_status as enum ('pending', 'accepted', 'cancelled');

-- email_only: the trade gets lists by email. app: their contact uses the app.
create type public.app_access as enum ('email_only', 'app');

-- ---------------------------------------------------------------------------
-- Profiles: keep a copy of the login email so team lists can show it
-- ---------------------------------------------------------------------------

alter table public.profiles add column email text;

update public.profiles p
set email = u.email
from auth.users u
where u.id = p.id;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_company_id uuid;
  company_name text := trim(coalesce(new.raw_user_meta_data ->> 'company_name', ''));
begin
  insert into public.profiles (id, full_name, mobile, email)
  values (
    new.id,
    trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')),
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'mobile', '')), ''),
    lower(new.email)
  );

  -- Only people signing up a new company send a company name. Invited people
  -- join through accept_invite() instead.
  if company_name <> '' then
    insert into public.companies (name, region)
    values (company_name, nullif(trim(coalesce(new.raw_user_meta_data ->> 'region', '')), ''))
    returning id into new_company_id;

    insert into public.company_members (company_id, user_id, role, can_author)
    values (new_company_id, new.id, 'admin', true);
  end if;

  return new;
end;
$$;

create function public.sync_profile_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email = lower(new.email) where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_email_changed
after update of email on auth.users
for each row execute function public.sync_profile_email();

-- ---------------------------------------------------------------------------
-- Company trade directory and project trade lists
-- ---------------------------------------------------------------------------

create table public.trade_companies (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  trade text not null check (length(trim(trade)) > 0),
  company_name text not null check (length(trim(company_name)) > 0),
  contact_name text,
  email text,
  mobile text,
  extra_emails text[] not null default '{}',
  notes text,
  archived_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index trade_companies_company_id_idx on public.trade_companies (company_id);

create trigger trade_companies_set_updated_at
before update on public.trade_companies
for each row execute function public.set_updated_at();

-- One row per company on a project. No unique rule: the same trade (or even the
-- same company) can appear more than once with different scopes.
create table public.project_trades (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  trade_company_id uuid not null references public.trade_companies (id) on delete restrict,
  scope_note text,
  app_access public.app_access not null default 'email_only',
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create index project_trades_project_id_idx on public.project_trades (project_id);

-- A subcontractor guest can be linked to the trade entry they work under.
alter table public.project_members
  add column project_trade_id uuid references public.project_trades (id) on delete set null;

-- ---------------------------------------------------------------------------
-- Invites
-- ---------------------------------------------------------------------------

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  -- Secret code in the invite link. Never shown in the app.
  token text not null unique default encode(extensions.gen_random_bytes(24), 'hex'),
  email text not null check (email = lower(trim(email)) and email like '%@%'),
  company_id uuid not null references public.companies (id) on delete cascade,
  -- Company invite: company_role is set. Project invite: project_id and project_role are set.
  company_role public.company_role,
  can_author boolean not null default false,
  project_id uuid references public.projects (id) on delete cascade,
  project_role public.project_role,
  project_trade_id uuid references public.project_trades (id) on delete set null,
  status public.invite_status not null default 'pending',
  invited_by uuid references public.profiles (id) on delete set null default auth.uid(),
  expires_at timestamptz not null default now() + interval '7 days',
  last_sent_at timestamptz not null default now(),
  accepted_at timestamptz,
  accepted_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint invites_one_kind check (
    (project_id is null and company_role is not null and project_role is null and project_trade_id is null)
    or (project_id is not null and project_role is not null and company_role is null)
  )
);

-- Only one open invite per email per company (or per project).
create unique index invites_one_pending_company_invite
  on public.invites (company_id, email)
  where status = 'pending' and project_id is null;

create unique index invites_one_pending_project_invite
  on public.invites (project_id, email)
  where status = 'pending' and project_id is not null;

-- ---------------------------------------------------------------------------
-- Permission helpers
-- ---------------------------------------------------------------------------

create function public.project_company_id(target_project_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select company_id from public.projects where id = target_project_id;
$$;

-- Company admin, or a construction manager on the project.
create function public.is_project_manager(target_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    public.is_company_admin(public.project_company_id(target_project_id))
    or exists (
      select 1 from public.project_members
      where project_id = target_project_id
        and user_id = auth.uid()
        and role = 'construction_manager'
    );
$$;

-- Company admin, or construction, site or H&S manager on the project. Not guests.
create function public.is_project_staff(target_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    public.is_company_admin(public.project_company_id(target_project_id))
    or exists (
      select 1 from public.project_members
      where project_id = target_project_id
        and user_id = auth.uid()
        and role in ('construction_manager', 'site_manager', 'hs_manager')
    );
$$;

-- The trade entry the current user (a subcontractor guest) is linked to on a project.
create function public.my_project_trade_id(target_project_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select project_trade_id from public.project_members
  where project_id = target_project_id and user_id = auth.uid();
$$;

-- True if the directory company is the one the current user's trade entry uses.
create function public.is_my_trade_company(target_trade_company_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.project_members pm
    join public.project_trades pt on pt.id = pm.project_trade_id
    where pm.user_id = auth.uid() and pt.trade_company_id = target_trade_company_id
  );
$$;

create function public.is_user_company_member(target_user_id uuid, target_company_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.company_members
    where company_id = target_company_id and user_id = target_user_id
  );
$$;

-- Who can see whose profile:
--   * people in the same company see each other
--   * project staff and admins see everyone on their projects (including guests)
--   * guests see the staff on their own projects, but not other guests
create or replace function public.shares_workspace_with(other_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    exists (
      select 1
      from public.company_members mine
      join public.company_members theirs on theirs.company_id = mine.company_id
      where mine.user_id = auth.uid() and theirs.user_id = other_user_id
    )
    or exists (
      select 1 from public.project_members theirs
      where theirs.user_id = other_user_id
        and public.is_project_staff(theirs.project_id)
    )
    or exists (
      select 1
      from public.project_members mine
      join public.project_members theirs on theirs.project_id = mine.project_id
      where mine.user_id = auth.uid()
        and theirs.user_id = other_user_id
        and theirs.role in ('construction_manager', 'site_manager', 'hs_manager')
    );
$$;

-- ---------------------------------------------------------------------------
-- Business rules (triggers)
-- ---------------------------------------------------------------------------

-- A company must always keep at least one admin.
create function public.keep_one_company_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role = 'admin'
     and (tg_op = 'DELETE' or new.role <> 'admin')
     -- Allow it when the whole company is being deleted.
     and exists (select 1 from public.companies where id = old.company_id)
     and not exists (
       select 1 from public.company_members
       where company_id = old.company_id and role = 'admin' and id <> old.id
     )
  then
    raise exception 'A company needs at least one admin. Make someone else an admin first.'
      using errcode = 'P0001';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger company_members_keep_one_admin
before update or delete on public.company_members
for each row execute function public.keep_one_company_admin();

-- Removing someone from a company also removes them from its projects.
create function public.remove_from_company_projects()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.project_members pm
  using public.projects p
  where pm.project_id = p.id
    and p.company_id = old.company_id
    and pm.user_id = old.user_id;
  return old;
end;
$$;

create trigger company_members_remove_from_projects
after delete on public.company_members
for each row execute function public.remove_from_company_projects();

-- A project member can change role or trade, but not become a different person or project.
create function public.keep_member_identity()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.user_id <> old.user_id or new.project_id <> old.project_id then
    raise exception 'Remove the member and add them again instead.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger project_members_keep_identity
before update on public.project_members
for each row execute function public.keep_member_identity();

-- A project member's trade entry must be on the same project.
create function public.check_member_trade()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.project_trade_id is not null and not exists (
    select 1 from public.project_trades
    where id = new.project_trade_id and project_id = new.project_id
  ) then
    raise exception 'That trade isn''t on this project.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger project_members_check_trade
before insert or update on public.project_members
for each row execute function public.check_member_trade();

-- A project can only use trades from its own company's directory.
create function public.check_project_trade_company()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.trade_companies tc
    join public.projects p on p.company_id = tc.company_id
    where tc.id = new.trade_company_id and p.id = new.project_id
  ) then
    raise exception 'That company isn''t in this project''s trade directory.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger project_trades_check_company
before insert or update on public.project_trades
for each row execute function public.check_project_trade_company();

-- Invites must point at the right company, project and trade.
create function public.check_invite_links()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.project_id is not null
     and new.company_id is distinct from public.project_company_id(new.project_id) then
    raise exception 'The invite''s company doesn''t match the project.' using errcode = 'P0001';
  end if;

  if new.project_trade_id is not null and not exists (
    select 1 from public.project_trades
    where id = new.project_trade_id and project_id = new.project_id
  ) then
    raise exception 'That trade isn''t on this project.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger invites_check_links
before insert or update on public.invites
for each row execute function public.check_invite_links();

-- People in the app can only cancel an invite or resend it (new expiry).
-- Accepting happens in accept_invite(), which runs with full rights.
create function public.limit_invite_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'authenticated' then
    if new.token <> old.token
       or new.email <> old.email
       or new.company_id <> old.company_id
       or new.project_id is distinct from old.project_id
       or new.company_role is distinct from old.company_role
       or new.can_author <> old.can_author
       or new.project_role is distinct from old.project_role
       or new.project_trade_id is distinct from old.project_trade_id
       or new.invited_by is distinct from old.invited_by
       or new.accepted_at is distinct from old.accepted_at
       or new.accepted_by is distinct from old.accepted_by
       or (new.status <> old.status and not (old.status = 'pending' and new.status = 'cancelled'))
    then
      raise exception 'Invites can only be resent or cancelled.' using errcode = 'P0001';
    end if;
    if old.status <> 'pending' and new.expires_at <> old.expires_at then
      raise exception 'Only open invites can be resent.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

create trigger invites_limit_changes
before update on public.invites
for each row execute function public.limit_invite_changes();

-- ---------------------------------------------------------------------------
-- Invite acceptance
-- ---------------------------------------------------------------------------

-- What the accept page shows. Open to logged-out visitors: knowing the secret
-- token is the proof, and only the details the invitee needs are returned.
create function public.get_invite_details(invite_token text)
returns table (
  email text,
  status public.invite_status,
  is_expired boolean,
  expires_at timestamptz,
  company_name text,
  project_id uuid,
  project_name text,
  company_role public.company_role,
  can_author boolean,
  project_role public.project_role,
  trade text,
  trade_company_name text,
  scope_note text,
  invited_by_name text,
  account_exists boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    i.email,
    i.status,
    i.expires_at < now(),
    i.expires_at,
    c.name,
    i.project_id,
    p.name,
    i.company_role,
    i.can_author,
    i.project_role,
    tc.trade,
    tc.company_name,
    pt.scope_note,
    coalesce(nullif(inviter.full_name, ''), inviter.email),
    exists (select 1 from auth.users u where lower(u.email) = i.email)
  from public.invites i
  join public.companies c on c.id = i.company_id
  left join public.projects p on p.id = i.project_id
  left join public.project_trades pt on pt.id = i.project_trade_id
  left join public.trade_companies tc on tc.id = pt.trade_company_id
  left join public.profiles inviter on inviter.id = i.invited_by
  where i.token = invite_token;
$$;

-- Accepts an invite for the logged-in person and creates their membership.
-- Returns where to go next.
create function public.accept_invite(invite_token text)
returns table (company_id uuid, project_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  inv public.invites%rowtype;
  my_email text;
begin
  if auth.uid() is null then
    raise exception 'Log in to accept this invite.' using errcode = 'P0001';
  end if;

  select * into inv from public.invites where token = invite_token for update;

  if not found then
    raise exception 'This invite doesn''t exist.' using errcode = 'P0001';
  end if;
  if inv.status = 'accepted' then
    raise exception 'This invite has already been used.' using errcode = 'P0001';
  end if;
  if inv.status = 'cancelled' then
    raise exception 'This invite was cancelled.' using errcode = 'P0001';
  end if;
  if inv.expires_at < now() then
    raise exception 'This invite has expired. Ask for a new one.' using errcode = 'P0001';
  end if;

  select lower(u.email) into my_email from auth.users u where u.id = auth.uid();
  if my_email is distinct from inv.email then
    raise exception 'This invite was sent to a different email address.' using errcode = 'P0001';
  end if;

  if inv.project_id is null then
    insert into public.company_members (company_id, user_id, role, can_author)
    values (inv.company_id, auth.uid(), inv.company_role, inv.can_author)
    on conflict on constraint company_members_company_id_user_id_key do nothing;
  else
    insert into public.project_members (project_id, user_id, role, project_trade_id)
    values (inv.project_id, auth.uid(), inv.project_role, inv.project_trade_id)
    on conflict on constraint project_members_project_id_user_id_key
    do update set role = excluded.role, project_trade_id = excluded.project_trade_id;

    if inv.project_trade_id is not null then
      update public.project_trades set app_access = 'app' where id = inv.project_trade_id;
    end if;
  end if;

  update public.invites
  set status = 'accepted', accepted_at = now(), accepted_by = auth.uid()
  where id = inv.id;

  return query select inv.company_id, inv.project_id;
end;
$$;

revoke execute on function public.accept_invite(text) from public, anon;
grant execute on function public.accept_invite(text) to authenticated;
grant execute on function public.get_invite_details(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.trade_companies enable row level security;
alter table public.project_trades enable row level security;
alter table public.invites enable row level security;

revoke all on public.trade_companies, public.project_trades, public.invites from anon;
grant select, insert, update, delete on public.trade_companies, public.project_trades,
  public.invites to authenticated;

-- trade_companies (directory) ---------------------------------------------
create policy "Company members see the directory; guests see their own company"
on public.trade_companies for select to authenticated
using (public.is_company_member(company_id) or public.is_my_trade_company(id));

create policy "Admins can add to the directory"
on public.trade_companies for insert to authenticated
with check (public.is_company_admin(company_id));

create policy "Admins can edit the directory"
on public.trade_companies for update to authenticated
using (public.is_company_admin(company_id))
with check (public.is_company_admin(company_id));

-- No delete: directory entries are archived instead.

-- project_trades ----------------------------------------------------------
create policy "Staff see the trade list; subcontractors see their own entry"
on public.project_trades for select to authenticated
using (public.is_project_staff(project_id) or id = public.my_project_trade_id(project_id));

create policy "Managers can add trades to a project"
on public.project_trades for insert to authenticated
with check (public.is_project_manager(project_id));

create policy "Managers can edit a project's trades"
on public.project_trades for update to authenticated
using (public.is_project_manager(project_id))
with check (public.is_project_manager(project_id));

create policy "Managers can remove trades from a project"
on public.project_trades for delete to authenticated
using (public.is_project_manager(project_id));

-- project_members (replaces the stage 1 policies) -------------------------
drop policy "People who can see a project can view its members" on public.project_members;
drop policy "Admins can add project members" on public.project_members;
drop policy "Admins can update project members" on public.project_members;
drop policy "Admins can remove project members" on public.project_members;

create policy "Staff see the whole team; guests see themselves and site staff"
on public.project_members for select to authenticated
using (
  public.is_project_staff(project_id)
  or user_id = auth.uid()
  or (
    public.is_project_member(project_id)
    and role in ('construction_manager', 'site_manager', 'hs_manager')
  )
);

-- Direct adds are for people already in the company. Guests join by invite.
create policy "Managers can add company members to a project"
on public.project_members for insert to authenticated
with check (
  public.is_project_manager(project_id)
  and public.is_user_company_member(user_id, public.project_company_id(project_id))
);

create policy "Managers can change project roles"
on public.project_members for update to authenticated
using (public.is_project_manager(project_id))
with check (public.is_project_manager(project_id));

create policy "Managers can remove project members"
on public.project_members for delete to authenticated
using (public.is_project_manager(project_id));

-- invites -----------------------------------------------------------------
create policy "Admins see company invites; managers see project invites"
on public.invites for select to authenticated
using (
  (project_id is null and public.is_company_admin(company_id))
  or (project_id is not null and public.is_project_manager(project_id))
);

create policy "Admins invite to the company; managers invite to projects"
on public.invites for insert to authenticated
with check (
  status = 'pending'
  and invited_by = auth.uid()
  and (
    (project_id is null and public.is_company_admin(company_id))
    or (project_id is not null and public.is_project_manager(project_id))
  )
);

create policy "Admins and managers can resend or cancel their invites"
on public.invites for update to authenticated
using (
  (project_id is null and public.is_company_admin(company_id))
  or (project_id is not null and public.is_project_manager(project_id))
)
with check (
  (project_id is null and public.is_company_admin(company_id))
  or (project_id is not null and public.is_project_manager(project_id))
);
