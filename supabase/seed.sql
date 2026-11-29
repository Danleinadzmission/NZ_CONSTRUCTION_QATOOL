-- Local development seed data. Runs on `npm run db:reset`.
-- Every seed user's password is: password123
--
--   admin@kauri.test    Kauri Construction admin, sees both Kauri projects
--   manager@kauri.test  Kauri member, construction manager on Ponsonby only
--   sub@kauri.test      Subcontractor guest on Hamilton only (not a company member)
--   other@other.test    Admin of Other Builders (used to test company separation)
--   site@kauri.test     Kauri member, site manager on Ponsonby
--
-- Kauri also has a trade directory of 8 subcontractors, trade lists on both
-- projects (two electricians on Ponsonby with different scopes), and one
-- pending company invite (newstaff@kauri.test).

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
  ('a0000000-0000-0000-0000-000000000004'::uuid, 'other@other.test',   'Olivia Other',   '021 555 0104'),
  ('a0000000-0000-0000-0000-000000000005'::uuid, 'site@kauri.test',    'Sina Site',      '021 555 0105')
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
where u.email in ('admin@kauri.test', 'manager@kauri.test', 'sub@kauri.test', 'other@other.test', 'site@kauri.test');

-- Companies -----------------------------------------------------------------
insert into public.companies (id, name, region) values
  ('c0000000-0000-0000-0000-000000000001', 'Kauri Construction Ltd', 'Auckland'),
  ('c0000000-0000-0000-0000-000000000002', 'Other Builders Ltd', 'Canterbury');

