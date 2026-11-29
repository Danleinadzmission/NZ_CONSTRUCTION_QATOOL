# CLAUDE.md

## What this project is

A mobile-first quality assurance (QA) and health and safety (H&S) app for New Zealand commercial construction. Construction managers run QA sheets on site (Pass / Fail / N/A, photos, comments, assigning, reminders), track defects by trade, and export council-ready evidence for the Code Compliance Certificate (CCC).

The full product spec is in `docs/spec.md`. Read the relevant section before building any feature.
Wireframes: https://www.figma.com/design/HjXy4o5H41HoAAN5cOi5Pc (page "Desktop – full app flow"). Screenshots go in `docs/wireframes/`.

## Tech stack

- **App type:** responsive web app, installable on the home screen (PWA) for phone, tablet and laptop. Online only.
- **Language:** TypeScript (strict mode). The owner knows JavaScript but is new to TypeScript: keep types simple and readable, and avoid clever type tricks.
- **Framework:** Next.js (App Router) with React.
- **Styling:** Tailwind CSS. Mobile-first layouts.
- **Database, auth and storage:** Supabase, Sydney region (ap-southeast-2).
  - Postgres database. Every schema change is a migration file in `supabase/migrations/`, made with the Supabase CLI. Never change the database by hand.
  - Permissions enforced with row-level security (RLS) policies, not just in the UI.
  - Auth: email and password, plus Microsoft and Google sign-in.
  - Photos and documents in Supabase Storage.
- **Hosting:** Vercel, deployed automatically from GitHub.
- **Email:** Resend (reminders, exports, invites).
- **Text messages:** Twilio (reminders).
- **PDF exports:** generated on the server (e.g. React-PDF).
- **AI:** Claude API (drafting QA sheets from specs and drawings).
- **Testing:** Vitest for unit tests (business rules, permissions, progress roll-up, locking). Playwright for end-to-end tests of key flows, added from stage 3.

### Secrets

- API keys live in `.env.local`, which is never committed. Keep `.env.example` up to date with the variable names and no values.

### Setup the owner installs once

- Node.js (LTS) with npm
- Git
- Docker Desktop (runs the local Supabase database; the Supabase CLI itself installs with `npm install`)
- A free Supabase account and a free Vercel account (Resend, Twilio and Claude API accounts are needed later, at the stages that use them)

### Common commands

