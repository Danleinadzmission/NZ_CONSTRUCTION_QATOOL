# Changelog

## Stage 2 – People and trades (29 Nov 2026)

**Added**
- Invites by email. Company admins invite people to the company with a role and authoring rights. Admins and construction managers invite guests (subcontractors, engineers, council) to a single project. Invites last 7 days and can be resent or cancelled.
- Accept invite page: shows who invited them, the company or project, role and trade. New people set their name, mobile and password; people with an account log in to accept.
- Adding existing company members straight to a project from a searchable picker on the Team tab. It takes effect immediately and emails them.
- "Invite your team" onboarding step after sign-up (can be skipped).
- People and roles page (admins): change roles, toggle authoring rights, remove people, resend or cancel invites, and see project guests.
- Company trade directory: trade, company, contact, email, mobile, extra recipients and notes. Searchable, with archive and restore. Admins only can edit it.
- Project tabs: Overview, Team and Trades. The Trades tab is a table on laptop and cards on phone. Managers add trades from the directory with a scope note (two companies can share a trade), edit app access, remove trades, and "Invite to app" a trade's contact as a subcontractor guest linked to that trade. Admins can also add a new company, which is saved to the directory too.
- Email sender: Mailpit locally, Resend in production (`RESEND_API_KEY`).
- Database rules: a company always keeps at least one admin; removing someone from a company removes them from its projects; invites can only be resent or cancelled by hand.
- Guest isolation: guests see only their own project, their own trade entry, and the site staff on it.
- Seed data: 8 trade directory companies, trade lists on both Kauri projects (two electricians on Ponsonby with different scopes), the subcontractor guest linked to Kiwi Plumbing, and a pending invite.
- 39 more tests (56 in total) covering guest isolation, role changes, adding members, invite acceptance and expiry, the trade directory and trade lists, and email wording.

**Notes**
- New env vars: `SUPABASE_SECRET_KEY` (server only), `NEXT_PUBLIC_SITE_URL`, `MAILPIT_URL`, `RESEND_API_KEY` and `EMAIL_FROM`. See `.env.example`.
- Before going live, set up a Resend account and sending domain.

## Stage 1 – Foundations (29 Nov 2026)

**Added**
- Next.js 16 app (TypeScript strict, Tailwind, ESLint), with Vitest for tests and the Supabase CLI running a local Docker database.
- Database tables: companies, profiles, company members (admin, moderator, member, plus authoring rights), projects, project members (construction manager, site manager, H&S manager, subcontractor, viewer).
- Row-level security on every table. People only see their own company and the projects they're on; company admins see every project in their company. Only admins can create projects and manage members. Subcontractors and viewers are guests on a single project.
- Sign-up creates the person, a new company, and makes them company admin.
- Log in, sign up, forgot password and reset password. Microsoft and Google sign-in are placeholders ("Coming soon").
- App shell: sidebar on laptop, bottom navigation on phone, and a project switcher showing only the person's projects.
- Screens: all projects, new project (admins only), project overview (placeholder sections), account and log out.
- Seed data: Kauri Construction (admin, manager, subcontractor guest, 2 projects) and a second company for cross-company tests. Password: `password123`.
- 17 tests: RLS rules (project visibility, cross-company access, who can create projects and manage members) and date formatting.
- Docs: common commands and code layout in CLAUDE.md, and setup steps in README.md.

**Notes**
- Local Supabase uses ports 544xx because Windows reserves 54225–54324 on this machine.
- Email confirmation is off locally. Turn it on in the production Supabase project.
- Next.js "cache components" mode is off to keep session handling simple.
