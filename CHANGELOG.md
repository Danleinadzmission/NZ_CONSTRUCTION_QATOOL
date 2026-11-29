# Changelog

## Stage 4 – Photos (29 Nov 2026)

**Added**
- "+ Photo" on an open item. On phone you choose Take photo (camera) or Choose photos (gallery, several at once); on laptop it opens a file picker. Photos can also be attached to a comment.
- Trade tagging straight after taking a photo: trade buttons, most used first, plus Skip. It can also set the item's trade if it has none. The trade shows as a label on the thumbnail and can be changed later.
- Items have their own Trade, separate from Assigned to. Subcontractors also see items tagged to their trade, and the All items trade filter matches it.
- Photo stamps. Every photo gets a strip burned along the bottom with NZ date and time, GPS (or "Location unavailable"), project and the person who took it. The same details are saved on the photo record. Both stamped and unstamped (resized) copies are kept; the app shows the stamped one.
- Uploads for site signal: photos are resized to 2000px and compressed before upload, with progress on each thumbnail. Failed uploads retry automatically 3 times, then show "Tap to retry". Waiting photos are kept in the browser, so a refresh doesn't lose them.
- Photo counts on item rows and section headers, a full-screen viewer (swipe, arrow keys and buttons), and photo entries (added, tagged, removed) in the item history.
- Photos tab on each project: newest first, with filters for trade, sheet, person and date. Tapping a photo opens its item.
- Storage in a private Supabase bucket, with policies matching the item's permissions. Photos load through the app, so only people who can see the item can load its photos.
- Managers can remove a photo with a reason. It's hidden, never deleted, and the removal is logged.
- `npm run dev:lan` for testing on a phone over the local network (HTTPS, needed for GPS).
- Seed: 4 sample photos on Ground floor slab.
- Tests: 112 Vitest tests (20 new) covering stamp text, trade order, retry rules, adding and tagging photos, storage access from another project or company, removal logging and evidence protection. Two Playwright photo tests: stamp and trade, and retry after a dropped upload.

**Notes**
- Phone testing needs WSL mirrored networking and a Windows Firewall rule for port 3000 (see README).

## Stage 3 – QA sheets (29 Nov 2026)

**Added**
- Company template library. Templates have sections and check items (title, requirement, source, hold point). The builder supports drag and drop on laptop and up/down buttons on phone. Only people with authoring rights can build or publish, and authors publish directly this stage. The status field (draft, submitted, approved, rejected) is ready for the moderator workflow later.
- QA sheets on projects, created from a published template or blank, with name, level/zone, trade and assigned person. Sheets copy the template, so later template edits don't change them.
- Sheet page with drop-down sections:
  - Each section header shows a done count ("2 of 4") and a fail badge.
  - Items have big Pass / Fail / N/A buttons, and tapping the selected status again clears it.
  - Items open in place, with comments, In progress, assigned to (a person or a trade), reminder date and channel (saved only), and the full history.
  - Picking Fail opens the item and asks for a comment and an assignee.
  - Links with `?item=` open that item.
  - Managers can edit a live sheet (details, sections and items: add, edit, move, remove).
- History: every status, assignee, reminder, edit and removal is logged with who and when. Fails stay on record after they pass ("Failed 4 Dec, resolved 5 Dec"). Removed items are hidden, never deleted.
- Progress: Pass and N/A count as done. It rolls up from item to section, sheet and project. The project overview shows real QA progress, open items and fails.
- QA sheets list with progress and filters (status, trade, level), the All items team QA list (filters for status, trade, level and one or more people), and My tasks across all projects.
- Permissions in the database: managers, site managers and H&S managers update items. Subcontractors only see their trade's sheets and items assigned to them or their trade, can comment, and can only move items between Not started and In progress. Viewers read only.
- Seed data: site manager `site@kauri.test`, a "Slab pre-pour" template, a "Ground floor slab" sheet with mixed statuses and a resolved fail, and two Hamilton sheets for checking what the subcontractor sees.
- Tests: 92 Vitest tests (36 new) covering progress roll-up, status rules, filters, subcontractor, viewer and site staff limits, history logging, and template copy independence. Also Playwright with one end-to-end test (fail, comment, assign, My tasks) on laptop and phone.

**Notes**
- Playwright's browser needs Linux libraries installed once: `sudo npx playwright install-deps chromium`.
- Sending reminders comes in stage 5, and photos in stage 4.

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
