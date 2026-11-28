# NZ Construction QA Tool

Mobile-first quality assurance and H&S app for NZ commercial construction. Build QA sheets (or generate them from specs with AI), tick, photo and assign items on site, track defects by trade, and export council-ready CCC evidence packs.

> Status: planning. No code yet.

## What it does

- **QA sheets on site:** drop-down sections with Pass / Fail / N/A, photos, comments, assigning and reminders
- **Trade tagging:** tag every photo and item to a trade from the project's trade list
- **Defect walks:** log defects by trade, then send each trade only their own list
- **AI QA builder:** draft QA sheets from project specs and drawings, with source references and moderator approval
- **Evidence for council:** print-ready PDF exports and a CCC evidence pack, with stamped photos and locked sign-offs
- **Health and safety:** weekly site audits, risk register, toolbox talks, permits and incidents
- **Works everywhere:** phone, tablet and laptop

## Docs

- Product spec: [`docs/spec.md`](docs/spec.md)
- Instructions for Claude Code: [`CLAUDE.md`](CLAUDE.md)
- Wireframes: [Figma](https://www.figma.com/design/HjXy4o5H41HoAAN5cOi5Pc)

## Tech stack

- Next.js + React, TypeScript, Tailwind CSS (installable web app)
- Supabase (Postgres, auth, storage), Sydney region
- Vercel hosting
- Resend (email) and Twilio (text messages)
- Claude API (AI QA builder)
- Vitest and Playwright (testing)

Full details in [`CLAUDE.md`](CLAUDE.md).

## Getting started

Setup instructions will be added once the first stage is built.