| Task | Command |
| --- | --- |
| Start the local database (Docker must be running) | `npm run db:start` |
| Stop the local database | `npm run db:stop` |
| Reset the database (re-runs all migrations, `supabase/seed.sql`, then adds sample photos) | `npm run db:reset` |
| New migration | `npm run db:new -- <name>` (creates `supabase/migrations/<timestamp>_<name>.sql`) |
| Dev server (http://localhost:3000) | `npm run dev` |
| Dev server for phones on the Wi-Fi (HTTPS, needed for GPS) | `npm run dev:lan`, then open `https://<PC's Wi-Fi IP>:3000` on the phone |
| Send due reminders, daily summaries and queued emails now (needs the dev server) | `npm run reminders:run` |
| Tests (needs the local database running) | `npm test` (or `npm run test:watch`) |
| End-to-end tests (Playwright; uses the dev server if running, otherwise starts it) | `npm run test:e2e` (add `-- --project=phone` or `--project=laptop` to run one) |
| Lint | `npm run lint` |
| Type-check | `npx tsc --noEmit` |
| Production build | `npm run build` |

Local services: Supabase API http://127.0.0.1:54421, Studio http://127.0.0.1:54423, Mailpit (test emails) http://127.0.0.1:54424. Supabase ports are 544xx, not the default 543xx, because Windows reserves 54225–54324 on this machine.

Seed logins (password `password123`): `admin@kauri.test` (company admin, authoring rights), `manager@kauri.test` (construction manager on Ponsonby), `site@kauri.test` (site manager on Ponsonby), `sub@kauri.test` (subcontractor guest on Hamilton, linked to Kiwi Plumbing), `other@other.test` (admin of a second company). Kauri has 8 trade directory companies, trade lists on both projects, a pending invite for `newstaff@kauri.test`, a published "Slab pre-pour" template, a "Ground floor slab" sheet on Ponsonby with mixed statuses, and two Hamilton sheets for checking what the subcontractor sees. Sina Site has an overdue item (Electrical conduits, reminder sent yesterday) and one due later today (Starter bars); Mesh laps has a reminder in 2 days. Hamilton has a "Level 3 walk" with 15 defects across 5 trades (Kiwi Plumbing is Sam's, with app access; 3 overdue; #2 fixed by Sam with a photo; #9 reopened) and one earlier send to Coastal Painters.

Who can do what (enforced by RLS, see `supabase/migrations/`):
- Company admins: everything in their company, including people, roles, authoring rights and the trade directory.
- Construction managers: their project's team (add company members directly, invite guests) and its trade list.
- Site and H&S managers: see the whole project team and trade list.
- Guests (subcontractors, viewers): only their own project, their own trade entry, and the site staff on it.
- QA templates: only people with authoring rights create, edit and publish them.
- QA sheets: admins and construction managers create sheets (name, level/zone and trade required) and add, edit, move or remove items. Only a sheet's creator or a company admin can delete or archive it (`delete_qa_sheet`, `archive_qa_sheet`, `restore_qa_sheet`). Deleting is only allowed with no progress (`sheet_has_progress`: every item still Not started and never changed, and no photos, comments or linked defects); it's the one hard delete in the app and is logged in `qa_sheet_deletions`. Archived sheets are read-only (triggers refuse changes), skipped by reminders, and left out of All items, My tasks and overview totals. Site and H&S managers set any status, assign and set reminders. Subcontractors see their trade's sheets and items assigned to them or their trade, comment, and switch between Not started and In progress only. Viewers read only.
- Item rules that RLS can't express (which fields each role may change) are in the `guard_qa_item_update` trigger. The history (`qa_events`) is written only by triggers. People can only update the item columns the app edits (column grants); `reminder_due_at` is kept in step by the reminder trigger.
- Reminders: set and cancelled only through `set_item_reminder` and `cancel_item_reminder` (managers and site staff). Visible with their item.
- Notifications: people see only their own, about items they can still see, and can only mark them read. Preferences are their own.
- Defects: staff and viewers see every defect on their project; a subcontractor sees only their own trade's. Site staff log, edit, close, reopen (with a note) and remove (with a reason) defects. The trade's subcontractor can mark one fixed only with their own fix photo. Status changes only go through `set_defect_status` (column grants). Sends only go through `send_defect_lists` (staff). Nobody can read a send's token hash.
- Photos: anyone who can comment on an item (staff and subcontractors, not viewers) can add photos. The uploader or site staff can change a photo's trade. Only admins and construction managers can remove a photo, with a reason; it's hidden, never deleted. Stamp and evidence fields can't be changed (`guard_qa_photo_update`).

### Photos

- Stamping happens in the browser (`src/lib/photos/process.ts`): resize to 2000px, thumbnail, EXIF time, GPS, and a canvas-drawn stamp strip. The server (`src/app/api/photos/route.ts`) rebuilds the same stamp text (`src/lib/photos/stamp.ts`) with the name and project from the login and item, and saves it on the `qa_photos` record.
- The browser only talks to Next: uploads go to `POST /api/photos`, and images load from `GET /api/photos/[id]/[stamped|original|thumb]`. Both run as the logged-in user, so RLS and storage policies apply.
- Storage: private bucket `qa-photos`, files at `{company}/{project}/{item}/{photo}/{variant}.jpg`.
- Upload queue (`src/components/photos/PhotoQueue.tsx`): retries 3 times (2s, 5s, 15s), then "Tap to retry"; waiting photos are kept in IndexedDB so a refresh doesn't lose them.

### Reminders and notifications

- **Who gets told is decided in the database** (`supabase/migrations/*_reminders_and_notifications.sql`). Triggers on items and comments call `notify_user`, which skips the person who made the change, checks `user_can_see_item` (the same rule as `can_see_item`, for any person) and their preferences, then adds an in-app `notifications` row and/or an `email_deliveries` row (the outbox).
  - Assigned to a person or trade → in app and email. Item for your trade (assigned trade or item trade) marked Fail → its app users. Comment on your item → in app only.
- **Reminders** (`qa_reminders`, one waiting per item): `process_due_reminders` sends to me, the assignee or both. Email-only trades get it at their directory contact and extra recipients. Passed, N/A or removed items are skipped and logged. Sent and skipped reminders are logged in the history.
- **The job** (`src/lib/jobs/run.ts`, route `/api/cron/run` with `CRON_SECRET`): due reminders, the 7am NZ daily summary (sent between 7 and 10am, once per day, skipped if empty), overdue defect reminders, then the outbox. pg_cron calls it every 5 minutes in production (README). After assigning or failing an item, the app also sends queued emails straight away (`sendEmailsSoon` with Next's `after`).
- **No duplicates:** rows are taken with `for update skip locked`, dedupe keys are unique, and Resend gets the delivery id as its idempotency key.
- **Email:** `src/lib/email/index.ts` is the one sender; providers in `src/lib/email/providers/`; wording in `templates.ts` (invites) and `notifications.ts` (reminders, assigned, trade fail, daily summary).
- **NZ time:** `src/lib/time/nz.ts` (daylight saving, quick picks, overdue and due today). Overdue = reminder time passed and still Fail or In progress.

### Defects

- **Database:** `supabase/migrations/*_defects.sql`. Defects are numbered per project (#1, #2…) by a trigger. History (`defect_events`) is written by triggers and `set_defect_status`. Photos copied from a QA item are links (`defect_photo_links`), not copies.
- **Logging** (`defects/LogDefectFlow.tsx`): camera first, trade buttons, then the form. The browser makes the defect id, so saving again can't duplicate it. Photos are stamped before saving, can be marked up (`src/lib/photos/markup.ts`, `PhotoMarkup.tsx`), then upload through the shared `PhotoQueue` (kind `defect`) to `POST /api/defect-photos`. Files: private bucket `defect-photos`, `{company}/{project}/{defect}/{photo}/{stamped|original|thumb|marked}.jpg`.
- **Sending lists:** `send_defect_lists` makes one `defect_list_sends` row per trade (with a 30-day secure link; only its sha256 hash is stored) and one `email_deliveries` row per recipient. An address belonging to the trade's app user gets the app link; everyone else gets `/shared/defects/<token>`. Emails are worded in `src/lib/email/defects.ts`; thumbnails are inline attachments added by `loadAttachments` in `src/lib/jobs/run.ts` (stage 7's PDF goes there too).
- **Secure link:** `/shared/defects/[token]` and `/api/shared/defects/[token]/photos/...` work logged out (`PUBLIC_PATHS`). They only use `shared_defect_list` and `shared_defect_photo`, which check the token and expiry and return only that send's defects. The photo route then fetches the file with the admin client.
- **Overdue:** due date (NZ) before today and not closed (`isDefectOverdue` in `src/lib/defects/rules.ts`, `defect_is_overdue` in SQL). `queue_defect_reminders` runs in the job: 7–10am NZ, once the morning after the due date, then weekly, open defects only.

### Code layout

- `src/app/(auth)/`: log in, sign up, forgot and reset password, and their server actions
- `src/app/(app)/`: logged-in pages inside the app shell (sidebar on laptop, bottom navigation on phone)
  - `people/` (company admins), `trades/` (trade directory), `company/` (phone hub), `onboarding/team/`
  - `projects/[projectId]/` has tabs: overview, `team/` and `trades/`
- `src/app/invite/[token]/`: accept an invite (works logged out)
- `src/lib/supabase/`: Supabase clients. `admin.ts` uses the secret key and skips RLS: only use it after an RLS-checked step. `src/proxy.ts` refreshes the session and redirects logged-out visitors
- `src/lib/data.ts`: server-side data helpers (current user, my projects, memberships, project access)
- `src/lib/invites.ts`: create, resend and cancel invites. `src/lib/email/` sends email (Resend if `RESEND_API_KEY` is set, otherwise Mailpit)
- `src/components/actions.tsx`: small buttons, drop-downs and toggles that run a server action and show the result
- `src/app/(app)/templates/`: template library and builder. `src/app/(app)/tasks/`: My tasks (Overdue and Due today first)
- `src/app/(app)/notifications/`: Notifications page; `[id]/route.ts` marks one read and opens its item. `src/components/NotificationBell.tsx`: the bell. `src/app/(app)/account/`: My profile and notification settings
- `src/app/(app)/projects/[projectId]/sheets/`: QA sheets list, new sheet, and the sheet page (`[sheetId]/SheetView.tsx` and friends). `items/`: Open items (what needs action, grouped by sheet; rules in `src/lib/qa/open-items.ts`). Both it and the QA sheets list use `src/components/FilterBar.tsx`
- `src/lib/qa/`: progress roll-up, status rules, filters and data loaders for QA
- `src/app/(app)/projects/[projectId]/defects/`: the Defects page (tiles, By trade, All defects), logging, defect detail and actions. `src/lib/defects/`: rules and data loaders. `src/app/shared/defects/[token]/`: the secure read-only list
- `e2e/`: Playwright end-to-end tests (`e2e/fixtures/` has test images)
- `scripts/seed-photos.mjs`: sample photos for local dev (run by `npm run db:reset`)
- `supabase/migrations/`: schema and RLS policies. `supabase/seed.sql`: local dev data
- `tests/`: Vitest tests, including RLS tests that run against the local database
- Next.js 16 has breaking changes from older versions (e.g. `middleware` is now `proxy`). Check `node_modules/next/dist/docs/` before using a Next.js API

## How we build

- Build in stages, one stage per session. Follow the build order in `docs/spec.md` ("MVP scope and roadmap").
- Plan first: before writing code for a stage, propose a short plan (data model changes, screens, files) and wait for approval.
- Keep changes small and focused on the current stage. Don't build future-phase features early.
- Write tests for business rules (permissions, status changes, progress roll-up, locking).
- Commit at the end of each working step with a clear message.

## Product rules (don't break these)

- Mobile-first. Every feature must work on phone, tablet and laptop. Nothing is laptop-only.
- Online only: no offline mode (work phones have data). If a photo upload fails on patchy signal, retry it automatically and show the user it's still uploading.
- QA sheets use drop-down (accordion) sections. Items open in place; there are no separate item pages.
- The manager sets statuses. Don't add automatic pass/fail judgements.
- Every change is traceable: who, what, when. Failed items keep their history after they pass.
- Signed-off sheets lock. Reopening needs a reason, and changes are logged.
- Photos are stamped with date, time, GPS, project and the person who took it.
- Permissions are enforced on the server, not just hidden in the UI. Subcontractors only see their own scope.
- Nothing AI-generated goes live without moderator approval, and every AI-drafted item cites its source.

## Language and style

- Use NZ English spelling (organise, colour, licence) and NZ construction terms (CCC, BCA, PS3, PS4, LBP, GIB, Masterspec).
- Use sentence case for UI text. Keep labels short and plain.
- Dates in NZ format (e.g. 4 Dec 2026); times in 12-hour format (8:00am).
