-- Stage 1: foundations
-- Companies (workspaces), profiles, company members, projects and project members,
-- with row-level security (RLS) so the database itself enforces who sees what.

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------

create type public.company_role as enum ('admin', 'moderator', 'member');

create type public.project_role as enum (
  'construction_manager',
  'site_manager',
  'hs_manager',
  'subcontractor',
  'viewer'
);

create type public.project_status as enum ('active', 'completed');

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  region text,
  created_at timestamptz not null default now()
);

-- One profile per auth user. Created automatically by the sign-up trigger below.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  mobile text,
  created_at timestamptz not null default now()
);

create table public.company_members (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.company_role not null default 'member',
  can_author boolean not null default false,
  created_at timestamptz not null default now(),
  unique (company_id, user_id)
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  site_address text,
  client text,
  consent_number text,
  council text,
  start_date date,
  target_completion date,
  status public.project_status not null default 'active',
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.project_members (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.project_role not null,
  created_at timestamptz not null default now(),
  unique (project_id, user_id)
);

create index company_members_user_id_idx on public.company_members (user_id);
create index projects_company_id_idx on public.projects (company_id);
create index project_members_user_id_idx on public.project_members (user_id);

-- Keep projects.updated_at current.
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger projects_set_updated_at
before update on public.projects
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Permission helpers
-- These run as "security definer" so policies can check membership without
-- triggering RLS on the membership tables again (which would loop forever).
-- ---------------------------------------------------------------------------

create function public.is_company_member(target_company_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.company_members
    where company_id = target_company_id and user_id = auth.uid()
  );
$$;

create function public.is_company_admin(target_company_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.company_members
    where company_id = target_company_id
      and user_id = auth.uid()
      and role = 'admin'
  );
$$;

create function public.is_project_member(target_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.project_members
    where project_id = target_project_id and user_id = auth.uid()
  );
$$;

-- A project is visible to its members and to admins of its company.
create function public.can_see_project(target_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.projects p
    where p.id = target_project_id
      and (
        public.is_project_member(p.id)
        or public.is_company_admin(p.company_id)
      )
  );
$$;

-- True if the current user is an admin of the company that owns the project.
create function public.is_project_company_admin(target_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.projects p
    where p.id = target_project_id
      and public.is_company_admin(p.company_id)
  );
$$;

-- Guests (e.g. subcontractors) belong to a project but not to the company.
-- They can still see the company's name.
create function public.has_project_in_company(target_company_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.project_members pm
    join public.projects p on p.id = pm.project_id
    where p.company_id = target_company_id and pm.user_id = auth.uid()
  );
$$;

-- True if the current user works alongside the other person: same company,
-- same project, or the current user is admin of a company where they are a guest.
create function public.shares_workspace_with(other_user_id uuid)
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
      select 1
      from public.project_members mine
      join public.project_members theirs on theirs.project_id = mine.project_id
      where mine.user_id = auth.uid() and theirs.user_id = other_user_id
    )
    or exists (
      select 1
      from public.project_members theirs
      join public.projects p on p.id = theirs.project_id
      where theirs.user_id = other_user_id
        and public.is_company_admin(p.company_id)
    );
$$;

-- ---------------------------------------------------------------------------
-- Sign-up: create the profile and, for a new workspace, the company
-- ---------------------------------------------------------------------------

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_company_id uuid;
  company_name text := trim(coalesce(new.raw_user_meta_data ->> 'company_name', ''));
begin
  insert into public.profiles (id, full_name, mobile)
  values (
    new.id,
    trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')),
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'mobile', '')), '')
  );

  -- Only people signing up a new company send a company name. Invited people
  -- (a later stage) will join an existing company or project instead.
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

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.companies enable row level security;
alter table public.profiles enable row level security;
alter table public.company_members enable row level security;
alter table public.projects enable row level security;
alter table public.project_members enable row level security;

-- Logged-out visitors get nothing. Logged-in users are then limited by the policies.
revoke all on public.companies, public.profiles, public.company_members,
  public.projects, public.project_members from anon;
grant select, insert, update, delete on public.companies, public.profiles,
  public.company_members, public.projects, public.project_members to authenticated;

-- companies ---------------------------------------------------------------
-- No insert policy: companies are only created by the sign-up trigger.
create policy "Members and guests can view their company"
on public.companies for select to authenticated
using (public.is_company_member(id) or public.has_project_in_company(id));

create policy "Admins can update their company"
on public.companies for update to authenticated
using (public.is_company_admin(id))
with check (public.is_company_admin(id));

-- profiles ----------------------------------------------------------------
create policy "People can view their own and their colleagues' profiles"
on public.profiles for select to authenticated
using (id = auth.uid() or public.shares_workspace_with(id));

create policy "People can update their own profile"
on public.profiles for update to authenticated
using (id = auth.uid())
with check (id = auth.uid());

-- company_members ---------------------------------------------------------
create policy "Members can view their company's members"
on public.company_members for select to authenticated
using (public.is_company_member(company_id));

create policy "Admins can add company members"
on public.company_members for insert to authenticated
with check (public.is_company_admin(company_id));

create policy "Admins can update company members"
on public.company_members for update to authenticated
using (public.is_company_admin(company_id))
with check (public.is_company_admin(company_id));

create policy "Admins can remove company members"
on public.company_members for delete to authenticated
using (public.is_company_admin(company_id));

-- projects ----------------------------------------------------------------
-- Checked directly (not via can_see_project) so a freshly inserted row can be
-- returned to the admin who created it.
create policy "Project members and company admins can view projects"
on public.projects for select to authenticated
using (public.is_project_member(id) or public.is_company_admin(company_id));

create policy "Admins can create projects"
on public.projects for insert to authenticated
with check (public.is_company_admin(company_id) and created_by = auth.uid());

create policy "Admins can update projects"
on public.projects for update to authenticated
using (public.is_company_admin(company_id))
with check (public.is_company_admin(company_id));

-- No delete policy yet: projects are marked completed rather than deleted.

-- project_members ---------------------------------------------------------
create policy "People who can see a project can view its members"
on public.project_members for select to authenticated
using (public.can_see_project(project_id));

create policy "Admins can add project members"
on public.project_members for insert to authenticated
with check (public.is_project_company_admin(project_id));

create policy "Admins can update project members"
on public.project_members for update to authenticated
using (public.is_project_company_admin(project_id))
with check (public.is_project_company_admin(project_id));

create policy "Admins can remove project members"
on public.project_members for delete to authenticated
using (public.is_project_company_admin(project_id));
