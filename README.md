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

> **To do:** real-phone testing is on hold until the app is deployed to Vercel (real HTTPS, no certificate warning). Then check on a phone: Take photo opens the camera, the location prompt appears, and the stamp shows GPS, NZ time, project and name. Also check Choose photos, trade tagging, and an upload on weak signal. The local setup below works too (this PC is already set up) if it's needed sooner.

GPS needs HTTPS, and the phone has to reach the dev server over your home network. One-time setup on Windows:

1. Create `C:\Users\<you>\.wslconfig` containing:
   ```
   [wsl2]
   networkingMode=mirrored
   ```
2. Open port 3000 (PowerShell, **Run as administrator**). In mirrored mode WSL has its own Hyper-V firewall, so it needs two rules:
   ```
   New-NetFirewallRule -DisplayName "NZ QA tool dev server" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -RemoteAddress LocalSubnet -Profile Any
   New-NetFirewallHyperVRule -Name "nz-qa-tool-3000" -DisplayName "NZ QA tool dev server (WSL)" -Direction Inbound -VMCreatorId '{40E0AC32-46A5-438A-A0B2-2B479E8F2E90}' -Protocol TCP -LocalPorts 3000
   ```
3. Run `wsl --shutdown` in that PowerShell window, restart Docker Desktop if it asks, then reopen Ubuntu. `wslinfo --networking-mode` should print `mirrored`.

Each time:

1. Run `npm run dev:lan` (instead of `npm run dev`).
2. Find the PC's address: `hostname -I` in Ubuntu (the `192.168.…` one). It works whether the PC is on Wi-Fi or a cable, as long as the phone is on the same router's Wi-Fi.
3. On the phone, open `https://<that address>:3000`. The certificate is self-signed, so accept the warning once (Chrome: **Advanced → Proceed**; Safari: **Show details → visit this website**).
4. When the app asks for location, tap **Allow**.
