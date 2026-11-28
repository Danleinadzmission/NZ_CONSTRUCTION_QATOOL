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
- Supabase CLI
- A free Supabase account and a free Vercel account (Resend, Twilio and Claude API accounts are needed later, at the stages that use them)

### Common commands

> Fill these in during stage 1 once the project exists (dev server, tests, lint, database migrations).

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
