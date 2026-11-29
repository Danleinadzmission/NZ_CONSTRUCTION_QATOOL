# NZ Construction QA Tool

Mobile-first quality assurance and H&S app for NZ commercial construction. Build QA sheets (or generate them from specs with AI), tick, photo and assign items on site, track defects by trade, and export council-ready CCC evidence packs.

> Status: stages 1–4 built: accounts, company workspaces, projects and roles, invites, people and roles, the trade directory, project trade lists, the template library, QA sheets and stamped photos.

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

Needs Node.js (LTS), Git and Docker Desktop (for the local Supabase database).

```bash
npm install
cp .env.example .env.local   # then fill in the values from `npx supabase status`
npm run db:start             # starts the local Supabase stack, applies migrations and seed data
npm run dev                  # http://localhost:3000
npm test                     # unit and RLS tests (needs the database running)
npm run test:e2e             # Playwright end-to-end tests (first time: sudo npx playwright install-deps chromium)
```

Log in with a seed user (password `password123`), such as `admin@kauri.test`, or sign up to create a new company. All emails (invites, password resets, "added to project") show up in Mailpit at http://127.0.0.1:54424.

More commands are listed in [`CLAUDE.md`](CLAUDE.md#common-commands).

### Testing on your phone

GPS needs HTTPS, and the phone has to reach the dev server over Wi-Fi. One-time setup on Windows:

1. Create `C:\Users\<you>\.wslconfig` containing:
   ```
   [wsl2]
   networkingMode=mirrored
   ```
   then run `wsl --shutdown` in PowerShell and reopen your terminal.
2. Allow port 3000 through Windows Firewall (PowerShell as administrator):
   ```
   New-NetFirewallRule -DisplayName "Site QA dev" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow
   ```
3. Run `npm run dev:lan`, find your PC's Wi-Fi address with `ipconfig` (IPv4 Address), and open `https://<that address>:3000` on your phone. Accept the certificate warning once.
