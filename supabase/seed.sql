-- Local development seed data. Runs on `npm run db:reset`.
-- Every seed user's password is: password123
--
--   admin@kauri.test    Kauri Construction admin, sees both Kauri projects
--   manager@kauri.test  Kauri member, construction manager on Ponsonby only
--   sub@kauri.test      Subcontractor guest on Hamilton only (not a company member)
--   other@other.test    Admin of Other Builders (used to test company separation)

-- Users ---------------------------------------------------------------------
-- The sign-up trigger creates each user's profile from raw_user_meta_data.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, email_change, email_change_token_new, recovery_token
)
select
  '00000000-0000-0000-0000-000000000000',
  u.id,
  'authenticated',
  'authenticated',
  u.email,
  extensions.crypt('password123', extensions.gen_salt('bf')),
  now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  jsonb_build_object('full_name', u.full_name, 'mobile', u.mobile),
  now(),
  now(),
  '', '', '', ''
from (values
  ('a0000000-0000-0000-0000-000000000001'::uuid, 'admin@kauri.test',   'Aroha Admin',    '021 555 0101'),
  ('a0000000-0000-0000-0000-000000000002'::uuid, 'manager@kauri.test', 'Mike Manager',   '021 555 0102'),
  ('a0000000-0000-0000-0000-000000000003'::uuid, 'sub@kauri.test',     'Sam Subbie',     '021 555 0103'),
  ('a0000000-0000-0000-0000-000000000004'::uuid, 'other@other.test',   'Olivia Other',   '021 555 0104')
) as u(id, email, full_name, mobile);

insert into auth.identities (
  id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at
)
select
  gen_random_uuid(),
  u.id,
  u.id::text,
  jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
  'email',
  now(),
  now(),
  now()
from auth.users u
where u.email in ('admin@kauri.test', 'manager@kauri.test', 'sub@kauri.test', 'other@other.test');

-- Companies -----------------------------------------------------------------
insert into public.companies (id, name, region) values
  ('c0000000-0000-0000-0000-000000000001', 'Kauri Construction Ltd', 'Auckland'),
  ('c0000000-0000-0000-0000-000000000002', 'Other Builders Ltd', 'Canterbury');

insert into public.company_members (company_id, user_id, role, can_author) values
  ('c0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'admin', true),
  ('c0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', 'member', false),
  ('c0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000004', 'admin', true);

-- Projects ------------------------------------------------------------------
insert into public.projects (
  id, company_id, name, site_address, client, consent_number, council,
  start_date, target_completion, status, created_by
) values
  ('b0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001',
   'Ponsonby Office Fit-out', '120 Ponsonby Road, Grey Lynn, Auckland 1021',
   'Harbour Property Group', 'BCO10345678', 'Auckland Council',
   '2026-09-01', '2027-03-31', 'active', 'a0000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000001',
   'Hamilton Warehouse', '45 Te Rapa Road, Te Rapa, Hamilton 3200',
   'Waikato Logistics Ltd', 'BC2026-0412', 'Hamilton City Council',
   '2026-10-15', '2027-06-30', 'active', 'a0000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000003', 'c0000000-0000-0000-0000-000000000002',
   'Riccarton Retail Block', '200 Riccarton Road, Riccarton, Christchurch 8041',
   'Plains Retail Trust', 'BCN/2026/1234', 'Christchurch City Council',
   '2026-08-01', '2027-02-28', 'active', 'a0000000-0000-0000-0000-000000000004');

insert into public.project_members (project_id, user_id, role) values
  ('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', 'construction_manager'),
  ('b0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000003', 'subcontractor');
