# NZ Construction QA Tool – Product Spec

Source: the "NZ Construction QA Tool – Product Concept" planning doc (last updated 28 Nov 2026).
Wireframes: https://www.figma.com/design/HjXy4o5H41HoAAN5cOi5Pc (page "Desktop – full app flow").

## Summary

A mobile and web QA app for NZ commercial construction managers that tracks quality in the moment and builds the evidence council needs for Code Compliance Certificate (CCC). Companies build their own QA sheets, or upload a project's specs and drawings and let AI draft them. Every section shows progress, photos, comments and who it's assigned to.

**Pitch:** Upload your consent and specs. Get your QA plan. Reach CCC with every piece of evidence already in place.

## Why now

NZ building reform is shifting the burden of proving compliance onto builders, which makes good QA records more valuable.

| Change | Status (Nov 2026) | Why it matters for QA |
| --- | --- | --- |
| Self-certification for plumbers and drainlayers | In force since mid-2026; BCAs must not inspect self-certified work | Evidence comes from the contractor's own records, not council inspections |
| Residential builders self-certification | Being developed, not yet available | More work will be signed off by builders themselves |
| Remote inspections | Government pushing them as the default | Timestamped photos and video become the inspection |
| Building Amendment Bill | Introduced 29 June 2026; at select committee | Proportionate liability and mandatory home warranties make a clear record of who did what a legal defence |
| Health and Safety at Work Amendment Act 2026 | In force from 1 April 2027 | Focus on managing critical risks; H&S records matter more |

## Who it's for

The primary user is the **commercial construction manager** who must provide QA evidence to council. The others contribute to or view the record.

| User | What they need |
| --- | --- |
| Construction manager | Set up QA per project, track progress across sites, chase outstanding items, produce the council pack |
| Site manager / foreman | Update statuses, add photos and comments quickly on site |
| Subcontractor | See and update only their scope; upload PS3s and certificates |
| Engineer / architect | Sign off hold points; upload PS4s |
| Council (optional) | Read-only access for remote inspections |

The buyer is likely the head contractor company; the pricing model is still an open question.

## Workspace, projects and permissions

Each company gets one workspace; people are added to projects, and their role controls what they can view, update, draft or approve.

- **Company workspace:** holds the people, all projects and the **company template library**, which every project can use.
- **Projects (sites):** managers are added as project members and use a **project switcher** to move between sites. They only see projects they belong to.
- **Guests:** subcontractors, engineers and council are invited to a single project and see nothing else in the company.

| Role | Can do |
| --- | --- |
| Company admin | Manage people, projects, the template library, permissions and billing |
| QA moderator | Approve or reject templates and AI-generated QA documents; grant authoring rights |
| Construction manager | Run projects, update statuses, assign, add photos and comments; create or edit drafts only if granted authoring rights |
| Site manager / foreman | Update statuses, photos and comments on items |
| H&S manager | Manage H&S records and audits |
| Subcontractor | See and update only their own scope; upload documents |
| Viewer (client, council, engineer) | Read only, or sign off specific hold points |

**Authoring rights** are granted by a moderator. Only people with them can create or edit templates, or run AI generation. Everyone else uses approved documents but cannot change them.

## Project trade list

Every project has a trade list set up at the start. It drives trade tagging on photos, assigning, defect walks and per-trade emails.

**Company trade directory:** the company keeps one directory of subcontractors it works with. When setting up a project, the manager picks trades from the directory instead of retyping them, and can add new ones on the spot; new ones are saved back to the directory.

Each trade on a project has: trade, company, main contact name, email (for per-trade lists and exports), mobile (for text reminders), optional extra recipients, app access (invited or email only), and an optional scope note.

- A trade can have more than one company on a big job (e.g. two electricians on different levels), each with its own scope.
- Trades can be added or changed at any time during the project.
- Email-only trades still get their lists and reminders; they can't mark items fixed themselves, so the manager closes them out.

## QA sheets and check items

QA is tracked in the moment by the manager's judgement, with no automatic error flags. They set the status, and the app keeps the record.

**Structure:** Project → QA sheets (e.g. "Ground floor slab") → sections → check items. Sheets come from the company template library, are built from scratch with a drag-and-drop builder, or are drafted by AI.

**Layout: drop-down sections, no separate item pages.** A QA sheet shows its sections as collapsible headers, each with a done count (e.g. "2 of 4") and a fail badge. Tapping a header opens the check items in place. Each item row has Pass / Fail / N/A buttons, its requirement and source, and photo and comment counts. Tapping an item opens it in place to add photos, read and post comments, and, on a fail, set who it's assigned to and the reminder. Picking Fail opens the item automatically. Links from tasks, notifications and the overview go straight to the sheet with that item open.

**Each check item has:**

