# Changelog

## Open items (30 Nov 2026)

**Changed**
- "All items" is now **Open items**. By default it shows only what needs action: Fail, In progress, overdue, and hold points that aren't Pass or N/A yet. (Hold point sign-off isn't built yet; when it is, "signed off" replaces Pass or N/A here.) Pass and N/A show when the status filter asks for them.
- Items are grouped under their QA sheet in drop-down headers (sheet name, level, how many are open and a fail badge), like the sheet page. Sheets with nothing open don't appear. Tapping an item opens its sheet with the item open, as before.
- The same instant filter bar as the QA sheets list: Status (default "Needs action", also Any status, Not started, In progress, Fail, Overdue, Pass and N/A), Trade, Level, Person (assigned to), a "My items" switch (assigned to you, or to your trade) and a search (item, requirement, source, sheet, level, trade, company or person). Filters are kept in the address; the checkbox pills and Apply filters button are gone.
- "Nothing needs action on this project." when there's nothing open.
- The page address is unchanged (`/projects/<id>/items`), so bookmarks still work. The overview's Open items card now counts the same things as the page; its Overdue card links to `?status=overdue`.
- The progress bar is no longer on this page: in the default view nothing listed is done, so it always read 0%.
- Tests: 8 new Vitest tests and 3 new Playwright tests on laptop and phone.

## A sheet with any work on it can't be deleted (29 Nov 2026)

**Changed**
- Deleting a QA sheet now also needs every item to still be Not started and never changed. A sheet with an item In progress (or one that was In progress and set back) can only be archived, like one with a Pass, Fail or N/A, photos, comments or defects.

## QA sheets list tweaks (29 Nov 2026)

**Added**
- Sheet cards show who created them: "Created by Mike M. · Not assigned · 0 in progress".
- New filters on the QA sheets list:
  - **Any person:** project members; matches who the sheet is assigned to.
  - **My sheets:** sheets assigned to you or created by you. Your last choice is remembered on your profile, so it follows you between phone and laptop.
  - **Search:** sheet name, level or zone, trade, subcontractor company (e.g. "Kiwi Plumbing") and people's names.
- Filters apply as soon as anything changes (there's no Filter button), and they live in the address, so a filtered view can be bookmarked or shared.
- Status filter: **Active** by default (not started, in progress or has a Fail), plus Any status, Complete and Archived.
- A "⋯" menu on each card and inside each sheet, for the sheet's creator and company admins only:
  - **Delete sheet** is offered only when nothing has happened on the sheet: no Pass, Fail or N/A, no photos or comments, and no defects made from it. It asks first ("Delete 'Ground floor slab'? This sheet has 14 items. This can't be undone.") and is logged (`qa_sheet_deletions`).
  - **Archive sheet** keeps everything and its history. An archived sheet is read-only, with a banner. It's left out of the list, All items, My tasks and the overview totals, and its reminders are skipped. **Restore sheet** brings it back. Archiving and restoring are logged in the sheet's history.
- Creating a sheet now needs a level or zone and a trade, as well as a name. Missing fields show an error under the field, and what you typed is kept.
- Tests: 232 Vitest tests (22 new) and 3 new Playwright tests on laptop and phone.

**Fixed**
- On phones, long trade names could make the QA sheets page wider than the screen.
- A trade directory test that could fail when the defect tests ran at the same time.

## Stage 6 – Defects (29 Nov 2026)

**Added**
- Defects tab on each project, with tiles for Open, Fixed (awaiting check), Closed and Overdue, a By trade view (open, fixed and closed counts, a progress bar and the last send for each trade) and an All defects view with filters for trade, level, zone, status, priority and walk. Defects open in place, like QA items.
- "+ Log defect", phone first: the camera opens straight away, then trade buttons (most used first), then a short form: description, level, zone or room, priority, optional due date (with In 1 week and In 2 weeks), optional QA sheet, and the walk. "Save & log another" keeps the level, zone and walk and opens the camera again. The defect saves straight away and its photos upload in the background with the stage 4 retries.
- Photo markup before saving: red arrows, circles and freehand lines, with Undo and Clear. The marked-up copy is kept beside the stamped original, and the markup itself is saved too.
- Defect walks: start one ("Level 3 walk, 2 Dec"); defects logged while it's on belong to it. End it when you're done.
- "Create defect from this item" on failed QA items. It fills in the description, trade and level, links the item, and shows the item's photos on the defect (same files and stamps, not copies). The item's history says a defect was made from it.
- Statuses: Open → Fixed (awaiting check) → Closed, or back to Open with a note. The trade's own subcontractor can mark a defect fixed, with a photo of the fix. Site staff (admins, construction, site and H&S managers) log defects, mark them fixed without a photo (for email-only trades), close and reopen them. Every change is in the defect's history.
- Sending each trade their list: "Send to this trade", "Re-send open only" and "Send each trade their list" (with a confirmation listing each trade and how many). Each email has only that trade's defects, with a thumbnail, description, location, priority and due date. It goes to the trade's contact and extra recipients, including email-only trades. Every send is logged (who, which trade, when, how many) and appears in each defect's history.
- Secure links: people without a login get a link to a read-only page of their list. No login is needed; it's unique to each send, shows only that list, and expires after 30 days. Trade app users get a normal link to their defects instead.
- Overdue defects (due date passed, not closed): trades get one email listing their open overdue defects the morning after the due date (7–10am NZ), then weekly while they're still overdue. Overdue defects show on the project overview, the Overdue tile and in My tasks (a subcontractor's open defects; for staff, overdue ones they logged).
- Subcontractors have Defects in their phone navigation and see only their own trade's defects.
- Emails can now carry attachments. The defect list's thumbnails are inline images, and stage 7's PDF goes in the same place (`loadAttachments` in `src/lib/jobs/run.ts`).
- Database: `defect_walks`, `defects`, `defect_photos`, `defect_photo_links`, `defect_comments`, `defect_events` and `defect_list_sends`, with RLS, and a private `defect-photos` storage bucket. Status changes only go through `set_defect_status`; sends through `send_defect_lists`.
- Seed: Hamilton has 4 more trades and a "Level 3 walk" with 15 defects across 5 trades in mixed statuses (3 overdue, one fixed by Sam Subbie with a photo, one reopened), sample photos (one marked up) and an earlier send.
- Tests: 210 Vitest tests (44 new) covering the status rules, who sees what, per-trade email contents, secure link scope and expiry, re-send open only, and overdue reminders. Two new Playwright tests on laptop and phone: log a defect with a photo, markup and trade → send the trade list → Mailpit email and secure link → fixed by the subcontractor with a photo → closed by the manager; and what a subcontractor can and can't do.