insert into public.company_members (company_id, user_id, role, can_author) values
  ('c0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'admin', true),
  ('c0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', 'member', false),
  ('c0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000005', 'member', false),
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

-- Trade directory (Kauri) -----------------------------------------------------
insert into public.trade_companies (
  id, company_id, trade, company_name, contact_name, email, mobile, extra_emails, notes, created_by
) values
  ('d0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'Plumber',
   'Kiwi Plumbing Ltd', 'Sam Subbie', 'sub@kauri.test', '021 555 0103', '{office@kiwiplumbing.test}',
   'Also does drainage.', 'a0000000-0000-0000-0000-000000000001'),
  ('d0000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000001', 'Electrician',
   'Sparkline Electrical', 'Tama Ngata', 'tama@sparkline.test', '021 555 0201', '{}',
   null, 'a0000000-0000-0000-0000-000000000001'),
  ('d0000000-0000-0000-0000-000000000003', 'c0000000-0000-0000-0000-000000000001', 'Electrician',
   'Volt Electrical Services', 'Priya Shah', 'priya@volt.test', '021 555 0202', '{admin@volt.test}',
   null, 'a0000000-0000-0000-0000-000000000001'),
  ('d0000000-0000-0000-0000-000000000004', 'c0000000-0000-0000-0000-000000000001', 'Reo / Steelfix',
   'Ironclad Reo', 'Jack Wilson', 'jack@ironclad.test', '021 555 0203', '{}',
   'Book a week ahead.', 'a0000000-0000-0000-0000-000000000001'),
  ('d0000000-0000-0000-0000-000000000005', 'c0000000-0000-0000-0000-000000000001', 'GIB fixer',
   'Southern Linings', 'Hannah Lee', 'hannah@southernlinings.test', '021 555 0204', '{}',
   null, 'a0000000-0000-0000-0000-000000000001'),
  ('d0000000-0000-0000-0000-000000000006', 'c0000000-0000-0000-0000-000000000001', 'Roofer',
   'Summit Roofing', 'Mere Walker', 'mere@summitroofing.test', '021 555 0205', '{}',
   null, 'a0000000-0000-0000-0000-000000000001'),
  ('d0000000-0000-0000-0000-000000000007', 'c0000000-0000-0000-0000-000000000001', 'Painter',
   'Coastal Painters', 'Ben Taylor', 'ben@coastalpainters.test', '021 555 0206', '{}',
   null, 'a0000000-0000-0000-0000-000000000001'),
  ('d0000000-0000-0000-0000-000000000008', 'c0000000-0000-0000-0000-000000000001', 'HVAC',
   'Airflow HVAC', 'Lucy Chen', 'lucy@airflow.test', '021 555 0207', '{}',
   null, 'a0000000-0000-0000-0000-000000000001');

-- Project trade lists ---------------------------------------------------------
insert into public.project_trades (id, project_id, trade_company_id, scope_note, app_access, created_by) values
  ('e0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001',
   'd0000000-0000-0000-0000-000000000002', 'Levels 1–3', 'email_only', 'a0000000-0000-0000-0000-000000000001'),
  ('e0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000001',
   'd0000000-0000-0000-0000-000000000003', 'Levels 4–6', 'email_only', 'a0000000-0000-0000-0000-000000000001'),
  ('e0000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-000000000001',
   'd0000000-0000-0000-0000-000000000004', 'Basement and ground floor slab', 'email_only', 'a0000000-0000-0000-0000-000000000001'),
  ('e0000000-0000-0000-0000-000000000004', 'b0000000-0000-0000-0000-000000000001',
   'd0000000-0000-0000-0000-000000000005', null, 'email_only', 'a0000000-0000-0000-0000-000000000001'),
  ('e0000000-0000-0000-0000-000000000005', 'b0000000-0000-0000-0000-000000000002',
   'd0000000-0000-0000-0000-000000000001', 'All plumbing and drainage', 'app', 'a0000000-0000-0000-0000-000000000001'),
  ('e0000000-0000-0000-0000-000000000006', 'b0000000-0000-0000-0000-000000000002',
   'd0000000-0000-0000-0000-000000000006', null, 'email_only', 'a0000000-0000-0000-0000-000000000001');

-- Project members -------------------------------------------------------------
-- sub@kauri.test is a subcontractor guest on Hamilton, linked to Kiwi Plumbing.
insert into public.project_members (project_id, user_id, role, project_trade_id) values
  ('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', 'construction_manager', null),
  ('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000005', 'site_manager', null),
  ('b0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000003', 'subcontractor',
   'e0000000-0000-0000-0000-000000000005');

-- Invites ---------------------------------------------------------------------
insert into public.invites (email, company_id, company_role, can_author, invited_by) values
  ('newstaff@kauri.test', 'c0000000-0000-0000-0000-000000000001', 'member', false,
   'a0000000-0000-0000-0000-000000000001');

-- QA templates and sheets (stage 3) -----------------------------------------------
-- Changes below are made "as" a real user (via request.jwt.claims), so the history
-- triggers record who did what, just like in the app.

select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-000000000001","role":"authenticated"}', false);

insert into public.templates (id, company_id, name, description, status, created_by, updated_by, published_at) values
  ('f0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'Slab pre-pour',
   'Checks before pouring a suspended or ground slab.', 'approved',
   'a0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', now());

insert into public.template_sections (id, template_id, title, position) values
  ('f1000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000001', 'Set-out and formwork', 1),
  ('f1000000-0000-0000-0000-000000000002', 'f0000000-0000-0000-0000-000000000001', 'Reinforcement', 2),
  ('f1000000-0000-0000-0000-000000000003', 'f0000000-0000-0000-0000-000000000001', 'Services and penetrations', 3),
  ('f1000000-0000-0000-0000-000000000004', 'f0000000-0000-0000-0000-000000000001', 'Pre-pour sign-off', 4);

insert into public.template_items (id, section_id, title, requirement, source, is_hold_point, position) values
  ('f2000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'Slab set-out checked against grid lines', '±5mm', 'Dwg S-101', false, 1),
  ('f2000000-0000-0000-0000-000000000002', 'f1000000-0000-0000-0000-000000000001', 'Formwork levels and falls', '±3mm to FFL', 'Dwg S-201', false, 2),
  ('f2000000-0000-0000-0000-000000000003', 'f1000000-0000-0000-0000-000000000001', 'Rebates and set-downs formed', 'As detailed', 'Dwg A-301', false, 3),
  ('f2000000-0000-0000-0000-000000000004', 'f1000000-0000-0000-0000-000000000001', 'Edge forms secure and braced', null, 'Spec 3101 cl. 2.4', false, 4),
  ('f2000000-0000-0000-0000-000000000005', 'f1000000-0000-0000-0000-000000000002', 'Concrete cover to mesh', '50mm min', 'Spec 3101 cl. 4.3 / Dwg S-201', false, 1),
  ('f2000000-0000-0000-0000-000000000006', 'f1000000-0000-0000-0000-000000000002', 'Mesh laps', '225mm min', 'Spec 3101 cl. 4.5', false, 2),
  ('f2000000-0000-0000-0000-000000000007', 'f1000000-0000-0000-0000-000000000002', 'Starter bars at column positions', 'HD16 @ 200 crs', 'Dwg S-202', false, 3),
  ('f2000000-0000-0000-0000-000000000008', 'f1000000-0000-0000-0000-000000000002', 'Bar chairs and spacers in place', '1 per m² min', 'Spec 3101 cl. 4.4', false, 4),
  ('f2000000-0000-0000-0000-000000000009', 'f1000000-0000-0000-0000-000000000003', 'Plumbing sleeves and penetrations located', 'As per services set-out', 'Dwg H-101', false, 1),
  ('f2000000-0000-0000-0000-000000000010', 'f1000000-0000-0000-0000-000000000003', 'Electrical conduits secured', null, 'Dwg E-101', false, 2),
  ('f2000000-0000-0000-0000-000000000011', 'f1000000-0000-0000-0000-000000000003', 'Under-slab DPM laps taped', '200mm laps', 'Spec 3101 cl. 3.2', false, 3),
  ('f2000000-0000-0000-0000-000000000012', 'f1000000-0000-0000-0000-000000000004', 'Engineer''s reinforcement inspection', 'PS4 to follow', 'Consent condition 12', true, 1),
  ('f2000000-0000-0000-0000-000000000013', 'f1000000-0000-0000-0000-000000000004', 'Council pre-pour inspection (BCA)', 'Booked and passed', 'Inspection schedule', true, 2),
  ('f2000000-0000-0000-0000-000000000014', 'f1000000-0000-0000-0000-000000000004', 'Concrete order confirmed', '30 MPa, 100mm slump', 'Spec 3101 cl. 5.1', false, 3);

-- Ground floor slab (Ponsonby): a copy of the template, made as Mike Manager.
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-000000000002","role":"authenticated"}', false);

insert into public.qa_sheets (id, project_id, template_id, name, level_zone, project_trade_id, assigned_to, created_by) values
  ('90000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000001',
   'Ground floor slab', 'Ground floor', 'e0000000-0000-0000-0000-000000000003',
   'a0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000002');

-- Copied rows reuse the template IDs with a different first block: f1… -> 91…, f2… -> 92…
insert into public.qa_sections (id, sheet_id, title, position)
select ('91' || substr(ts.id::text, 3))::uuid, '90000000-0000-0000-0000-000000000001', ts.title, ts.position
from public.template_sections ts
where ts.template_id = 'f0000000-0000-0000-0000-000000000001';

insert into public.qa_items (id, section_id, sheet_id, project_id, title, requirement, source, is_hold_point, position)
select ('92' || substr(ti.id::text, 3))::uuid, ('91' || substr(ti.section_id::text, 3))::uuid,
       '90000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001',
       ti.title, ti.requirement, ti.source, ti.is_hold_point, ti.position
from public.template_items ti
join public.template_sections ts on ts.id = ti.section_id
where ts.template_id = 'f0000000-0000-0000-0000-000000000001';

-- Work through it.
update public.qa_items set status = 'pass' where id in (
  '92000000-0000-0000-0000-000000000001', '92000000-0000-0000-0000-000000000002',
  '92000000-0000-0000-0000-000000000004', '92000000-0000-0000-0000-000000000009');
update public.qa_items set status = 'na' where id = '92000000-0000-0000-0000-000000000003';

-- Cover to mesh: failed, then fixed and passed.
update public.qa_items set status = 'fail', assigned_trade_id = 'e0000000-0000-0000-0000-000000000003'
where id = '92000000-0000-0000-0000-000000000005';
insert into public.qa_comments (item_id, author_id, body) values
  ('92000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-000000000002', 'Cover only 35mm at grid C3. More chairs needed.');
update public.qa_items set status = 'pass' where id = '92000000-0000-0000-0000-000000000005';
insert into public.qa_comments (item_id, author_id, body) values
  ('92000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-000000000002', 'Extra chairs added, rechecked at 55mm.');

-- Mesh laps: open fail, assigned to Ironclad Reo, with a reminder in 2 days at 7:00am NZ time.
update public.qa_items
set status = 'fail', assigned_trade_id = 'e0000000-0000-0000-0000-000000000003'
where id = '92000000-0000-0000-0000-000000000006';
select public.set_item_reminder('92000000-0000-0000-0000-000000000006',
  (((now() at time zone 'Pacific/Auckland')::date + 2) + time '07:00') at time zone 'Pacific/Auckland',
  'both', 'email');
insert into public.qa_comments (item_id, author_id, body) values
  ('92000000-0000-0000-0000-000000000006', 'a0000000-0000-0000-0000-000000000002', 'Laps at 150mm on the east bay. Spec needs 225mm.');

update public.qa_items set status = 'in_progress' where id = '92000000-0000-0000-0000-000000000007';
update public.qa_items set status = 'in_progress', assigned_user_id = 'a0000000-0000-0000-0000-000000000005'
where id = '92000000-0000-0000-0000-000000000010';

-- Stage 5: Sina Site has one overdue item and one due later today.
-- Electrical conduits: a reminder that went yesterday and is still open (overdue).
insert into public.qa_reminders (id, item_id, sheet_id, project_id, due_at, send_to, channel, created_by)
values ('95000000-0000-0000-0000-000000000001', '92000000-0000-0000-0000-000000000010',
  '90000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001',
  now() - interval '1 day', 'assignee', 'email', 'a0000000-0000-0000-0000-000000000002');
update public.qa_reminders set status = 'sent', processed_at = now() - interval '1 day', note = 'Sina Site'
where id = '95000000-0000-0000-0000-000000000001';
update public.qa_events set created_at = now() - interval '1 day'
where item_id = '92000000-0000-0000-0000-000000000010' and kind in ('reminder', 'reminder_sent');

-- Starter bars: assigned to Sina, with a reminder later today.
update public.qa_items set assigned_user_id = 'a0000000-0000-0000-0000-000000000005'
where id = '92000000-0000-0000-0000-000000000007';
insert into public.qa_reminders (item_id, sheet_id, project_id, due_at, send_to, channel, created_by)
values ('92000000-0000-0000-0000-000000000007', '90000000-0000-0000-0000-000000000001',
  'b0000000-0000-0000-0000-000000000001',
  greatest(now() + interval '1 minute',
    least(now() + interval '3 hours',
      ((now() at time zone 'Pacific/Auckland')::date + time '23:59') at time zone 'Pacific/Auckland')),
  'assignee', 'email', 'a0000000-0000-0000-0000-000000000002');

-- Spread the history over the last few days so it reads like real use.
update public.qa_events set created_at = now() - interval '3 days'
where sheet_id = '90000000-0000-0000-0000-000000000001' and kind = 'created';
update public.qa_events e set created_at = now() - interval '2 days'
where e.item_id = '92000000-0000-0000-0000-000000000005' and e.new_value in ('fail', 'Reo / Steelfix – Ironclad Reo (Basement and ground floor slab)');
update public.qa_comments set created_at = now() - interval '2 days' + interval '5 minutes'
where body like 'Cover only 35mm%';
update public.qa_items set first_failed_at = now() - interval '2 days', last_failed_at = now() - interval '2 days'
where id = '92000000-0000-0000-0000-000000000005';

-- Hamilton sheets, made as the admin (who manages every Kauri project).
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-000000000001","role":"authenticated"}', false);

insert into public.qa_sheets (id, project_id, name, level_zone, project_trade_id, created_by) values
  ('90000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000002', 'In-ground drainage', 'Ground',
   'e0000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-000000000001'),
  ('90000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-000000000002', 'Roof framing', 'Roof',
   'e0000000-0000-0000-0000-000000000006', 'a0000000-0000-0000-0000-000000000001');

insert into public.qa_sections (id, sheet_id, title, position) values
  ('93000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000002', 'Drainage', 1),
  ('93000000-0000-0000-0000-000000000002', '90000000-0000-0000-0000-000000000003', 'Framing and fixings', 1);

insert into public.qa_items (id, section_id, sheet_id, project_id, title, requirement, source, is_hold_point, position, assigned_trade_id) values
  ('94000000-0000-0000-0000-000000000001', '93000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000002',
   'b0000000-0000-0000-0000-000000000002', 'Pipe grades', '1:60 min', 'Dwg H-201', false, 1, null),
  ('94000000-0000-0000-0000-000000000002', '93000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000002',
   'b0000000-0000-0000-0000-000000000002', 'Bedding and haunching', 'AS/NZS 3500.2', 'Spec 4410 cl. 3.1', false, 2, null),
  ('94000000-0000-0000-0000-000000000003', '93000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000002',
   'b0000000-0000-0000-0000-000000000002', 'Drainage pressure test', 'Witnessed by council', 'Inspection schedule', true, 3, null),
  ('94000000-0000-0000-0000-000000000004', '93000000-0000-0000-0000-000000000002', '90000000-0000-0000-0000-000000000003',
   'b0000000-0000-0000-0000-000000000002', 'Purlin fixings', 'As per manufacturer', 'Dwg S-401', false, 1, null),
  ('94000000-0000-0000-0000-000000000005', '93000000-0000-0000-0000-000000000002', '90000000-0000-0000-0000-000000000003',
   'b0000000-0000-0000-0000-000000000002', 'Flashings to plumbing vent penetrations', 'Proprietary boot', 'Dwg A-501', false, 2,
   'e0000000-0000-0000-0000-000000000005');

update public.qa_items set status = 'pass' where id = '94000000-0000-0000-0000-000000000001';
update public.qa_items set status = 'pass' where id = '94000000-0000-0000-0000-000000000004';

select set_config('request.jwt.claims', '{}', false);

-- Notifications (stage 5) ------------------------------------------------------
-- The changes above made notifications as they went (e.g. Sina was assigned two
-- items). Keep them in the app, older one read, but don't email anyone about
-- seed data.
update public.notifications set created_at = now() - interval '1 day', read_at = now() - interval '1 day'
where item_id = '92000000-0000-0000-0000-000000000010';
delete from public.email_deliveries;