- **What's checked:** e.g. "Concrete cover to mesh, ground floor slab"
- **Requirement (reference):** e.g. 50mm min, shown for reference only; recording the actual measurement is optional
- **Source:** spec clause or drawing reference, e.g. "Spec 3101 cl. 4.3 / Dwg S-201"
- **Status:** Not started, In progress, Pass, Fail or N/A
- **Assigned to:** anyone on the project, set or changed at any stage; the assignee sees it in "My tasks"
- **Activity timeline:** photos and comments added by anyone at any stage, each timestamped with who added it
- **Reminders:** email or text on a chosen date, settable on any item
- **Hold point (optional):** needs sign-off by a named role before work continues

**When Fail is picked:** add a note and photo, optionally assign it, and set an email or text reminder to recheck. The reminder links straight to the item. The fail stays in the history after it passes ("Failed 4 Dec, resolved 5 Dec"), which shows council that issues were caught and fixed.

**Progress bar:** Pass and N/A count as done. It rolls up from item to section, sheet and project, with optional views by level, zone or trade. A per-project **open items list** shows every Fail and In progress item so nothing is lost if a reminder is missed.

**Team QA list with a filter by person:** on a project, the QA list shows every team member's items together, with who each is assigned to. A filter narrows it to one or more people, and combines with the status, trade and level filters.

**On-site needs:** fast one-handed use, and photos auto-tagged with item, location and time. The app is online only (work phones have data); if a photo upload fails on patchy signal, it retries automatically.

**Assign a trade when taking a photo:** straight after a photo is taken, a row of trade buttons pops up from the project's trade list, with the most-used trades first. One tap tags the photo, and the item it belongs to, to that trade; skipping is fine. This works everywhere photos are taken: QA items, progress photos and defect walks.

## AI-generated QA from specs and drawings

AI drafts about 80% of a project's QA sheets from its uploaded documents; the construction manager edits the rest, and a moderator approves before use.

- **Inputs:** project specification (often Masterspec format), drawings, the building consent and its conditions, and the council inspection schedule.
- **From specs:** job-specific materials and products (e.g. "bottom plates H3.2 treated SG8"), tolerances and dimensions (e.g. 50mm cover, fixings 25mm from edges), hold and witness points, tests, submittals and referenced standards.
- **From drawings:** general notes, schedules and detail callouts. Weaker at geometry across sheets, so drawings mainly add references to check items.
- **Large jobs:** specs of 1,500+ pages are processed section by section, producing one draft QA sheet per trade or work package, queued for review.

**User editing:** change any value, tolerance or wording; add, delete or mark items N/A; copy items across levels or zones; save edited items back to the company library; version history records who changed what and when.

**"Build with AI" button (in the template builder):** visible only to people with authoring rights. It opens a panel with:

1. **Drop zone:** drag in specs and drawings (PDF), or tick documents already uploaded to the project
2. **Prompt box:** plain-English instructions, e.g. "Pre-pour QA for Level 2 slab, include 50mm cover to mesh and the engineer's hold point"
3. **Quick options:** type (QA, H&S audit or defect list), trade, and area or level
4. **Generate:** the draft opens in the builder, with each item showing its source clause or drawing
5. **Refine:** edit by hand, or type follow-ups such as "add checks for fire collars"
6. **Submit for approval:** the draft follows the moderator workflow

**Rules:** every AI-drafted item cites its source. Nothing AI-generated goes live without moderator approval.

**Later:** flag product substitutions that don't match the spec, and answer site questions with the clause reference.

## Approval workflow

1. A person with authoring rights creates or edits a draft (by hand or with AI).
2. They submit it for review.
3. A QA moderator approves it (it is published to the project or company library and goes live on site) or sends it back with notes (the author edits and resubmits).

Every approval and rejection is logged with who made it and when.

## Council and CCC evidence pack

- **Consent import:** the council inspection schedule and consent conditions become the backbone of the project's QA sheets.
- **Producer statement tracker:** PS3s from each subcontractor and PS4s from engineers, showing what is outstanding and who owes it.
- **Specified systems:** compliance schedule items (fire alarms, sprinklers, lifts, mechanical ventilation) with commissioning evidence.
- **Inspection readiness:** before booking a council inspection, the manager sees whether everything for that stage is complete, with photos ready for a remote inspection.
- **One-click evidence pack:** records of work, PS3/PS4s, test results, as-builts, inspection records and the full photo and comment history, exported as an organised PDF bundle.

## Export and email

Any QA document can be exported on demand as a print-ready PDF and emailed to the manager who requested it, because some councils still want paper.