**Changed**
- The photo upload queue and upload route are shared between QA items and defects.
- QA photos linked to a defect can be seen by people who can see that defect.

## Stage 5 – Reminders and notifications (29 Nov 2026)

**Added**
- Item reminders that send. On an open item: Tomorrow 7am, In 2 days, Next Monday 7am or a custom NZ date and time; send to me, the assignee or both; by email (text message shown as coming soon). Shown on the item ("Tue 1 Dec, 7:00am · to you and the assignee · by email") with Change and Cancel.
- The scheduled job, `POST /api/cron/run` (protected by `CRON_SECRET`). In production Supabase pg_cron calls it every 5 minutes (setup in the README); locally run `npm run reminders:run`. A reminder is never sent twice, even if runs overlap. If the item has passed or is N/A by then, it isn't sent and the history says so. Email-only trades get reminders at their contact and extra recipients.
- History lines: "Reminder sent to Sina Site by email, 5 Dec 8:00am", "Reminder not sent: item already passed", and reminder set, changed and cancelled.
- Automatic notifications: assigned to you or your trade (in app and email), an item for your trade marked Fail (its people with app access), and comments on your item (in app). Nobody is told about their own actions or items they can't see.
- Emails with the company name, a clear subject, the item's details and an Open item button that opens the sheet with the item open. Email sending is one module with swappable providers (Mailpit locally, Resend in production with an idempotency key).
- Bell with unread count (sidebar on laptop, top bar on phone) and a Notifications page: newest first, unread highlighted, Mark all read, each one opens its item.
- Overdue (reminder passed, still Fail or In progress) and Due today: groups at the top of My tasks, an Overdue card on the project overview, and an "Overdue only" filter on All items.
- My profile (was Account): email and in-app switches for each notification type, and an optional 7am daily summary email of overdue and due-today items (off by default, skipped when there's nothing to report).
- Database: `qa_reminders`, `notifications`, `notification_preferences`, `email_deliveries` (outbox) and `daily_summaries`, with RLS. The item's old saved-only reminder fields are replaced (future ones moved across at 7am).
- Seed: an overdue and a due-today item for Sina Site, a sent reminder in the history, and a few notifications.
- Tests: 166 Vitest tests (54 new) covering NZ time and daylight saving, quick picks, email wording, no duplicate sends, skipped reminders, email-only trades, preferences, the daily summary, and no notifications about items someone can't see. Two Playwright tests on laptop and phone: reminder → job → Mailpit email link and notification; assigning notifies by email and in the app.

**Fixed**
- A photo test that sometimes failed because two history rows came back in either order.

**Notes**
- New env var: `CRON_SECRET` (see `.env.example`). Production setup of pg_cron is in the README, for when we deploy.
- Real-phone testing is on hold until the app is on Vercel (see the README to-do).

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