- **What:** a single QA sheet or section; a filtered set (date range, level or zone, trade, status); defects one PDF per trade; H&S records; the whole-project CCC evidence pack.
- **PDF contents:** project and consent details, each item with status and reference, photos with date, time and who took them, comments, fail and resolve history, sign-offs and assignees.
- **How:** built in the background; emailed to the requester; large packs sent as a secure download link; every export logged.
- **Print-friendly:** A4, page numbers, cover page and contents, photos sized to print, optional company logo.
- **Options:** extra recipients (e.g. council inspector or client); optional zip of original photos and documents.

## Defect walks and per-trade lists

At the end of a job, the manager walks the site and logs defects, tagging each to a trade. The app splits the list so each trade gets only their own items.

- **Logging:** photo first, then tap a trade; short description; location (level, zone or room, or a pin on a plan); optional link to a QA sheet, priority and due date.
- **Looping through trades:** filter by trade and area; export one PDF per trade; "send to all trades" emails each trade their own list using the saved contact.
- **Closing out:** the subbie marks it fixed with a photo (if invited); the manager rechecks and closes or reopens it; overdue reminders; lists can be re-sent showing only what's open.

## Health and safety module

The same form builder, photos, assigning, reminders and exports handle site H&S records. H&S has its own tab in each project and its own permissions.

- Weekly H&S site audit (recurring schedule; overdue reminders)
- Site-specific safety plan (SSSP)
- Hazard and critical risk register (controls, owner, review date)
- Task analyses from subcontractors
- Toolbox talks with attendee sign-on
- Site inductions
- Permits (hot works, working at height, confined space, excavation)
- Incidents and near misses

Templates should be checked against WorkSafe guidance as it is released for the 1 April 2027 changes.

## More features (added 28 Nov)

- **Pins on drawings:** upload floor plans, drop pins for photos, fails and defects; per-trade PDFs show the marked-up plan.
- **QR codes on site:** a printable QR code per level or area opens that area's QA sheets and defects.
- **Photo stamps:** every photo stamped with date, time, GPS, project and who took it; stamps can't be removed.
- **Locking signed-off sheets:** completed, signed sheets lock; reopening needs a reason; every later change is logged.
- **Trade scorecards:** per trade across projects: fail rate, defect count, average time to fix, PS3s on time. Admins and managers only.
- **Head-office dashboard:** all projects on one screen: QA progress, open fails, overdue items, defects, H&S status, CCC readiness.

## Devices: phone, tablet and laptop

Every feature works on every screen size.

| Device | Typical use | Layout |
| --- | --- | --- |
| Phone | On site: statuses, photos, trade tagging, defect walks, comments | One column, big buttons, camera one tap away, bottom navigation |
| Tablet | Site office or walking the job: reviews, defect walks, sign-offs | List and item detail side by side; portrait and landscape |
| Laptop | Office: projects, templates, AI generation, approvals, exports | Full dashboard with side navigation and wide tables |

**Build approach (suggested):** one responsive web app installable on the home screen (PWA), with camera support. Online only, with no offline mode. Native apps later if needed.

- Automatic retry for photo uploads that fail on patchy signal
- Touch-friendly on phone and tablet; keyboard and mouse friendly on laptop
- Changes on one device appear on the others straight away

## MVP scope and roadmap

**Phase 1 – MVP**

1. Company workspace, projects, project switcher, roles and invites
2. Template builder and company template library
3. QA sheets (drop-down sections) with statuses, assign, photo and comment timeline, and progress roll-up
4. Fail reminders by email and text; open items list
5. Moderator approval workflow for templates
6. Mobile photo capture (online, with automatic upload retry)
7. On-demand export to print-ready PDF, emailed to the requesting manager
8. Defect walks with per-trade export and send
9. Team QA list with filter by person; photo stamps; locking signed-off sheets; QR codes per area

**Phase 2 – AI**

1. Spec upload and AI-drafted QA sheets with source citations
2. Review queue for moderators
3. Consent and inspection schedule import
4. Producer statement tracker
5. Health and safety module
6. Pins on drawings; head-office dashboard

**Phase 3 – Advanced**

1. Drawing-aware checks
2. Spec vs. product substitution checks
3. Project Q&A assistant
4. Council read-only access for remote inspections
5. Trade scorecards across projects

## Open questions

- [ ] Platform: confirm starting as a responsive installable web app (PWA), and whether native apps are needed later
- [x] Tech stack: Next.js + TypeScript, Supabase (Sydney), Vercel, Resend, Twilio, Claude API, Vitest, Playwright (see `CLAUDE.md`)
- [ ] Pricing: per company, per project or per user?
- [ ] Which councils to design the evidence pack around first?
- [ ] Integrations: Procore, Microsoft 365, Google Drive, email provider, SMS provider
- [ ] Can subcontractors use the app for free when invited?
- [ ] Who are the first pilot customers?
- [ ] Should the H&S module be in the MVP, or phase 2?
